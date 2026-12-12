import type { ClassifiedChange } from "@drift/report-schema";
import { z } from "zod";

/**
 * The optional AI explainer (ADR-0010, ADR-0012). It turns the engine's stored facts about one change into a short
 * plain-language explanation. It never sees sample bodies, never sets or changes a label, and is only called on an
 * explicit request: `drift explain <id> --ai`, or the "Explain with AI" button on a change page. Nothing in the
 * engine, the report, the gate, the worker or the Action calls it.
 */

/** The model the Anthropic explainer asks (ADR-0010). */
export const AI_MODEL = "claude-opus-5-5";

/** The model the Gemini explainer asks (ADR-0012): one with a free tier on Google's Gemini API. */
export const GEMINI_MODEL = "gemini-3.5-flash";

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
  /** The HTTP status the provider answered with, for `api-error`. */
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

/** The user message both providers get: the facts, as JSON. */
function factsMessage(input: AiExplainerInput): string {
  return `Facts about the change (JSON):\n${JSON.stringify(input, null, 2)}`;
}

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
        messages: [{ role: "user", content: factsMessage(input) }],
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

/**
 * The answer schema as plain JSON Schema for Gemini's `responseJsonSchema`, which accepts a subset of JSON Schema
 * and no `$schema` keyword.
 */
export function aiExplanationJsonSchema(): Record<string, unknown> {
  const schema: Record<string, unknown> = { ...z.toJSONSchema(AiExplanation) };
  delete schema.$schema;
  return schema;
}

/** Finish reasons that mean Gemini would not answer, rather than that the answer broke. */
const GEMINI_DECLINED = new Set(["SAFETY", "RECITATION", "BLOCKLIST", "PROHIBITED_CONTENT", "SPII"]);

export interface GeminiExplainerOptions {
  /** A Gemini API key from Google AI Studio. The web app passes its validated `GEMINI_API_KEY`. */
  apiKey: string;
}

/**
 * The free alternative (ADR-0012): one `generateContent` request to Google's Gemini API with a JSON response schema,
 * checked against {@link AiExplanation} before it is returned. Same input, prompt and answer shape as the Anthropic
 * explainer, so the caller cannot tell them apart except by the model name. The SDK is imported on first use.
 *
 * On Google's free tier, what is sent may be used to improve Google's products; see ADR-0012.
 */
export function createGeminiExplainer(options: GeminiExplainerOptions): Explainer {
  return async (input) => {
    if (options.apiKey === "") throw new ExplainerError("no-credentials");
    const { GoogleGenAI, ApiError } = await import("@google/genai");
    let response;
    try {
      const client = new GoogleGenAI({ apiKey: options.apiKey });
      response = await client.models.generateContent({
        model: GEMINI_MODEL,
        contents: factsMessage(input),
        config: {
          systemInstruction: AI_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseJsonSchema: aiExplanationJsonSchema(),
        },
      });
    } catch (error) {
      if (error instanceof ApiError) {
        // An invalid key is a 400 on the Gemini API, not a 401.
        if (error.status === 401 || error.status === 403 || (error.status === 400 && /api key/i.test(error.message))) {
          throw new ExplainerError("bad-credentials");
        }
        if (error.status === 429) throw new ExplainerError("rate-limited");
        throw new ExplainerError("api-error", error.status);
      }
      // fetch raises a TypeError when the network or DNS fails.
      if (error instanceof TypeError) throw new ExplainerError("unreachable");
      throw error;
    }
    if (response.promptFeedback?.blockReason !== undefined) throw new ExplainerError("declined");
    const finishReason = response.candidates?.[0]?.finishReason;
    if (finishReason !== undefined && GEMINI_DECLINED.has(finishReason)) throw new ExplainerError("declined");
    const text = response.text;
    if (text === undefined) throw new ExplainerError("malformed");
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      throw new ExplainerError("malformed");
    }
    const parsed = AiExplanation.safeParse(json);
    if (!parsed.success) throw new ExplainerError("malformed");
    return { model: response.modelVersion ?? GEMINI_MODEL, explanation: parsed.data };
  };
}

/** A configured explainer and what the web app tells readers about it. */
export interface ExplainerProvider {
  /** Who the facts are sent to, for the privacy note on the page. */
  name: "Anthropic" | "Google";
  /** The model asked; part of the cache key, so switching provider never serves the other's answers. */
  model: string;
  explain: Explainer;
}

/**
 * Picks the explainer from the keys a site has: Anthropic when `ANTHROPIC_API_KEY` is set, otherwise Gemini when
 * `GEMINI_API_KEY` is set, otherwise none (the feature is off).
 */
export function chooseExplainer(keys: {
  anthropicApiKey?: string;
  geminiApiKey?: string;
}): ExplainerProvider | undefined {
  if (keys.anthropicApiKey !== undefined && keys.anthropicApiKey !== "") {
    return { name: "Anthropic", model: AI_MODEL, explain: createAnthropicExplainer({ apiKey: keys.anthropicApiKey }) };
  }
  if (keys.geminiApiKey !== undefined && keys.geminiApiKey !== "") {
    return { name: "Google", model: GEMINI_MODEL, explain: createGeminiExplainer({ apiKey: keys.geminiApiKey }) };
  }
  return undefined;
}
