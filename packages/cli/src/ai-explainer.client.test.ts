import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as sdk from "@anthropic-ai/sdk";
import { ExitCode, Report } from "@drift/report-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_MODEL, AI_SYSTEM_PROMPT, aiExplainerInput, AiExplainerError, anthropicExplainer } from "./ai-explainer.ts";

// The real client with the SDK's request method replaced: no network, no credentials. The SDK's own error classes
// are used, so the mapping is tested against what the SDK really throws.
const parse = vi.hoisted(() => vi.fn());
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof sdk>();
  class FakeAnthropic extends actual.default {
    constructor() {
      super({ apiKey: "test-not-a-key" });
      Object.assign(this, { beta: { messages: { parse } } });
    }
  }
  return { ...actual, default: FakeAnthropic };
});

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const report = Report.parse(JSON.parse(readFileSync(`${repo}examples/petstore/expected.json`, "utf8")));
const [first] = report.changes;
if (!first) throw new Error("the example report has no changes");
const input = aiExplainerInput(first);
const explanation = { summary: "s", whoIsAffected: "w", whatToDo: ["d"], evidenceNote: "e" };

async function failure(): Promise<AiExplainerError> {
  const error: unknown = await anthropicExplainer(input).catch((caught: unknown) => caught);
  if (!(error instanceof AiExplainerError)) throw new Error(`expected an AiExplainerError, got ${String(error)}`);
  return error;
}

describe("anthropicExplainer", () => {
  beforeEach(() => {
    parse.mockReset();
  });

  it("sends one structured-output request grounded in the change, and returns the parsed answer", async () => {
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "end_turn", parsed_output: explanation });
    expect(await anthropicExplainer(input)).toEqual({ model: AI_MODEL, explanation });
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

  it("reports the model that answered, which may be a fallback", async () => {
    parse.mockResolvedValue({ model: "claude-opus-4-8", stop_reason: "end_turn", parsed_output: explanation });
    expect((await anthropicExplainer(input)).model).toBe("claude-opus-4-8");
  });

  it("turns a refusal or an unparsed answer into a clear failure", async () => {
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "refusal", parsed_output: null });
    expect(await failure()).toMatchObject({ exitCode: ExitCode.InternalError, message: /declined/ });
    parse.mockResolvedValue({ model: AI_MODEL, stop_reason: "max_tokens", parsed_output: null });
    expect(await failure()).toMatchObject({ exitCode: ExitCode.InternalError, message: /cut off/ });
  });

  it.each([
    [new sdk.CredentialsError("none"), ExitCode.UsageError, /no Anthropic credentials/],
    [
      new sdk.AuthenticationError(401, undefined, "bad key", new Headers()),
      ExitCode.UsageError,
      /refused the credentials/,
    ],
    [
      new sdk.PermissionDeniedError(403, undefined, "no", new Headers()),
      ExitCode.UsageError,
      /refused the credentials/,
    ],
    [new sdk.RateLimitError(429, undefined, "slow down", new Headers()), ExitCode.InternalError, /rate limit/],
    [new sdk.APIConnectionError({ message: "offline" }), ExitCode.InternalError, /could not reach/],
    [new sdk.InternalServerError(500, undefined, "oops", new Headers()), ExitCode.InternalError, /answered 500/],
    [new sdk.AnthropicError("bad json"), ExitCode.InternalError, /could not complete/],
  ])("maps %s to exit %i", async (thrown, exitCode, message) => {
    parse.mockRejectedValue(thrown);
    expect(await failure()).toMatchObject({ exitCode, message });
  });

  it("never puts the SDK's error text, which may echo request details, in its message", async () => {
    parse.mockRejectedValue(
      new sdk.AuthenticationError(401, undefined, "invalid x-api-key sk-ant-SECRET", new Headers())
    );
    expect((await failure()).message).not.toContain("SECRET");
  });

  it("lets errors that are not the SDK's through", async () => {
    parse.mockRejectedValue(new TypeError("bug"));
    await expect(anthropicExplainer(input)).rejects.toThrow("bug");
  });
});
