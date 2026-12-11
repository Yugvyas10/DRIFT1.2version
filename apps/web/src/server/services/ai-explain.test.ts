import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  AI_MODEL,
  aiExplainerInput,
  ExplainerError,
  GEMINI_MODEL,
  type AiResult,
  type Explainer,
  type ExplainerProvider,
} from "@drift/explainer";
import { Report, type ClassifiedChange } from "@drift/report-schema";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Actor } from "../auth/actor";
import { HttpError, tooManyRequests } from "../http";
import type { RateLimits } from "../rate-limit";
import {
  AI_CACHE_SECONDS,
  explainChange,
  explanationKey,
  redisExplanationCache,
  type CacheStore,
  type ExplanationCache,
} from "./ai-explain";

const repo = fileURLToPath(new URL("../../../../../", import.meta.url));
const report = Report.parse(JSON.parse(readFileSync(`${repo}examples/petstore/expected.json`, "utf8")));
const change = report.changes.find((each) => each.evidence.examples.length > 0) as ClassifiedChange;
const other = report.changes.find((each) => each.id !== change.id) as ClassifiedChange;

const user: Actor = { kind: "user", userId: "u1", orgId: "o1", role: "VIEWER" };
const answer: AiResult = {
  model: AI_MODEL,
  explanation: { summary: "s", whoIsAffected: "w", whatToDo: ["d"], evidenceNote: "e" },
};

/** A provider around a stand-in explain function. */
const provider = (explain: Explainer): ExplainerProvider => ({ name: "Anthropic", model: AI_MODEL, explain });

function memoryCache(): ExplanationCache & { entries: Map<string, AiResult> } {
  const entries = new Map<string, AiResult>();
  return {
    entries,
    get: (key) => Promise.resolve(entries.get(key)),
    set: (key, value) => {
      entries.set(key, value);
      return Promise.resolve();
    },
  };
}

const consume = vi.fn<RateLimits["consume"]>(() => Promise.resolve());
const allow: RateLimits = { consume };

async function httpFailure(promise: Promise<unknown>): Promise<HttpError> {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  if (!(error instanceof HttpError)) throw new Error(`expected an HttpError, got ${String(error)}`);
  return error;
}

describe("explainChange", () => {
  beforeEach(() => {
    consume.mockClear();
  });

  it("is off, and sends nothing, when the site has no API key", async () => {
    const error = await httpFailure(
      explainChange({ explainer: undefined, limits: allow, cache: memoryCache() }, user, change)
    );
    expect(error.status).toBe(503);
    expect(consume).not.toHaveBeenCalled();
  });

  it("asks the explainer with the change's facts only, then caches the answer", async () => {
    const explainer = vi.fn<Explainer>().mockResolvedValue(answer);
    const cache = memoryCache();
    expect(await explainChange({ explainer: provider(explainer), limits: allow, cache }, user, change)).toEqual(answer);
    expect(explainer).toHaveBeenCalledWith(aiExplainerInput(change));
    expect(JSON.stringify(explainer.mock.calls)).not.toContain("payload");
    expect(consume).toHaveBeenCalledWith("ai", "user:u1");
    expect(cache.entries.get(explanationKey(change, AI_MODEL))).toEqual(answer);
  });

  it("answers from the cache without a request or a rate-limit point", async () => {
    const explainer = vi.fn<Explainer>();
    const cache = memoryCache();
    cache.entries.set(explanationKey(change, AI_MODEL), answer);
    expect(await explainChange({ explainer: provider(explainer), limits: allow, cache }, user, change)).toEqual(answer);
    expect(explainer).not.toHaveBeenCalled();
    expect(consume).not.toHaveBeenCalled();
  });

  it("limits API keys by key", async () => {
    const key: Actor = { kind: "key", keyId: "k1", orgId: "o1", projectId: null, permissions: ["runs:read"] };
    await explainChange(
      { explainer: provider(() => Promise.resolve(answer)), limits: allow, cache: memoryCache() },
      key,
      change
    );
    expect(consume).toHaveBeenCalledWith("ai", "key:k1");
  });

  it("stops at the rate limit before asking the model", async () => {
    const explainer = vi.fn<Explainer>();
    const limited: RateLimits = { consume: () => Promise.reject(tooManyRequests(60)) };
    const error = await httpFailure(
      explainChange({ explainer: provider(explainer), limits: limited, cache: memoryCache() }, user, change)
    );
    expect(error.status).toBe(429);
    expect(explainer).not.toHaveBeenCalled();
  });

  it.each([
    ["no-credentials", 503, /not available right now/],
    ["bad-credentials", 503, /not available right now/],
    ["rate-limited", 503, /busy/],
    ["declined", 502, /declined/],
    ["unreachable", 502, /Try again later/],
    ["api-error", 502, /Try again later/],
    ["sdk-error", 502, /Try again later/],
    ["malformed", 502, /Try again later/],
  ] as const)(
    "turns %s into a %i with a message for the reader, and caches nothing",
    async (reason, status, message) => {
      const failure = new ExplainerError(reason);
      const onFailure = vi.fn();
      const cache = memoryCache();
      const error = await httpFailure(
        explainChange(
          { explainer: provider(() => Promise.reject(failure)), limits: allow, cache, onFailure },
          user,
          change
        )
      );
      expect(error.status).toBe(status);
      expect(error.detail).toMatch(message);
      expect(onFailure).toHaveBeenCalledWith(failure);
      expect(cache.entries.size).toBe(0);
    }
  );

  it("lets errors that are not the explainer's through", async () => {
    const broken: Explainer = () => Promise.reject(new TypeError("bug"));
    await expect(
      explainChange({ explainer: provider(broken), limits: allow, cache: memoryCache() }, user, change)
    ).rejects.toThrow("bug");
  });
});

