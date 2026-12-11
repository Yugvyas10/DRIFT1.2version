import { evidenceSummary, omittedBody } from "@drift/core";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { suppressChangeAction } from "@/app/actions";
import { explainChangeAction } from "@/app/ai-actions";
import { ActionForm } from "@/components/action-form";
import { NotAllowed, Shell } from "@/components/shell";
import { AiExplain } from "@/components/run/ai-explain";
import { ChangeKeys } from "@/components/run/change-keys";
import { EvidenceMeter } from "@/components/run/evidence-meter";
import { PayloadView } from "@/components/run/payload-view";
import { LinkButton } from "@/components/ui/button";
import { ExhibitTag } from "@/components/ui/exhibit-tag";
import { controlClass, labelClass } from "@/components/ui/field";
import { Kbd } from "@/components/ui/misc";
import { VerdictStamp } from "@/components/ui/verdict";
import { can } from "@/server/auth/actor";
import { aiProviderName, db, store } from "@/server/context";
import { HttpError } from "@/server/http";
import { pageActor, pageUser } from "@/server/page";
import { loadReport } from "@/server/services/run-detail";
import { getRun } from "@/server/services/runs";

export const metadata: Metadata = { title: "Change" };

/** Changes per page of the diff view (the diff page's PAGE_SIZE). */
const DIFF_PAGE_SIZE = 50;

/**
 * One change of a run (PLAN M7, REDESIGN_PLAN §6.4): the verdict stamp, what changed, the rule and its rationale,
 * an evidence meter from the real counts, and each failing sample as an exhibit with its errors pinned to their
 * lines. `[` and `]` open the previous and next change. When the site has an ANTHROPIC_API_KEY or a GEMINI_API_KEY,
 * an "Explain with AI" button asks for a plain-language reading of the change (ADR-0012); it never changes the label.
 */
