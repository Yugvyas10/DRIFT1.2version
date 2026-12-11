"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import type { LandingCase } from "@/lib/landing-cases";
import { CodeBlock } from "../ui/code-block";
import { cx } from "../ui/cx";
import { GateStamp, VerdictChip } from "../ui/verdict";
import { Exhibit } from "./exhibit";

function basename(file: string): string {
  return file.slice(file.lastIndexOf("/") + 1);
}

/**
 * "Try a case": the generated example runs behind folder tabs (the WAI-ARIA tabs pattern: arrow keys, Home and End
 * move between tabs). Switching shows that run's contracts, counts, gate and exhibit, all from the generated file.
 */
export function CaseSwitcher({ cases }: { cases: LandingCase[] }) {
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(event: KeyboardEvent) {
    const last = cases.length - 1;
    const next =
      event.key === "ArrowRight"
        ? selected === last
          ? 0
          : selected + 1
        : event.key === "ArrowLeft"
          ? selected === 0
            ? last
            : selected - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? last
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    setSelected(next);
    tabs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label="Example cases"
        className="flex flex-wrap items-end gap-1 border-b border-rule"
        onKeyDown={onKeyDown}
      >
        {cases.map((item, index) => {
          const open = index === selected;
          return (
            <button
              key={item.id}
              ref={(element) => {
                tabs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={`case-tab-${item.id}`}
              aria-selected={open}
              aria-controls={`case-panel-${item.id}`}
              tabIndex={open ? 0 : -1}
              onClick={() => {
                setSelected(index);
              }}
              className={cx(
                "-mb-px rounded-t-md border border-b-0 px-4 py-2.5 text-left text-sm font-semibold transition-colors duration-150",
                open
                  ? "border-rule bg-sheet text-ink"
                  : "border-transparent text-ink-2 hover:border-rule hover:bg-hover hover:text-ink"
              )}
            >
              {item.title}
              <span className="ml-2 hidden font-mono text-xs font-medium text-ink-2 sm:inline">
                {basename(item.head.file)}
              </span>
            </button>
          );
        })}
      </div>
      {cases.map((item, index) => (
        <section
          key={item.id}
          role="tabpanel"
          id={`case-panel-${item.id}`}
          aria-labelledby={`case-tab-${item.id}`}
          hidden={index !== selected}
          className="rounded-b-md border border-t-0 border-rule bg-sheet px-5 py-6 sm:px-8"
        >
          <div className="flex flex-wrap items-start justify-between gap-6">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
              <dt className="text-ink-2">Base</dt>
              <dd className="font-mono text-[13px] [overflow-wrap:anywhere]">
                {item.base.file} · {item.base.version}
              </dd>
              <dt className="text-ink-2">Head</dt>
              <dd className="font-mono text-[13px] [overflow-wrap:anywhere]">
                {item.head.file} · {item.head.version}
              </dd>
              <dt className="text-ink-2">Labels</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <VerdictChip severity="BREAKING" count={item.summary.breaking} />
                <VerdictChip severity="RISKY" count={item.summary.risky} />
                <VerdictChip severity="SAFE" count={item.summary.safe} />
                <span className="text-ink-2">semver {item.semver}</span>
              </dd>
            </dl>
            <GateStamp passed={item.gate.passed} size="md" />
          </div>
          <div className="mt-8 grid grid-cols-[minmax(0,1fr)] gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            {item.exhibit === null ? (
              <p className="max-w-prose self-center leading-relaxed text-ink-2">
                No sample that the old contract accepts is rejected by the new one, so no change is BREAKING and the
                gate {item.gate.passed ? "passes" : "fails"}.
              </p>
            ) : (
              <div className="pb-8">
                <Exhibit exhibit={item.exhibit} />
              </div>
            )}
            <div className="space-y-3">
              <p className="text-sm text-ink-2">The command that produced this case, from the repository root:</p>
              <CodeBlock label="Terminal">{item.command}</CodeBlock>
              <p className="text-sm text-ink-2">
                {item.engine.name} {item.engine.version}, rules {item.rulesVersion}.
              </p>
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
