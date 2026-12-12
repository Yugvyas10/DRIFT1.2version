import * as genai from "@google/genai";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_MODEL,
  AI_SYSTEM_PROMPT,
  AiExplanation,
  aiExplanationJsonSchema,
  chooseExplainer,
  createGeminiExplainer,
  ExplainerError,
  GEMINI_MODEL,
  type AiExplainerInput,
  type ExplainerFailure,
} from "./explainer.ts";

// The SDK's client replaced: no network, no key. Its own ApiError class is kept, so the mapping is tested against
// what the SDK really throws.
const generateContent = vi.hoisted(() => vi.fn());
const constructed = vi.hoisted(() => vi.fn());
vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof genai>();
  class FakeGoogleGenAI {
    models = { generateContent };
    constructor(options: unknown) {
      constructed(options);
    }
  }
  return { ...actual, GoogleGenAI: FakeGoogleGenAI };
});

const input = { label: "BREAKING", message: "m" } as unknown as AiExplainerInput;
const explanation = { summary: "s", whoIsAffected: "w", whatToDo: ["d"], evidenceNote: "e" };
const answer = (overrides: Record<string, unknown> = {}) => ({
  text: JSON.stringify(explanation),
  modelVersion: "gemini-3.5-flash-001",
  candidates: [{ finishReason: "STOP" }],
  ...overrides,
});

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (thrown: unknown) => thrown
  );
  expect(error).toBeInstanceOf(ExplainerError);
  return error as ExplainerError;
};

beforeEach(() => {
  generateContent.mockReset();
  constructed.mockReset();
});

describe("aiExplanationJsonSchema", () => {
  it("is the answer schema without the $schema keyword Gemini does not take, and with no severity field", () => {
    const schema = aiExplanationJsonSchema();
    expect(schema).not.toHaveProperty("$schema");
    expect(schema).toMatchObject({
      type: "object",
      required: ["summary", "whoIsAffected", "whatToDo", "evidenceNote"],
    });
    expect(Object.keys(schema.properties as object)).not.toContain("severity");
  });
});

describe("createGeminiExplainer", () => {
  it("sends one JSON-schema request grounded in the change, and returns the checked answer", async () => {
    generateContent.mockResolvedValue(answer());
    const result = await createGeminiExplainer({ apiKey: "test-key" })(input);
    expect(result).toEqual({ model: "gemini-3.5-flash-001", explanation });
    expect(AiExplanation.parse(result.explanation)).toEqual(explanation);
    expect(constructed).toHaveBeenCalledWith({ apiKey: "test-key" });
    expect(generateContent).toHaveBeenCalledTimes(1);
    const [request] = generateContent.mock.calls[0] as [Record<string, unknown>];
    expect(request).toMatchObject({
      model: GEMINI_MODEL,
      config: {
        systemInstruction: AI_SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseJsonSchema: aiExplanationJsonSchema(),
      },
    });
    expect(request.contents).toContain(JSON.stringify(input, null, 2));
  });

  it("names its own model when the answer does not say which version answered", async () => {
    generateContent.mockResolvedValue(answer({ modelVersion: undefined }));
    expect((await createGeminiExplainer({ apiKey: "k" })(input)).model).toBe(GEMINI_MODEL);
  });

  it("fails without a request when the key is empty", async () => {
    expect((await failure(createGeminiExplainer({ apiKey: "" })(input))).reason).toBe("no-credentials");
    expect(generateContent).not.toHaveBeenCalled();
  });

  it.each<[string, Record<string, unknown>, ExplainerFailure]>([
    ["a blocked prompt", { promptFeedback: { blockReason: "SAFETY" } }, "declined"],
    ["a safety stop", { candidates: [{ finishReason: "SAFETY" }] }, "declined"],
    ["a prohibited-content stop", { candidates: [{ finishReason: "PROHIBITED_CONTENT" }] }, "declined"],
    ["no text", { text: undefined }, "malformed"],
    ["text that is not JSON", { text: "Sure! Here it is" }, "malformed"],
    ["JSON of the wrong shape", { text: JSON.stringify({ summary: "s", severity: "SAFE" }) }, "malformed"],
  ])("turns %s into a clear failure", async (_case, overrides, reason) => {
    generateContent.mockResolvedValue(answer(overrides));
    expect((await failure(createGeminiExplainer({ apiKey: "k" })(input))).reason).toBe(reason);
  });

  it.each<[number, string, ExplainerFailure, number | undefined]>([
    [400, "API key not valid. Please pass a valid API key.", "bad-credentials", undefined],
    [401, "unauthenticated", "bad-credentials", undefined],
    [403, "permission denied", "bad-credentials", undefined],
    [429, "resource exhausted", "rate-limited", undefined],
    [400, "invalid argument", "api-error", 400],
    [500, "internal", "api-error", 500],
  ])("maps an API error %i (%s) to %s", async (status, message, reason, kept) => {
    generateContent.mockRejectedValue(new genai.ApiError({ status, message: `${message} key=secret-123` }));
    const error = await failure(createGeminiExplainer({ apiKey: "k" })(input));
    expect(error.reason).toBe(reason);
    expect(error.status).toBe(kept);
    expect(error.message).not.toContain("secret-123");
  });

  it("reads a network failure as unreachable and lets other errors through", async () => {
    generateContent.mockRejectedValueOnce(new TypeError("fetch failed"));
    expect((await failure(createGeminiExplainer({ apiKey: "k" })(input))).reason).toBe("unreachable");
    const broken = new RangeError("bug");
    generateContent.mockRejectedValueOnce(broken);
    await expect(createGeminiExplainer({ apiKey: "k" })(input)).rejects.toBe(broken);
  });
});

describe("chooseExplainer", () => {
  it("is off without a key, and treats an empty key as none", () => {
    expect(chooseExplainer({})).toBeUndefined();
    expect(chooseExplainer({ anthropicApiKey: "", geminiApiKey: "" })).toBeUndefined();
  });

  it("uses Gemini when only GEMINI_API_KEY is set", () => {
    expect(chooseExplainer({ geminiApiKey: "g" })).toMatchObject({ name: "Google", model: GEMINI_MODEL });
  });

  it("prefers Anthropic when both keys are set", () => {
    expect(chooseExplainer({ anthropicApiKey: "a", geminiApiKey: "g" })).toMatchObject({
      name: "Anthropic",
      model: AI_MODEL,
    });
  });

  it("gives back an explainer that asks the chosen provider", async () => {
    generateContent.mockResolvedValue(answer());
    const chosen = chooseExplainer({ geminiApiKey: "g" });
    expect((await chosen?.explain(input))?.explanation).toEqual(explanation);
    expect(constructed).toHaveBeenCalledWith({ apiKey: "g" });
  });
});
