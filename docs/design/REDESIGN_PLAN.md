# DRIFT web redesign plan: "Case file"

Status: proposal for review (2026-12-11). Phase 0 is done: tokens and global CSS, the component library
(`src/components/ui/`), the shells, and the loading, error and not-found states. All 11 signed-in routes were
checked in the new shell on a seeded DEMO organisation at 1440 px and 375 px (no sideways scroll), and the e2e
and axe suites pass. Phase 1 (landing) is done: the page renders only generated data (§6.1 option b), checked at
1440 px and 375 px. "Try a case" has the two Petstore pairs only, because the GitHub and Stripe pairs need fetched
fixtures that CI does not have; adding them is a decision for the team. Phase 2 (demo path) is mostly built: New
run with drop zones, a size meter, an Advanced disclosure and "Use an example" (the server reads `examples/`, so the
example buttons start the run directly rather than fill the inputs); the run page's case header, gate stamp,
custody rail and live / reconnecting / ended indicator, and a failure card naming the next step; change detail with
the stamp, an evidence meter, exhibits with errors pinned to their payload lines, and `[` / `]` for the previous and
next change; the diff with YAML colouring (a small tested tokenizer in `src/lib/yaml-tokens.ts`, not Shiki, so no
new dependency), the changed line marked in its verdict ink, filter counts and a change navigator. Still open from
§6.2–6.5: the View Transition into the canvas, elapsed time and per-stage output hashes on the rail, the inspector's
before → after row, the changes `DataTable` with `j`/`k`, the suppress confirm dialog, and the diff's unified toggle,
sticky headers, "show more context" and `j`/`k`. Phases 3 to 5 are still a plan.
Scope: every route of `apps/web` (4 public pages, 12 signed-in screens) plus shared shell, components and motion.
Inputs: `apps/web/PRODUCT.md`, `CLAUDE.md` hard rules, the current source, and screenshots of the public pages.

## 1. Decisions taken

| Question                                       | Decision                                                                                                                                                        |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Keep and refine the current look, or redesign? | **Redesign.** The dark navy + teal glow + glass + gradient text look is replaced. Kept: the name DRIFT, the logo mark, BREAKING red / RISKY amber / SAFE green. |
| New frontend dependencies?                     | **A few, each justified** in `docs/PLAN.md` (see §8).                                                                                                           |
| Where does the effort go first?                | **The demo path:** landing → New run → live run canvas → change detail → diff. Then the rest.                                                                   |
| Visual world                                   | **Case file** (chosen from three rendered looks: Case file, Signal box, The usual).                                                                             |

## 2. What was reviewed, and how

- **Rendered:** landing (`/`), `/docs`, `/about`, `/login` at 1440×900 and 375×812, from the existing production build.
- **Read from source only:** all 12 signed-in screens (`/dashboard/**`, `/settings/**`) and their components. They could not be rendered: Docker was not running and the disk had about 430 MB free, so Postgres, Redis and storage could not start. Phase 0 starts by fixing that (§10).
- **Detector:** `impeccable detect` over `apps/web/src` found 2 issues: gradient text (`src/app/globals.css:71`) and a decorative grid background (`globals.css:75`).

## 3. What is wrong today

Severity: P0 blocks a task · P1 hurts the demo or a primary task · P2 annoying, has a workaround · P3 polish.

