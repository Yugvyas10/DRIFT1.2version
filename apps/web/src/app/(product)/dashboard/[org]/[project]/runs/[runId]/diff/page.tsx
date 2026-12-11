import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { isChangeFilter, matches, type ChangeFilter } from "@/components/run/changes-table";
import { Snippet } from "@/components/run/snippet";
import { NotAllowed, Shell } from "@/components/shell";
import { LinkButton } from "@/components/ui/button";
import { cx } from "@/components/ui/cx";
import { EmptyState } from "@/components/ui/misc";
import { VerdictChip } from "@/components/ui/verdict";
import { db, store } from "@/server/context";
import { HttpError } from "@/server/http";
import { pageActor, pageUser } from "@/server/page";
import { loadContracts, loadReport, locateChanges } from "@/server/services/run-detail";
import { getRun } from "@/server/services/runs";

export const metadata: Metadata = { title: "Contract diff" };

/** Changes per page of the diff view. */
const PAGE_SIZE = 50;

const DOT = { BREAKING: "bg-breaking", RISKY: "bg-risky-fill", SAFE: "bg-safe" } as const;

const UNAVAILABLE = {
  uploaded: "An uploaded run has only its report: the contracts stay in the repository that ran the CLI.",
  missing: "The run's contracts are not in storage.",
  "too-large": "The contracts are too large to show here (over 5 MiB). Every change is in the run's reports.",
} as const;

/**
 * The contract diff (PLAN M7, REDESIGN_PLAN §6.5): every change of the run with the old and the new contract side by
 * side at its location (located by the engine in the stored contracts), lightly highlighted, with the changed line
 * marked in its verdict ink, and a navigator listing the page's changes.
 */
