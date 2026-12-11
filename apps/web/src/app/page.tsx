import type { EvidenceStatus, Severity, StageName } from "@drift/report-schema";
import { Exhibit } from "@/components/landing/exhibit";
import { CaseSwitcher } from "@/components/landing/case-switcher";
import { Logo } from "@/components/logo";
import { PublicHeader } from "@/components/public-header";
import { LinkButton } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { VerdictStamp } from "@/components/ui/verdict";
import generated from "@/generated/landing-cases.json";
import type { LandingCase, LandingData, LandingStage } from "@/lib/landing-cases";

/*
 * The landing page (REDESIGN_PLAN §6.1). Every result on it, from the exhibit and the stage hashes to the counts
 * and the measured accuracy, comes from src/generated/landing-cases.json, which scripts/landing-cases.ts writes from
 * the drift CLI's real output and the committed bench results; CI checks the file is current. Nothing is typed in.
 */
const data = generated as LandingData;
function first(cases: LandingCase[]): LandingCase {
  const [item] = cases;
  if (item === undefined) throw new Error("src/generated/landing-cases.json has no cases");
  return item;
}
const lead = first(data.cases);

const REPOSITORY = "https://github.com/Yugvyas10/DRIFT1.2version";

const WORKFLOW = `name: API contract
on:
  pull_request:
    paths: ["openapi.yaml"]

permissions:
  contents: read
  pull-requests: write # for the pull-request comment

jobs:
  drift:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: Yugvyas10/DRIFT1.2version/packages/github-action@<commit-sha> # pin to a full commit SHA
        with:
          spec: openapi.yaml
          # traffic: traffic.jsonl # recorded traffic, redacted before use`;

const STEP = `- uses: Yugvyas10/DRIFT1.2version/packages/github-action@<commit-sha>
  with:
    spec: openapi.yaml`;

const COMPARE = `drift compare \\
  --base origin/main:openapi.yaml \\
  --head openapi.yaml \\
  --traffic traffic.jsonl \\
  --format console,html,sarif --out drift-report`;

const RUN = `DRIFT_API_KEY=drift_… drift run \\
  --base old.yaml \\
  --head openapi.yaml \\
  --project <slug> --api-url <url>`;

const LABEL_MEANING: Record<Severity, string> = {
  BREAKING: "Proven with evidence: a sample the old contract accepts is rejected by the new one.",
  RISKY: "Structurally dangerous, not proven. Missing evidence never turns into SAFE.",
  SAFE: "Compatible in its direction, such as a new optional field or a new accepted value.",
};

const EVIDENCE: Record<EvidenceStatus, string> = {
  failing: "Failing sample found",
  passing: "Samples checked, none failed",
  no_samples: "No sample reached it",
  not_verifiable: "Cannot be checked with samples",
};

const STAGE_LABEL: Record<StageName, string> = {
  "ingest.base": "Ingest · base",
  "ingest.head": "Ingest · head",
  diff: "Diff",
  corpus: "Corpus",
  verify: "Verify",
  classify: "Classify",
};

/** The engine's six stages; Ingest runs once per contract, so it carries two hashes. */
const ENGINE_STAGES: { name: string; stages: StageName[]; detail: string }[] = [
  {
    name: "Ingest",
    stages: ["ingest.base", "ingest.head"],
    detail:
      "Load OpenAPI 3.0 or 3.1 from YAML or JSON, report errors with file, line and column, resolve $refs without fetching remote URLs, and normalise both contracts.",
  },
  {
    name: "Diff",
    stages: ["diff"],
    detail:
      "Record every change with its location and direction: what the server accepts (request) or what it returns (response).",
  },
  {
    name: "Corpus",
    stages: ["corpus"],
    detail:
      "Stream recorded traffic with secrets redacted by default, and generate seeded, clearly labelled samples from the old contract.",
  },
  {
    name: "Verify",
    stages: ["verify"],
    detail:
      "Validate every sample against both contracts. A sample the old contract accepts and the new one rejects is evidence of a break.",
  },
  {
    name: "Classify",
    stages: ["classify"],
    detail:
      "Apply versioned rules to each change and its evidence, with a rule id, a rationale and a confidence derived from coverage.",
  },
  {
    name: "Report & Gate",
    stages: [],
    detail: "Write console, JSON, HTML, Markdown, SARIF and JUnit reports, and exit non-zero when the gate fails.",
  },
];