| ID  | P   | Where                                 | Problem                                                                                                                                                                     | Fix in this plan                                                                                              |
| --- | --- | ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| F1  | P1  | whole site, `globals.css`             | The look could belong to any developer tool: near-black navy, one neon accent with a glow, glass panels, gradient headline, tiled grid. Nothing in it says "evidence".      | New world (§4).                                                                                               |
| F2  | P1  | `/` hero                              | The landing claims and never shows. No failing sample, no verdict, no stage output. After the headline, the most prominent thing is an amber "DRIFT is in development" box. | The hero shows a real failing sample computed by `@drift/core` (§6.1). The status note moves to a quiet line. |
| F3  | P1  | `/` nav, `page.tsx` `hidden sm:block` | Below 640 px, Labels, How it works, Docs and About disappear and nothing replaces them. Phone visitors can't reach the docs.                                                | Disclosure menu on small screens.                                                                             |
| F4  | P1  | run page, `runs/[runId]/page.tsx`     | The run's single most important fact, gate passed or failed, sits inside a sentence ("Gate failed (fails on breaking): 2 breaking, …"). The title is the raw run id.        | A case header with the verdict stamp and three count chips (§6.3).                                            |
| F5  | P2  | `run-canvas.tsx`                      | The six stages are six equal boxes with small status text. Nothing shows progress, elapsed time, or a dropped live connection.                                              | Chain-of-custody rail with a connector that fills from real events, elapsed time and a connection state.      |
| F6  | P1  | change detail                         | The failing payload is raw `JSON.stringify` output, and the validation errors are a separate list of JSON pointers the reader has to match to the payload by hand.          | Highlighted payload with each error pinned to its line; redacted values drawn as redaction bars.              |
| F7  | P2  | diff page                             | No syntax highlighting, fixed 4 lines of context, no way to jump between changes.                                                                                           | Highlighted split/unified diff, expandable context, change navigator.                                         |
| F8  | P2  | `shell.tsx`                           | The header holds the email, two sign-out buttons and the org nav; no breadcrumbs. Deep pages only offer "← Run <id>".                                                       | Spine rail + breadcrumbs + user menu.                                                                         |
| F9  | P2  | run list                              | Filters need a "Filter" button press; times are raw `2026-12-10 14:03 UTC`; no history at a glance.                                                                         | Auto-applying filter bar, relative time with exact tooltip, gate history strip.                               |
| F10 | P2  | New run                               | Seven plain inputs of equal weight. No size feedback until the server rejects >25 MiB. No quick way to load the example contracts during a demo.                            | Drop zones, live size meter, "use an example" buttons, advanced options folded.                               |
| F11 | P2  | all product routes                    | No `loading.tsx`, `error.tsx` or custom `not-found.tsx`: blank waits and default error pages.                                                                               | In-world skeletons, error and not-found pages.                                                                |
| F12 | P3  | `layout.tsx`                          | Poppins, a geometric display face, sets dense tables and forms.                                                                                                             | One variable workhorse family (§4.3).                                                                         |
| F13 | P2  | empty states, docs                    | CLI snippets and docs code blocks have no copy button; docs has no sticky contents or scroll-spy.                                                                           | Copy buttons everywhere code appears; docs reading layout (§6.10).                                            |
| F14 | P3  | `logo.tsx`                            | The orbit ring spins forever on every page, meaning nothing.                                                                                                                | The ring turns only while a run is live (it then means "working"). Mark unchanged.                            |
| F15 | P2  | `/login`, `/register`                 | A small card floating in an empty dark field; nothing says what you are signing in to.                                                                                      | Sign-in sheet in the world, with one line on what DRIFT does.                                                 |

Strengths to keep: real accessibility work (tabs pattern with arrow keys, `role="status"`, captions, focus ring, reduced-motion rule, axe tests), honest copy (synthetic and DEMO labels everywhere), and server-rendered pages that already stream real data.

## 4. The direction: Case file

### 4.1 Thesis

DRIFT is the lab, not the prosecutor: **no evidence, no verdict.** Every page reads like a forensic lab's case file. Failing samples are **exhibits** with tags (E-1, E-2). The verdict is a **stamp** that lands only after its exhibit is on screen. The six engine stages are the **chain of custody**, each entry signed with its real content hash. The category default it refuses: a dark dashboard with a neon accent and a glowing grid.

It fits because it is literally true of the engine: stage outputs are content-addressed (inputs + engine version + rules version), BREAKING requires failing evidence, and redaction is on by default. The world only dramatises facts the product already has.

### 4.2 Palette (Restrained on product screens, Committed on the landing)

Physical scene: a developer at a desk opening a red CI link in daylight, and a panel in a seminar hall at VIT watching a projector. Projectors wash out dark grounds, so **the ground is light paper**. (A dark "after hours" theme for product screens is optional, Phase 4.)

Starting values; the build tunes them and checks contrast.

