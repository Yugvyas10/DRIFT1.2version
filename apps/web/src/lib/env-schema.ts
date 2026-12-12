import { z } from "zod";
import { isLocalAppUrl } from "./e2e-faults";

/**
 * Environment the web app needs. Validated when Next.js loads `next.config.ts`, so `next dev`,
 * `next build` and `next start` all refuse to run with an invalid environment (docs/SECURITY.md).
 * Variables are added here in the milestone that first uses them.
 */
const WebEnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    APP_URL: z.url({
      protocol: /^https?$/,
      error: "APP_URL must be an http(s) URL, for example http://localhost:3000",
    }),
    DATABASE_URL: z.url({
      protocol: /^postgres(ql)?$/,
      error: "DATABASE_URL must be a postgresql:// URL",
    }),
    /** Signs session tokens. Generate with `openssl rand -base64 32`. */
    AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters (openssl rand -base64 32)"),
    /** GitHub OAuth: both or neither. Without them only email and password sign-in is offered. */
    GITHUB_ID: z.string().min(1).optional(),
    GITHUB_SECRET: z.string().min(1).optional(),
    /** Redis: the run queue, live run events and rate limits. */
    REDIS_URL: z.url({ protocol: /^rediss?$/, error: "REDIS_URL must be a redis:// or rediss:// URL" }),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
    /** Where traces go (OTLP over HTTP, e.g. Jaeger at http://localhost:4318). Unset: tracing is off. */
    OTEL_EXPORTER_OTLP_ENDPOINT: z
      .url({ protocol: /^https?$/, error: "OTEL_EXPORTER_OTLP_ENDPOINT must be an http(s) URL" })
      .optional(),
    S3_ENDPOINT: z.url({ protocol: /^https?$/, error: "S3_ENDPOINT must be an http(s) URL" }),
    S3_REGION: z.string().min(1).default("us-east-1"),
    S3_BUCKET: z.string().min(1),
    S3_ACCESS_KEY_ID: z.string().min(1),
    S3_SECRET_ACCESS_KEY: z.string().min(1),
    /**
     * Anthropic API key for the optional "Explain with AI" button on change pages (ADR-0012). Unset: the button is
     * not shown and nothing is ever sent to Anthropic.
     */
    ANTHROPIC_API_KEY: z.string().min(1).optional(),
    /**
     * Google Gemini API key (AI Studio), the free alternative for the same button (ADR-0012). Used only when
     * ANTHROPIC_API_KEY is unset. On Google's free tier, what is sent may be used to improve Google's products.
     */
    GEMINI_API_KEY: z.string().min(1).optional(),
    /** TEST-ONLY: lets the Playwright suite make a page fail (`e2e-faults.ts`). Refused unless APP_URL is local. */
    DRIFT_E2E_FAULTS: z
      .enum(["0", "1"], { error: "DRIFT_E2E_FAULTS must be 0 or 1" })
      .default("0")
      .transform((value) => value === "1"),
  })
  .refine((env) => (env.GITHUB_ID === undefined) === (env.GITHUB_SECRET === undefined), {
    message: "GITHUB_ID and GITHUB_SECRET must be set together",
    path: ["GITHUB_ID"],
  })
  .refine((env) => !env.DRIFT_E2E_FAULTS || isLocalAppUrl(env.APP_URL), {
    message: "DRIFT_E2E_FAULTS is for end-to-end tests only and needs a localhost APP_URL",
    path: ["DRIFT_E2E_FAULTS"],
  });

export type WebEnv = z.infer<typeof WebEnvSchema>;

/** Raised when the environment is invalid. The message lists every problem, one per line, and no values. */
export class EnvValidationError extends Error {
  constructor(details: string) {
    super(`Invalid web environment:\n${details}`);
    this.name = "EnvValidationError";
  }
}

export function parseWebEnv(source: Readonly<Record<string, string | undefined>>): WebEnv {
  // An empty value in a .env file means "not set".
  const present = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = WebEnvSchema.safeParse(present);
  if (!result.success) {
    throw new EnvValidationError(z.prettifyError(result.error));
  }
  return result.data;
}