describe("explanationKey", () => {
  it("is stable for the same change and differs between changes", () => {
    expect(explanationKey(change, AI_MODEL)).toBe(explanationKey(structuredClone(change), AI_MODEL));
    expect(explanationKey(change, AI_MODEL)).not.toBe(explanationKey(other, AI_MODEL));
    expect(explanationKey(change, AI_MODEL)).toMatch(/^drift:ai:v1:[0-9a-f]{64}$/);
  });

  it("differs between models, so switching provider never serves the other provider's answer", () => {
    expect(explanationKey(change, AI_MODEL)).not.toBe(explanationKey(change, GEMINI_MODEL));
  });

  it("ignores what is never sent, such as sample bodies", () => {
    const [first] = change.evidence.examples;
    if (!first) throw new Error("the change has no failing sample");
    const otherBody = {
      ...change,
      evidence: { ...change.evidence, examples: [{ ...first, payload: { body: { different: true } } }] },
    } as ClassifiedChange;
    expect(explanationKey(otherBody, AI_MODEL)).toBe(explanationKey(change, AI_MODEL));
  });
});

describe("redisExplanationCache", () => {
  function store(initial: Record<string, string> = {}) {
    const values = new Map(Object.entries(initial));
    const set = vi.fn((key: string, value: string) => {
      values.set(key, value);
      return Promise.resolve("OK");
    });
    const fake: CacheStore = { get: (key) => Promise.resolve(values.get(key) ?? null), set };
    return { fake, set, values };
  }

  it("stores answers as JSON with an expiry, and reads them back", async () => {
    const { fake, set } = store();
    const cache = redisExplanationCache(fake);
    await cache.set("k", answer);
    expect(set).toHaveBeenCalledWith("k", JSON.stringify(answer), "EX", AI_CACHE_SECONDS);
    expect(await cache.get("k")).toEqual(answer);
    expect(await cache.get("missing")).toBeUndefined();
  });

  it("treats an entry that is not a valid answer as a miss", async () => {
    const cache = redisExplanationCache(
      store({ bad: JSON.stringify({ model: "m", explanation: { severity: "SAFE" } }) }).fake
    );
    expect(await cache.get("bad")).toBeUndefined();
  });

  it("skips the cache when Redis fails, and reports it", async () => {
    const onError = vi.fn();
    const down: CacheStore = {
      get: () => Promise.reject(new Error("down")),
      set: () => Promise.reject(new Error("down")),
    };
    const cache = redisExplanationCache(down, onError);
    expect(await cache.get("k")).toBeUndefined();
    await cache.set("k", answer);
    expect(onError).toHaveBeenCalledTimes(2);
  });

  it("works with the default error handler", async () => {
    const down: CacheStore = {
      get: () => Promise.reject(new Error("down")),
      set: () => Promise.reject(new Error("down")),
    };
    const cache = redisExplanationCache(down);
    expect(await cache.get("k")).toBeUndefined();
    await expect(cache.set("k", answer)).resolves.toBeUndefined();
  });
});
