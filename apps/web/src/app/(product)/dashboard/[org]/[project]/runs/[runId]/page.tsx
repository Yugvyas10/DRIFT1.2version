import type { StageName } from "@drift/report-schema";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChangesTable, isChangeFilter } from "@/components/run/changes-table";
import { inspectorPanels } from "@/components/run/inspectors";
import { RunCanvas } from "@/components/run-canvas";
import { NotAllowed, Shell } from "@/components/shell";
import { LinkButton } from "@/components/ui/button";
import { Notice } from "@/components/ui/misc";
import { GateStamp, VerdictChip } from "@/components/ui/verdict";
import { CANVAS_STAGES, type CanvasStageId, type EngineStageState } from "@/lib/canvas";
import { can } from "@/server/auth/actor";
import { db, store } from "@/server/context";
import { HttpError } from "@/server/http";
import { pageActor, pageUser } from "@/server/page";
import { listArtifacts, loadReport } from "@/server/services/run-detail";
import { getRun, type RunView } from "@/server/services/runs";
import { listStages, type StageView } from "@/server/services/server-runs";
import { NO_COMMIT, shortCommit } from "@/lib/commit";

export const metadata: Metadata = { title: "Run" };

/** What a failed run's error category means, and what to do next (REDESIGN_PLAN §6.3). */
const FAILURE: Partial<Record<string, { title: string; next: string }>> = {
  invalid_spec: {
    title: "a contract could not be read",
    next: "Check the contract with drift validate (OpenAPI 3.0 or 3.1, one file, no remote references), then start a new run.",
  },
  invalid_input: {
    title: "an input was refused",
    next: "Fix the file the message names (traffic, policy or rules), then re-run from that stage or start a new run.",
  },
  internal: {
    title: "the platform failed",
    next: "The platform gave up after its retries. Start the run again; for very large files use drift run, or run drift compare locally.",
  },
};

function engineState(stage: StageView): EngineStageState {
  const duration =
    stage.startedAt !== undefined && stage.finishedAt !== undefined
      ? new Date(stage.finishedAt).getTime() - new Date(stage.startedAt).getTime()
      : undefined;
  return {
    stage: stage.stage as StageName,
    status: stage.status,
    cacheHit: stage.cacheHit,
    attempt: stage.attempt,
    ...(duration === undefined ? {} : { durationMs: duration }),
  };
}

/**
 * The run canvas (PLAN M7): the run's six stages, live while it runs, each with an inspector of its real inputs,
 * outputs, timings, artifacts and evidence; re-runs from a stage; and the run's changes.
 */
export default async function RunPage({
  params,
  searchParams,
}: {
  params: Promise<{ org: string; project: string; runId: string }>;
  searchParams: Promise<{ stage?: string; label?: string; page?: string }>;
}) {
  const { org, project, runId } = await params;
  const query = await searchParams;
  const user = await pageUser();
  const actor = await pageActor(org, "runs:read");
  if (!actor) {
    return (
      <Shell user={user} org={org} title="Run">
        <NotAllowed what="reading runs" />
      </Shell>
    );
  }
  let run: RunView;
  let stages: StageView[];
  try {
    run = await getRun(db, actor, runId);
    stages = await listStages(db, actor, runId);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
  if (run.project !== project) notFound();
  const [report, artifacts] = await Promise.all([loadReport(db, store, actor, runId), listArtifacts(db, actor, runId)]);
  const live =
    run.mode === "server" && (run.status === "queued" || run.status === "running" || run.status === "uploading");
  const basePath = `/dashboard/${org}/${project}/runs/${run.id}`;
  const selected: CanvasStageId =
    CANVAS_STAGES.find((info) => info.id === query.stage)?.id ?? (run.status === "complete" ? "report" : "ingest");
  const panels = inspectorPanels({ org, project, run, stages, report, artifacts, canRerun: can(actor, "runs:write") });

  // "Run of petstore · main · 3f2a9c1"; the commit is left out when the run recorded none.
  const title = [`Run of ${project}`, run.branch, run.commit === NO_COMMIT ? undefined : shortCommit(run.commit)]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");
  const diffHref = `${basePath}/diff`;

  return (
    <Shell
      user={user}
      org={org}
      title={title}
      live={live}
      crumbs={[
        { label: "Organisations", href: "/dashboard" },
        { label: org, href: `/dashboard/${org}` },
        { label: project, href: `/dashboard/${org}/${project}` },
      ]}
      actions={
        report !== undefined && run.mode === "server" ? (
          <LinkButton href={diffHref} variant="secondary" size="sm">
            Contract diff
          </LinkButton>
        ) : undefined
      }
    >
      <section aria-label="Run" className="grid gap-6 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
        <div className="space-y-3 text-sm">
          <p className="font-mono text-xs break-all text-ink-2">{run.id}</p>
          <p>
            <span className="text-ink-2">Status</span>{" "}
            <span data-testid="run-status" className="font-semibold">
              {run.status}
            </span>
          </p>
          <p className="text-ink-2">
            {run.mode === "server" ? "run on the platform" : "uploaded from CI or a machine"} · {run.trigger} · commit{" "}
            <span className="font-mono text-ink">{shortCommit(run.commit)}</span>
            {run.branch !== undefined && (
              <>
                {" "}
                on <span className="font-mono text-ink">{run.branch}</span>
              </>
            )}
            {run.pullRequest !== undefined && ` · PR ${String(run.pullRequest)}`}
            {run.parentRunId !== undefined && (
              <>
                {" "}
                · re-run of{" "}
                <Link
                  className="font-mono text-stamp underline"
                  href={`/dashboard/${org}/${project}/runs/${run.parentRunId}`}
                >
                  {run.parentRunId}
                </Link>
              </>
            )}
          </p>
          {run.gate !== undefined && run.summary !== undefined && (
            <div data-testid="gate" className="flex flex-wrap items-center gap-x-4 gap-y-3 pt-1">
              <span className="sr-only">{run.gate.passed ? "Gate passed" : "Gate failed"}</span>
              <span className="flex flex-wrap items-center gap-2">
                <VerdictChip severity="BREAKING" count={run.summary.breaking} />
                <VerdictChip severity="RISKY" count={run.summary.risky} />
                <VerdictChip severity="SAFE" count={run.summary.safe} />
              </span>
              <span className="text-ink-2">
                {run.summary.suppressed} suppressed · semver {run.semver} · fails on {run.gate.failOn}
              </span>
            </div>
          )}
        </div>
        {run.gate !== undefined && (
          <GateStamp
            passed={run.gate.passed}
            size="lg"
            land
            decorative
            className="justify-self-start max-sm:border-[3px] max-sm:px-3 max-sm:py-1 max-sm:text-3xl md:justify-self-end"
          />
        )}
      </section>

      {run.error !== undefined && (
        <Notice
          tone="breaking"
          role="alert"
          title={`The run failed: ${FAILURE[run.error.category]?.title ?? run.error.category}`}
        >
          <p className="font-mono text-[13px] break-words text-ink">{run.error.message}</p>
          <p className="mt-2">{FAILURE[run.error.category]?.next ?? FAILURE.internal?.next}</p>
        </Notice>
      )}

      <RunCanvas
        key={`${run.status}:${String(stages.length)}`}
        runId={run.id}
        live={live}
        runStatus={run.status}
        initialStages={stages.map(engineState)}
        panels={panels}
        initialSelected={selected}
      />

      {report && (
        <ChangesTable
          report={report}
          basePath={basePath}
          filter={isChangeFilter(query.label) ? query.label : "all"}
          page={Number(query.page ?? "1") || 1}
        />
      )}
    </Shell>
  );
}
