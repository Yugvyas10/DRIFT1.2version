# ADR-0012: The AI explainer on the web app's change page

Status: Proposed (2026-12-11), for review by P4
Date: 2026-12-11
Owner: P4 (classify/report presentation), with P1 (web UI) and P2 (auth) as reviewers

## Context

ADR-0010 added an optional AI explainer behind `drift explain <id> --ai` and ruled out the web app ("Nothing else calls a model: not ... the web app"). Reviewers mostly read results on the hosted site, not in a terminal, so the explainer is most useful on the per-change page. ADR-0011 (model-proposed Corpus samples) cannot change any label on the current bench, because the remaining RISKY results are form-encoded bodies that Verify does not check, so the explainer is the quicker way to put the model in front of users.

## Decision

This ADR replaces ADR-0010's "not the web app" line. Everything else in ADR-0010 stands.

- **Where:** one button, "Explain with AI", on the change page (`/dashboard/<org>/<project>/runs/<run>/changes/<change>`). Nothing is sent until a reader presses it. The report, the label, the gate, the worker, the API and the Action are unchanged and never call the model.
- **Off unless configured:** the button exists only when the web app has `ANTHROPIC_API_KEY` or `GEMINI_API_KEY` (optional in `env-schema.ts`, secrets in `main.bicep`). Without either the page is exactly as before and nothing reaches a model provider.
- **Provider:** Anthropic (`claude-opus-5-5`, ADR-0010) when `ANTHROPIC_API_KEY` is set; otherwise Google's Gemini API (`gemini-3.5-flash`, through the official `@google/genai` SDK) when `GEMINI_API_KEY` is set. Gemini was added because its free tier lets the hosted demo run the button at no cost. Both get the same input and system prompt; Gemini's answer is requested with a JSON response schema and checked against the same zod schema before it is shown. The note under the button names the provider the facts go to.
- **One explainer, shared:** the explainer moved from `packages/cli` to a new leaf package, `@drift/explainer` (input builder, prompt, output schema, Anthropic client). The CLI and the web app both call it; each words its own failure messages. Lint stops it importing the engine, storage or app code, and stops core and the contract packages importing it.
- **Same data as the CLI:** the model gets `aiExplainerInput(change)`: metadata, rule, evidence counts and failing samples' validation errors. Never a sample body. The answer has no severity field and is shown under a note that names the model and says it is not part of the verdict.
- **Auth:** a server action (`apps/web/src/app/ai-actions.ts`) that, like every other action, reads the session, authorises `runs:read` in the organisation, checks the run belongs to the project in the URL, and reads the change from the stored report, never from the form. Viewers may use it, because they may already read everything it sends.
- **Cost control:** answers are cached in Redis for 30 days, keyed by a hash of the model and exactly what is sent (so switching provider never serves the other provider's answers), so a change explained twice by anyone costs one request. Requests that miss the cache count against a new `ai` rate limit (30 an hour per user). If Redis is down the cache is skipped and the page still works.
- **Failures:** a reader sees a short message (busy, declined, unavailable, try later). Credential problems read as "not available right now" and are logged for the operator with the reason only; the key and the SDK's error text are never logged or shown.

## Alternatives considered

- **Keep it CLI-only (ADR-0010).** Safe, but almost no reviewer would see it.
- **Explain every change when a run finishes, in the worker.** Pays for explanations nobody reads, slows runs and makes run cost depend on an external service. Rejected.
- **A REST endpoint (`/api/v1/.../explain`).** Would let CI scripts spend the site's key with an API key. Not needed for the page; can be added later behind the same service.
- **Import `@drift/cli` from the web app.** Pulls the whole CLI (commander, git and file access) into the server bundle for three functions. A small shared package is cleaner.

## Consequences

- One new workspace package; `@anthropic-ai/sdk` moves from `@drift/cli` to `@drift/explainer`. The Action's bundle is unchanged apart from one line and still contains no SDK code (checked: no `anthropic` in `dist/index.js`).
- With `ANTHROPIC_API_KEY` set, each uncached press is a paid request and sends the fields above to Anthropic. The page says so next to the button.
- With only `GEMINI_API_KEY` set, requests are free within Google's free-tier limits (shown per key in AI Studio, not published as fixed numbers), but Google's pricing page says free-tier content is used to improve Google's products. That is acceptable for the demo and the example contracts; a site explaining private contracts should use a paid key on either provider. `@google/genai` is a new dependency of `@drift/explainer` only, loaded on first use.
- Unit tests cover the service (off without a key, cache hit and miss, rate limit, every failure, no payload in what is sent) and the cache. The page and action are covered by `next build`; a live call is checked by hand, like the CLI's.

## Questions an examiner might ask

- _Can the button change a verdict?_ No. The label is read from the stored report and shown above; the model's answer has no field for one, and nothing stores the answer anywhere but the explanation cache.
- _Who can spend the site's API key?_ Signed-in members of the organisation that owns the run, at most 30 uncached explanations an hour each. API keys cannot reach it.
- _Why Gemini as well as Anthropic?_ So the hosted demo can run the button for free. The provider is an operator setting, not code: the same input, prompt and answer schema go to either, and the cache key includes the model.
- _Does traffic data leave the system?_ Only when someone presses the button, and then only the change's metadata and the validation errors of failing samples, never their bodies; redaction has already run on what remains.