export default async function ChangePage({
  params,
}: {
  params: Promise<{ org: string; project: string; runId: string; changeId: string }>;
}) {
  const { org, project, runId, changeId } = await params;
  const user = await pageUser();
  const actor = await pageActor(org, "runs:read");
  if (!actor) {
    return (
      <Shell user={user} org={org} title="Change">
        <NotAllowed what="reading runs" />
      </Shell>
    );
  }
  let report;
  try {
    const run = await getRun(db, actor, runId);
    if (run.project !== project) notFound();
    report = await loadReport(db, store, actor, runId);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) notFound();
    throw error;
  }
  const change = report?.changes.find((candidate) => candidate.id === changeId);
  if (!change) notFound();
  const runPath = `/dashboard/${org}/${project}/runs/${runId}`;
  const evidence = change.evidence;
  const today = new Date().toISOString().slice(0, 10);
  const index = report?.changes.indexOf(change) ?? 0;
  const previous = report?.changes[index - 1];
  const next = report?.changes[index + 1];
  const changePath = (id: string) => `${runPath}/changes/${id}`;
  // The diff shows 50 changes a page, in report order, so this change is on page ⌊index / 50⌋ + 1.
  const diffHref = `${runPath}/diff${index >= DIFF_PAGE_SIZE ? `?page=${String(Math.floor(index / DIFF_PAGE_SIZE) + 1)}` : ""}#change-${change.id}`;
  const checked = evidence.checked.recorded + evidence.checked.synthetic;
  const canSuppress = change.suppression === undefined && actor.kind === "user" && can(actor, "suppressions:write");

  return (
    <Shell
      user={user}
      org={org}
      title={change.message}
      crumbs={[
        { label: "Organisations", href: "/dashboard" },
        { label: org, href: `/dashboard/${org}` },
        { label: project, href: `/dashboard/${org}/${project}` },
        { label: `Run ${runId.slice(0, 12)}…`, href: runPath },
      ]}
      actions={
        <nav aria-label="Other changes of this run" className="flex items-center gap-2">
          {previous && (
            <LinkButton href={changePath(previous.id)} variant="quiet" size="sm" aria-keyshortcuts="[">
              <Kbd>[</Kbd> Previous
            </LinkButton>
          )}
          {next && (
            <LinkButton href={changePath(next.id)} variant="quiet" size="sm" aria-keyshortcuts="]">
              Next <Kbd>]</Kbd>
            </LinkButton>
          )}
        </nav>
      }
    >
      <ChangeKeys
        {...(previous ? { previous: changePath(previous.id) } : {})}
        {...(next ? { next: changePath(next.id) } : {})}
      />
      <section aria-labelledby="what" className="grid gap-6 md:grid-cols-[auto_minmax(0,1fr)] md:items-start">
        <h2 id="what" className="sr-only">
          What changed
        </h2>
        <div className="space-y-2">
          <span data-testid="change-label">
            <VerdictStamp severity={change.severity} size="md" land />
          </span>
          {change.suppression !== undefined && <p className="text-sm font-semibold text-ink-2">suppressed</p>}
        </div>
        <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-1.5 text-sm">
          <dt className="text-ink-2">Operation</dt>
          <dd className="font-mono text-[13px]">{change.operation}</dd>
          <dt className="text-ink-2">Direction</dt>
          <dd>{change.direction === "request" ? "request (what the server accepts)" : "response (what it returns)"}</dd>
          <dt className="text-ink-2">Kind</dt>
          <dd className="font-mono text-[13px]">{change.kind}</dd>
          <dt className="text-ink-2">Location</dt>
          <dd className="font-mono text-[13px] [overflow-wrap:anywhere]">
            {change.location}
            {change.position !== undefined && (
              <>
                {" "}
                <Link href={diffHref} className="font-sans font-semibold text-stamp underline">
                  {change.position.file}:{String(change.position.line)} in the diff
                </Link>
              </>
            )}
          </dd>
          <dt className="text-ink-2">Change id</dt>
          <dd className="font-mono text-[13px]">{change.id}</dd>
        </dl>
      </section>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-8">
          <section aria-labelledby="rule" className="sheet-panel space-y-2 p-5 text-sm sm:p-6">
            <h2 id="rule" className="text-lg font-bold">
              Rule <span className="font-mono text-[15px] font-semibold [overflow-wrap:anywhere]">{change.ruleId}</span>
            </h2>
            <p className="text-base">{change.rationale}</p>
            <p className="text-ink-2">
              Confidence:{" "}
              {change.confidence === null
                ? "structural only (samples cannot prove or disprove it)"
                : change.confidence.toFixed(2)}
              {change.unverified && " · unverified: no recorded request reached it"}
            </p>
            {change.escalation !== undefined && (
              <p className="font-medium text-risky">Escalated by the policy: {change.escalation}</p>
            )}
            {change.suppression !== undefined && (
              <p>
                Suppressed until {change.suppression.expiresAt}: {change.suppression.reason}
              </p>
            )}
          </section>

          {aiProviderName !== undefined && (
            <AiExplain
              action={explainChangeAction.bind(null, org, project, runId, change.id)}
              provider={aiProviderName}
            />
          )}

          <section aria-labelledby="evidence" className="space-y-5">
            <h2 id="evidence" className="text-lg font-bold">
              Evidence
            </h2>
            <p data-testid="evidence-summary">{evidenceSummary(change)}</p>
            <EvidenceMeter
              rows={[
                { label: "Reached it", recorded: evidence.checked.recorded, synthetic: evidence.checked.synthetic },
                {
                  label: "Fail because of it",
                  recorded: evidence.failed.recorded,
                  synthetic: evidence.failed.synthetic,
                },
              ]}
              scale={Math.max(checked, 1)}
            />
            <p className="text-sm text-ink-2">
              Unknown: {evidence.unknown} (a failure only at a redacted value never counts as a failure).
            </p>
            {evidence.examples.map((example, number) => {
              const omitted = omittedBody(example);
              return (
                <article
                  key={example.sample}
                  className="space-y-3 border-t border-rule pt-5"
                  data-testid="example"
                  aria-labelledby={`example-${example.sample}`}
                >
                  <div className="flex flex-wrap items-center gap-3">
                    <ExhibitTag address={`E-${String(number + 1)}`} />
                    <h3 id={`example-${example.sample}`} className="font-semibold">
                      Failing sample: {example.origin}
                      {example.line !== undefined && `, traffic line ${String(example.line)}`}
                    </h3>
                    {example.origin === "synthetic" && (
                      <span className="text-sm text-ink-2">generated from the old contract, not real traffic</span>
                    )}
                  </div>
                  <PayloadView
                    payload={example.payload}
                    errors={example.errors}
                    redacted={example.redacted}
                    label={`Sample ${String(number + 1)}, with each error under the line it points at`}
                  />
                  {omitted !== undefined && <p className="font-mono text-xs text-ink-2">{omitted}</p>}
                </article>
              );
            })}
          </section>
        </div>

        {canSuppress && (
          <aside
            aria-labelledby="suppress"
            className="h-fit space-y-3 rounded-md border border-dashed border-ink-3 bg-paper p-5 lg:sticky lg:top-6"
          >
            <h2 id="suppress" className="text-lg font-bold">
              Suppress this change
            </h2>
            <p className="text-sm text-ink-2">
              A waiver for this project until a date, with a reason. The change stays in every report, marked as
              suppressed, and stops counting towards the gate of the project&apos;s server-side runs from the next one.
            </p>
            <ActionForm action={suppressChangeAction.bind(null, org, project, change.id)} submit="Suppress">
              <div className="space-y-1.5">
                <label htmlFor="reason" className={labelClass}>
                  Reason (at least 10 characters)
                </label>
                <input id="reason" name="reason" required minLength={10} maxLength={500} className={controlClass} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="expires" className={labelClass}>
                  Until
                </label>
                <input id="expires" name="expiresAt" type="date" required min={today} className={controlClass} />
              </div>
            </ActionForm>
          </aside>
        )}
      </div>
    </Shell>
  );
}
