# ADR-0010: An optional AI explainer that never decides severity

Status: Accepted (2026-12-11); the "not the web app" part is replaced by [ADR-0012](0012-ai-explainer-in-web-app.md) once that is accepted
Date: 2026-12-11
Owner: P4 (classify/report presentation)

## Context

PLAN §9 lists, as a stretch goal, "an optional LLM explainer (grounded only in stored evidence, off by default, never decides severity)". DRIFT's report already says everything the engine knows about a change (`drift explain <id>`), but in the engine's terms: rule ids, JSON pointers, evidence counts. Reviewers of a pull request often want one paragraph: what breaks, for whom, and what to do. P4 asked on 2026-12-11 to start this ahead of M8 for the end-semester review; PLAN §9 records that.

The legacy app had an ungrounded chat endpoint with a hardcoded key (INVENTORY §5). This must not repeat that.

## Decision

- **Where:** one opt-in flag, `drift explain <id> --ai`. Nothing else calls a model: not `compare`, not the report, not the gate, not the web app, not the Action. The report and every stage output stay byte-for-byte what they were, so content addressing (ADR-0006) is untouched.
- **Grounded only in stored evidence:** the model receives a small object built from the classified change (`aiExplainerInput` in `packages/cli/src/ai-explainer.ts`): message, kind, direction, operation, location, rule id, rationale, before/after, the evidence counts and, for each failing sample, its validation errors (pointer, keyword, message). **Payload bodies are never sent**, so no value from traffic leaves the machine; redaction (on by default) has already replaced secrets in what remains. The system prompt tells the model to use only these facts and to say so when the evidence does not prove a break.
- **Never decides severity:** the engine's label is printed first and passed to the model as a fact. The model's answer has no severity field (structured output, validated with zod), and it is printed under a heading that names the model and says it is not part of the verdict. The exit code of `drift explain` does not depend on it.
- **Provider:** Anthropic's Messages API through the official TypeScript SDK (`@anthropic-ai/sdk`, pinned), model `claude-opus-5-5`, structured output via `client.beta.messages.parse` with `betaZodOutputFormat`, and server-side refusal fallbacks (`fallbacks: "default"`). Credentials come from the environment (`ANTHROPIC_API_KEY` or an `ant auth login` profile); DRIFT never stores or logs them. The SDK is loaded with a dynamic `import()` only when `--ai` is given.
- **Failure is not fatal to the facts:** if credentials are missing, the request fails or the model refuses, `drift explain` still prints the engine's explanation, then a one-line reason, and exits 2.

## Alternatives considered

- **Explanations in every report.** Makes reports depend on a paid external service, breaks determinism and caching, and sends data on every CI run. Rejected.
- **A web chat about a run.** Larger attack surface (auth, rate limits, prompt injection from contract text), and the legacy version of exactly this was unsafe. Not now.
- **A local model.** No network or data-sharing concerns, but a large download and much weaker explanations on a student laptop. Can be added behind the same function signature later.
- **Raw `fetch`.** The SDK gives typed errors, retries and validated structured output; the project rule is to use a documented SDK rather than guess wire shapes.

## Consequences

- One new dependency in `@drift/cli` (not in core, the worker or the web app). The GitHub Action bundles `@drift/cli`: its committed bundle gains the explainer's prompt and output schema and grows from 2.80 MB to 2.87 MB (zod code that esbuild used to drop), but does not include the SDK, which esbuild drops because the Action never calls the explainer (checked: no `anthropic` in `dist/index.js`).
- Using `--ai` costs money per call and sends the fields above to Anthropic. The flag's help text and `docs/modules/cli.md` say so.
- Tests inject a fake explainer, so CI needs no key and makes no network calls. A live check is manual.

## Questions an examiner might ask

- _Can the AI make a change BREAKING?_ No. It never sees a field it could set; the label comes from the engine (ADR-0002) and is printed before the AI text. The gate and exit code ignore the AI.
- _Does traffic data go to a third party?_ Not payloads. Only the change's metadata and the validation errors of failing samples (pointers and messages, no values) are sent, and only when someone runs `--ai`.
- _What if the model is wrong?_ The engine's facts are printed above it, the AI text is labelled as generated, and it is told to say when evidence is missing. It is an aid to reading, not evidence.