| Role             | Value                          | Use                                                                             |
| ---------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| Ground           | `#E8EBE8` cool bond paper      | page ground, nav tabs                                                           |
| Sheet            | `#F6F7F5`                      | the case sheet, panels                                                          |
| Rule             | `#C3C8C4`                      | ruled lines, borders                                                            |
| Ink              | `#15171C`                      | text, custody rules                                                             |
| Ink 2            | `#4B5059`                      | secondary text                                                                  |
| Violet stamp ink | `#4636A8`                      | the spine rail, primary actions, focus ring, links. Indian office-stamp violet. |
| Manila           | `#D9C79C`                      | exhibit tags only                                                               |
| BREAKING         | `#B42338` (started `#C8283C`)  | verdict ink (text and stamp); darkened to pass 4.5:1 on its tint (axe)          |
| RISKY            | text `#8A5A00`, fill `#E8A317` | amber needs a darker text tone on paper to pass 4.5:1                           |
| SAFE             | `#1D7A50`                      | verdict ink                                                                     |

Ink budget (from the Riso challenger): violet and black carry every page; red, amber and green appear **only** as verdict inks. Paper and the violet spine own whole regions, never thin accents on grey.

Brand commitment check: labels stay red, amber and green; only the shades are retuned for a light ground. **Confirm with the team** (§11).

### 4.3 Type

- **Archivo** (variable, width axis 62–125, weights 400–900) for everything: wide and heavy for stamps and the landing headline, normal width for UI, narrow for dense table cells and tags. One family keeps product screens consistent.
- **JetBrains Mono** (kept) for operations, hashes, payloads, contracts and CLI.
- Product screens use a fixed rem scale with a 1.2 ratio. Only the landing headline is fluid.

### 4.4 Materials and components of the world

- **Case sheet:** the main surface. Ruled header strip carrying BASE / HEAD / ENGINE / GATE in mono.
- **Spine rail:** violet vertical rail on the left holding the logo, org navigation, and the case id written vertically.
- **Folder tabs:** top navigation on public pages reads as file-folder tabs (they are still plain links).
- **Exhibit card:** white card, manila tag with its address (E-1), mono payload with the failing line marked.
- **Verdict stamp:** wide Archivo caps in a ruled box, slightly rotated, `mix-blend-mode: multiply`. Always duplicates a text label for screen readers; never the only carrier of meaning.
- **Custody log:** ruled list, one row per stage: number, stage, input → output hash, duration, cache seal ("reused"), signed/failed.
- **Redaction bar:** solid ink bar over redacted values, with the field name.
- **Waiver slip:** the suppression form, styled as a dated slip with reason and expiry.

Never: crime-scene tape, fingerprints, police badges, handcuffs, typewriter fonts, coffee stains, paper textures as images. It is a lab report, not a crime drama.

### 4.5 Signature interaction

1. **Evidence before verdict, on screen.** On the landing and on a finished run, the exhibit appears first; the stamp lands 300 ms later (scale 1.12 → 1, rotate −9°, 160 ms). With reduced motion it simply appears.
2. **Keyable addresses** (from the Teletext challenger). Every exhibit, change and stage has a short address: `E-3`, `S-4`. Press `g` then the address to jump; `j`/`k` move through changes; `[`/`]` go to the previous/next change; `?` shows all shortcuts.
3. **Live custody** (from the broadcast challenger). While a run is live, custody rows are signed one by one from the run's real SSE events, with real timestamps. Nothing loops or fakes progress.
4. **Measured rows** (from the forge challenger). Each stage inspector opens with one before → after line: input hash → output hash, counts in and out, duration, cache hit.

### 4.6 Motion grammar

- Product screens: 150–220 ms, state changes only (stage signed, stamp landed, filter applied, toast in).
- Navigation: View Transitions between run list → run → change, with the label/exhibit tag as the shared element.
- Landing: one orchestrated moment (exhibit → stamp), and the custody line drawing as you scroll (scroll-driven animation, static fallback).
- `prefers-reduced-motion`: every animation becomes an instant state change; the logo ring never turns.

### 4.7 How far the world reaches, by surface

- **Persuade** (landing): the world owns the page: spine, folder tabs, case sheet, stamp.
- **Read** (docs, about): paper ground, Archivo, ruled sections, exhibit-style code blocks. Reading comfort first: 68ch measure, sticky contents.
- **Operate** (all signed-in screens): the world lends **type, palette, density and the one signature move** only. Layout, navigation and controls stay standard: tables with sortable headers, normal selects and inputs, tabs, breadcrumbs. Someone who uses GitHub or Vercel should know where everything is before noticing the case file.

