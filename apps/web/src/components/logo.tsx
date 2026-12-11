/**
 * The DRIFT mark: an orbit around a core. Its shape and colours are a brand commitment (PRODUCT.md).
 * - `tone="brand"` draws it in its teal and cyan; `tone="mono"` draws it in the current text colour, for the
 *   violet spine rail where teal would clash.
 * - The dashed ring turns only when `spinning` is set, which pages do while a run is live: motion that means
 *   "working" (REDESIGN_PLAN F14). Reduced motion keeps it still.
 */
export function Logo({
  className,
  tone = "brand",
  spinning = false,
}: {
  className?: string;
  tone?: "brand" | "mono";
  spinning?: boolean;
}) {
  const ring = tone === "brand" ? "hsl(174 72% 51%)" : "currentColor";
  const orbit = tone === "brand" ? "hsl(199 80% 58%)" : "currentColor";
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <circle
        cx="16"
        cy="16"
        r="13"
        stroke={ring}
        strokeWidth="1.5"
        strokeDasharray="4 6"
        className={spinning ? "origin-center motion-safe:animate-[spin_20s_linear_infinite]" : undefined}
      />
      <circle cx="16" cy="16" r="7" stroke={orbit} strokeWidth="1.5" opacity="0.6" />
      <circle cx="16" cy="16" r="2.5" fill={ring} />
      <circle cx="29" cy="16" r="1.5" fill={orbit} />
      <circle cx="3" cy="16" r="1" fill={ring} opacity="0.6" />
    </svg>
  );
}
