import type { Severity } from "@drift/report-schema";
import { yamlTokens, type YamlTokenKind } from "@/lib/yaml-tokens";
import { cx } from "../ui/cx";

/** Lines of context shown around a change in the diff view. */
export const CONTEXT_LINES = 4;

const TOKEN_STYLE: Record<YamlTokenKind, string | undefined> = {
  plain: undefined,
  punct: "text-ink-3",
  key: "text-stamp-strong",
  string: "text-safe",
  number: "text-risky",
  literal: "text-risky",
  comment: "text-ink-3 italic",
};

const MARK_STYLE: Record<Severity, string> = {
  BREAKING: "bg-breaking-tint border-breaking",
  RISKY: "bg-risky-tint border-risky-fill",
  SAFE: "bg-safe-tint border-safe",
};

/**
 * A few numbered lines of a contract around one line, with that line marked in the change's verdict ink and the
 * YAML lightly coloured (src/lib/yaml-tokens.ts). The text is rendered as text: React escapes it, and nothing in a
 * contract is interpreted as markup.
 */
export function Snippet({
  lines,
  line,
  side,
  severity,
}: {
  lines: readonly string[];
  /** 1-based line to mark; undefined when the location is not in this contract. */
  line: number | undefined;
  side: "base" | "head";
  severity: Severity;
}) {
  if (line === undefined) {
    return (
      <p className="m-3 rounded-sm border border-dashed border-rule px-3 py-4 text-sm text-ink-2">
        {side === "base" ? "Not in the old contract (it was added)." : "Not in the new contract (it was removed)."}
      </p>
    );
  }
  const first = Math.max(1, line - CONTEXT_LINES);
  const last = Math.min(lines.length, line + CONTEXT_LINES);
  const numbers = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  return (
    <pre tabIndex={0} className="overflow-x-auto py-2 font-mono text-xs leading-5" data-testid={`snippet-${side}`}>
      {numbers.map((number) => {
        const marked = number === line;
        return (
          <div
            key={number}
            className={cx("border-l-[3px] pr-3", marked ? MARK_STYLE[severity] : "border-transparent")}
            data-marked={marked}
          >
            <span
              className={cx(
                "mr-3 inline-block w-10 text-right select-none",
                marked ? "font-semibold text-ink" : "text-ink-3"
              )}
            >
              {number}
            </span>
            {yamlTokens(lines[number - 1] ?? "").map((token, index) => {
              const style = TOKEN_STYLE[token.kind];
              return style === undefined ? (
                token.text
              ) : (
                <span key={index} className={style}>
                  {token.text}
                </span>
              );
            })}
          </div>
        );
      })}
    </pre>
  );
}