const TEAM = ["Prathamesh Yewale", "Yug Vyas", "Tanishq Chavan", "Pruthvi Gangapure"] as const;

function shortHash(hash: string): string {
  return `${hash.slice(0, 8)}…${hash.slice(-4)}`;
}

function basename(file: string): string {
  return file.slice(file.lastIndexOf("/") + 1);
}

function stageOf(item: LandingCase, name: StageName): LandingStage | undefined {
  return item.stages.find((stage) => stage.stage === name);
}

function gateSentence(item: LandingCase): string {
  return item.gate.passed
    ? `Gate (fail on ${item.gate.failOn}) passed: drift compare exits 0.`
    : `Gate (fail on ${item.gate.failOn}) failed: drift compare exits 1, so the pipeline step fails and the merge is blocked.`;
}

function percent(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function SectionHeading({ id, title, children }: { id: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="border-t-2 border-ink pt-5">
      <h2 id={id} className="font-semiwide text-3xl font-extrabold tracking-tight sm:text-4xl">
        {title}
      </h2>
      {children !== undefined && <p className="mt-3 max-w-[68ch] leading-relaxed text-ink-2">{children}</p>}
    </div>
  );
}

/** The hero's chain of custody: each stage's content-addressed output hash, then the gate. */
function CustodyLog({ item }: { item: LandingCase }) {
  return (
    <div>
      <h2 className="text-xs font-bold tracking-[0.14em] text-ink-2 uppercase">Chain of custody</h2>
      <ol className="mt-2 border-t-[1.5px] border-ink text-sm">
        {item.stages.map((stage, index) => (
          <li
            key={stage.stage}
            className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-rule py-1.5"
          >
            <span className="font-mono text-xs text-ink-2">{index + 1}</span>
            <span className="font-medium">{STAGE_LABEL[stage.stage]}</span>
            <span className="font-mono text-xs text-ink-2" title={stage.hash}>
              sha256 {shortHash(stage.hash)}
            </span>
          </li>
        ))}
        <li className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-baseline gap-3 border-b border-rule py-1.5">
          <span className="font-mono text-xs text-ink-2">{item.stages.length + 1}</span>
          <span className="font-medium">Gate · fail on {item.gate.failOn}</span>
          <span className={`font-bold tracking-wide ${item.gate.passed ? "text-safe" : "text-breaking"}`}>
            {item.gate.passed ? "PASSED" : "FAILED"}
          </span>
        </li>
      </ol>
    </div>
  );
}

export default function HomePage() {
  const measured = data.measured;
  return (
    <div className="lg:pl-[92px]">
      {/* The spine rail of the case file; decorative, so it is hidden from assistive technology. */}
      <aside
        aria-hidden="true"
        className="fixed inset-y-0 left-0 z-30 hidden w-[92px] flex-col items-center bg-stamp py-6 text-white lg:flex"
      >
        <Logo className="size-10" tone="mono" />
        <p className="mt-auto rotate-180 font-mono text-xs font-semibold tracking-[0.18em] text-stamp-tint uppercase [writing-mode:vertical-rl]">
          Case · {lead.title}
        </p>
      </aside>

      <PublicHeader
        homeHref="#top"
        current="#top"
        mark={false}
        width="max-w-7xl"
        links={[
          { label: "The case", href: "#top" },
          { label: "How it works", href: "#how-it-works" },
          { label: "Docs", href: "/docs" },
          { label: "About", href: "/about" },
        ]}
      />

      <main id="top">
        <section aria-labelledby="hero-heading" className="border-b border-rule bg-sheet">
          <div className="border-b border-rule">
            <dl className="mx-auto flex max-w-7xl flex-wrap gap-x-8 gap-y-1 px-5 py-3 font-mono text-xs text-ink-2 sm:px-8 sm:text-[13px]">
              <div className="flex gap-2">
                <dt>BASE</dt>
                <dd className="font-semibold text-ink">
                  {basename(lead.base.file)} {lead.base.version}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt>HEAD</dt>
                <dd className="font-semibold text-ink">
                  {basename(lead.head.file)} {lead.head.version}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt>ENGINE</dt>
                <dd className="font-semibold text-ink">
                  {lead.engine.name} {lead.engine.version} · rules {lead.rulesVersion}
                </dd>
              </div>
              <div className="flex gap-2">
                <dt>GATE</dt>
                <dd className={`font-bold ${lead.gate.passed ? "text-safe" : "text-breaking"}`}>
                  {lead.gate.passed ? "PASSED" : "FAILED"}
                </dd>
              </div>
            </dl>
          </div>

          <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <div className="px-5 pt-10 pb-12 sm:px-8 lg:pt-12 lg:pr-12">
              <h1
                id="hero-heading"
                className="font-semiwide text-[2.75rem] leading-[0.98] font-extrabold tracking-[-0.01em] sm:text-6xl xl:text-[4.75rem]"
              >
                No evidence, <span className="block text-stamp">no verdict.</span>
              </h1>
              <p className="mt-6 max-w-[34em] text-lg leading-relaxed text-ink-2 sm:text-xl">
                DRIFT compares the old and new OpenAPI contract in your CI pipeline and fails the merge only when it can
                show a request or response that breaks.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <LinkButton href="#pipeline" className="px-6 py-3.5 text-base">
                  Add DRIFT to GitHub Actions
                </LinkButton>
                <LinkButton href="/dashboard" variant="secondary" className="px-6 py-3.5 text-base">
                  Open the live case
                </LinkButton>
              </div>
              <p className="mt-3 text-sm text-ink-2">
                The live case is a run in the DEMO organisation; sign in to open it.
              </p>
              <CodeBlock label="Workflow step" className="mt-6 max-w-xl">
                {STEP}
              </CodeBlock>
            </div>

            <div className="space-y-12 border-rule px-5 pt-8 pb-10 sm:px-8 lg:border-l lg:pt-12 lg:pl-10">
              {lead.exhibit !== null && <Exhibit exhibit={lead.exhibit} />}
              <CustodyLog item={lead} />
            </div>
          </div>
        </section>

        <section aria-labelledby="verdicts-heading" className="mx-auto max-w-7xl scroll-mt-20 px-5 py-20 sm:px-8">
          <SectionHeading id="verdicts-heading" title="Three labels, one rule: no evidence, no BREAKING.">
            Every change gets exactly one label, with the rule that produced it and the reason. These three are from the{" "}
            {lead.title} case above.
          </SectionHeading>
          <ol className="mt-10 border-t border-rule">
            {lead.verdicts.map((verdict) => (
              <li
                key={verdict.severity}
                className="grid gap-x-8 gap-y-3 border-b border-rule py-7 md:grid-cols-[12rem_minmax(0,1fr)_11rem]"
              >
                <div>
                  <VerdictStamp severity={verdict.severity} size="md" />
                  <p className="mt-3 text-sm leading-relaxed text-ink-2">{LABEL_MEANING[verdict.severity]}</p>
                </div>
                <div>
                  <p className="font-semibold">{verdict.message}</p>
                  <p className="mt-1 text-ink-2">{verdict.rationale}</p>
                  <p className="mt-2 font-mono text-xs break-all text-ink-2">{verdict.ruleId}</p>
                </div>
                <p className="text-sm md:text-right">
                  <span className="block text-xs font-bold tracking-[0.12em] text-ink-2 uppercase">Evidence</span>
                  {EVIDENCE[verdict.evidence as EvidenceStatus]}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="how-it-works"
          aria-labelledby="how-heading"
          className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-20 sm:px-8"
        >
          <SectionHeading id="how-heading" title="Chain of custody">
            Six stages, each a pure function with a typed, content-addressed output, so any stage can be re-run with new
            inputs while reusing the ones before it. Open a stage to see what it produced for the {lead.title} case.
          </SectionHeading>
          <ol className="relative mt-10">
            <span aria-hidden="true" className="absolute top-5 bottom-5 left-[1.1875rem] w-px bg-rule">
              <span className="custody-fill block size-full bg-stamp" />
            </span>
            {ENGINE_STAGES.map((engineStage, index) => {
              const stages = engineStage.stages
                .map((name) => stageOf(lead, name))
                .filter((stage) => stage !== undefined);
              const facts = stages.length === 0 ? [gateSentence(lead)] : stages.flatMap((stage) => stage.facts);
              return (
                <li key={engineStage.name} className="relative pl-14">
                  <span
                    aria-hidden="true"
                    className="absolute top-3 left-0 grid size-10 place-items-center rounded-full border-[1.5px] border-stamp bg-ground font-mono text-sm font-semibold text-stamp"
                  >
                    {index + 1}
                  </span>
                  <details className="group border-b border-rule">
                    <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-5 [&::-webkit-details-marker]:hidden">
                      <span className="text-xl font-bold">
                        <span className="sr-only">Stage {index + 1}: </span>
                        {engineStage.name}
                      </span>
                      <span className="flex items-baseline gap-4 font-mono text-xs text-ink-2">
                        {stages.length === 0 ? (
                          <span className={lead.gate.passed ? "text-safe" : "font-bold text-breaking"}>
                            gate {lead.gate.passed ? "passed" : "failed"}
                          </span>
                        ) : (
                          stages.map((stage) => <span key={stage.stage}>{shortHash(stage.hash)}</span>)
                        )}
                        <svg
                          viewBox="0 0 16 16"
                          className="size-3.5 self-center transition-transform duration-200 group-open:rotate-90"
                          aria-hidden="true"
                        >
                          <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" />
                        </svg>
                      </span>
                    </summary>
                    <div className="grid gap-6 pb-6 md:grid-cols-2">
                      <p className="leading-relaxed text-ink-2">{engineStage.detail}</p>
                      <div className="space-y-3 text-sm">
                        <ul className="space-y-1.5">
                          {facts.map((fact) => (
                            <li key={fact}>{fact}</li>
                          ))}
                        </ul>
                        {stages.map((stage) => (
                          <p key={stage.stage} className="font-mono text-xs break-all text-ink-2">
                            {STAGE_LABEL[stage.stage]} output · sha256 {stage.hash}
                          </p>
                        ))}
                      </div>
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="try-heading" className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-20 sm:px-8">
          <SectionHeading id="try-heading" title="Try a case">
            The example contracts in the repository, compared by the same engine. Switch cases to see the exhibit,
            counts and gate change.
          </SectionHeading>
          <div className="mt-10">
            <CaseSwitcher cases={data.cases} />
          </div>
        </section>

        <section
          id="pipeline"
          aria-labelledby="pipeline-heading"
          className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-20 sm:px-8"
        >
          <SectionHeading id="pipeline-heading" title="Into your pipeline">
            The GitHub Action comments on the pull request and fails the check when the gate fails. The same engine runs
            from a terminal, or on the platform, where you can follow the run live.
          </SectionHeading>
          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
            <CodeBlock label=".github/workflows/api-contract.yml">{WORKFLOW}</CodeBlock>
            <div className="space-y-8">
              <div className="space-y-2">
                <h3 className="font-bold">In a terminal</h3>
                <CodeBlock label="Terminal">{COMPARE}</CodeBlock>
              </div>
              <div className="space-y-2">
                <h3 className="font-bold">On the platform</h3>
                <CodeBlock label="Terminal">{RUN}</CodeBlock>
              </div>
            </div>
          </div>
        </section>

        {measured !== null && (
          <section aria-labelledby="measured-heading" className="mx-auto max-w-7xl scroll-mt-20 px-5 pb-20 sm:px-8">
            <SectionHeading id="measured-heading" title="Measured, not claimed">
              DRIFT compared each spec with a mutant changed in one place, labelled breaking or safe by the operator
              that made it. There was no traffic, so all evidence was synthetic. Specs {measured.specs.join(", ")};
              seeds {measured.seeds.join(", ")}; engine {measured.engineVersion}, measured on {measured.measuredOn}.
            </SectionHeading>
            <div className="mt-10 overflow-x-auto">
              <table className="w-full min-w-[36rem] border-t-[1.5px] border-ink text-left">
                <caption className="sr-only">DRIFT&apos;s labels on labelled mutations</caption>
                <thead className="text-xs font-bold tracking-[0.12em] text-ink-2 uppercase">
                  <tr className="border-b border-rule">
                    <th scope="col" className="py-3 pr-4">
                      Mutations
                    </th>
                    <th scope="col" className="py-3 pr-4 text-right">
                      BREAKING
                    </th>
                    <th scope="col" className="py-3 pr-4 text-right">
                      RISKY
                    </th>
                    <th scope="col" className="py-3 text-right">
                      SAFE or nothing
                    </th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  <tr className="border-b border-rule">
                    <th scope="row" className="py-4 pr-4 font-sans font-semibold">
                      {measured.breaking.total} breaking
                    </th>
                    <td className="py-4 pr-4 text-right">{measured.breaking.proven} proven</td>
                    <td className="py-4 pr-4 text-right">{measured.breaking.flagged} flagged</td>
                    <td className="py-4 text-right">{measured.breaking.missed} missed</td>
                  </tr>
                  <tr className="border-b border-rule">
                    <th scope="row" className="py-4 pr-4 font-sans font-semibold">
                      {measured.safe.total} safe
                    </th>
                    <td className="py-4 pr-4 text-right">{measured.safe.falseBreaking} wrong</td>
                    <td className="py-4 pr-4 text-right">{measured.safe.flagged} over-cautious</td>
                    <td className="py-4 text-right">{measured.safe.clean} correct</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-6 max-w-[68ch] leading-relaxed">
              BREAKING precision <strong className="font-mono">{percent(measured.precision)}</strong>, recall{" "}
              <strong className="font-mono">{percent(measured.recall)}</strong>
              {measured.breaking.missed === 0
                ? ": every breaking mutation it did not prove was labelled RISKY, none SAFE. "
                : `; ${String(measured.breaking.missed)} breaking mutations were missed. `}
              <a href={`${REPOSITORY}/blob/master/docs/EVALUATION.md`} className="font-semibold text-stamp underline">
                Every mutation and the performance results
              </a>
              .
            </p>
          </section>
        )}

        <section aria-label="Project status" className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
          <p className="max-w-[68ch] border-t border-rule pt-5 text-sm leading-relaxed text-ink-2">
            <span className="font-semibold text-ink">DRIFT is in development.</span> The engine, the{" "}
            <code className="font-mono text-ink">drift</code> command, the GitHub Action and the platform work today:
            upload runs or run them on the platform, follow them live and re-run a stage with new inputs. The GitHub App
            is still being built.
          </p>
        </section>
      </main>

      <footer className="border-t border-rule bg-sheet">
        <div className="mx-auto flex max-w-7xl flex-col gap-2 px-5 py-8 text-sm text-ink-2 sm:flex-row sm:justify-between sm:px-8">
          <p>DRIFT · EDI Group 4, Vishwakarma Institute of Technology, Pune</p>
          <p>{TEAM.join(" · ")}</p>
        </div>
      </footer>
    </div>
  );
}