export default async function DiffPage({
  params,
  searchParams,
}: {
  params: Promise<{ org: string; project: string; runId: string }>;
  searchParams: Promise<{ label?: string; page?: string }>;
}) {
  const { org, project, runId } = await params;
  const query = await searchParams;
  const user = await pageUser();
  const actor = await pageActor(org, "runs:read");
  if (!actor) {
    return (
      <Shell user={user} org={org} title="Contract diff">
        <NotAllowed what="reading runs" />
      </Shell>
    );
  }
  let loaded;
  try {
    const run = await getRun(db, actor, runId);
    if (run.project !== project) notFound();
    loaded = await Promise.all([loadReport(db, store, actor, runId), loadContracts(db, store, actor, runId)]);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
  const [report, contracts] = loaded;
  const runPath = `/dashboard/${org}/${project}/runs/${runId}`;
  const crumbs = [
    { label: "Organisations", href: "/dashboard" },
    { label: org, href: `/dashboard/${org}` },
    { label: project, href: `/dashboard/${org}/${project}` },
    { label: `Run ${runId.slice(0, 12)}…`, href: runPath },
  ];
  if (!report || !contracts.available) {
    return (
      <Shell user={user} org={org} title="Contract diff" crumbs={crumbs}>
        <EmptyState title={report ? "No contracts to compare" : "No report yet"}>
          <p>
            {report ? UNAVAILABLE[contracts.available ? "missing" : contracts.reason] : "The run has no report yet."}
          </p>
        </EmptyState>
      </Shell>
    );
  }

  const filter: ChangeFilter = isChangeFilter(query.label) ? query.label : "all";
  const changes = report.changes.filter((change) => matches(change, filter));
  const pages = Math.max(1, Math.ceil(changes.length / PAGE_SIZE));
  const page = Math.min(Math.max(Number(query.page ?? "1") || 1, 1), pages);
  const shown = changes.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const lines = await locateChanges(report, contracts);
  const base = contracts.base.split(/\r?\n/);
  const head = contracts.head.split(/\r?\n/);
  const href = (next: { filter?: ChangeFilter; page?: number }) => {
    const search = new URLSearchParams();
    const f = next.filter ?? filter;
    if (f !== "all") search.set("label", f);
    if ((next.page ?? 1) > 1) search.set("page", String(next.page));
    const text = search.toString();
    return `${runPath}/diff${text === "" ? "" : `?${text}`}`;
  };

  const counts = {
    all: report.changes.length,
    breaking: report.changes.filter((change) => matches(change, "breaking")).length,
    risky: report.changes.filter((change) => matches(change, "risky")).length,
    safe: report.changes.filter((change) => matches(change, "safe")).length,
    suppressed: report.changes.filter((change) => matches(change, "suppressed")).length,
  };

  return (
    <Shell
      user={user}
      org={org}
      title="Contract diff"
      crumbs={crumbs}
      actions={
        <LinkButton href={runPath} variant="quiet" size="sm">
          Back to the run
        </LinkButton>
      }
    >
      <p className="text-sm text-ink-2">
        <span className="font-mono text-ink">{report.base.file}</span> ({report.base.version}) →{" "}
        <span className="font-mono text-ink">{report.head.file}</span> ({report.head.version}): {report.changes.length}{" "}
        changes.
      </p>
      <nav aria-label="Filter changes by label" className="flex flex-wrap gap-1.5 text-sm">
        {(["all", "breaking", "risky", "safe", "suppressed"] as const).map((option) => (
          <Link
            key={option}
            href={href({ filter: option })}
            aria-current={option === filter ? "page" : undefined}
            className={cx(
              "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-semibold transition-colors duration-150",
              option === filter
                ? "border-stamp bg-stamp text-white"
                : "border-rule bg-paper text-ink-2 hover:border-ink-3 hover:text-ink"
            )}
          >
            {option}
            <span className={cx("font-mono text-xs", option === filter ? "text-white/80" : "text-ink-3")}>
              {counts[option]}
            </span>
          </Link>
        ))}
      </nav>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <nav
          aria-label="Changes on this page"
          className="lg:sticky lg:top-6 lg:h-fit lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto"
        >
          <p className="mb-2 text-xs font-semibold tracking-wide text-ink-2 uppercase">
            {shown.length === 0
              ? "No changes"
              : `Changes ${String((page - 1) * PAGE_SIZE + 1)}–${String((page - 1) * PAGE_SIZE + shown.length)} of ${String(changes.length)}`}
          </p>
          {/* On phones the links scroll sideways inside the list. It is `relative` so that it also clips the
              absolutely positioned sr-only labels, which would otherwise widen the page (e2e checks 375 px). */}
          <ol className="relative flex gap-1.5 overflow-x-auto pb-1 lg:block lg:space-y-0.5 lg:overflow-visible">
            {shown.map((change) => (
              <li key={change.id} className="shrink-0">
                <a
                  href={`#change-${change.id}`}
                  className="flex items-start gap-2 rounded-sm px-2 py-1.5 text-xs text-ink-2 hover:bg-hover hover:text-ink lg:text-[13px]"
                >
                  <span
                    aria-hidden="true"
                    className={cx("mt-1.5 size-2 shrink-0 rounded-full", DOT[change.severity])}
                  />
                  <span className="sr-only">{change.severity}:</span>
                  <span className="max-w-[16rem] truncate lg:max-w-none lg:whitespace-normal">{change.message}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <ol className="min-w-0 space-y-6">
          {shown.map((change) => {
            const at = lines.get(change.id) ?? {};
            return (
              <li
                key={change.id}
                id={`change-${change.id}`}
                className="sheet-panel scroll-mt-6 overflow-hidden"
                data-testid="diff-change"
              >
                <header className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-rule px-4 py-3 text-sm">
                  <VerdictChip severity={change.severity} />
                  <Link
                    className="font-semibold text-ink underline-offset-2 hover:text-stamp hover:underline"
                    href={`${runPath}/changes/${change.id}`}
                  >
                    {change.message}
                  </Link>
                  <span className="font-mono text-xs text-ink-2">{change.operation}</span>
                  {change.suppression !== undefined && <span className="text-xs text-ink-2">suppressed</span>}
                </header>
                <div className="grid divide-rule md:grid-cols-2 md:divide-x">
                  <section className="min-w-0" aria-label={`Old contract at the change ${change.id}`}>
                    <h3 className="px-4 pt-3 text-xs font-semibold tracking-wide text-ink-2 uppercase">Old (base)</h3>
                    <Snippet lines={base} line={at.base} side="base" severity={change.severity} />
                  </section>
                  <section
                    className="min-w-0 border-t border-rule md:border-t-0"
                    aria-label={`New contract at the change ${change.id}`}
                  >
                    <h3 className="px-4 pt-3 text-xs font-semibold tracking-wide text-ink-2 uppercase">New (head)</h3>
                    <Snippet lines={head} line={at.head} side="head" severity={change.severity} />
                  </section>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      {pages > 1 && (
        <nav aria-label="Pages of changes" className="flex items-center gap-3 text-sm">
          {page > 1 && (
            <LinkButton href={href({ page: page - 1 })} variant="quiet" size="sm">
              Previous
            </LinkButton>
          )}
          <span className="text-ink-2">
            Page {page} of {pages}
          </span>
          {page < pages && (
            <LinkButton href={href({ page: page + 1 })} variant="quiet" size="sm">
              Next
            </LinkButton>
          )}
        </nav>
      )}
    </Shell>
  );
}
