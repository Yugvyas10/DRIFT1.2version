"use server";

import type { AiResult } from "@drift/explainer";
import { authorize } from "@/server/auth/require-auth";
import { ai, db, store } from "@/server/context";
import { HttpError, notFound } from "@/server/http";
import { pageUser } from "@/server/page";
import { explainChange } from "@/server/services/ai-explain";
import { loadReport } from "@/server/services/run-detail";
import { getRun } from "@/server/services/runs";

/** What the "Explain with AI" form gets back: the answer, or a message to show. */
export interface AiExplainState {
  result?: AiResult;
  error?: string;
}

/**
 * The "Explain with AI" button on a change page (ADR-0012). Authenticated and authorised like every other action
 * (a session, then `runs:read` in the organisation, then the run must belong to the project in the URL), and the
 * change is read from the stored report, never from the form (the form's state and data are not used, so they are
 * not declared). Off unless the site has an ANTHROPIC_API_KEY or a GEMINI_API_KEY.
 */
export async function explainChangeAction(
  org: string,
  project: string,
  runId: string,
  changeId: string
): Promise<AiExplainState> {
  const user = await pageUser();
  try {
    const actor = await authorize({ kind: "user", userId: user.userId }, { slug: org }, "runs:read", { db });
    const run = await getRun(db, actor, runId);
    if (run.project !== project) throw notFound();
    const report = await loadReport(db, store, actor, runId);
    const change = report?.changes.find((candidate) => candidate.id === changeId);
    if (!change) throw notFound();
    return { result: await explainChange(ai, actor, change) };
  } catch (error) {
    if (error instanceof HttpError) return { error: error.detail ?? error.title };
    throw error;
  }
}