## 5. Foundation (Phase 0)

### 5.1 Tokens and global CSS

- Rewrite `src/app/globals.css` `@theme` with the §4.2 palette as semantic tokens (`--color-ground`, `--color-sheet`, `--color-ink`, `--color-stamp`, `--color-breaking`, …) plus state tokens (hover, active, selected, disabled, focus).
- Delete `glass-panel`, `gradient-text`, `grid-bg`, the body radial gradients, and `color-scheme: dark`.
- Spacing scale on 4 px; radii small (2–6 px: paper has corners); one elevation (a 1 px ruled shadow).
- Fonts via `next/font/google` (Archivo variable with the `wdth` axis, JetBrains Mono), self-hosted at build, `display: swap`.

### 5.2 Component library (`src/components/ui/`)

Replace the class strings in `src/components/ui.ts` with typed components. Each ships every state: default, hover, focus, active, disabled, loading, error.

| Component                                           | Notes                                                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `Button`, `LinkButton`                              | primary (violet), secondary (ink outline), quiet, danger; pending spinner from `useFormStatus` |
| `Field`, `Input`, `Select`, `Textarea`, `DateInput` | label, hint, inline error, `aria-describedby`                                                  |
| `FileDrop`                                          | drag and drop + click, accepted types, size, remove; live total against 25 MiB                 |
| `VerdictChip`, `VerdictStamp`                       | chip for tables, stamp for headers; text label always present                                  |
| `ExhibitCard`                                       | tag address, origin (recorded/synthetic), highlighted payload, pinned errors, redaction bars   |
| `CustodyLog`                                        | the six stages, horizontal on wide screens, vertical below 768 px                              |
| `Tabs`                                              | keep the current WAI-ARIA keyboard behaviour                                                   |
| `DataTable`                                         | sortable headers, sticky header, row links, keyboard row focus, empty and loading rows         |
| `FilterBar`                                         | auto-applies on change, keeps state in the URL, clear-all                                      |
| `CodeBlock`                                         | server-side highlighting, copy button, line numbers, marked lines                              |
| `CopyButton`, `Kbd`, `Tooltip`, `RelativeTime`      |                                                                                                |
| `Dialog`                                            | native `<dialog>`; confirms for revoke, delete, suppress                                       |
| `Popover`, `Menu`                                   | Popover API; user menu, row actions                                                            |
| `Toast`                                             | result of server actions, `role="status"`                                                      |
| `Skeleton`, `EmptyState`, `ErrorState`              | used by every `loading.tsx` / `error.tsx`                                                      |
| `Breadcrumbs`                                       | org / project / run / change                                                                   |
| `CommandPalette`                                    | ⌘K / Ctrl+K: jump to org, project, run, change; run actions                                    |

Keep every existing `data-testid` (the Playwright suites depend on them).

### 5.3 Shells

- **Product shell** (`shell.tsx`): violet spine rail (logo, Projects, API keys, Members, Audit log; collapses to a top bar with a menu under 768 px), breadcrumbs, page title row with actions on the right, user menu (email, Sign out, Sign out everywhere). DEMO organisations get a "DEMO" stamp on the spine plus the existing banner text.
- **Public shell** (`marketing-shell.tsx` + landing header): folder-tab navigation, mobile disclosure menu, footer with the team.
- Route files for every product segment: `loading.tsx` (skeletons shaped like the page), `error.tsx` ("This case could not be opened" + retry + error id), `not-found.tsx` ("No case with this number").

## 6. Surface plans, in demo order

### 6.1 Landing `/` (Persuade)

First viewport, as in the approved sketch (`apps/web/.impeccable/mocks/decision/assigned.png`):

- Violet spine on the left; folder tabs top right (The case, How it works, Docs, About, Sign in).
- Ruled header strip: `BASE petstore.yaml 1.0.0 · HEAD 1.1.0 · ENGINE @drift/core <version> · GATE FAILED`.
- Left: headline **"No evidence, no verdict."** (copy change; see §11), one-paragraph lede, primary action **Add DRIFT to GitHub Actions** (opens the workflow YAML with a copy button), secondary **Open the live case** (the DEMO run), and the YAML snippet.
- Right: exhibit **E-1**, a real failing sample, then the BREAKING stamp landing, then the chain of custody with the real stage hashes.

