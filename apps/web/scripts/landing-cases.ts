/**
 * The landing page's examples (REDESIGN_PLAN §6.1, decision 5b): runs the built `drift` CLI on each example pair in
 * `src/lib/landing-cases.ts` and writes what the page shows to `src/generated/landing-cases.json`, with the summary of
 * the committed benchmark results (`docs/evaluation/mutations.json`).
 *
 *   pnpm turbo run build --filter=@drift/cli
 *   pnpm --filter @drift/web run landing:cases          # rewrite the file
 *   pnpm --filter @drift/web run landing:check          # CI: fail if the committed file is stale
 *
 * The CLI exits 1 when a gate fails; that is a result here, not an error. Only a missing or invalid report is.
 */
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { Report } from "@drift/report-schema";
import {
  LANDING_CASE_INPUTS,
  landingCase,
  landingMeasured,
  type LandingCase,
  type LandingData,
} from "../src/lib/landing-cases.ts";

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const cli = fileURLToPath(new URL("../../../packages/cli/dist/bin.js", import.meta.url));
const target = fileURLToPath(new URL("../src/generated/landing-cases.json", import.meta.url));

async function run(args: string[]): Promise<Report> {
  const out = await mkdtemp(join(tmpdir(), "drift-landing-"));
  try {
    try {
      await promisify(execFile)(process.execPath, [cli, "compare", ...args, "--format", "json", "--out", out], {
        cwd: repo,
      });
    } catch (error) {
      // Exit 1 is a failed gate, which the Petstore breaking case is meant to show.
      if ((error as { code?: number }).code !== 1) throw error;
    }
    return Report.parse(JSON.parse(await readFile(join(out, "drift-report.json"), "utf8")));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
}

const cases: LandingCase[] = [];
for (const input of LANDING_CASE_INPUTS) {
  cases.push(landingCase(input, await run(input.args)));
}
// "Measured, not claimed" quotes the committed benchmark results; without them the section is left out.
const mutations = "docs/evaluation/mutations.json";
const measured = await readFile(join(repo, mutations), "utf8").then(
  (text) => landingMeasured(mutations, JSON.parse(text) as Parameters<typeof landingMeasured>[1]),
  (error: unknown) => {
    if ((error as { code?: string }).code === "ENOENT") return null;
    throw error;
  }
);
const data: LandingData = { cases, measured };
const text = `${JSON.stringify(data, null, 2)}\n`;

if (process.argv.includes("--check")) {
  const committed = await readFile(target, "utf8").catch(() => "");
  if (committed !== text) {
    console.error(
      "src/generated/landing-cases.json is out of date: run `pnpm --filter @drift/web run landing:cases` and commit it."
    );
    process.exitCode = 1;
  } else {
    console.log("src/generated/landing-cases.json matches the CLI's output");
  }
} else {
  await writeFile(target, text);
  console.log(`wrote src/generated/landing-cases.json (${String(cases.length)} cases)`);
}
