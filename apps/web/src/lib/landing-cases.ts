import type { Report, Severity, StageName } from "@drift/report-schema";

/**
 * The landing page's examples (REDESIGN_PLAN §6.1, decision 5b). Nothing here is typed by hand:
 * `scripts/landing-cases.ts` runs the built `drift` CLI on each pair below and keeps what the page shows from its
 * JSON report; CI runs the script with `--check`, so the committed file cannot drift from the engine.
 */
export interface LandingCaseInput {
  id: string;
  /** `drift compare` arguments, paths relative to the repository root. `--as-of` is pinned so the output is stable. */
  args: string[];
}

export const LANDING_CASE_INPUTS: LandingCaseInput[] = [
  {
    id: "petstore-breaking",
    args: [
      "--base",
      "examples/petstore/v1.yaml",
      "--head",
      "examples/petstore/v2-breaking.yaml",
      "--traffic",
      "examples/petstore/traffic.jsonl",
      "--as-of",
      "2026-09-28",
      "--no-cache",
    ],
  },
  {
    id: "petstore-additive",
    args: [
      "--base",
      "examples/petstore/v1.yaml",
      "--head",
      "examples/petstore/v2-additive.yaml",
      "--traffic",
      "examples/petstore/traffic.jsonl",
      "--as-of",
      "2026-09-28",
      "--no-cache",
    ],
  },
];

/** A failing sample, shown as the exhibit: the body the old contract accepts and the new one rejects. */
export interface LandingExhibit {
  changeId: string;
  ruleId: string;
  message: string;
  /** "POST /pets" as the sample sent it. */
  request: string;
  origin: "recorded" | "synthetic";
  /** Line in the traffic file, for a recorded sample. */
  line: number | null;
  body: unknown;
  /** The JSON pointer inside `body` that the new contract rejects, e.g. "/status". */
  pointer: string;
  error: string;
  /** Pointers inside `body` whose values were redacted. */
  redacted: string[];
}

export interface LandingVerdict {
  severity: Severity;
  changeId: string;
  ruleId: string;
  message: string;
  rationale: string;
  evidence: string;
}

export interface LandingStage {
  stage: StageName;
  hash: string;
  /** What the report records about this stage's output, in words. */
  facts: string[];
}

export interface LandingCase {
  id: string;
  /** "Petstore 1.0.0 → 2.0.0", from the two contracts. */
  title: string;
  command: string;
  engine: { name: string; version: string };
  rulesVersion: string;
  base: { file: string; title: string; version: string };
  head: { file: string; title: string; version: string };
  gate: { failOn: string; passed: boolean };
  summary: { breaking: number; risky: number; safe: number; suppressed: number };
  semver: string;
  stages: LandingStage[];
  exhibit: LandingExhibit | null;
  /** The first change of each label the run produced, BREAKING first. */
  verdicts: LandingVerdict[];
}

/** The command a reader can run from the repository root to get the same report. */
export function landingCommand(input: LandingCaseInput): string {
  // One option per line (with its value), as a shell continues lines ending in a backslash.
  const options: string[][] = [];
  for (const arg of [...input.args, "--format", "json"]) {
    const last = options.at(-1);
    if (arg.startsWith("--") || last === undefined) options.push([arg]);
    else last.push(arg);
  }
  return ["drift compare", ...options.map((option) => option.join(" "))].join(" \\\n  ");
}

