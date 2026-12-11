# @drift/explainer — the optional AI explainer

A plain-language reading of one classified change, for `drift explain <id> --ai` ([ADR-0010](../adr/0010-optional-ai-explainer.md)) and the "Explain with AI" button on the web app's change page ([ADR-0012](../adr/0012-ai-explainer-in-web-app.md)). It never decides severity.

## What it exports

- `aiExplainerInput(change)`: the only data sent to the model. The change's metadata, the engine's label as a fact, the evidence counts and the failing samples' validation errors. No sample bodies.
- `AiExplanation`: the zod schema of the answer (summary, who is affected, what to do, evidence note). No severity field.
- `AI_SYSTEM_PROMPT`, `AI_MODEL` (`claude-opus-5-5`), `GEMINI_MODEL` (`gemini-3.5-flash`).
- `createAnthropicExplainer({ apiKey? })`: one Messages API request with structured output and server-side refusal fallbacks. Without `apiKey` the SDK reads the environment (the CLI); the web app passes its validated `ANTHROPIC_API_KEY`. The SDK is imported on first use.
- `createGeminiExplainer({ apiKey })`: the free alternative ([ADR-0012](../adr/0012-ai-explainer-in-web-app.md)). One `generateContent` request to Google's Gemini API with `responseJsonSchema` (`aiExplanationJsonSchema()`, the zod schema without `$schema`); the answer is parsed and checked against `AiExplanation`, so a reply in the wrong shape is `malformed`. A blocked prompt or a safety stop is `declined`. An invalid key (a 400 from Gemini) is `bad-credentials`. The SDK is imported on first use.
- `chooseExplainer({ anthropicApiKey?, geminiApiKey? })`: the web app's choice of provider. Anthropic when its key is set, otherwise Gemini, otherwise none (the button is off). Returns the provider's name (for the privacy note), model (for the cache key) and explain function.
- `ExplainerError`: failures as a `reason` (`no-credentials`, `bad-credentials`, `rate-limited`, `unreachable`, `api-error`, `sdk-error`, `declined`, `malformed`). Callers word their own messages; the SDK's error text, which can echo the key, is never used.

## Boundaries

Lint stops it importing the engine, storage or app code, and stops core, rules and report-schema from importing it or either provider's SDK. The CLI uses the Anthropic explainer only.

## Tests

`pnpm --filter @drift/explainer test`: each SDK's client is replaced, so no network or key is needed; the SDKs' own error classes check the failure mapping (`explainer.test.ts` for Anthropic, `gemini.test.ts` for Gemini and `chooseExplainer`).

## Questions an examiner might ask

- _Why a separate package?_ The CLI and the web app need the same input, prompt and schema. Sharing them means both send exactly the same data, and the web app does not have to load the CLI.
- _Why does Gemini's answer get parsed again?_ Its JSON schema support is a subset and not a guarantee, so the answer is checked with the same zod schema as Anthropic's before anything is shown.
- _What if the model's answer is not in the schema?_ `malformed`; nothing is shown as an explanation.
