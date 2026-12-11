import { CopyButton } from "./copy-button";
import { cx } from "./cx";

/**
 * A command, file or payload shown literally, with a copy button. The text is rendered as text (React escapes it).
 * Syntax highlighting arrives with the diff and change pages (REDESIGN_PLAN §6.4, §6.5).
 */
export function CodeBlock({
  children,
  label,
  copy = true,
  className,
}: {
  children: string;
  /** What the block holds (a file name or "Terminal"), shown in its header. */
  label?: string;
  copy?: boolean;
  className?: string;
}) {
  return (
    <div className={cx("overflow-hidden rounded-md border border-rule bg-paper", className)}>
      {(label !== undefined || copy) && (
        <div className="flex items-center justify-between gap-3 border-b border-rule bg-sheet px-3 py-1.5">
          <span className="font-mono text-xs text-ink-2">{label ?? ""}</span>
          {copy && <CopyButton text={children} label={label === undefined ? "Copy" : `Copy`} />}
        </div>
      )}
      <pre tabIndex={0} className="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-ink">
        {children}
      </pre>
    </div>
  );
}
