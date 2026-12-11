import { ExitCode, type ClassifiedChange } from "@drift/report-schema";
import { z } from "zod";

/**
 * The optional AI explainer behind `drift explain <id> --ai` (ADR-0010). It turns the engine's stored facts about one
 * change into a short plain-language explanation. It never sees sample bodies, never sets or changes a label, and is
 * only loaded when `--ai` is given. Nothing in the engine, the report, the gate, the Action or the web app calls it.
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

/** A failure of the explainer, with the exit code `drift explain` should end with. */
export class AiExplainerError extends Error {
  readonly exitCode: ExitCode;
  constructor(message: string, exitCode: ExitCode) {
    super(message);
    this.exitCode = exitCode;
  }
}

export interface AiResult {
  /** The model that answered (a server-side fallback may answer instead of {@link AI_MODEL}). */
  model: string;
  explanation: AiExplanation;
}

export type Explainer = (input: AiExplainerInput) => Promise<AiResult>;

/**
 * The real explainer: one request to Anthropic's Messages API with structured output. Credentials come from the
 * environment (`ANTHROPIC_API_KEY`, or a profile from `ant auth login`); DRIFT never reads, stores or prints them.
 * The SDK is imported here, on first use, so nothing else in the CLI loads it.
 */
export const anthropicExplainer: Explainer = async (input) => {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const { betaZodOutputFormat } = await import("@anthropic-ai/sdk/helpers/beta/zod");
  let response;
  try {
    const client = new Anthropic();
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
      throw new AiExplainerError(
        "Anthropic refused the credentials: run `ant auth login` or set ANTHROPIC_API_KEY",
        ExitCode.UsageError
      );
    }
    if (error instanceof Anthropic.RateLimitError) {
      throw new AiExplainerError("Anthropic's rate limit was reached; try again shortly", ExitCode.InternalError);
    }
    if (error instanceof Anthropic.APIConnectionError) {
      throw new AiExplainerError("could not reach Anthropic's API", ExitCode.InternalError);
    }
    if (error instanceof Anthropic.APIError) {
      throw new AiExplainerError(`Anthropic's API answered ${String(error.status)}`, ExitCode.InternalError);
    }
    if (error instanceof Anthropic.CredentialsError) {
      // Raised before any request when no credentials are configured.
      throw new AiExplainerError(
        "no Anthropic credentials: run `ant auth login` or set ANTHROPIC_API_KEY",
        ExitCode.UsageError
      );
    }
    if (error instanceof Anthropic.AnthropicError) {
      // E.g. an answer that is not valid JSON for the schema.
      throw new AiExplainerError("the Anthropic SDK could not complete the request", ExitCode.InternalError);
    }
    throw error;
  }
  if (response.stop_reason === "refusal") {
    throw new AiExplainerError("the model declined to explain this change", ExitCode.InternalError);
  }
  if (response.parsed_output === null) {
    throw new AiExplainerError("the model's answer was cut off or not in the expected shape", ExitCode.InternalError);
  }
  return { model: response.model, explanation: response.parsed_output };
};

/** The AI section printed after the engine's explanation, labelled so it is never mistaken for the verdict. */
export function renderAiExplanation({ model, explanation }: AiResult): string {
  let text = `\nAI explanation (generated by ${model}; not part of the verdict, which is the label above)\n\n`;
  text += `  ${explanation.summary}\n\n`;
  text += `  who is affected  ${explanation.whoIsAffected}\n`;
  text += `  evidence         ${explanation.evidenceNote}\n`;
  if (explanation.whatToDo.length > 0) {
    text += "  what to do\n";
    for (const step of explanation.whatToDo) text += `    - ${step}\n`;
  }
  return text;
}
