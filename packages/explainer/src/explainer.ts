import type { ClassifiedChange } from "@drift/report-schema";
import { z } from "zod";

/**
 * The optional AI explainer (ADR-0010, ADR-0012). It turns the engine's stored facts about one change into a short
 * plain-language explanation. It never sees sample bodies, never sets or changes a label, and is only called on an
 * explicit request: `drift explain <id> --ai`, or the "Explain with AI" button on a change page. Nothing in the
 * engine, the report, the gate, the worker or the Action calls it.
 */

/** The model the explainer asks (ADR-0010). */
export const AI_MODEL = "claude-opus-5-5";

/** What the model must answer: no severity field, so it cannot hand back a verdict. */
export const AiExplanation = z.object({
  summary: z.string().describe("What changed and what it means for clients, in one to three sentences."),
  whoIsAffected: z
    .string()
    .describe("Which clients or calls are affected, from the operation, direction and location."),
  whatToDo: z
    .array(z.string())
    .describe("Concrete steps for client teams or the API's authors, most useful first; at most four."),
  evidenceNote: z
    .string()
    .describe("How strong the evidence is, from the evidence facts only; say plainly when no sample proves a break."),
});
export type AiExplanation = z.infer<typeof AiExplanation>;

/**
 * The only data sent to the model: the change's metadata, the engine's label as a fact, the evidence counts, and the
 * validation errors of failing samples (pointer, keyword, message). Sample payloads and omitted-body values are left
 * out, so no value from traffic or a generated sample leaves the machine.
 */
export function aiExplainerInput(change: ClassifiedChange) {
  const e = change.evidence;
  return {
    label: change.severity,
    message: change.message,
    kind: change.kind,
    direction: change.direction,
    operation: change.operation,
    location: change.location,
    ...(change.subject === undefined ? {} : { subject: change.subject }),
    ...(change.before === undefined ? {} : { before: change.before }),
    ...(change.after === undefined ? {} : { after: change.after }),
    rule: { id: change.ruleId, rationale: change.rationale },
    confidence: change.confidence,
    reachedByRecordedTraffic: !change.unverified,
    ...(change.escalation === undefined ? {} : { escalation: change.escalation }),
    ...(change.suppression === undefined ? {} : { suppressedUntil: change.suppression.expiresAt }),
    evidence: {
      status: e.status,
      checked: e.checked,
      failed: e.failed,
      unknownBecauseRedacted: e.unknown,
      failingSamples: e.examples.map((example) => ({ origin: example.origin, errors: example.errors })),
    },
  };
}
export type AiExplainerInput = ReturnType<typeof aiExplainerInput>;

export const AI_SYSTEM_PROMPT = `You explain one change found by DRIFT, an API contract compatibility gate, to the engineers reviewing a pull request.

You receive the engine's facts about the change as JSON. Use only those facts: do not invent endpoints, fields, clients, numbers or traffic.

The "label" is the engine's verdict and it is final. Do not repeat it as your own judgement, argue with it, or suggest a different one. For context: BREAKING means at least one sample that the old contract accepts fails under the new one; RISKY means the change is structurally dangerous but no failing sample proves it; SAFE means compatible.

When evidence.failingSamples is empty, say plainly in evidenceNote that no sample proves a break. Write for engineers: short, concrete and calm.`;

/**
 * Why an explanation could not be had. Each caller turns this into its own message and outcome (an exit code in the
 * CLI, a notice in the web app), so this package never words advice for one of them.
 */
export type ExplainerFailure =
  | "no-credentials"
  | "bad-credentials"
  | "rate-limited"
  | "unreachable"
  | "api-error"
  | "sdk-error"
  | "declined"
  | "malformed";

/**
 * A failure of the explainer. The message never contains the SDK's own error text, which may echo request details
 * such as the key.
 */
export class ExplainerError extends Error {
  readonly reason: ExplainerFailure;
  /** The HTTP status Anthropic answered with, for `api-error`. */
  readonly status: number | undefined;
  constructor(reason: ExplainerFailure, status?: number) {
    super(
      status === undefined ? `AI explainer failed: ${reason}` : `AI explainer failed: ${reason} (${String(status)})`
    );
    this.name = "ExplainerError";
    this.reason = reason;
    this.status = status;
  }
}

export interface AiResult {
  /** The model that answered (a server-side fallback may answer instead of {@link AI_MODEL}). */
  model: string;
  explanation: AiExplanation;
}

export type Explainer = (input: AiExplainerInput) => Promise<AiResult>;

export interface AnthropicExplainerOptions {
  /**
   * The API key. Left out, the SDK reads `ANTHROPIC_API_KEY` or an `ant auth login` profile from the environment
   * (the CLI). The web app passes the key from its validated environment.
   */
  apiKey?: string;
}

/**
 * The real explainer: one request to Anthropic's Messages API with structured output. DRIFT never stores or prints
 * the credentials. The SDK is imported on first use, so nothing loads it until someone asks for an explanation.
 */
export function createAnthropicExplainer(options: AnthropicExplainerOptions = {}): Explainer {
  return async (input) => {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
    let response;
    try {
      const client = new Anthropic(options.apiKey === undefined ? {} : { apiKey: options.apiKey });
      response = await client.beta.messages.parse({
        model: AI_MODEL,
        max_tokens: 16000,
        // If the model declines, the API retries on a fallback model chosen for the refusal category.
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        output_config: { effort: "medium", format: betaZodOutputFormat(AiExplanation) },
        system: AI_SYSTEM_PROMPT,
        messages: [{ role: "user", content: `Facts about the change (JSON):\n${JSON.stringify(input, null, 2)}` }],
      });
    } catch (error) {
      if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
        throw new ExplainerError("bad-credentials");
      }
      if (error instanceof Anthropic.RateLimitError) throw new ExplainerError("rate-limited");
      if (error instanceof Anthropic.APIConnectionError) throw new ExplainerError("unreachable");
      if (error instanceof Anthropic.APIError) {
        const status: unknown = error.status;
        throw new ExplainerError("api-error", typeof status === "number" ? status : undefined);
      }
      // Raised before any request when no credentials are configured.
      if (error instanceof Anthropic.CredentialsError) throw new ExplainerError("no-credentials");
      // E.g. an answer that is not valid JSON for the schema.
      if (error instanceof Anthropic.AnthropicError) throw new ExplainerError("sdk-error");
      throw error;
    }
    if (response.stop_reason === "refusal") throw new ExplainerError("declined");
    if (response.parsed_output === null) throw new ExplainerError("malformed");
    return { model: response.model, explanation: response.parsed_output };
  };
}
