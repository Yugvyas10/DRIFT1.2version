# PLAN — DRIFT rebuild

**Status: APPROVED 2026-09-26** (roles assigned; all other recommendations in §10 accepted as written). This file wins over `MASTER_PROMPT.md` wherever they differ. Decisions are recorded in §10.

**Current milestone: M6 — Worker/queue, SSE live runs, stage re-runs, observability: complete, awaiting review (2026-10-03). M0–M5: approved (M5 on 2026-10-02).**

Related: [`INVENTORY.md`](INVENTORY.md) (current state) · [`adr/`](adr/) (decisions) · [`MASTER_PROMPT.md`](MASTER_PROMPT.md) (full specification).

---

## 1. What we are building

**One sentence.** DRIFT runs inside a CI pipeline, compares the old and new OpenAPI contract of a REST API, proves with evidence whether the change would break real consumers, and blocks the merge if it would.

**Labels.** Every change gets exactly one label:

- **BREAKING**: at least one concrete sample, valid under the old contract, fails under the new one. The label carries the failing, redacted payload.
- **RISKY**: structurally dangerous, but no failing sample was found. Missing evidence never produces SAFE.
- **SAFE**: structurally safe under the direction rules.

Every label carries a rule id, rationale, confidence and evidence counts (ADR-0002).

**Non-goals.** Generic CI log analysis, billing, Kubernetes/Helm, services beyond `web` + `worker`, GraphQL/gRPC/SOAP/AsyncAPI (ingestion is designed as an adapter so they could be added), and ML in the core path.

## 2. Deck objectives → what we build

