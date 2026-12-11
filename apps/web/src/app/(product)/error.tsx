"use client";

import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button, buttonClass } from "@/components/ui/button";

/**
 * A signed-in page that failed to render. It names what happened and the way forward, and shows the error's
 * digest (the id in the server log) so it can be reported. The message itself stays in the server log.
 * "Try again" uses `retry`, which fetches the page from the server again; `reset` would only re-render the
 * failed result, so a page whose data failed to load would stay failed.
 */
export default function ProductError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
      <Logo className="size-10" />
      <div className="sheet-panel mt-6 p-8">
        <h1 className="font-semiwide text-2xl font-extrabold">This case could not be opened</h1>
        <p className="mt-3 text-ink-2">
          Something went wrong while loading this page. Try again; if it keeps failing, report the reference below.
        </p>
        {error.digest !== undefined && (
          <p className="mt-4 font-mono text-xs text-ink-2">
            Reference <span className="text-ink">{error.digest}</span>
          </p>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button onClick={retry}>Try again</Button>
          <Link className={buttonClass({ variant: "secondary" })} href="/dashboard">
            Your organisations
          </Link>
        </div>
      </div>
    </main>
  );
}