**Real data, one engine.** The exhibit and hashes come from `@drift/core` run on `examples/petstore`, never typed by hand. Two options, decide in Phase 1:

- (a) a server component calls `@drift/core` at request time and caches by content hash; or
- (b) a script `apps/web/scripts/landing-cases.ts` runs the CLI on the example pairs and writes a JSON report; CI checks it is current (like `docs/EVALUATION.md`). The page shows the exact command and engine version that produced it.
  (b) is safer for the GitHub v2.0.0 → v2.1.0 and Stripe pairs, which are large.

Below the fold, in this order:

1. **Three verdicts.** Three stamps (BREAKING, RISKY, SAFE), each with a real example change from the example runs and its rule id.
2. **Chain of custody.** The six stages as a custody log; click a row to see that stage's real output for the Petstore case. The connector draws as you scroll.
3. **Try a case.** Switch between Petstore, GitHub v2.0.0 → v2.1.0 and Stripe; the exhibit, counts and gate update (from the generated reports).
4. **Into your pipeline.** GitHub Action YAML, `drift compare` and `drift run` commands, each with copy.
5. **Measured, not claimed.** Only if `docs/evaluation/*.json` has results: numbers rendered from those files with a link to `docs/EVALUATION.md`. Otherwise the section is omitted.
6. **Status line** (quiet): what works today and what is still being built, from the current copy.
7. Footer: EDI Group 4, VIT Pune, the team.

### 6.2 New run `/dashboard/[org]/[project]/runs/new` (Operate)

- Three `FileDrop` zones in a row: Old contract (base), New contract (head), Traffic (optional). File name, size, type check on drop. A meter shows the total against 25 MiB and blocks submit above it, with the `drift run` alternative.
- **Use an example**: buttons that fill base and head with the repository's example contracts (server-side, from `examples/`), so a demo starts in one click.
- **Advanced** disclosure: commit (40-char SHA, validated as you type), branch, fail on (segmented control: project policy / BREAKING / RISKY or BREAKING), seed.
- Submit shows progress, then a View Transition into the live run canvas.
- Viewers see the existing "cannot start runs" message as an empty state.

### 6.3 Run canvas `/runs/[runId]` (Operate, the centrepiece)

