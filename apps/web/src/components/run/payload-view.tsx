import { payloadLines, redactedKind } from "@/lib/payload-lines";
import { cx } from "../ui/cx";

export interface PinnedError {
  pointer: string;
  keyword: string;
  message: string;
}

/**
 * A sample's payload as pretty-printed JSON with each validation error pinned under the line its pointer names
 * (REDESIGN_PLAN §6.4), and redacted values drawn as bars. The pointer → line mapping is done here from the payload
 * itself; nothing is validated again. Errors whose pointer names no line (the operation, a missing property) are
 * listed after the payload.
 */
export function PayloadView({
  payload,
  errors,
  redacted,
  label,
}: {
  payload: unknown;
  errors: PinnedError[];
  redacted: string[];
  label: string;
}) {
  const lines = payloadLines(payload);
  const onLine = new Set(lines.map((line) => line.pointer));
  const unpinned = errors.filter((error) => !onLine.has(error.pointer));
  return (
    <div className="space-y-3">
      <pre
        tabIndex={0}
        aria-label={label}
        className="overflow-x-auto rounded-md border border-rule bg-paper py-3 font-mono text-[13px] leading-relaxed text-ink"
      >
        {lines.map((line, index) => {
          const pinned = line.pointer === null ? [] : errors.filter((error) => error.pointer === line.pointer);
          const kind =
            line.pointer !== null && redacted.includes(line.pointer)
              ? redactedKind(JSON.parse(line.value.replace(/,$/, "")))
              : undefined;
          return (
            <span key={index} className="block">
              <span
                className={cx(
                  "block px-4 whitespace-pre",
                  pinned.length > 0 && "bg-breaking-tint font-semibold text-breaking"
                )}
                data-pinned={pinned.length > 0 || undefined}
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
                {"\n"}
              </span>
              {pinned.map((error) => (
                <span
                  key={`${error.pointer}:${error.keyword}`}
                  className="block border-y border-breaking/30 bg-paper px-4 py-1 font-sans text-xs whitespace-pre-wrap text-breaking"
                >
                  {"  ".repeat(line.depth)}↑ {error.message}{" "}
                  <span className="font-mono text-ink-2">({error.keyword})</span>
                  {"\n"}
                </span>
              ))}
            </span>
          );
        })}
      </pre>
      {unpinned.length > 0 && (
        <ul className="space-y-1 text-sm">
          {unpinned.map((error) => (
            <li key={`${error.pointer}:${error.keyword}`}>
              <code className="font-mono text-[13px]">{error.pointer}</code>{" "}
              <span className="text-ink-2">({error.keyword})</span>: {error.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
