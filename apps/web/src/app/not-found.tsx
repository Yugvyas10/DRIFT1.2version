import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { buttonClass } from "@/components/ui/button";
import { Stamp } from "@/components/ui/verdict";

export const metadata: Metadata = { title: "Not found" };

/** Any page, run, change or project that does not exist, or that the visitor may not see. */
export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-6 py-16">
      <Logo className="size-10" />
      <div className="sheet-panel relative mt-6 overflow-hidden p-8">
        <Stamp tone="ink" size="md" decorative className="mb-5 opacity-70 sm:absolute sm:top-6 sm:right-6 sm:mb-0">
          404
        </Stamp>
        <h1 className="font-semiwide text-2xl font-extrabold sm:pr-24">No case with this number</h1>
        <p className="mt-3 text-ink-2">
          The page, run or change does not exist, or it belongs to an organisation you are not a member of.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link className={buttonClass()} href="/dashboard">
            Your organisations
          </Link>
          <Link className={buttonClass({ variant: "secondary" })} href="/">
            DRIFT home
          </Link>
        </div>
      </div>
    </main>
  );
}
