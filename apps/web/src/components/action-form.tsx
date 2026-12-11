"use client";

import { useActionState, type ReactNode } from "react";
import type { FormState } from "@/app/actions";
import { Button } from "./ui/button";
import { CopyButton } from "./ui/copy-button";
import { Notice } from "./ui/misc";

/**
 * A form bound to a server action. Shows the action's error, and its secret (a new API key or invitation token)
 * once: the secret only ever exists in this component's state, so leaving the page loses it for good.
 */
export function ActionForm({
  action,
  submit,
  secretLabel,
  quiet = false,
  children,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  submit: string;
  /** What the secret is, for the "copy it now" note. */
  secretLabel?: string;
  quiet?: boolean;
  children?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  return (
    <form action={formAction} className={quiet ? "inline" : "space-y-4"}>
      {children}
      {state.error !== undefined && (
        <Notice tone="breaking" role="alert">
          {state.error}
        </Notice>
      )}
      {state.notice !== undefined && (
        <Notice tone="safe" role="status">
          {state.notice}
        </Notice>
      )}
      {state.secret !== undefined && secretLabel !== undefined && (
        <Notice tone="safe" role="status" title={`Copy this ${secretLabel} now. It is not shown again.`}>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <code data-testid="secret" className="min-w-0 flex-1 font-mono text-xs break-all text-ink">
              {state.secret}
            </code>
            <CopyButton text={state.secret} />
          </div>
        </Notice>
      )}
      <Button type="submit" pending={pending} variant={quiet ? "quiet" : "primary"} size={quiet ? "sm" : "md"}>
        {pending ? "Working…" : submit}
      </Button>
    </form>
  );
}
