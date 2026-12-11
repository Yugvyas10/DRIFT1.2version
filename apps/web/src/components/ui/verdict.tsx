import type { Severity } from "@drift/report-schema";
import { cx } from "./cx";

/** Text colour of each verdict ink. One meaning each, used everywhere a label appears. */
export const VERDICT_TEXT: Record<Severity, string> = {
  BREAKING: "text-breaking",
  RISKY: "text-risky",
  SAFE: "text-safe",
};

const CHIP: Record<Severity, string> = {
  BREAKING: "border-breaking/50 bg-breaking-tint text-breaking",
  RISKY: "border-risky-fill bg-risky-tint text-risky",
  SAFE: "border-safe/50 bg-safe-tint text-safe",
};

/** A verdict label for tables and lists, optionally with a count. */
export function VerdictChip({
  severity,
  count,
  className,
}: {
  severity: Severity;
  count?: number;
  className?: string;
}) {
  return (
    <span
      className={cx(
        "font-narrow inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-0.5 text-xs font-bold tracking-wide",
        CHIP[severity],
        className
      )}
    >
      {severity}
      {count !== undefined && <span className="font-mono font-semibold">{count}</span>}
    </span>
  );
}

const STAMP: Record<"breaking" | "risky" | "safe" | "ink", string> = {
  breaking: "border-breaking text-breaking",
  risky: "border-risky text-risky",
  safe: "border-safe text-safe",
  ink: "border-ink text-ink",
};

/**
 * A rubber-stamped verdict: wide caps in a ruled box, slightly turned. It lands after the evidence beside it has
 * rendered (300 ms) unless reduced motion is set. The text is the label itself, so it reads the same to
 * assistive technology; pass `decorative` when a text label next to it already says the same thing.
 */
export function Stamp({
  children,
  tone,
  size = "md",
  land = false,
  decorative = false,
  className,
}: {
  children: string;
  tone: keyof typeof STAMP;
  size?: "sm" | "md" | "lg";
  land?: boolean;
  decorative?: boolean;
  className?: string;
}) {
  return (
    <span
      aria-hidden={decorative || undefined}
      className={cx(
        "font-wide inline-block -rotate-6 rounded-md border-[3px] font-black tracking-wider uppercase mix-blend-multiply select-none",
        size === "sm" && "border-2 px-2 py-0.5 text-sm",
        size === "md" && "px-3 py-1 text-2xl",
        size === "lg" && "border-[5px] px-5 py-2 text-5xl",
        STAMP[tone],
        land && "motion-safe:animate-stamp",
        className
      )}
    >
      {children}
    </span>
  );
}

const SEVERITY_TONE: Record<Severity, "breaking" | "risky" | "safe"> = {
  BREAKING: "breaking",
  RISKY: "risky",
  SAFE: "safe",
};

export function VerdictStamp({
  severity,
  ...props
}: { severity: Severity } & Omit<Parameters<typeof Stamp>[0], "children" | "tone">) {
  return (
    <Stamp tone={SEVERITY_TONE[severity]} {...props}>
      {severity}
    </Stamp>
  );
}

/** The gate's result as a stamp: passed in green, failed in red. */
export function GateStamp({
  passed,
  ...props
}: { passed: boolean } & Omit<Parameters<typeof Stamp>[0], "children" | "tone">) {
  return (
    <Stamp tone={passed ? "safe" : "breaking"} {...props}>
      {passed ? "Gate passed" : "Gate failed"}
    </Stamp>
  );
}
