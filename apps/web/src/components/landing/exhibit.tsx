import type { LandingExhibit } from "@/lib/landing-cases";
import { payloadLines, redactedKind } from "@/lib/payload-lines";
import { ExhibitTag } from "../ui/exhibit-tag";
import { cx } from "../ui/cx";
import { VerdictStamp } from "../ui/verdict";

/** Where the sample came from, in words: a line of the recorded traffic, or generated from the old contract. */
export function exhibitOrigin(exhibit: LandingExhibit): string {
  return exhibit.origin === "recorded"
    ? `recorded traffic${exhibit.line === null ? "" : `, line ${String(exhibit.line)}`}`
    : "synthetic, generated from the old contract";
}

/**
 * Exhibit E-1: a real failing sample from a generated report. The line its validation error points at is marked
 * (the marker wipes in), redacted values are drawn as bars, and the BREAKING stamp lands on the card afterwards.
 * No hooks, so the landing page renders it on the server and the case switcher in the browser.
 */
export function Exhibit({
  exhibit,
  address = "E-1",
  stamp = true,
}: {
  exhibit: LandingExhibit;
  address?: string;
  stamp?: boolean;
}) {
  const lines = payloadLines(exhibit.body);
  return (
    <figure className="relative">
      <div className="relative rounded-md border border-rule bg-paper px-5 pt-5 pb-16 shadow-lift sm:px-6">
        <span className="absolute -top-4 right-6 rotate-3">
          <ExhibitTag address={address} />
        </span>
        <figcaption className="pr-24">
          <p className="text-xs font-bold tracking-[0.12em] text-ink-2 uppercase">Exhibit · failing sample</p>
          <p className="mt-1 text-sm text-ink-2">{exhibitOrigin(exhibit)}</p>
        </figcaption>
        <p className="mt-3 font-mono text-base font-semibold sm:text-lg">
          {exhibit.request} <span className="font-sans text-sm font-medium text-ink-2">· request body</span>
        </p>
        <pre
          tabIndex={0}
          aria-label={`Request body, the line at ${exhibit.pointer} is rejected by the new contract`}
          className="mt-3 overflow-x-auto rounded-sm bg-sheet py-3 font-mono text-[13px] leading-relaxed text-ink"
        >
          {lines.map((line, index) => {
            const marked = line.pointer === exhibit.pointer;
            const kind =
              line.pointer !== null && exhibit.redacted.includes(line.pointer)
                ? redactedKind(JSON.parse(line.value.replace(/,$/, "")))
                : undefined;
            return (
              <span
                key={index}
                className={cx(
                  "block px-4 whitespace-pre",
                  marked &&
                    "animate-mark bg-[linear-gradient(var(--color-breaking-tint),var(--color-breaking-tint))] bg-no-repeat font-semibold text-breaking"
                )}
              >
                {"  ".repeat(line.depth)}
                {line.key}
                {kind === undefined ? (
                  line.value
                ) : (
                  <>
                    <span
                      className="inline-block h-[1.05em] w-[11ch] translate-y-[0.15em] rounded-[1px] bg-ink"
                      aria-hidden="true"
                    />
                    <span className="sr-only">redacted {kind}</span>
                    <span className="ml-2 font-sans text-xs text-ink-2" aria-hidden="true">
                      redacted · {kind}
                    </span>
                    {line.value.endsWith(",") ? "," : ""}
                  </>
                )}
                {marked && (
                  <span className="ml-4 hidden font-sans text-xs font-semibold sm:inline">
                    ← old accepts, new rejects
                  </span>
                )}
                {"\n"}
              </span>
            );
          })}
        </pre>
        <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="text-ink-2">New contract</dt>
          <dd>
            <code className="font-mono text-[13px]">{exhibit.pointer}</code> {exhibit.error}
          </dd>
          <dt className="text-ink-2">Rule</dt>
          <dd className="font-mono text-[13px] break-all">{exhibit.ruleId}</dd>
        </dl>
      </div>
      {stamp && (
        <VerdictStamp
          severity="BREAKING"
          size="lg"
          land
          className="absolute right-4 -bottom-4 -rotate-[8deg] max-sm:border-[3px] max-sm:px-3 max-sm:py-1 max-sm:text-3xl sm:right-10 sm:-bottom-5"
        />
      )}
    </figure>
  );
}