- **Case header:** breadcrumbs; title "Run of <project> · <branch> · <short commit>" with the id in mono below; facts row (mode, trigger, PR, re-run of); **verdict stamp** (Gate FAILED/PASSED) landing after the counts; three `VerdictChip`s with counts, suppressed count, semver; actions (Re-run, Diff, download reports).
- **Custody rail:** the six stages as a horizontal custody log with a connector that fills as each `stage.finished` event arrives; per stage: status, duration, "reused" seal on cache hits, short output hash. Elapsed time from `run.started`. Connection indicator: live / reconnecting (EventSource `error`) / ended. The logo ring turns while the run is live.
- **Inspector:** below the rail (keeps today's tabs semantics). Opens with the measured before → after row, then the existing executions table, diagnostics, artifacts (with sizes and sha256), re-run form.
- **Failed run:** the error card names the category and the next step (retry, check contract, use `drift run` for large files).
- **Exhibits (changes table):** `DataTable` with label filter chips and counts, sortable columns, `j`/`k` row navigation, Enter opens the change with a shared-element transition on its verdict chip.

### 6.4 Change detail `/changes/[changeId]` (Operate)

- Header: verdict stamp + message as the title; operation, direction, location (links to that line in the diff), change id.
- **Rule panel:** rule id, rationale, confidence, escalation and suppression notes.
- **Evidence panel:** a small evidence meter (checked vs failed, recorded vs synthetic, unknown), from the real counts.
- **Exhibits:** one `ExhibitCard` per failing example: E-1, E-2…, origin and traffic line, highlighted payload with each validation error **pinned to its line** (pointer → line mapping done in the web app from the payload JSON, not by re-running validation), redaction bars for redacted fields, "generated from the old contract" on synthetic ones.
- **Waiver slip** (suppress) in a side panel: reason, expiry date, confirm dialog stating what changes for the gate.
- Previous/next change with `[` and `]`.

### 6.5 Contract diff `/diff` (Operate)

- Server-side highlighted YAML/JSON (Shiki) in split view, unified toggle, stacked on mobile.
- Change navigator: a sticky list of changes coloured by verdict; click or `j`/`k` to scroll to one.
- Sticky change headers; "show more context" expands beyond 4 lines.
- Keep the honest "not in the old contract (it was added)" messages.

### 6.6 Run list `/dashboard/[org]/[project]` (Operate)

- Title row with **New run** and **Project settings**.
- **Gate history strip:** the last 30 runs as small pass/fail marks, from the run list itself.
- `FilterBar` (status, gate, mode, branch) applying on change, state in the URL.
- `DataTable`: relative time with exact UTC tooltip, commit + PR, branch, mode, gate stamp chip, counts in verdict inks, status with a live dot for running runs.
- Empty state: the CLI commands with copy buttons and a "Start one here" action.

### 6.7 Dashboard and org pages (Operate)

- Organisations and projects as case folders: name, slug, role, last run's gate and time.
- Create organisation / project and join with invitation as compact forms in a disclosure or dialog, with slug preview.

### 6.8 Project settings (Operate)

- Policy: segmented control for fail-on, explanation of each option, save with toast.
- Suppressions: table with reason, author, expiry countdown, expired rows greyed, revoke with confirm.
- GitHub Action setup (`action-wizard.tsx`): a three-step stepper (create key → add secret → add workflow) with copyable YAML and a checklist.

### 6.9 Org settings: API keys, members, audit (Operate)

- API keys: create in a dialog; the key is shown **once** in a reveal panel with copy and a clear warning; list shows prefix, scopes, created, last used; revoke with confirm.
- Members: role select per member with confirm on downgrade, invite with copyable link, pending invitations.
- Audit log: a timeline grouped by day with actor, action, target; filter by action type.

### 6.10 Docs, about, sign-in (Read / Operate)

- Docs: sticky contents with scroll-spy on wide screens, a contents disclosure on mobile, heading anchors, `CodeBlock` with copy, 68ch measure.
- About: what DRIFT is, how it is built (the honesty rules), and the team as custody signatures with each person's area.
- Sign in / register: a sign-in sheet on the case paper with one line on what DRIFT does; password visibility toggle; inline errors; a clear rate-limit message.

### 6.11 Global features

- Command palette (⌘K / Ctrl+K) and shortcut help (`?`).
- Toasts for every server action result.
- View Transitions between list → run → change.
- 375 px: no sideways scroll on any page (an existing test); tables become stacked rows where needed.
- Print stylesheet for the run and change pages, so a case can be printed for the panel.

## 7. Frontend engineering

- **React 19 / Next 16:** `useActionState` and `useFormStatus` for every form's pending and error state; `useOptimistic` for suppress and revoke; Suspense streaming for the report and artifact panels; route `loading.tsx`.
- **View Transitions:** check the installed Next 16 and React 19 types for the supported API (`next.config` flag and/or React's `ViewTransition`) before using it; fall back to no transition.
- **Platform CSS:** container queries for panels, `:has()` for selected rows, `@starting-style` for entry states, scroll-driven animations on the landing with `@supports` fallback.
- **CSP:** pages carry a nonce (`src/proxy.ts`). Highlighting runs on the server (no client script); no library may need `eval` or inline styles that the CSP blocks.
- **Performance budget:** landing LCP under 2.0 s on a mid laptop, near-zero client JS on public pages (server components), fonts subset and self-hosted, product route JS under 120 kB gzip each. Measured with Lighthouse in CI or by hand; the numbers go in the module doc, never invented.
- **Data rules:** product screens show real data only (the ESLint guard on module-level arrays stays). The landing reads generated reports, not typed arrays.

## 8. New dependencies (each needs its line in `docs/PLAN.md`)

| Package | Why                                                                   | Where it runs               |
| ------- | --------------------------------------------------------------------- | --------------------------- |
| `shiki` | accurate YAML/JSON highlighting for diff, change detail, docs         | server only, zero client JS |
| `cmdk`  | accessible, tested command palette instead of a hand-written combobox | client, palette only        |

Deliberately not added: a motion library (CSS, View Transitions and the Web Animations API cover the stamp and custody motion), a component kit (the world needs its own components), icon packs beyond a small hand-picked inline SVG set.

## 9. Accessibility and quality gates

- Keep axe WCAG 2 A/AA passing on every screen the browser tests visit; add the new pages to them.
- Text contrast ≥ 4.5:1 on paper for every verdict ink (hence the darker amber); stamps are decorative copies of a text label.
- Keyboard: every shortcut has a visible equivalent; the canvas tabs keep their arrow-key behaviour; focus ring in violet, 2 px, offset 3 px.
- Reduced motion respected everywhere; nothing flashes.
- Every existing `data-testid` is kept or moved with its meaning.
- Honesty: SIMULATED, DEMO and synthetic markers become stamps or tags in the world, never smaller or quieter than today.

## 10. Roadmap

Each phase ends with: tests added or updated, `pnpm turbo run typecheck lint test build` green, `docs/modules/web.md` updated (with "questions an examiner might ask"), small Conventional Commits. Owner: P1 (web UI) leads; P4 for report, classify and gate presentation; P3 for SSE and run data; P2 for auth and keys screens.

| Phase                             | Work                                                                                                                                                                           | Done when                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **0. Environment and foundation** | Free disk space and start Docker so the product screens can run locally; seed the DEMO org. Tokens, fonts, `ui/` components, both shells, `loading`/`error`/`not-found` files. | Every existing page renders in the new shell with no layout regressions; e2e and axe suites pass.                                        |
| **1. Landing**                    | §6.1 with the generated example reports.                                                                                                                                       | First viewport matches the approved sketch at 1440 px; 375 px has no sideways scroll; the exhibit and hashes are traceable to a command. |
| **2. Demo path**                  | New run, run canvas (custody rail, live SSE states, stamp), change detail (exhibits, pinned errors), diff (highlighting, navigator).                                           | A full live demo works end to end: example contracts → live run → failed gate → exhibit → diff line, by keyboard alone too.              |
| **3. Rest of product**            | Run list, dashboard, org pages, project settings, keys, members, audit, command palette, toasts.                                                                               | Every signed-in route uses the new components; no `ui.ts` strings left.                                                                  |
| **4. Read pages and delight**     | Docs, about, sign-in/register; print stylesheet; optional dark "after hours" theme for product screens.                                                                        | Docs scroll-spy and copy work; print of a run is legible.                                                                                |
| **5. Finish**                     | Impeccable finish review of the built pages, fix round, DESIGN.md written from the built system, critique re-run.                                                              | Finish review verdict "ship"; DESIGN.md and `.impeccable/design.json` exist.                                                             |

## 11. Open decisions for the team

1. **Light ground.** Chosen for projectors and daylight. Some developers prefer dark; Phase 4 can add a dark theme for product screens only. Agree?
2. **Label shades.** Red, amber and green stay, retuned for paper (§4.2). Confirm this keeps the brand commitment.
3. **Headline copy.** "No evidence, no verdict." replaces "Block breaking API changes with evidence." on the landing. The current line can stay as the lede. **Decided 2026-12-11: approved.**
4. **Poppins → Archivo.** Poppins is not a brand commitment, but confirm.
5. **Landing data source.** Option (a) request-time engine call, or (b) generated reports checked in CI (recommended). **Decided 2026-12-11: (b).** `apps/web/scripts/landing-cases.ts` runs the built CLI on the example pairs and writes `src/generated/landing-cases.json`; CI runs it with `--check`.
6. **Time budget.** If the final demo date is close, ship Phases 0–2 and leave 3–4 in the current components re-skinned by the new tokens.

## 12. Files produced by this planning round

- This plan: `docs/design/REDESIGN_PLAN.md`.
- Approved first-viewport sketch and the two alternatives: `apps/web/.impeccable/mocks/decision/{assigned,model-pick,canon}.{html,png}` (sample content in the sketches is invented and marked SYNTHETIC SKETCH; the build uses real engine output).
- `.claude/launch.json`: added a `web-built` entry that serves the existing production build.