| Deck objective (slide 8)        | Realised as                                                                                                                                             | Milestone                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1. Interactive canvas, 6 stages | Live canvas of a real run: Ingest → Diff → Corpus → Verify → Classify → Report & Gate                                                                   | M7 (data from M5/M6)       |
| 2. Context-aware inspector      | Per-stage inputs, outputs, logs, timings, artifacts and evidence, all read from the stored run                                                          | M7                         |
| 3. Replay engine                | Content-addressed stage outputs (ADR-0006) → re-run any stage with a new corpus, rules or policy while reusing the upstream outputs                     | M2 (engine), M6 (platform) |
| 4. Smart classification         | BREAKING/RISKY/SAFE with rule id, confidence and evidence, plus a run-failure cause category (`INVALID_SPEC`, `CONFIG`, `INFRA`, `INTERNAL`, `TIMEOUT`) | M2, M6                     |
| 5. Real-time state              | SSE backed by Redis pub/sub, with `Last-Event-ID` resume (ADR-0004; deviates from the deck's WebSockets)                                                | M6                         |
| 6. Secure multi-tenancy         | Org-scoped queries, OWNER/ADMIN/MEMBER/VIEWER enforced server-side, scoped API keys, audit log                                                          | M5                         |

## 3. Architecture

### 3.1 Repository layout (pnpm workspaces + Turborepo, TypeScript `strict`, Node LTS)

```
drift/
├─ packages/
│  ├─ core/            engine: ingest, diff, corpus, verify, classify, report (no network, no DB; I/O via injected adapters)
│  ├─ report-schema/   drift-report/v1: zod types + generated JSON Schema (the contract between everything)
│  ├─ rules/           default rules as versioned data + loader + validation
│  ├─ cli/             `drift` binary
│  ├─ github-action/   Action wrapping the CLI (bundled single file)
│  ├─ db/              Prisma schema, migrations, client, seed
│  └─ bench/           fixtures fetcher, mutation benchmark, perf benchmark, EVALUATION.md generator
├─ apps/
│  ├─ web/             Next.js App Router: dashboard + REST API (BFF) + OpenAPI spec of DRIFT's own API
│  └─ worker/          BullMQ consumer running core in a worker_threads pool
├─ infra/              docker-compose (Postgres, Redis, S3-compatible store, Jaeger), Dockerfiles
├─ examples/           small bundled specs + traffic used by docs, golden tests and DEMO seed
└─ docs/               PLAN, INVENTORY, ARCHITECTURE, SECURITY, EVALUATION (generated), adr/, modules/
```

Shared config lives at the root (`tsconfig.base.json`, `eslint.config.mjs`, `vitest.config.ts` in projects mode), not in extra packages.

### 3.2 Dependency rules (enforced by ESLint `no-restricted-imports` + a CI check)

- `core` → `report-schema`, `rules` only. No `fs`, `http`, `pg`, `redis` or `@aws-sdk` imports. File, git and storage access happen through adapter interfaces that the caller passes in.
- `cli`, `github-action`, `worker` and `web` → `core`. **None of them re-implement engine logic** (CLAUDE.md hard rule).
- `web` never imports `core` into client bundles. Runs execute in the worker or the CLI.

### 3.3 Data flow

- **CLI/Action mode (M3–M4).** The CI job runs `drift compare` → report in 6 formats → exit code gates the job. `--upload` also sends the report and artifacts to the platform (M5).
- **Platform mode (M5–M6).** `POST /api/v1/runs` (API key, idempotent) → metadata to Postgres, artifacts to S3-compatible storage under org-scoped, content-addressed keys → dashboard. Server-side runs and stage re-runs are queued to the worker, and progress streams over SSE.
- **App mode (M8).** GitHub App webhook → verify HMAC → idempotency key (repo + PR + head SHA + spec hashes) → queue → worker fetches both spec versions → engine → Check Run with annotations.

## 4. Engine design (`packages/core`)

The six stages are pure functions, `(typed inputs, adapters) → typed output`. Each output carries `cacheKey = sha256(JCS({stage, engineVersion, rulesVersion?, inputHashes…}))` (ADR-0006). Details are fixed during implementation and recorded in `docs/modules/core.md`. The decisions below are the plan.

### 4.1 Stage 1 — Ingest (owner P3)

- Parse YAML/JSON with `yaml` (source positions via `LineCounter`), with limits on file size, alias count and nesting depth (billion-laughs protection). Detect OAS `3.0.x` / `3.1.x`, and reject Swagger 2.0 with a clear message (it could be an adapter later).
- Validate against the official OAS JSON Schemas (3.0: draft-04; 3.1: draft 2020-12) with ajv. Every error is reported as `file:line:col` plus a JSON pointer.
- `$ref` resolution (ADR-0003): internal refs always; local files only inside `--ref-root` (default: the spec's directory; `..` and symlink escapes rejected); remote HTTP refused unless `--allow-remote-refs` is given. Cycles are kept as refs, never fully dereferenced.
- Normalise into the IR:
  - operation key = `METHOD /path/{}` with param names erased (`/users/{id}` ≡ `/users/{userId}`), while the names are kept for rename detection;
  - params by (location, name);
  - request body and responses per status code **and** media type;
  - schemas: 3.0 `nullable` → type arrays, boolean `exclusiveMinimum/Maximum` → numeric form, safe `allOf` merge (only when there are no conflicting keywords, otherwise left as `allOf`), `oneOf`/`anyOf`/`discriminator` preserved.
- Every IR schema node carries `$source`, its location in the spec; line/column positions are recomputed lazily from the source text when a diagnostic or report needs them (ADR-0003).
- Content hash of the normalised spec (JCS canonical JSON + SHA-256). This hash keys every downstream cache.

### 4.2 Stage 2 — Diff (owner P4)

- Output: `Change { id = sha256(kind + location), kind, direction: request|response|n/a, location (JSON pointer in head, or base if removed), operationKey, before, after, candidateSeverity }`.
- **As built (M1):** the change id is the first 16 hex digits of SHA-256 over `{kind, direction, operation, location, subject}`; `location` is a URI reference relative to the root spec (`#/pointer` or `file.yaml#/pointer`) and `side` says which contract it points into. The catalogue has 46 kinds: `CHANGE_KINDS` in `@drift/report-schema` is authoritative, and `STRUCTURAL_DEFAULTS` in `@drift/rules` holds the direction table as data. Beyond the rows below it adds `schema.type.changed` (neither narrowed nor widened), `response.error_status.added` (4xx/5xx: safe), `schema.variant.added/removed` (oneOf/anyOf branches), `schema.composition.changed`, `schema.discriminator.changed` and `schema.additional_properties.relaxed`. Every kind has a golden example in `examples/diff/`.
- Recursive schema diff with a visited set of `(baseRef, headRef)` pairs, so recursive schemas terminate.
- Impact index: `operationKey → Change[]`. Corpus and Verify only touch operations in this index.
- Change catalogue and default direction semantics. This table becomes the M2 default ruleset. "Dangerous" means RISKY by default, and BREAKING only with failing evidence.

| Change kind                                                            | Request (server accepts)                                | Response (server returns) |
| ---------------------------------------------------------------------- | ------------------------------------------------------- | ------------------------- |
| `path.added`, `operation.added`                                        | safe (additive)                                         | —                         |
| `path.removed`, `operation.removed` (method removed)                   | dangerous                                               | —                         |
| `path.param.renamed` (same position)                                   | safe (names are not on the wire)                        | —                         |
| `param.added` required / optional                                      | dangerous / safe                                        | —                         |
| `param.removed`, `param.location_changed`                              | dangerous                                               | —                         |
| `param.made_required` / `param.made_optional`                          | dangerous / safe                                        | —                         |
| `request.body.made_required`, `request.body.removed`                   | dangerous                                               | —                         |
| `schema.property.added` (required)                                     | dangerous                                               | safe*                     |
| `schema.property.added` (optional)                                     | safe                                                    | safe*                     |
| `schema.property.removed`                                              | dangerous                                               | dangerous                 |
| `schema.property.made_required` / `made_optional`                      | dangerous / safe                                        | safe / dangerous          |
| `schema.type.narrowed` / `schema.type.widened`                         | dangerous / safe                                        | safe / dangerous          |
| `schema.format.changed`                                                | dangerous                                               | dangerous                 |
| `schema.enum.value_removed` / `value_added`                            | dangerous / safe                                        | safe / dangerous          |
| `schema.bound.tightened` / `relaxed` (min/max, length, items, pattern) | dangerous / safe                                        | safe / dangerous          |
| `schema.additional_properties.tightened`                               | dangerous                                               | safe*                     |
| `schema.default.changed`                                               | dangerous (behavioural, cannot be proven → stays RISKY) | safe                      |
| `response.status.added` (2xx / 4xx-5xx)                                | —                                                       | dangerous / safe          |
| `response.status.removed`                                              | —                                                       | dangerous                 |
| `media_type.added` / `removed`                                         | safe / dangerous                                        | dangerous / dangerous     |
| `*.deprecated`                                                         | safe (policy may escalate to RISKY)                     | safe                      |
| `security.requirement.added` / `removed`                               | dangerous / safe                                        | —                         |
| `doc.changed` (summary, description, examples)                         | safe, hidden by default                                 | safe                      |

\*Evidence can still prove BREAKING. For example, if the _old_ response schema had `additionalProperties: false`, a new-schema sample with the extra property fails the old schema.

The rule is symmetric: **narrowing what the server accepts breaks clients (request), and widening what the server returns breaks strict clients (response).**

### 4.3 Stage 3 — Corpus (owner P3; redaction module P2; change-directed synthesis P4)

- **Traffic format.** JSONL traffic format `drift-traffic/v1`, documented with a JSON Schema: `method, path, query, headers, requestBody, status, responseHeaders, responseBody, timestamp, clientId?`. HAR import is also supported.
- **Streaming.** Input is streamed line by line with async iteration, so backpressure is natural and memory stays bounded. Malformed lines are counted, and the first N are reported by line number. They are never fatal.
- **Redaction before storage or reporting, on by default.** Covers `Authorization`, `Cookie`, `Set-Cookie`, `Proxy-Authorization`, `X-Api-Key`; a configurable header and body-field denylist; and detectors for email, JWT, bearer tokens, common cloud key formats and Luhn-valid card numbers. **Every redacted JSON pointer is recorded.** Verify treats validation errors _at a redacted pointer_ as "unknown", never as a failure, so redaction can never create a false BREAKING (see risk R6).
- **Stratified sampling.** Deterministic reservoir sampling per operation with a global cap. Coverage is reported honestly, e.g. "checked N of M samples, K% of affected operations".
- **Synthetic samples.** Seeded generation from the **old** contract for affected operations when no traffic is given, or when traffic misses an operation. It covers required fields, enum values and boundary values. It is _change-directed_: for `enum.value_removed` it generates the removed value; for `bound.tightened` it generates values between the old and new bound. Every synthetic sample is tagged `synthetic: true`, and every report format states it prominently. Written in-house (no faker dependency), so it is deterministic and explainable.

### 4.4 Stage 4 — Verify (owner P3)

- **Evidence definition.**
  - Request direction: a sample is evidence only if it is **valid under the old contract and invalid under the new one**. Samples invalid under both are reported separately as pre-existing non-conformance, not as evidence.
  - Response direction: samples generated from the new response schema are validated against the old one. Recorded responses are validated against the new schema (informational).
- **Routing.** Recorded requests are matched to operations by a path-template router that handles the `servers` base path.
- **Validators.** An OAS→JSON Schema conversion (3.0 keywords) feeds ajv. Validators are compiled lazily **once per (specHash, operationKey, direction, status, mediaType)** and cached.
- **Execution.** Validation runs in a `worker_threads` pool (piscina) when the corpus is above a threshold, and inline for small inputs.
- **Output.** Per change: `checked`, `failed`, split into recorded and synthetic, plus the first N failing payloads (redacted) with ajv error paths.

### 4.5 Stage 5 — Classify (owner P4)

- Rules are data in `packages/rules` (ADR-0005). Each rule has: `id`, `kind`, `direction`, `when` (a condition on the change and its evidence), `severity`, `rationale`, `additive` (for semver).
- **Policy.**
  - `--fail-on breaking|risky` (default `breaking`).
  - Per-project overrides, e.g. deprecations → RISKY.
  - **Suppressions** need a `reason`, an `expiresAt` and a match (change id, or rule + location glob). Expired suppressions are ignored and reported. In platform mode, creating or removing a suppression is audited.
- **Confidence** (ADR-0002; final formula fixed and tested in M2). Principles:
  1. Recorded failing evidence → confidence 1.0.
  2. Synthetic-only failing evidence → below 1.0, and falling as more recorded traffic reaches the location without failing.
  3. No failing evidence → confidence grows with the number _n_ of recorded samples that reached the location, using the rule-of-three bound: with 0 failures in _n_ samples, the 95% upper bound on the failing share is 3/_n_.
  4. _n_ = 0 → the label is flagged `unverified`.
     All parameters live in the rules file, not in code.
- **Semver recommendation.** `major` if any BREAKING (or RISKY, unless policy says otherwise), `minor` if any additive change, `patch` otherwise.

### 4.6 Stage 6 — Report & Gate (owner P4; HTML template P1)

- **Formats:**
  - console (colour, respects `NO_COLOR`);
  - **JSON `drift-report/v1`**, validated against its schema before it is written;
  - self-contained **HTML** (everything escaped, no external assets, strict CSP meta);
  - **Markdown** (PR comment / job summary);
  - **SARIF 2.1.0**, located in the head spec via the IR source map;
  - JUnit XML.
- **Exit codes:** `0` pass · `1` gate failed · `2` usage/config/invalid spec · `3` internal error.

## 5. Ownership

| Role | Person            | Area                                         |
| ---- | ----------------- | -------------------------------------------- |
| P1   | Prathamesh Yewale | Frontend & UI                                |
| P2   | Yug Vyas          | Auth & application logic (and security lead) |
| P3   | Tanishq Chavan    | Database & backend                           |
| P4   | Pruthvi Gangapure | Pipeline/CI-CD & testing                     |

| Module                                                            | Owner | Reviewer |
| ----------------------------------------------------------------- | ----- | -------- |
| core: Ingest (stage 1)                                            | P3    | P4       |
| core: Diff (stage 2)                                              | P4    | P3       |
| core: Corpus (stage 3), incl. streaming and HAR                   | P3    | P2       |
| ↳ redaction module                                                | P2    | P3       |
| ↳ change-directed synthesis                                       | P4    | P3       |
| core: Verify (stage 4), incl. worker pool                         | P3    | P4       |
| core: Classify (stage 5) + `packages/rules`                       | P4    | P2       |
| core: Report & Gate (stage 6)                                     | P4    | P1       |
| ↳ HTML report template                                            | P1    | P4       |
| `packages/report-schema`                                          | P4    | P1, P3   |
| `packages/cli`                                                    | P4    | P3       |
| `packages/github-action` + GitHub App (M8)                        | P4    | P2       |
| `packages/db`, ingestion API, object storage                      | P3    | P2       |
| `apps/worker`, queue, SSE, observability                          | P3    | P4       |
| Auth, middleware, RBAC, orgs/invites, API keys, audit log         | P2    | P3       |
| `apps/web` UI, design system, accessibility                       | P1    | P2       |
| CI pipeline, `packages/bench`, EVALUATION.md                      | P4    | P3       |
| `docs/SECURITY.md` threat model, env validation, dependency audit | P2    | all      |
| `infra/` docker-compose, Dockerfiles                              | P3    | P4       |

Each owner writes `docs/modules/<package>.md`: purpose, public API, data flow, decisions, limitations, and "questions an examiner might ask" with answers.

## 6. Milestones

Every milestone ends with: CI green (`pnpm turbo run typecheck lint test build`), coverage thresholds held (core and rules ≥ 90%, overall ≥ 80%), module docs updated, INVENTORY's SIMULATED register updated, and a summary posted (CLAUDE.md "End of every milestone"). Then we stop for review.

Effort is sized relative to M1 (M1 = 1.0) until we have dates (Q2).

### M0 — Foundations (size 0.5)

Owners: P4 (CI, tooling), P3 (docker-compose), P2 (env validation, secrets hygiene, SECURITY.md outline), P1 (`apps/web` shell with ported design tokens).

- Legacy handling per Q3: tag the legacy snapshot and take the legacy app out of product paths. **Before anything is committed, the hardcoded Groq key is removed and rotated (Q4).**
- pnpm workspaces + Turborepo. Node LTS pinned (`.nvmrc`, `engines`, `packageManager`). TS strict base config, ESLint flat config, Prettier, Husky + lint-staged + commitlint, Changesets.
- All packages and apps scaffolded with real (if tiny) code and tests. No stub features.
- Root Vitest in projects mode with v8 coverage and per-glob thresholds.
- `infra/docker-compose.yml`: Postgres, Redis and an S3-compatible store, all with healthchecks (R8).
- Env validation with zod in `web` and `worker` that **fails fast in every environment**.
- CI: install → typecheck → lint → test with coverage → build → `pnpm audit --prod`. It runs on PRs and on the default branch (Q5).
- Doc skeletons: `ARCHITECTURE.md`, `SECURITY.md` (threat model outline), `docs/modules/*.md` headings.
- **Acceptance:**
  - fresh clone → `pnpm install && pnpm turbo run typecheck lint test build` is green locally and in CI;
  - `docker compose -f infra/docker-compose.yml up -d` reports all services healthy;
  - `pnpm --filter @drift/web dev` serves a landing page with the DRIFT visual identity and **no fake numbers or claims**;
  - starting `web` with a missing required env var exits with a readable zod error;
  - CLAUDE.md "Commands" is updated to the real scripts.

- **Status: complete, awaiting review (2026-09-26),** on branch `rebuild/m0-foundations`. Deviations from the text above, all deliberate:
  - `packages/db`, `github-action` and `bench` are README-only directories stating their milestone. There is no real code to scaffold yet. They also have no `package.json`: pnpm 12.6 never writes a lockfile entry for a dependency-free workspace package, yet `--frozen-lockfile` requires one, so an empty package breaks CI installs.
  - Vitest uses per-package configs and thresholds instead of root projects mode. This keeps Turborepo's per-package caching, and per-package ≥ 80% implies overall ≥ 80% (see `docs/modules/tooling.md`).
  - "Fresh clone" needs one extra step: `cp apps/web/.env.example apps/web/.env.local`. That is the fail-fast env validation working as intended; CI sets `APP_URL` itself.
  - The Groq key was removed before any commit, but **rotating it is an owner action still open** (SECURITY.md incident log).

### M1 — Core: Ingest + IR + Diff (size 1.0)

Owners: P3 (Ingest), P4 (Diff, report-schema change types).

- Everything in §4.1–4.2.
- `packages/bench/scripts/fetch-fixtures`: downloads the GitHub `rest-api-description` and Stripe `openapi` specs at **pinned commit SHAs**, after licence verification (Q9). Fixtures are downloaded, not vendored.
- Parser/bundler spike on those fixtures. ADR-0003 moves from Proposed to Accepted, citing bench output.
- Early CLI commands so the milestone is demoable: `drift validate <spec>` and `drift diff --base --head --format json`.
- Tests:
  - unit tests for each normaliser rule and each change kind (fixture pairs in `examples/`);
  - property-based tests (fast-check): `diff(a, a) = ∅`; change ids stable under key reordering; normalisation idempotent; output deterministic;
  - fuzz tests: ingest never throws an uncaught error on random YAML;
  - security tests: remote ref refused, `../` escape refused, alias bomb refused, oversize refused.
- **Acceptance:**
  - `drift validate examples/invalid/*.yaml` prints `file:line:col` errors and exits 2;
  - `drift diff` on every golden pair matches the golden change set;
  - both large fixtures ingest, and self-diff yields zero changes;
  - core coverage ≥ 90%.

- **Status: approved 2026-09-28,** on branch `rebuild/m1-ingest-diff` (stacked on `rebuild/m0-foundations`). The CI fixtures job first timed out on Stripe: the diff went exponential on densely mutually recursive components. That is fixed in `7e90056` (Tarjan strongly connected components; regression test in `diff.test.ts`), and the job re-runs on PR #2.
  - Done: Ingest and Diff as above; `drift validate` and `drift diff`; 18 golden pairs covering all 46 change kinds; golden `drift validate` output for every invalid example (`file:line:col`, exit 2); property tests (self-diff empty, key-order independence of hash and diff, determinism, unique ids, mutation detection); security tests (remote ref, other schemes, `../` and symlink escapes, oversize, too many files, alias bomb, deep nesting); core coverage above the 90% threshold.
  - ADR-0003 is Accepted, with a different outcome than proposed: our own resolver instead of a bundler library (positions across files, no network code path).
  - Real-world fixtures: all three pinned fixtures (GitHub 3.0 and 3.1, Stripe) were ingested successfully during the spike. The acceptance check "self-diff yields zero changes" on them is automated in the new CI job `fixtures` (`fixtures:fetch` + `fixtures:check`) but **has not run yet**, because the branch cannot be pushed (no write access to the remote). It can also be run locally on request (downloads about 26 MB).
  - Deviations: OpenAPI 3.1 `webhooks`, callbacks, response headers, links and `servers` are not in the IR yet (servers arrive with routing in M2); response headers could be added if needed.

### M2 — Core: Corpus + Verify + Classify + rules (size 1.3)

Owners: P3 (Corpus, Verify), P4 (rules, Classify, report-schema v1), P2 (redaction), P4 (synthesis).

- Everything in §4.3–4.5.
- `drift-traffic/v1` JSON Schema and docs, HAR import, and `drift-report/v1` finalised (zod → generated JSON Schema, committed).
- The engine emits the JSON report end to end.
- **Acceptance:**
  - `drift compare --base examples/petstore/v1.yaml --head examples/petstore/v2-breaking.yaml --traffic examples/petstore/traffic.jsonl --format json` reports a BREAKING change with a redacted failing payload;
  - the same command without `--traffic` reports synthetic evidence, flagged as synthetic;
  - property test: a structurally dangerous change with zero failing samples is **never** SAFE;
  - redaction canary test: secrets planted in the test corpus appear in **no** output or artifact;
  - validators compile once per cache key (asserted by a counter);
  - rules coverage ≥ 90%.

- **Status: complete, awaiting review (2026-09-28),** on branch `rebuild/m2-evidence` (stacked on M1).
  - Every acceptance check above passes. The two `drift compare` runs are golden tests (`examples/petstore/expected*.{json,txt}`). The property test, the canary test (8 planted secrets and personal data, two of them inside a malformed line) and the compile counter are in core. Rules coverage is 100%.
  - Also built: HAR import, the policy format (escalations, expiring suppressions), `unattributed` failures, recorded-response non-conformance, content-addressed stage keys in the report, and an additive example that passes with semver `minor`.
  - Deviations:
    - **The validation worker pool (piscina) moves to M3.** Verify runs on the main thread. The M3 performance harness will show whether a pool pays off, so no dependency is added before there is a measurement.
    - **ADR-0005 amended:** rules hold no `when` conditions (the evidence policy is fixed in core), and the default ruleset is JSON.
    - **ADR-0002 amended:** the confidence formula is fixed. Synthetic request samples are generated only for affected operations that traffic did not reach, and response evidence is always synthetic.
    - Only root-level `servers` are used for routing.

### M3 — CLI + all report formats + exit codes + first bench run (size 0.9)

Owners: P4 (CLI, formats, bench), P1 (HTML template).

- Full CLI surface:
  - `compare` (`--traffic`, `--rules`, `--policy`, `--format`, `--out`, `--fail-on`);
  - `validate`, `corpus inspect`, `rules list`, `explain <change-id>`;
  - `--base origin/main:openapi.yaml` (via `git show`, no dependency);
  - `drift.config.{json,yaml}` with a published JSON Schema.
- All six formats with **golden-file tests**. Exit codes are documented and tested.
- Local stage cache in `.drift/cache/`, so a re-run with unchanged inputs reports cache hits.
- `packages/bench`: perf harness on the large fixtures and on synthetic corpora of growing size (memory sampled). Writes machine-readable results and regenerates `docs/EVALUATION.md`. CI fails if the committed EVALUATION.md differs from a regeneration.
- The mutation generator starts here, DRIFT-only (Q10).
- **Acceptance:**
  - `pnpm --filter @drift/cli exec drift compare --base examples/petstore/v1.yaml --head examples/petstore/v2-breaking.yaml --format console,json,html,md,sarif --out out/` exits 1 and writes five valid files. SARIF is validated against its schema; HTML contains no external URL.
  - `pnpm --filter @drift/bench run perf` produces results and EVALUATION.md.

- **Status: complete, awaiting review (2026-09-28),** on branch `rebuild/m3-cli-reports` (stacked on M2), except the first full benchmark run (below).
  - The first acceptance check is a golden test: the CLI test runs the command with every format and `--out`, and compares each file. `render.test.ts` validates the SARIF golden against the official schema, and the HTML is checked for scripts and external URLs.
  - Built as planned: the full CLI surface (`explain`, `rules list`, `corpus inspect`, git revisions via `git cat-file`, `drift.config.{json,yaml}` with a JSON Schema), all six formats with goldens, the tested exit codes, and the local stage cache (`.drift/cache/`, `stages[].cached` in the report).
  - `packages/bench`:
    - the performance harness, with the memory ceiling fixed at 512 MiB;
    - the mutation benchmark (DRIFT only), with 9 operators and single-side component detection;
    - `EVALUATION.md` rendered only from `docs/evaluation/*.json`, with the CI step `evaluation:check`;
    - the manual workflow **Benchmarks**.
  - **First benchmark run (2026-09-29),** on a GitHub-hosted runner: the Benchmarks workflow also starts when a pull request gets the label `run-benchmarks`, so it ran on this branch before merging. The performance benchmark finished; the job then hit its 60-minute limit in the mutation benchmark on stripe-3.0.
  - **Fix found by that run (2026-09-30).** One enum value added to Stripe's `account` component reaches all 612 operations. Verify generated up to 48 responses for each of 964 response groups, and each change kept up to three full generated responses, so once all were proven the report grew to hundreds of MiB. Now:
    - a **synthetic budget** (4,096 samples per comparison, counted, not timed) is shared out between the groups; the change-directed samples always run, broad-coverage ones stop at the group's share, and the report says so (`SYNTHETIC_BUDGET`);
    - a **steered plan** reaches changed nodes that the baseline misses (Stripe's expandable fields generate an id string first);
    - **example bodies over 8 KiB** are left out of reports, keeping their size and the values at the failing pointers (`bodyOmitted` in `drift-report/v1`).
  - **Benchmark fix (2026-09-30).** The mutation generator counted schemas used only by webhooks as request schemas; DRIFT does not compare webhooks, so those mutants changed nothing it sees. Webhook-only schemas are no longer mutation sites.
  - **Results:** `docs/EVALUATION.md`, from Benchmarks run [36669431087](https://github.com/Yugvyas10/DRIFT1.2version/actions/runs/36669431087) (commit `9276c87`): performance and the labelled mutations on all four specs. Every breaking mutant DRIFT did not prove is RISKY, and each of them is a Stripe form-encoded request body (known limitation).
  - Deviations:
    - Ingest is not cached (its key needs the parsed documents, which is most of its cost).
    - SAFE changes are not written to SARIF.
    - Mutations run on petstore only until the fixtures are fetched (`mutations --fixtures`).
    - Found by the first run and recorded as limitations (core module doc): no evidence for form-encoded request bodies, so request-body changes in APIs such as Stripe stay RISKY; generated long strings stop at 1,024 characters.

### M4 — GitHub Action + dogfooding (size 0.6)

Owners: P4 (Action), P2 (permissions review), P3 (DRIFT API spec with P2).

- `action.yml` on the current Node runtime, bundled with esbuild. It:
  - writes the Markdown report to `$GITHUB_STEP_SUMMARY`;
  - posts or updates **one** PR comment (found by a hidden marker);
  - optionally uploads SARIF;
  - optionally uploads to the platform (no-op until M5, clearly documented);
  - fails per `fail-on`.
- Least-privilege `permissions:` are documented, along with the **branch-protection "required status check"** needed to actually block merges.
- **Dogfooding, spec-first:** `apps/web/openapi/drift-api.yaml` is written now, as the design of the M5 ingestion API. DRIFT's own CI runs DRIFT on it for every PR. In M5, contract tests validate the real handlers' requests and responses against this spec using core's own validators.
- Sample repository for the stranger demo (Q8).
- **Acceptance:**
  - a PR in the sample repo that removes a request enum value fails the check, and its comment shows the rule, rationale and failing payload;
  - an additive PR passes;
  - DRIFT's CI shows the dogfood job.

- **Status: complete, awaiting review (2026-09-30),** on branch `rebuild/m4-action` (stacked on M3), PR [#5](https://github.com/Yugvyas10/DRIFT1.2version/pull/5).
  - **Acceptance, on GitHub:** the sample repository [`The-Singularity44/drift-sample-api`](https://github.com/The-Singularity44/drift-sample-api) runs the Action pinned to an M4 commit.
    - [PR 1](https://github.com/The-Singularity44/drift-sample-api/pull/1) removes the request enum value `overnight`: the check fails, and the comment shows the rule, its rationale and the failing recorded request.
    - [PR 2](https://github.com/The-Singularity44/drift-sample-api/pull/2) adds an optional field and an endpoint: the check passes.
    - DRIFT's CI has the job `dogfood`, which runs the Action from the same commit on `apps/web/openapi/drift-api.yaml`.
  - Built as planned: `action.yml` on `node24`, bundled with esbuild (the bundle is committed and CI checks it matches the source); job summary; one PR comment, matched by marker, key and author; optional SARIF upload; `fail-on`; `upload` logs "not built yet" until M5. Permissions and branch protection are documented in `packages/github-action/README.md`.
  - `apps/web/openapi/drift-api.yaml`: the design of the M5 ingestion API (runs, completion, artifact URLs, run list, health), to be reviewed by P3 and P2.
  - Found while dogfooding, and fixed in core:
    - the generator could not build strings for `pattern`s such as commit hashes, so a request with one could never be generated and no change in it proven. Strings are now built from the pattern itself;
    - `renderMarkdown` takes a `maxLength` (GitHub comments hold 65,536 characters) and says how many changes it left out;
    - "unverified (no recorded traffic)" now reads "no recorded request reached it".
  - Deviations:
    - The Action fetches the base commit itself (`git fetch --depth=1`), so a default shallow checkout works.
    - A contract that does not exist at the base passes with a notice (`base-missing: pass`), so adding a new API does not fail the check.
    - The sample repository's `main` requires the check "DRIFT contract gate" (branch protection, admins included, switched on 2026-10-01): GitHub reports PR 1 as blocked and PR 2 as mergeable.
    - The sample repository pins the Action to a commit of this branch (`f9d4209`). After M0–M4 are merged it must be re-pinned to a commit on `master`, through a pull request there (direct pushes to its `main` are now rejected).

### M5 — DB, auth, orgs/RBAC, API keys, ingestion API, object storage (size 1.3)

Owners: P3 (db, ingestion API, storage), P2 (auth, RBAC, invitations, API keys, audit log), P1 (auth screens, minimal run list).

- **Data model**, refining the legacy schema:
  - User, Account, Session, Organization, Membership (OWNER/ADMIN/MEMBER/VIEWER), Invitation (hashed token, expiry);
  - Project (org, slug, repo binding, spec path);
  - ApiKey (org, optional project, name, display prefix, SHA-256 hash, permissions, `lastUsedAt`, `revokedAt`, `expiresAt?`);
  - Run (status, trigger, idempotency key, commit, PR, base/head spec hashes, engine/rules/policy versions, gate result, counts, semver, error category, parent run for re-runs, timings);
  - StageExecution (stage, attempt, status, cacheKey, cacheHit, timings, metrics, output/log artifact refs);
  - Artifact (org-scoped SHA-256 key, kind, size, content type);
  - Change, Evidence (summary + artifact ref to redacted payloads), Policy, Suppression, AuditLog (append-only, org, actor user/key, action, target, metadata), WebhookDelivery.
- **Auth** (library per ADR-0007 / Q7): credentials (bcrypt) + GitHub OAuth.
  - Middleware protects `/dashboard/**` and `/settings/**`.
  - **Every API route goes through one `requireAuth({ permission })` helper**, which checks a session or API key and resolves the org. Roles are read from the DB on every request, never trusted from a token.
  - No dev login fallback exists in any build.
- **API keys:** `crypto.randomBytes`, prefix `drift_`, shown once, stored as SHA-256, scoped, revocable.
- **Ingestion:** `POST /api/v1/runs` takes an `Idempotency-Key`, validates the report with zod against `drift-report/v1`, enforces strict body limits, and returns pre-signed PUT URLs for artifacts. Then `POST /api/v1/runs/{id}/complete`. Artifacts are read back through short-lived signed GET URLs.
- `drift compare --upload` works with `DRIFT_API_KEY`.
- **Acceptance** (Playwright + Testcontainers integration):
  - the flow register → create org → create project → create key (shown once) → `drift compare --upload` → run visible via the API and a minimal run list;
  - cross-org access returns 404;
  - VIEWER cannot create keys (403);
  - a revoked key gets 401;
  - repeating an upload with the same idempotency key returns the same run;
  - oversize and invalid reports are rejected;
  - audit entries exist for key create/revoke, membership change and suppression create;
  - contract tests pass against `drift-api.yaml`.

- **Status: complete, awaiting review (2026-10-02),** on branch `rebuild/m5-platform` (stacked on M4).
  - **Acceptance:**
    - the end-to-end test (`apps/web/e2e/upload-flow.spec.ts`, Playwright against the built app with Postgres and S3 in containers) registers, creates an organisation, a project and an API key (shown once), runs the real `drift compare --upload`, and finds the run through the API and in the run list. It then revokes the key (the next upload gets 401) and checks the audit log;
    - the integration tests (`apps/web/src/server/**/*.int.test.ts`, Testcontainers) cover the rest: cross-organisation access is 404 on every organisation-scoped route; VIEWER and MEMBER cannot create keys (403); a revoked or expired key gets 401; the same idempotency key returns the same run, also when requests race; oversize (413) and invalid (422) reports are rejected; audit entries exist for key create and revoke, membership change and suppression create;
    - contract tests: every request and response in those tests is checked against `drift-api.yaml` with the engine's own validators (core `ContractChecker`), and a unit test checks that the route table and the contract list the same operations.
  - Built as planned: the Prisma data model with one migration; next-auth v4 for identity (password with bcrypt cost 12, GitHub OAuth when configured); one `requireAuth` path for routes, pages and server actions, with roles read from the database on every request; API keys (`drift_`, shown once, SHA-256, scoped, revocable); idempotent run upload with pre-signed PUT URLs, `complete`, and short-lived signed GET URLs; `drift compare --upload` with `DRIFT_API_KEY`; the nonce-based CSP (SECURITY T6); a minimal run list and the auth, key, member and audit screens.
  - Also: the Action's `upload` input is real (it was "not built yet" in M4); `drift-api.yaml` grew from 7 to 23 operations (accounts, organisations, projects, keys, members, invitations, suppressions, audit), all additive.
  - Deviations:
    - **No `Session` table:** sessions are encrypted JWTs (ADR-0007), revoked through `User.tokenVersion`.
    - **Server-side verification of uploads:** on `complete` the server reads each artifact and checks its SHA-256, instead of trusting the client.
    - **One catch-all API route** dispatching through a route table, instead of one file per route, so tests run exactly what production serves.
    - **No email:** an invitation's token is shown once to the inviter. Password reset and email verification are not built.
    - **Rate limiting stays in M6** (Redis): sign-in and registration are not rate limited yet (SECURITY T16).
    - **GitHub sign-in is not exercised end to end,** because that needs a GitHub OAuth app (an owner action); its account rule is tested.
    - Stored suppressions are not yet applied to uploaded runs (that belongs with server-side runs, M6).

### M6 — Worker/queue, SSE live runs, stage re-runs, observability (size 1.1)

Owners: P3 (worker, queue, SSE, observability), P4 (stage re-run API in core), P1 (minimal live run view).

- **Queue.** BullMQ with retries, exponential backoff, a dead-letter queue, job timeouts, and **per-org concurrency via a Redis semaphore** (BullMQ's group feature is Pro-only; R9). The worker runs core stages in a piscina pool.
- **Server-side runs.** Runs from uploaded specs and corpus. **Re-run a stage** with a new corpus, rules or policy creates a child run whose unchanged upstream stages are cache hits.
- **SSE** `GET /api/v1/runs/{id}/events`: live events via Redis pub/sub, catch-up from a per-run Redis Stream, and resume with `Last-Event-ID` (ADR-0004).
- **Rate limiting** in Redis.
- **Observability.** pino JSON logs with request and run ids (secrets and PII redacted by a logger serializer). OpenTelemetry traces web → queue (context in job data) → worker → each stage, viewable in local Jaeger. `/healthz` (liveness) and `/readyz` (DB + Redis + storage).
- **Acceptance:**
  - `curl -N` on the events endpoint streams stage events live;
  - reconnecting with `Last-Event-ID` replays only the missed events;
  - killing the worker mid-run → the job is retried and the run completes;
  - re-running Verify with a new corpus shows Ingest and Diff as `cacheHit: true`;
  - one trace spans web → worker → all six stages;
  - `/readyz` goes non-ready when Redis is stopped.

- **Status: complete, awaiting review (2026-10-03),** on branch `rebuild/m6-worker` (stacked on M5).
  - **Acceptance** (each item has an automated test; the first, fifth and sixth were also checked by hand on the local stack with Jaeger):
    - `curl -N` on `/api/v1/runs/{id}/events` streams `run.queued`, `run.started`, `stage.started`/`stage.finished` for all six stages and `run.completed`, then closes (`server-runs.int.test.ts`; `drift run` follows the same stream in the e2e test);
    - `Last-Event-ID` replays only the events after it (integration test; the CLI test drops the stream and checks the header on reconnect);
    - a worker process killed with SIGKILL while its first stage runs: another worker takes the job when its lock expires, runs attempt 2 and completes the run (`apps/worker/src/crash.int.test.ts`);
    - a re-run with a new corpus shows `ingest.base`, `ingest.head` and `diff` with `cacheHit: true`, and `corpus`, `verify`, `classify` computed; with the same inputs all six are hits; with new rules everything before Classify is a hit (`queue-worker.int.test.ts`; the e2e test re-runs from the browser and sees six cached stages);
    - one trace: the web request's span → `run` → six `stage …` spans (`trace.int.test.ts`, in-memory exporter; locally in Jaeger as `POST /api/v1/runs/{runId}/complete` with 12 spans across `drift-web` and `drift-worker`);
    - `/readyz` answers 503 `{"redis":"down"}` with Redis stopped (integration test, and by stopping the container: 0.5 s), and the same worker process ran the next run once Redis was back.
  - Built as planned: BullMQ (3 attempts, exponential backoff from 2 s, dead-letter queue `drift-runs-dead`, job timeouts, lock-based crash recovery), a per-organisation Redis semaphore with expiring leases, the engine in a piscina pool, server-side runs and child re-runs (new corpus, policy, rules, fail-on or seed), SSE over Redis Streams and pub/sub with `Last-Event-ID`, Redis rate limits (SECURITY T16), pino logs with request and run ids and redaction, OpenTelemetry to local Jaeger, `/healthz` and `/readyz` (database, Redis, storage), and P1's minimal live run page with a Re-run button.
  - Also:
    - `@drift/platform` (new package): storage (moved from web), Redis, queue, events, semaphore, logging, tracing, shared by web and worker;
    - `drift run` and `drift rerun` in the CLI;
    - the project's stored suppressions apply to server-side runs (deferred from M5);
    - core: `compare({ onStage })` and Ingest snapshots (`snapshotSpec`/`reviveSpec`), so the worker caches Ingest by file hash.
  - Deviations:
    - **The whole engine runs in one piscina thread per run**, not "Verify in a pool above a threshold" (§4.4). The thread keeps the main thread free for lock renewals and lets a timeout end the run; splitting Verify further waits for perf numbers (M8).
    - **Failure categories** are `invalid_spec`, `invalid_input` (missing or unreadable inputs, invalid options or ruleset), `timeout`, `internal` and `invalid_job`, instead of `INVALID_SPEC`/`CONFIG`/`INFRA`/`INTERNAL`/`TIMEOUT` (§2): the worker cannot tell an infrastructure failure from a bug, so both are `internal` and retried.
    - **Server-side runs take single-file contracts** (an uploaded file has no neighbours to resolve `$ref`s against). Bundling multi-file contracts on the client is left for later.
    - **API 0.3.0 has breaking response changes by DRIFT's own rules** (run `gate`, `summary`, `semver` become optional; new statuses and artifact kinds). They are suppressed in `apps/web/openapi/drift-policy.yaml` with a reason and an expiry (2026-12-31), and the dogfood job uses that policy. **Decided 2026-10-03: keep the policy** (rather than a separate resource for server-side runs). When the suppressions expire, the API's clients must handle the optional fields, or the policy is renewed with a new reason.
    - The CI `integration` job is now a matrix (web, worker, platform), so its check names changed; a branch protection rule that names the old check must be updated.

### M7 — Web UI (size 1.2)

Owners: P1 (screens, design system, a11y), P2 (settings, keys, members, audit screens).

- **Screens:**
  - org/project overview;
  - run list with filters;
  - **run canvas** (6 live stages via SSE, inspector with the real inputs/outputs/logs/timings/artifacts/evidence, re-run stage button);
  - side-by-side contract diff;
  - change detail with evidence and rule rationale;
  - policies and suppressions;
  - API keys, members/invitations, audit log;
  - project setup wizard that generates the GitHub Action YAML.
- The 3D hero appears on the marketing page only. Marketing copy is rewritten without unverifiable claims (Q11).
- Optional **DEMO** mode (Q12) is labelled "DEMO" in the UI and seeded only from real CLI output on `examples/`.
- **Acceptance:**
  - Playwright e2e covers login, create project, upload run, view canvas, re-run stage;
  - axe checks pass (no serious or critical issues) on key screens;
  - a CI grep/lint guard finds no module-level data arrays in `apps/web/app/(product)/**`.

- **Status: complete, awaiting review (2026-10-03),** on branch `rebuild/m7-ui` (stacked on M6).
  - **Acceptance:**
    - Playwright covers login, create project, upload run (`drift compare --upload`), server run (`drift run`), the canvas, re-running a stage, the diff, a change, suppressing it, the project policy and the wizard: `e2e/upload-flow.spec.ts` and `e2e/run-canvas.spec.ts` (6 tests) against the built app and worker. The re-run uploads a traffic file in the browser and checks that Ingest and Diff are cache hits and recorded evidence appears; a second re-run from Classify picks up the saved policy (gate "fails on risky") and the suppression.
    - axe (WCAG 2 A and AA) reports no violations on the landing, docs, about, sign-in, overview, keys, run list, run canvas, diff, change and settings pages. It found one real problem (scrollable code blocks not reachable by keyboard), fixed. At 375 px the diff and the signed-in header (a long email address) made pages scroll sideways; both fixed, and the e2e test checks the width.
    - ESLint `no-restricted-syntax` in `apps/web/eslint.config.mjs` rejects module-level arrays (also `as const`, `satisfies`, and objects of arrays) in `src/app/(product)/**`; `src/lib/no-fake-data.test.ts` proves it reports them there and allows them elsewhere. CI runs it with `lint`.
  - Built: the signed-in pages moved into the `(product)` route group (URLs unchanged); overview with each project's latest run; run list with filters and pages (also on the API: `status`, `gate`, `mode`, `branch`, additive); the run canvas (live over SSE, keyboard tabs) with one inspector per stage read from the `Stage` rows and the stored report; re-run from Corpus, Verify, Classify or Report & Gate with browser uploads up to 25 MiB; side-by-side diff located with core's `ingestSpec`; change detail; suppressions added and removed (audited); a project policy used by server-side runs (run policy > project policy > default, in the worker); the GitHub Action wizard; docs and about pages; DEMO organisations (`Organization.demo`, a banner, `demo:seed` running the built CLI on `examples/petstore`).
  - Deviations:
    - **No 3D hero.** The landing page keeps a plain hero; porting the legacy 3D scene (three.js) adds a large dependency for decoration. It can be added to the landing page later without touching the product pages.
    - **Policies are not in the REST API.** The project policy is set from the settings page (a server action over the same service). An API operation can be added when a client needs it.
    - **The side-by-side diff needs the contracts in storage,** so it exists for server-side runs only; uploaded runs carry only their report.
    - **Q13 (hosting) is still open.** It was due by M6. The definition of done stays `docker compose` locally; the team still has to choose where (if anywhere) the web app and worker are deployed. _Decided on 2026-10-04: ADR-0008._

### M8 — GitHub App, full mutation benchmark vs oasdiff, perf benchmark, EVALUATION.md (size 1.3)

Owners: P4 (App, bench), P3 (webhook → queue plumbing), P2 (App permissions, webhook security).

- **App.**
  - `X-Hub-Signature-256` is verified over the raw body in constant time;
  - handles `pull_request` opened/synchronize/reopened;
  - `WebhookDelivery` gives redelivery idempotency, and out-of-order events are ignored when an older head SHA arrives after a newer one;
  - the worker fetches the specs with an installation token (least privilege: contents read, checks write, pull-requests write);
  - Check Run with annotations.
- **Mutation benchmark.**
  - seeded, labelled mutations on several real specs: breaking (request enum value removed, bound tightened, type changed, required request field added, endpoint or status removed, response enum value added) and safe (optional field added, endpoint added, description edited, bound relaxed);
  - traffic generated for each;
  - DRIFT and **oasdiff** (Docker image pinned by digest) run on identical inputs;
  - **the mapping of oasdiff levels to our labels is committed before the first run**;
  - reports precision/recall/F1 for BREAKING, false-positive rate on safe mutations, RISKY rate, and runtime.
- **Perf benchmark:**
  - largest-fixture compare time;
  - ≥ 1M JSONL samples verified under a memory ceiling fixed in the bench config at M3;
  - scaling with corpus size;
  - cached re-run time.
- **Acceptance:**
  - `pnpm --filter @drift/bench run all` reproduces `docs/EVALUATION.md` from seed;
  - the App blocks a breaking PR on the sample repo via a Check Run;
  - the project definition of done (MASTER_PROMPT, end) is met.

### Stretch (only after M8 is green)

Consumer blast radius (affected `clientId`s), migration guide in the PR comment, suggested non-breaking alternative, production drift monitoring, optional LLM explainer (grounded only in stored evidence, off by default, never decides severity).

**Amended 2026-12-11 by P4:** the optional LLM explainer was started ahead of M8 for the end-semester review, as `drift explain <id> --ai` only ([ADR-0010](adr/0010-optional-ai-explainer.md)). Model-proposed samples for the Corpus stage are written up as [ADR-0011](adr/0011-model-proposed-evidence.md) (Proposed, not built). The explainer was then put on the web app's change page behind `ANTHROPIC_API_KEY` ([ADR-0012](adr/0012-ai-explainer-in-web-app.md), Proposed), as the quicker way to ship the model on the live site. Google's Gemini API was then added as a free alternative provider behind `GEMINI_API_KEY` (same ADR).

### Cut line if time runs short

We protect M0–M4 plus the mutation benchmark first. That alone satisfies "block a breaking PR with evidence" and "reproducible accuracy vs a baseline". M5–M7 deliver the deck's canvas, real-time and multi-tenancy objectives. M8's App mode is the first thing to drop.

## 7. Parallel work (proposal — Q6)

Milestones merge in order, but people work ahead on branches so nobody idles while the engine is built:

- **P1 during M1–M4:** web shell and design system, a marketing page rewrite without false claims, the HTML report template (M3), and canvas/diff components built against real `drift-report/v1` JSON produced by the CLI from `examples/`.
- **P2 during M1–M4:** SECURITY.md threat model, ingest limit tests, the redaction module (M2), the auth/RBAC schema and `requireAuth` design (merged in M5), and the Action permissions review (M4).

## 8. Dependencies

Versions are **checked and pinned at install time** in the milestone that introduces them; none are remembered here. Each added dependency needs a one-line reason.

**Pinned in M0** (reasons for the non-obvious choices are in `docs/modules/tooling.md`):

- Node 24 LTS; pnpm 12.6.0; Turborepo 2.11.4.
- TypeScript **6.0.3**, not 7: TS 7 has no classic compiler API, which typescript-eslint and Next.js need.
- ESLint **9.39.5**, not 10: eslint-config-next's React and jsx-a11y plugins do not support 10 yet.
- Vitest 5.0.2, fast-check 4.10.2, zod 4.6.5, commander 15.0.0.
- Next.js 16.3.6, React 19.3.0, Tailwind 4.3.3.
- ioredis 6.0.0 and pino 10.3.1 (brought forward from M6 for the worker's Redis readiness check and structured logs).
- Postgres 18, Redis 8.8, **SeaweedFS 4.47 instead of MinIO** (risk R8 materialised).

| Dependency                                                                                                                                               | Where                             | Why                                                                                                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| pnpm, Turborepo                                                                                                                                          | root                              | Workspaces plus cached, ordered task graph (MASTER_PROMPT §3).                                                                                                         |
| TypeScript, ESLint (+typescript-eslint), Prettier                                                                                                        | root                              | Strict typing and consistent style.                                                                                                                                    |
| Vitest + @vitest/coverage-v8, fast-check                                                                                                                 | root                              | Unit, property-based tests and coverage thresholds per package glob.                                                                                                   |
| Husky, lint-staged, commitlint, Changesets                                                                                                               | root                              | Pre-commit checks, Conventional Commits, versioning of CLI/Action.                                                                                                     |
| `yaml`                                                                                                                                                   | core                              | YAML 1.2 parser with source positions and alias limits (needed for located errors and DoS limits).                                                                     |
| `ajv`, `ajv-formats`, `ajv-draft-04`                                                                                                                     | core                              | JSON Schema validation: 2020-12 for OAS 3.1 and payloads; draft-04 only to validate 3.0 documents against the official 3.0 schema.                                     |
| ~~`$ref` bundler~~ (not added)                                                                                                                           | core                              | ADR-0003 (M1): our own loader and resolver keep positions across files and have no network code path, so no bundler is needed.                                         |
| piscina 5.3.2 (M6)                                                                                                                                       | worker                            | Thread pool for the engine of server-side runs: keeps lock and lease renewals responsive, and lets a timed-out run be ended. Not inside `compare` (see M6 deviations). |
| zod                                                                                                                                                      | report-schema, rules, web, worker | Runtime validation; zod v4 also generates the committed JSON Schema.                                                                                                   |
| commander, picocolors                                                                                                                                    | cli                               | Argument parsing; tiny colour library that respects `NO_COLOR`.                                                                                                        |
| @actions/core, @actions/github, esbuild                                                                                                                  | github-action                     | Official Action toolkit; single-file bundle required by JS Actions.                                                                                                    |
| Prisma (+ Postgres driver adapter if required by the pinned major)                                                                                       | db                                | Schema, migrations, typed client (the team already knows it).                                                                                                          |
| Auth library (ADR-0007)                                                                                                                                  | web                               | Sessions, OAuth, credentials.                                                                                                                                          |
| bcryptjs                                                                                                                                                 | web                               | Password hashing (pure JS, already used; cost ≥ 12).                                                                                                                   |
| Azure Container Apps, Neon, Cloudflare R2 (services, not packages)                                                                                       | hosting                           | ADR-0008/0009: long-running web and worker containers on the student credit (R11), managed Postgres 18 with scale-to-zero, S3-compatible storage without egress fees   |
| bullmq 6.3.11, ioredis 6.0.0 (M6)                                                                                                                        | platform, worker, web             | Queue with retries/backoff/DLQ; Redis client for pub/sub, streams, semaphores.                                                                                         |
| rate-limiter-flexible 11.2.1 (M6)                                                                                                                        | web                               | Redis-backed rate limiting (replaces the in-memory map).                                                                                                               |
| @aws-sdk/client-s3, @aws-sdk/s3-request-presigner                                                                                                        | web, worker                       | S3-compatible storage and signed URLs (works with MinIO/R2/S3).                                                                                                        |
| pino 10.3.1; @opentelemetry/api 1.9.1, sdk-trace-node/-base 2.11.0, exporter-trace-otlp-http 0.222.0, resources 2.11.0, semantic-conventions 1.43.0 (M6) | platform (web, worker)            | Structured logs and distributed traces. `sdk-trace-base` is also a test dependency of the worker (in-memory exporter).                                                 |
| Next.js, React, Tailwind, Radix, Motion, React Three Fiber/drei/three                                                                                    | web                               | Existing stack and visual identity (3D on the marketing page only).                                                                                                    |
| testcontainers 12.2.0 (generic containers), @playwright/test, @axe-core/playwright                                                                       | tests (web, worker, platform)     | Real services in integration tests; e2e and accessibility checks.                                                                                                      |
| oasdiff (Docker image, pinned digest)                                                                                                                    | bench only                        | The baseline tool for comparison; never a runtime dependency.                                                                                                          |
| Jaeger 2.21.0 (container, `tracing` profile, M6)                                                                                                         | infra (dev)                       | Local trace viewer for the OTel acceptance check.                                                                                                                      |
| Impeccable 4.13.8 (agent skill, not an npm dependency; `.claude/skills/impeccable`, 2026-12-11)                                                          | web UI (dev tooling)              | Design guidance and design checks for the coding agent when it changes `apps/web`; product truth for it lives in `apps/web/PRODUCT.md`. Nothing ships in the app.      |
| @anthropic-ai/sdk 1.19.0 (2026-12-11)                                                                                                                    | explainer (used by cli, web)      | Official SDK for the opt-in AI explainer (ADR-0010, ADR-0012); loaded only on request, never by the engine, worker or Action.                                          |
| @google/genai 3.8.0 (2026-12-11)                                                                                                                         | explainer (used by web)           | Official Gemini SDK for the explainer's free provider (ADR-0012); loaded only on request, when GEMINI_API_KEY is set.                                                  |

## 9. Risks

| #   | Risk                                                                                                                         | Likelihood / impact | Mitigation                                                                                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1  | Scope: 9 milestones, 4 students, one semester                                                                                | High / High         | Cut line (§6), parallel tracks (§7), milestone sizes re-estimated after M1 with real velocity.                                                                                                                                                                          |
| R2  | Leaked Groq API key (INVENTORY §5)                                                                                           | Present / High      | Rotate now. Remove the literal before any commit. Add secret scanning (e.g. gitleaks) to pre-commit and CI in M0.                                                                                                                                                       |
| R3  | Real-world specs (GitHub, Stripe) hit parser edge cases or are slow                                                          | Medium / High       | M1 spike on those fixtures; located errors; fuzz and property tests; ingest performance measured by bench, not asserted.                                                                                                                                                |
| R4  | `allOf` merging or 3.0→JSON Schema conversion is subtly wrong, giving false BREAKING                                         | Medium / High       | Merge only when provably safe; otherwise keep `allOf`. Every normaliser rule has unit tests. The mutation benchmark measures false positives.                                                                                                                           |
| R5  | ajv compile cost on specs with thousands of schemas                                                                          | Medium / Medium     | Compile lazily, only for affected operations; cache per key; measured in bench.                                                                                                                                                                                         |
| R6  | Redaction changes values so validation fails (false BREAKING)                                                                | Medium / High       | Record redacted pointers; errors at redacted pointers count as "unknown", never as failure. Dedicated tests.                                                                                                                                                            |
| R7  | Synthetic evidence is over-trusted                                                                                           | Medium / Medium     | `synthetic: true` everywhere; lower confidence (ADR-0002); reports state it prominently; bench reports recorded vs synthetic separately.                                                                                                                                |
| R8  | MinIO's community distribution changed in 2025 (pre-built images may no longer be published or updated)                      | **Occurred** / Low  | **Confirmed at M0:** the `minio/minio` Docker Hub repository returns 404 and the GitHub repository is archived. Replaced by SeaweedFS (Apache-2.0, maintained) behind the S3 API. Testcontainers' MinIO module cannot be used in M5; use a generic SeaweedFS container. |
| R9  | BullMQ per-group concurrency is a Pro feature                                                                                | Known / Medium      | Per-org concurrency with a Redis counting semaphore and delayed retry; integration-tested.                                                                                                                                                                              |
| R10 | Auth.js v5 has stayed in beta; v4 is in maintenance                                                                          | Known / Medium      | ADR-0007 decides (Q7). Authorization (org, role) is our own code either way, so the auth library only handles identity.                                                                                                                                                 |
| R11 | Serverless hosting limits SSE duration and cannot run the worker                                                             | Medium / Medium     | Definition of done is `docker compose` locally. SSE clients auto-reconnect with `Last-Event-ID`. The hosting decision is Q13.                                                                                                                                           |
| R12 | oasdiff comparison seen as unfair                                                                                            | Medium / Medium     | Level mapping committed before the first run; identical inputs; generator, seed and scripts committed so anyone can reproduce.                                                                                                                                          |
| R13 | Toolchain drift: local Node 26 vs LTS; `node_modules` from another architecture; corepack no longer bundled with recent Node | Known / Low         | Pin Node LTS in `.nvmrc`/`engines`/CI; pin pnpm via `packageManager`; install pnpm explicitly in docs and CI.                                                                                                                                                           |
| R14 | Repo is owned by a teammate's account; branch protection, Actions secrets and App registration need owner rights             | Known / Medium      | Q5/Q8: agree who administers the repo, or move to a GitHub organisation.                                                                                                                                                                                                |
| R15 | Big-bang rewrite removes the demo that exists today                                                                          | Medium / Low        | Tag the legacy snapshot (Q3). It stays reachable from the tag, but not from product paths.                                                                                                                                                                              |

## 10. Decisions (approved 2026-09-26)

| #   | Question                                  | Decision                                                                                                                                                                                                   | Follow-up                                                                                                                                                                                                                                                                                                         |
| --- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Who is P1–P4?                             | P1 Prathamesh Yewale · P2 Yug Vyas · P3 Tanishq Chavan · P4 Pruthvi Gangapure.                                                                                                                             | —                                                                                                                                                                                                                                                                                                                 |
| Q2  | Final evaluation date(s), hours per week? | Not yet given; milestones stay sized relative to M1.                                                                                                                                                       | Re-estimate after M1 with real velocity.                                                                                                                                                                                                                                                                          |
| Q3  | Legacy app handling                       | Key literal removed, snapshot committed (`chore: snapshot legacy app before rebuild`), tagged **`legacy-v1`**. M0 removes the legacy app from product paths.                                               | Done in M0.                                                                                                                                                                                                                                                                                                       |
| Q4  | Groq key rotation / live deployment       | Rotate the key; disable the demo fallback on `driftapi.vercel.app` or take it down until M7. **Amended 2026-09-28 by P4: rotation deferred** (only the four team members use the key; it is in no commit). | Accepted risk, recorded in SECURITY.md. Revisit if the key is ever shared or deployed beyond the team.                                                                                                                                                                                                            |
| Q5  | Default branch                            | Keep `master`; CI triggers fixed in M0; branch protection with required checks.                                                                                                                            | Repo owner (P2, `Yugvyas10`) enables branch protection after M0 merges.                                                                                                                                                                                                                                           |
| Q6  | Parallel tracks (§7)                      | Approved.                                                                                                                                                                                                  | —                                                                                                                                                                                                                                                                                                                 |
| Q7  | Auth library                              | **next-auth v4** (ADR-0007 Accepted).                                                                                                                                                                      | —                                                                                                                                                                                                                                                                                                                 |
| Q8  | Sample repo location                      | A GitHub organisation for the team.                                                                                                                                                                        | Created 2026-09-28: `The-Singularity44`. Sample repo in M4.                                                                                                                                                                                                                                                       |
| Q9  | Download GitHub/Stripe specs by script    | Approved; licences verified and recorded at M1.                                                                                                                                                            | M1.                                                                                                                                                                                                                                                                                                               |
| Q10 | Mutation generator from M3                | Approved.                                                                                                                                                                                                  | M3.                                                                                                                                                                                                                                                                                                               |
| Q11 | Marketing pages                           | Keep landing, docs, about; drop pricing, enterprise, blog, testimonials, stats.                                                                                                                            | M0 landing; docs/about in M7.                                                                                                                                                                                                                                                                                     |
| Q12 | DEMO mode                                 | Allowed, labelled "DEMO", seeded only from real CLI output on `examples/`.                                                                                                                                 | M7.                                                                                                                                                                                                                                                                                                               |
| Q13 | Public deployment                         | Local `docker compose` is enough for the definition of done; hosting decided by M6.                                                                                                                        | **Decided 2026-10-04/08 by P4:** Azure Container Apps on the Azure for Students credit (web app, worker and a Redis sidecar; ADR-0009, which supersedes ADR-0008's Fly.io choice), Neon (Postgres) and Cloudflare R2 (storage), all in Singapore (ADR-0008). Local `docker compose` stays the definition of done. |
| Q14 | AI chat assistant                         | Removed in M0 with the legacy app; revisit as the stretch "grounded explainer".                                                                                                                            | —                                                                                                                                                                                                                                                                                                                 |

## 11. Architecture Decision Records

| ADR                                                    | Title                                             | Status                                       |
| ------------------------------------------------------ | ------------------------------------------------- | -------------------------------------------- |
| [0001](adr/0001-monorepo-and-rebuild-strategy.md)      | Monorepo with pnpm + Turborepo; rebuild in place  | Accepted                                     |
| [0002](adr/0002-evidence-based-classification.md)      | Evidence-based classification and confidence      | Accepted; amended in M2 (confidence formula) |
| [0003](adr/0003-openapi-parsing-and-ref-resolution.md) | OpenAPI parsing, validation and `$ref` resolution | Accepted (M1: own resolver, no bundler)      |
| [0004](adr/0004-sse-over-websockets.md)                | Server-Sent Events instead of WebSockets          | Accepted                                     |
| [0005](adr/0005-rules-as-data.md)                      | Classification rules as versioned data            | Accepted; amended in M2 (no `when`, JSON)    |
| [0006](adr/0006-content-addressed-stage-outputs.md)    | Typed, content-addressed stage outputs            | Accepted                                     |
| [0007](adr/0007-auth-library.md)                       | Authentication library (next-auth v4)             | Accepted                                     |
| [0008](adr/0008-hosting.md)                            | Hosting on Fly.io, Neon and Cloudflare R2         | Accepted; Fly.io parts superseded by 0009    |
| [0009](adr/0009-azure-container-apps.md)               | Web app and worker on Azure Container Apps        | Accepted                                     |
| [0010](adr/0010-optional-ai-explainer.md)              | Optional AI explainer that never decides severity | Accepted                                     |
| [0011](adr/0011-model-proposed-evidence.md)            | Model-proposed samples for the Corpus stage       | Proposed (not built)                         |
| [0012](adr/0012-ai-explainer-in-web-app.md)            | The AI explainer on the web app's change page     | Proposed (built, for review)                 |
