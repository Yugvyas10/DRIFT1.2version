import Link from "next/link";
import type { ReactNode } from "react";
import { cx } from "./cx";

/** A key on the keyboard. */
export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex min-w-5 items-center justify-center rounded-sm border border-rule border-b-2 bg-paper px-1 font-mono text-[11px] font-semibold text-ink-2">
      {children}
    </kbd>
  );
}

/** A loading placeholder shaped like the content it stands for. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx("rounded-sm bg-rule/45 motion-safe:animate-pulse", className)} />;
}

/** Where the page sits: organisation, project, run, change. The last crumb is the current page. */
export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink-2">
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${item.label}:${String(index)}`} className="flex min-w-0 items-center gap-1.5">
              {index > 0 && (
                <span aria-hidden="true" className="text-rule">
                  /
                </span>
              )}
              {item.href !== undefined && !last ? (
                <Link className="truncate hover:text-ink hover:underline" href={item.href}>
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current={last ? "page" : undefined}
                  className={cx("truncate", last && "font-semibold text-ink")}
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

/** What a page or list shows when there is nothing yet, and what to do about it. */
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="sheet-panel space-y-3 border-dashed p-8">
      <h2 className="text-lg font-bold">{title}</h2>
      {children !== undefined && <div className="max-w-prose space-y-3 text-sm text-ink-2">{children}</div>}
      {action !== undefined && <div className="pt-1">{action}</div>}
    </div>
  );
}

/** A notice in one of the verdict inks or neutral, for results and warnings inside a page. */
export function Notice({
  tone = "neutral",
  title,
  children,
  role,
}: {
  tone?: "neutral" | "breaking" | "risky" | "safe";
  title?: string;
  children: ReactNode;
  role?: "alert" | "status" | "note";
}) {
  const tones = {
    neutral: "border-rule bg-paper text-ink",
    breaking: "border-breaking/50 bg-breaking-tint text-ink",
    risky: "border-risky-fill bg-risky-tint text-ink",
    safe: "border-safe/50 bg-safe-tint text-ink",
  } as const;
  const titles = { neutral: "text-ink", breaking: "text-breaking", risky: "text-risky", safe: "text-safe" } as const;
  return (
    <div role={role} className={cx("rounded-md border px-4 py-3 text-sm", tones[tone])}>
      {title !== undefined && <p className={cx("font-bold", titles[tone])}>{title}</p>}
      <div className={cx(title !== undefined && "mt-1")}>{children}</div>
    </div>
  );
}
