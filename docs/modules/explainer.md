# @drift/explainer — the optional AI explainer

A plain-language reading of one classified change, for `drift explain <id> --ai` ([ADR-0010](../adr/0010-optional-ai-explainer.md)) and the "Explain with AI" button on the web app's change page ([ADR-0012](../adr/0012-ai-explainer-in-web-app.md)). It never decides severity.

## What it exports

- `aiExplainerInput(change)`: the only data sent to the model. The change's metadata, the engine's label as a fact, the evidence counts and the failing samples' validation errors. No sample bodies.
- `AiExplanation`: the zod schema of the answer (summary, who is affected, what to do, evidence note). No severity field.
- `AI_SYSTEM_PROMPT`, `AI_MODEL` (`claude-opus-5-5`).
- `createAnthropicExplainer({ apiKey? })`: one Messages API request with structured output and server-side refusal fallbacks. Without `apiKey` the SDK reads the environment (the CLI); the web app passes its validated `ANTHROPIC_API_KEY`. The SDK is imported on first use.
- `ExplainerError`: failures as a `reason` (`no-credentials`, `bad-credentials`, `rate-limited`, `unreachable`, `api-error`, `sdk-error`, `declined`, `malformed`). Callers word their own messages; the SDK's error text, which can echo the key, is never used.

## Boundaries

Lint allows it `@drift/report-schema` and the Anthropic SDK only, and stops core, rules and report-schema from importing it.

## Tests

`pnpm --filter @drift/explainer test`: the SDK's request method is replaced, so no network or key is needed; the SDK's own error classes check the failure mapping.

## Questions an examiner might ask

- _Why a separate package?_ The CLI and the web app need the same input, prompt and schema. Sharing them means both send exactly the same data, and the web app does not have to load the CLI.
- _What if the model's answer is not in the schema?_ `malformed`; nothing is shown as an explanation.
