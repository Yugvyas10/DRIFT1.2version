import type { ReactNode } from "react";
import { PublicHeader } from "./public-header";
import { CodeBlock } from "./ui/code-block";

/** The frame of the public pages other than the landing page: docs and about (Q11). */
export function MarketingShell({ title, current, children }: { title: string; current?: string; children: ReactNode }) {
  return (
    <>
      <PublicHeader current={current} />
      <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
        <article className="sheet-panel space-y-10 px-6 py-10 sm:px-12">
          <h1 className="font-semiwide border-b-2 border-ink pb-4 text-4xl font-extrabold tracking-tight">{title}</h1>
          <div className="max-w-[68ch] space-y-10">{children}</div>
        </article>
      </main>
    </>
  );
}

/** A titled section of a public page. */
export function Topic({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-24 space-y-3 leading-relaxed">
      <h2 id={id} className="text-2xl font-bold tracking-tight">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** A command or file, shown literally, with a copy button. */
export function Code({ children }: { children: string }) {
  return <CodeBlock>{children}</CodeBlock>;
}
