import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as sdk from "@anthropic-ai/sdk";
import { Report, type ClassifiedChange } from "@drift/report-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  AI_MODEL,
  AI_SYSTEM_PROMPT,
  AiExplanation,
  aiExplainerInput,
  createAnthropicExplainer,
  ExplainerError,
  type ExplainerFailure,
} from "./explainer.ts";

// The real client with the SDK's request method replaced: no network, no credentials. The SDK's own error classes
// are used, so the mapping is tested against what the SDK really throws.
const parse = vi.hoisted(() => vi.fn());
const constructed = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof sdk>();
  class FakeAnthropic extends actual.default {
    constructor(options: Record<string, unknown> = {}) {
      super({ apiKey: "test-not-a-key" });
      constructed(options);
      Object.assign(this, { beta: { messages: { parse } } });
    }
  }
  return { ...actual, default: FakeAnthropic };
});

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const reportPath = "examples/petstore/expected.json";
const report = Report.parse(JSON.parse(readFileSync(`${repo}${reportPath}`, "utf8")));
const change = (id: string): ClassifiedChange => {
  const found = report.changes.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`no change ${id} in ${reportPath}`);
  return found;
};
// A recorded failing sample with a redacted e-mail and Authorization header.
const withSecrets = change("306b396f638281e8");
const input = aiExplainerInput(withSecrets);
const explanation = { summary: "s", whoIsAffected: "w", whatToDo: ["d"], evidenceNote: "e" };

describe("aiExplainerInput", () => {
  it("sends the engine's facts and the failing samples' errors, never a sample body", () => {
    const sent = JSON.stringify(input);
    expect(input.label).toBe("BREAKING");
    expect(input.rule.id).toBe(withSecrets.ruleId);
    expect(input.evidence.failingSamples).toEqual(
      withSecrets.evidence.examples.map((example) => ({ origin: example.origin, errors: example.errors }))
    );
    expect(sent).not.toContain("payload");
    expect(sent).not.toContain("REDACTED");
    expect(sent).not.toContain("bodyOmitted");
  });

  it("leaves out sample bodies for every change of the example report", () => {
    for (const each of report.changes) {
      const sent = JSON.stringify(aiExplainerInput(each));
      expect(sent).not.toContain("REDACTED");
      for (const example of each.evidence.examples) {
        const body = (example.payload as { body?: unknown }).body;
        if (body !== undefined && typeof body === "object" && body !== null) {
          expect(sent).not.toContain(JSON.stringify(body));
        }
      }
    }
  });

  it("passes escalation and suppression on as facts when the change has them", () => {
    const sent = aiExplainerInput({
      ...withSecrets,
      escalation: "policy escalated it",
      suppression: { expiresAt: "2027-01-31", reason: "client migrating" },
    });
    expect(sent).toMatchObject({ escalation: "policy escalated it", suppressedUntil: "2027-01-31" });
    expect(JSON.stringify(sent)).not.toContain("client migrating");
  });

  it("asks for an answer with no severity field", () => {
    expect(Object.keys(AiExplanation.shape).sort()).toEqual(["evidenceNote", "summary", "whatToDo", "whoIsAffected"]);
    expect(AI_SYSTEM_PROMPT).toMatch(/verdict and it is final/);
  });
});

async function failure(): Promise<ExplainerError> {
  const error: unknown = await createAnthropicExplainer()(input).catch((caught: unknown) => caught);
  if (!(error instanceof ExplainerError)) throw new Error(`expected an ExplainerError, got ${String(error)}`);
  return error;
}

describe("createAnthropicExplainer", () => {
  beforeEach(() => {
    parse.mockReset();
    constructed.mockReset();
  });

  it("sends one structured-output request grounded in the change, and returns the parsed answer", async () => {
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "end_turn", parsed_output: explanation });
    expect(await createAnthropicExplainer()(input)).toEqual({ model: AI_MODEL, explanation });
    expect(parse).toHaveBeenCalledTimes(1);
    const [params] = parse.mock.calls[0] as [Record<string, unknown>];
    expect(params).toMatchObject({
      model: AI_MODEL,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: AI_SYSTEM_PROMPT,
      messages: [{ role: "user", content: `Facts about the change (JSON):\n${JSON.stringify(input, null, 2)}` }],
    });
    expect(params).toHaveProperty("output_config.format");
  });

  it("uses the environment's credentials by default, and a given key when there is one", async () => {
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "end_turn", parsed_output: explanation });
    await createAnthropicExplainer()(input);
    expect(constructed).toHaveBeenLastCalledWith({});
    await createAnthropicExplainer({ apiKey: "sk-ant-test" })(input);
    expect(constructed).toHaveBeenLastCalledWith({ apiKey: "sk-ant-test" });
  });

  it("reports the model that answered, which may be a fallback", async () => {
    parse.mockResolvedValue({ model: "claude-opus-4-8", stop_reason: "end_turn", parsed_output: explanation });
    expect((await createAnthropicExplainer()(input)).model).toBe("claude-opus-4-8");
  });

  it("turns a refusal or an unparsed answer into a clear failure", async () => {
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "refusal", parsed_output: null });
    expect(await failure()).toMatchObject({ reason: "declined" });
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "max_tokens", parsed_output: null });
    expect(await failure()).toMatchObject({ reason: "malformed" });
  });

  it.each<[Error, ExplainerFailure, number | undefined]>([
    [new sdk.CredentialsError("none"), "no-credentials", undefined],
    [new sdk.AuthenticationError(401, undefined, "bad key", new Headers()), "bad-credentials", undefined],
    [new sdk.PermissionDeniedError(403, undefined, "no", new Headers()), "bad-credentials", undefined],
    [new sdk.RateLimitError(429, undefined, "slow down", new Headers()), "rate-limited", undefined],
    [new sdk.APIConnectionError({ message: "offline" }), "unreachable", undefined],
    [new sdk.InternalServerError(500, undefined, "oops", new Headers()), "api-error", 500],
    [new sdk.AnthropicError("bad json"), "sdk-error", undefined],
  ])("maps %s to %s", async (thrown, reason, status) => {
    parse.mockRejectedValue(thrown);
    expect(await failure()).toMatchObject({ reason, status });
  });

  it("never puts the SDK's error text, which may echo request details, in its message", async () => {
    parse.mockRejectedValue(
      new sdk.AuthenticationError(401, undefined, "invalid x-api-key sk-ant-SECRET", new Headers())
    );
    expect((await failure()).message).not.toContain("SECRET");
  });

  it("lets errors that are not the SDK's through", async () => {
    parse.mockRejectedValue(new TypeError("bug"));
    await expect(createAnthropicExplainer()(input)).rejects.toThrow("bug");
  });
});
