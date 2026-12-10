import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { startRunAction } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Shell } from "@/components/shell";
import { ui } from "@/components/ui";
import { db } from "@/server/context";
import { pageActor, pageUser } from "@/server/page";
import { listProjects } from "@/server/services/projects";

export const metadata: Metadata = { title: "New run" };

/**
 * Starts a server-side run from the browser: the same run as `drift run`, with the contracts uploaded here.
 * Members who may not start runs see why instead of the form.
 */
export default async function NewRunPage({ params }: { params: Promise<{ org: string; project: string }> }) {
  const { org, project } = await params;
  const user = await pageUser();
  const reader = await pageActor(org, "runs:read");
  if (!reader) notFound();
  const found = (await listProjects(db, reader)).find((candidate) => candidate.slug === project);
  if (!found) notFound();
  const writer = await pageActor(org, "runs:write");

  return (
    <Shell user={user} org={org} title={`New run of ${found.name}`}>
      <p className="text-sm">
        <Link className="text-muted-foreground hover:text-foreground" href={`/dashboard/${org}/${project}`}>
          ← Runs of {project}
        </Link>
      </p>
      <section aria-labelledby="new-run" className={`${ui.panel} space-y-4`}>
        <h2 id="new-run" className="font-semibold">
          Compare two contracts on the platform
        </h2>
        <p className="text-sm text-muted-foreground">
          The worker runs all six stages (Ingest, Diff, Corpus, Verify, Classify, Report &amp; Gate) and the run page
          shows them as they finish. Contracts are OpenAPI 3.0 or 3.1 in one file each (no references to other files).
          Together the files may be at most 25 MiB; for larger ones use <code className="font-mono">drift run</code>.
          Without traffic, the evidence comes from synthetic samples.
        </p>
        {writer ? (
          <div className="max-w-xl">
            <ActionForm action={startRunAction.bind(null, org, project)} submit="Start run">
              <div>
                <label htmlFor="run-base" className={ui.label}>
                  Old contract (base)
                </label>
                <input id="run-base" name="base" type="file" required accept=".yaml,.yml,.json" className={ui.input} />
              </div>
              <div>
                <label htmlFor="run-head" className={ui.label}>
                  New contract (head)
                </label>
                <input id="run-head" name="head" type="file" required accept=".yaml,.yml,.json" className={ui.input} />
              </div>
              <div>
                <label htmlFor="run-traffic" className={ui.label}>
                  Traffic (optional; drift-traffic/v1 JSONL or HAR)
                </label>
                <input
                  id="run-traffic"
                  name="traffic"
                  type="file"
                  accept=".jsonl,.ndjson,.har,.json"
                  className={ui.input}
                />
              </div>
              <div>
                <label htmlFor="run-commit" className={ui.label}>
                  Commit (optional; the full 40-character SHA)
                </label>
                <input
                  id="run-commit"
                  name="commit"
                  autoComplete="off"
                  spellCheck={false}
                  pattern="[0-9a-fA-F]{40}"
                  className={`${ui.input} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="run-branch" className={ui.label}>
                  Branch (optional)
                </label>
                <input id="run-branch" name="branch" maxLength={255} autoComplete="off" className={ui.input} />
              </div>
              <div>
                <label htmlFor="run-fail-on" className={ui.label}>
                  Fail on
                </label>
                <select id="run-fail-on" name="failOn" className={ui.input} defaultValue="">
                  <option value="">the project policy (BREAKING by default)</option>
                  <option value="breaking">BREAKING</option>
                  <option value="risky">RISKY or BREAKING</option>
                </select>
              </div>
              <div>
                <label htmlFor="run-seed" className={ui.label}>
                  Seed (optional)
                </label>
                <input id="run-seed" name="seed" type="number" min={0} step={1} className={ui.input} />
              </div>
            </ActionForm>
          </div>
        ) : (
          <p className="text-sm" data-testid="cannot-start">
            Your role in this organisation cannot start runs. An owner, admin or member can.
          </p>
        )}
      </section>
    </Shell>
  );
}
