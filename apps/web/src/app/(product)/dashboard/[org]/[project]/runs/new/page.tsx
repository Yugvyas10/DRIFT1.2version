import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { startRunAction } from "@/app/actions";
import { NewRunForm } from "@/components/run/new-run-form";
import { Shell } from "@/components/shell";
import { EmptyState } from "@/components/ui/misc";
import { db } from "@/server/context";
import { EXAMPLES } from "@/server/examples";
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
    <Shell
      user={user}
      org={org}
      title={`New run of ${found.name}`}
      crumbs={[
        { label: "Organisations", href: "/dashboard" },
        { label: org, href: `/dashboard/${org}` },
        { label: found.name, href: `/dashboard/${org}/${project}` },
      ]}
    >
      <p className="max-w-[68ch] leading-relaxed text-ink-2">
        The worker runs all six stages (Ingest, Diff, Corpus, Verify, Classify, Report &amp; Gate) and the run page
        shows them as they finish. Contracts are OpenAPI 3.0 or 3.1 in one file each (no references to other files).
        Without traffic, the evidence comes from synthetic samples generated from the old contract.
      </p>
      {writer ? (
        <NewRunForm
          action={startRunAction.bind(null, org, project)}
          examples={EXAMPLES.map(({ id, label }) => ({ id, label }))}
        />
      ) : (
        <EmptyState title="You cannot start runs here">
          <p data-testid="cannot-start">
            Your role in this organisation cannot start runs. An owner, admin or member can.
          </p>
        </EmptyState>
      )}
    </Shell>
  );
}
