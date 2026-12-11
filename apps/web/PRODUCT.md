# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Two audiences, weighted equally (confirmed):

- **Developers and API teams** who add DRIFT to their CI pipeline, start or upload runs, read the result of each run and fix the changes that break clients. They arrive from a failed pipeline, a pull request comment or the run list, and need to see quickly what broke, why, and what to change.
- **The EDI evaluation panel** (EDI Group 4, Vishwakarma Institute of Technology, Pune) judging the project. They need to understand what DRIFT does, see it work end to end, and trust that what they see is real.

## Product Purpose

DRIFT is an API contract compatibility gate for CI/CD. It compares the old and new OpenAPI contract of a REST API, checks recorded or generated traffic against both, labels every change BREAKING, RISKY or SAFE, and passes or fails the pipeline. The website lets people sign in, manage organisations, projects and API keys, start runs (New run page) or receive runs uploaded from CI, watch the six engine stages live, and read reports, diffs and change detail.

Success over the next few months (confirmed): **a strong final demo**, where the panel understands DRIFT and sees it work end to end, live.

## Positioning

DRIFT fails a merge only when it can show evidence: a concrete request or response that the old contract accepts and the new one rejects. Structurally dangerous changes without such evidence are RISKY, never SAFE. Other diff tools label changes by structure alone; DRIFT's labels are backed by failing samples, with rule ids and rationale.

## Operating Context

- Used alongside CI (GitHub Actions via the DRIFT Action), the `drift` CLI (`compare`, `run`, `rerun`) and pull requests.
- Run pages are opened from CI output or links and read under time pressure; the canvas shows six stages (Ingest, Diff, Corpus, Verify, Classify, Report & Gate) with an inspector per stage.
- Demonstrations use real contracts: `examples/petstore`, GitHub's REST API description (v2.0.0 → v2.1.0) and Stripe's.
- Hosted on Azure Container Apps (often paused between demos); runs locally with Docker for development.

## Capabilities and Constraints

- Signed-in product under `/dashboard` (organisations, projects, run list with filters, run canvas, diff, change detail, settings with policy, suppressions and the GitHub Action wizard); public landing, docs and about pages.
- Roles: owner, admin, member, viewer; viewers cannot start runs.
- Browser uploads (New run, re-run from a stage) are limited to 25 MiB in total; larger contracts go through `drift run`.
- Terms: BREAKING, RISKY, SAFE (always these words, in capitals for labels); run, stage, gate, evidence, synthetic evidence, suppression, policy, contract (base = old, head = new).
- Project rules (CLAUDE.md hard rules, binding on all copy and UI):
  - BREAKING requires failing evidence; missing evidence never produces SAFE.
  - No hand-written performance or accuracy numbers; numbers come only from `packages/bench` output.
  - Nothing simulated is shown as real; simulated parts are marked SIMULATED, demo organisations DEMO, synthetic evidence as synthetic.
  - No module-level data arrays in product pages (ESLint guard): product screens show real data only.
  - Redaction on by default; no secrets or personal data shown.

## Brand Commitments

Confirmed to keep in all future work:

- The name **DRIFT** and the current logo mark (`src/app/icon.svg`, the `Logo` component).
- The label colours: BREAKING red, RISKY amber, SAFE green, used consistently everywhere a label appears.

## Evidence on Hand

- Real runs on the hosted platform and locally (Petstore, GitHub v2.0.0 → v2.1.0, Stripe); results come from DRIFT itself, not hand-written.
- Generated reports (console, JSON, HTML, Markdown, SARIF, JUnit) from those runs.
- Benchmark results only from `packages/bench`; `docs/EVALUATION.md` is rendered from them.
- No customers, testimonials, press or pricing exist. Do not invent any.

## Product Principles

1. Evidence before verdict: every label shows why, with the sample and rule behind it.
2. Honest by default: nothing simulated, invented or unmeasured is presented as real.
3. Fast to act on: a failed run makes clear what broke, where, and what to change.
4. One engine: the website shows what the engine produced; it never re-implements or embellishes it.
5. Demo-ready: every flow can be shown live, end to end, to someone seeing DRIFT for the first time.

## Accessibility & Inclusion

Current browser tests run axe with the WCAG 2 A and AA rule sets on every screen they visit, plus keyboard navigation of the run canvas and a no-sideways-scroll check at 375 px. The user did not mark this as a fixed commitment; treat it as the current bar and keep these tests passing.
