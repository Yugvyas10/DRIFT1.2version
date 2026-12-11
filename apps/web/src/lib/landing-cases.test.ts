import { readFileSync } from "node:fs";
import { Report } from "@drift/report-schema";
import { describe, expect, it } from "vitest";
import generated from "../generated/landing-cases.json";
import { LANDING_CASE_INPUTS, landingCase, landingCommand, landingMeasured, type LandingData } from "./landing-cases";

const committed = generated as LandingData;

// The golden report of `drift compare` on Petstore v1 → v2-breaking (core's golden tests keep it current).
const golden = Report.parse(
  JSON.parse(readFileSync(new URL("../../../../examples/petstore/expected.json", import.meta.url), "utf8"))
);
const breaking = LANDING_CASE_INPUTS.find((input) => input.id === "petstore-breaking");
if (breaking === undefined) throw new Error("the petstore-breaking case is missing");

describe("landingCase", () => {
  const result = landingCase(breaking, golden);

  it("titles the case from the two contracts, not by hand", () => {
    expect(result.title).toBe(`Petstore ${golden.base.version} → ${golden.head.version}`);
  });

  it("keeps the report's gate, counts, engine and the six stage hashes", () => {
    expect(result.gate).toEqual({ failOn: "breaking", passed: false });
    expect(result.summary).toEqual({ breaking: 7, risky: 1, safe: 6, suppressed: 0 });
    expect(result.engine).toEqual(golden.engine);
    expect(result.stages.map((s) => s.stage)).toEqual([
      "ingest.base",
      "ingest.head",
      "diff",
      "corpus",
      "verify",
      "classify",
    ]);
    expect(result.stages.every((s) => /^[0-9a-f]{64}$/.test(s.hash))).toBe(true);
  });

  it("says what each stage produced, from the report's own counts", () => {
    const facts = Object.fromEntries(result.stages.map((s) => [s.stage, s.facts]));
    expect(facts["ingest.base"]).toEqual([
      `examples/petstore/v1.yaml: OpenAPI ${golden.base.oasVersion}, ${String(golden.base.operations)} operations`,
    ]);
    expect(facts.diff).toEqual([`${String(golden.changes.length)} changes between the two contracts`]);
    expect(facts.corpus?.[2]).toBe(
      `${String(golden.corpus.redaction.values)} values redacted in ${String(golden.corpus.redaction.samples)} samples`
    );
    expect(facts.classify).toEqual(["7 BREAKING, 1 RISKY, 6 SAFE · semver major"]);
  });

  it("picks a recorded failing body sample whose error points at a value it can mark", () => {
    expect(result.exhibit).toMatchObject({
      ruleId: "DRIFT-REQ-SCHEMA-ENUM-VALUE-REMOVED",
      request: "POST /v1/pets",
      origin: "recorded",
      pointer: "/status",
      redacted: ["/ownerEmail"],
    });
    const body = result.exhibit?.body as Record<string, unknown>;
    expect(body.status).toBe("pending");
    // Redacted values stay redacted: the page never sees the original.
    expect(body.ownerEmail).toBe("[REDACTED:email]");
  });

  it("skips a missing required property, which has no line to mark", () => {
    const required = golden.changes.find((c) => c.ruleId === "DRIFT-REQ-SCHEMA-PROPERTY-ADDED-REQUIRED");
    expect(required?.severity).toBe("BREAKING");
    expect(result.exhibit?.changeId).not.toBe(required?.id);
  });

  it("shows one change per label, BREAKING being the exhibit's change", () => {
    expect(result.verdicts.map((v) => v.severity)).toEqual(["BREAKING", "RISKY", "SAFE"]);
    expect(result.verdicts[0]?.changeId).toBe(result.exhibit?.changeId);
  });

  it("has no exhibit and no BREAKING verdict when nothing fails", () => {
    const passing = landingCase(breaking, {
      ...golden,
      changes: golden.changes.filter((c) => c.severity === "SAFE"),
    });
    expect(passing.exhibit).toBeNull();
    expect(passing.verdicts.map((v) => v.severity)).toEqual(["SAFE"]);
  });

  it("names the exact command, with the pinned date", () => {
    expect(landingCommand(breaking)).toBe(
      [
        "drift compare",
        "--base examples/petstore/v1.yaml",
        "--head examples/petstore/v2-breaking.yaml",
        "--traffic examples/petstore/traffic.jsonl",
        "--as-of 2026-09-28",
        "--no-cache",
        "--format json",
      ].join(" \\\n  ")
    );
  });

  it("matches the committed file for the golden report (landing:check covers the rest)", () => {
    expect(committed.cases.find((c) => c.id === "petstore-breaking")).toEqual(JSON.parse(JSON.stringify(result)));
  });
});

describe("landingMeasured", () => {
  const file = {
    kind: "drift-mutations/v1",
    engineVersion: "0.0.0",
    generatedAt: "2026-09-30T04:45:30.352Z",
    seeds: [0],
    specs: ["petstore-v1"],
    summary: {
      breaking: { total: 2, proven: 1, flagged: 1, missed: 0 },
      safe: { total: 1, falseBreaking: 0, flagged: 0, clean: 1 },
      precision: 1,
      recall: 0.5,
    },
  };

  it("copies the bench summary and the day it was measured", () => {
    expect(landingMeasured("m.json", file)).toMatchObject({ measuredOn: "2026-09-30", precision: 1, recall: 0.5 });
  });

  it("refuses a file of another kind", () => {
    expect(() => landingMeasured("m.json", { ...file, kind: "drift-perf/v1" })).toThrow(/expected drift-mutations\/v1/);
  });

  it("matches the committed bench results", () => {
    expect(committed.measured?.source).toBe("docs/evaluation/mutations.json");
  });
});