/** The value at a JSON pointer ("/a/0/b"), or undefined. */
function at(value: unknown, pointer: string): unknown {
  let current = value;
  for (const raw of pointer.split("/").slice(1)) {
    const key = raw.replaceAll("~1", "/").replaceAll("~0", "~");
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

/**
 * The exhibit: the first BREAKING change with a failing sample whose first error points at a value present in the
 * request or response body, so the page can mark that line. A missing property has no line to mark, so it is
 * skipped. Recorded samples come before synthetic ones.
 */
function exhibitOf(report: Report): LandingExhibit | null {
  const candidates = report.changes
    .filter((change) => change.severity === "BREAKING")
    .flatMap((change) => change.evidence.examples.map((example) => ({ change, example })))
    .sort((a, b) => Number(a.example.origin === "synthetic") - Number(b.example.origin === "synthetic"));
  for (const { change, example } of candidates) {
    const payload = example.payload as { method?: string; path?: string; body?: unknown };
    const error = example.errors[0];
    if (!error?.pointer.startsWith("/body/")) continue;
    const pointer = error.pointer.slice("/body".length);
    if (at(payload.body, pointer) === undefined) continue;
    return {
      changeId: change.id,
      ruleId: change.ruleId,
      message: change.message,
      request: `${payload.method ?? ""} ${payload.path ?? ""}`.trim(),
      origin: example.origin,
      line: example.line ?? null,
      body: payload.body,
      pointer,
      error: error.message,
      redacted: example.redacted.filter((p) => p.startsWith("/body/")).map((p) => p.slice("/body".length)),
    };
  }
  return null;
}

const ORDER: Severity[] = ["BREAKING", "RISKY", "SAFE"];

function verdictsOf(report: Report, exhibit: LandingExhibit | null): LandingVerdict[] {
  return ORDER.flatMap((severity) => {
    const ofSeverity = report.changes.filter((change) => change.severity === severity);
    // BREAKING shows the exhibit's change, so the verdict and the evidence above it match.
    const change = ofSeverity.find((c) => c.id === exhibit?.changeId) ?? ofSeverity[0];
    if (change === undefined) return [];
    return [
      {
        severity,
        changeId: change.id,
        ruleId: change.ruleId,
        message: change.message,
        rationale: change.rationale,
        evidence: change.evidence.status,
      },
    ];
  });
}

function plural(count: number, one: string, many = `${one}s`): string {
  return `${String(count)} ${count === 1 ? one : many}`;
}

function factsOf(report: Report, stage: StageName): string[] {
  const { corpus } = report;
  switch (stage) {
    case "ingest.base":
    case "ingest.head": {
      const spec = stage === "ingest.base" ? report.base : report.head;
      return [`${spec.file}: OpenAPI ${spec.oasVersion}, ${plural(spec.operations, "operation")}`];
    }
    case "diff":
      return [plural(report.changes.length, "change") + " between the two contracts"];
    case "corpus":
      return [
        `${plural(corpus.recorded.read, "recorded line")} read, ${String(corpus.recorded.malformed)} unreadable and skipped, ${String(corpus.recorded.sampled)} kept`,
        `${plural(corpus.synthetic.generated, "synthetic sample")} generated from the old contract (seed ${String(corpus.synthetic.seed)})`,
        `${plural(corpus.redaction.values, "value")} redacted in ${plural(corpus.redaction.samples, "sample")}`,
      ];
    case "verify": {
      let checked = 0;
      let failed = 0;
      for (const change of report.changes) {
        checked += change.evidence.checked.recorded + change.evidence.checked.synthetic;
        failed += change.evidence.failed.recorded + change.evidence.failed.synthetic;
      }
      return [`${plural(checked, "sample check")} against both contracts, ${String(failed)} failing under the new one`];
    }
    case "classify": {
      const { breaking, risky, safe } = report.summary;
      return [`${String(breaking)} BREAKING, ${String(risky)} RISKY, ${String(safe)} SAFE · semver ${report.semver}`];
    }
  }
}

/** What the landing page shows of one report. Pure: the same report always gives the same case. */
export function landingCase(input: LandingCaseInput, report: Report): LandingCase {
  const exhibit = exhibitOf(report);
  return {
    id: input.id,
    title: `${report.base.title} ${report.base.version} → ${report.head.version}`,
    command: landingCommand(input),
    engine: { name: report.engine.name, version: report.engine.version },
    rulesVersion: report.rules.version,
    base: { file: report.base.file, title: report.base.title, version: report.base.version },
    head: { file: report.head.file, title: report.head.title, version: report.head.version },
    gate: { failOn: report.gate.failOn, passed: report.gate.passed },
    summary: { ...report.summary },
    semver: report.semver,
    stages: report.stages.map(({ stage, hash }) => ({ stage, hash, facts: factsOf(report, stage) })),
    exhibit,
    verdicts: verdictsOf(report, exhibit),
  };
}

/**
 * The accuracy results the landing page quotes ("Measured, not claimed"), copied from `packages/bench` output
 * (`docs/evaluation/mutations.json`) and never typed by hand (CLAUDE.md).
 */
export interface LandingMeasured {
  source: string;
  engineVersion: string;
  /** The day the benchmark ran (YYYY-MM-DD). */
  measuredOn: string;
  specs: string[];
  seeds: number[];
  breaking: { total: number; proven: number; flagged: number; missed: number };
  safe: { total: number; falseBreaking: number; flagged: number; clean: number };
  precision: number;
  recall: number;
}

interface MutationsFile {
  kind: string;
  engineVersion: string;
  generatedAt: string;
  seeds: number[];
  specs: string[];
  summary: { breaking: LandingMeasured["breaking"]; safe: LandingMeasured["safe"]; precision: number; recall: number };
}

/** The summary of a `drift-mutations/v1` file; refuses any other kind, so a format change fails the generator. */
export function landingMeasured(source: string, file: MutationsFile): LandingMeasured {
  if (file.kind !== "drift-mutations/v1") throw new Error(`${source}: expected drift-mutations/v1, got ${file.kind}`);
  const { breaking, safe, precision, recall } = file.summary;
  return {
    source,
    engineVersion: file.engineVersion,
    measuredOn: file.generatedAt.slice(0, 10),
    specs: file.specs,
    seeds: file.seeds,
    breaking: { total: breaking.total, proven: breaking.proven, flagged: breaking.flagged, missed: breaking.missed },
    safe: { total: safe.total, falseBreaking: safe.falseBreaking, flagged: safe.flagged, clean: safe.clean },
    precision,
    recall,
  };
}

/** The generated file (`src/generated/landing-cases.json`). `measured` is null when no benchmark results exist. */
export interface LandingData {
  cases: LandingCase[];
  measured: LandingMeasured | null;
}
