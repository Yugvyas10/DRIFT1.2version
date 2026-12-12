import { createHash } from "node:crypto";
import {
  AiExplanation,
  aiExplainerInput,
  ExplainerError,
  type AiResult,
  type ExplainerProvider,
} from "@drift/explainer";
import type { ClassifiedChange } from "@drift/report-schema";
import { z } from "zod";
import type { Actor } from "../auth/actor";
import { HttpError } from "../http";
import type { RateLimits } from "../rate-limit";

/**
 * The "Explain with AI" button on a change page (ADR-0012). It asks the same explainer as `drift explain --ai`
 * (ADR-0010) for a plain-language reading of one change: the model gets the change's metadata and the validation
 * errors of failing samples, never a sample body, and its answer has no severity field. The label, the report and
 * the gate never depend on it.
 *
 * Answers are cached by what was sent (the explainer input and the model), so the same change explained twice, by
 * anyone, costs one request. Requests that miss the cache are rate limited per user.
 */

/** How long a cached explanation is kept. */
export const AI_CACHE_SECONDS = 30 * 24 * 60 * 60;

/** A cached answer, checked when read back so a bad entry is a miss rather than a broken page. */
const CachedResult = z.object({ model: z.string().min(1), explanation: AiExplanation });

export interface ExplanationCache {
  get(key: string): Promise<AiResult | undefined>;
  set(key: string, value: AiResult): Promise<void>;
}

/** The parts of a Redis client the cache uses. */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: "EX", seconds: number): Promise<unknown>;
}

/**
 * Explanations kept in Redis. If Redis cannot be reached the cache is skipped (a miss, nothing stored): the page
 * still works, it only costs a request.
 */
export function redisExplanationCache(
  store: CacheStore,
  onError: (error: unknown) => void = () => undefined
): ExplanationCache {
  return {
    async get(key) {
      try {
        const raw = await store.get(key);
        if (raw === null) return undefined;
        const parsed = CachedResult.safeParse(JSON.parse(raw));
        return parsed.success ? parsed.data : undefined;
      } catch (error) {
        onError(error);
        return undefined;
      }
    },
    async set(key, value) {
      try {
        await store.set(key, JSON.stringify(value), "EX", AI_CACHE_SECONDS);
      } catch (error) {
        onError(error);
      }
    },
  };
}

/**
 * The cache key: a hash of exactly what the model is asked and which model is asked, so a change that is the same
 * explains the same, and switching provider never serves the other provider's answers.
 */
export function explanationKey(change: ClassifiedChange, model: string): string {
  const hash = createHash("sha256")
    .update(JSON.stringify({ model, input: aiExplainerInput(change) }))
    .digest("hex");
  return `drift:ai:v1:${hash}`;
}

export interface AiExplainDeps {
  /** Undefined when the site has neither ANTHROPIC_API_KEY nor GEMINI_API_KEY: the feature is off. */
  explainer: ExplainerProvider | undefined;
  limits: RateLimits;
  cache: ExplanationCache;
  /** Told about failures an operator should fix (refused credentials, the API's errors). Never given a secret. */
  onFailure?: (error: ExplainerError) => void;
}

export const aiUnavailable = () =>
  new HttpError(503, "Unavailable", "AI explanations are not switched on for this site.");

/** What a reader is told for each failure. Credential problems are the site's, so they read as "unavailable". */
function readerError(error: ExplainerError): HttpError {
  switch (error.reason) {
    case "rate-limited":
      return new HttpError(503, "Unavailable", "The AI service is busy. Try again in a minute.");
    case "declined":
      return new HttpError(502, "Bad gateway", "The model declined to explain this change.");
    case "no-credentials":
    case "bad-credentials":
      return new HttpError(503, "Unavailable", "AI explanations are not available right now.");
    default:
      return new HttpError(502, "Bad gateway", "Could not get an AI explanation right now. Try again later.");
  }
}

/**
 * Explains one change for an actor who may already read it (the caller checks `runs:read` and the run's project).
 * Throws an {@link HttpError} with a message for the reader when no explanation can be had.
 */
export async function explainChange(deps: AiExplainDeps, actor: Actor, change: ClassifiedChange): Promise<AiResult> {
  if (deps.explainer === undefined) throw aiUnavailable();
  const key = explanationKey(change, deps.explainer.model);
  const cached = await deps.cache.get(key);
  if (cached !== undefined) return cached;
  await deps.limits.consume("ai", actor.kind === "user" ? `user:${actor.userId}` : `key:${actor.keyId}`);
  let result: AiResult;
  try {
    result = await deps.explainer.explain(aiExplainerInput(change));
  } catch (error) {
    if (!(error instanceof ExplainerError)) throw error;
    deps.onFailure?.(error);
    throw readerError(error);
  }
  await deps.cache.set(key, result);
  return result;
}
