import type * as explainerModule from "@drift/explainer";
import { ExplainerError, type AiExplainerInput, type ExplainerFailure } from "@drift/explainer";
import { ExitCode } from "@drift/report-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AI_MODEL, AiExplainerError, anthropicExplainer, cliExplainerError } from "./ai-explainer.ts";

// The shared explainer (tested with the SDK in @drift/explainer) replaced by a fake: no network, no credentials.
const explain = vi.hoisted(() => vi.fn());
vi.mock("@drift/explainer", async (importOriginal) => {
  const actual = await importOriginal<typeof explainerModule>();
  return { ...actual, createAnthropicExplainer: () => explain };
});

const input = {} as AiExplainerInput;
const explanation = { summary: "s", whoIsAffected: "w", whatToDo: ["d"], evidenceNote: "e" };

async function failure(): Promise<AiExplainerError> {
  const error: unknown = await anthropicExplainer(input).catch((caught: unknown) => caught);
  if (!(error instanceof AiExplainerError)) throw new Error(`expected an AiExplainerError, got ${String(error)}`);
  return error;
}

describe("anthropicExplainer", () => {
  beforeEach(() => {
    explain.mockReset();
  });

  it("returns the shared explainer's answer", async () => {
    explain.mockResolvedValue({ model: AI_MODEL, explanation });
    expect(await anthropicExplainer(input)).toEqual({ model: AI_MODEL, explanation });
  });

  it("turns the shared explainer's failures into the CLI's messages and exit codes", async () => {
    explain.mockRejectedValue(new ExplainerError("no-credentials"));
    expect(await failure()).toMatchObject({ exitCode: ExitCode.UsageError, message: /no Anthropic credentials/ });
  });

  it("lets errors that are not the explainer's through", async () => {
    explain.mockRejectedValue(new TypeError("bug"));
    await expect(anthropicExplainer(input)).rejects.toThrow("bug");
  });
});

describe("cliExplainerError", () => {
  it.each<[ExplainerFailure, number | undefined, ExitCode, RegExp]>([
    ["no-credentials", undefined, ExitCode.UsageError, /no Anthropic credentials/],
    ["bad-credentials", undefined, ExitCode.UsageError, /refused the credentials/],
    ["rate-limited", undefined, ExitCode.InternalError, /rate limit/],
    ["unreachable", undefined, ExitCode.InternalError, /could not reach/],
    ["api-error", 500, ExitCode.InternalError, /answered 500/],
    ["sdk-error", undefined, ExitCode.InternalError, /could not complete/],
    ["declined", undefined, ExitCode.InternalError, /declined/],
    ["malformed", undefined, ExitCode.InternalError, /cut off/],
  ])("maps %s to exit %i", (reason, status, exitCode, message) => {
    expect(cliExplainerError(new ExplainerError(reason, status))).toMatchObject({ exitCode, message });
  });
});
