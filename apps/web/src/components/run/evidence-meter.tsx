/** Static width classes in twentieths, so the meter needs no inline style (the CSP allows none). */
const WIDTHS = [
  "w-0",
  "w-[5%]",
  "w-[10%]",
  "w-[15%]",
  "w-[20%]",
  "w-[25%]",
  "w-[30%]",
  "w-[35%]",
  "w-[40%]",
  "w-[45%]",
  "w-[50%]",
  "w-[55%]",
  "w-[60%]",
  "w-[65%]",
  "w-[70%]",
  "w-[75%]",
  "w-[80%]",
  "w-[85%]",
  "w-[90%]",
  "w-[95%]",
  "w-full",
];

/** Two bars of the same scale: samples that reached the change and samples that fail because of it, split by origin. */
export function EvidenceMeter({
  rows,
  scale,
}: {
  rows: { label: string; recorded: number; synthetic: number }[];
  scale: number;
}) {
  const width = (count: number) => WIDTHS[Math.round((count / scale) * 20)] ?? "w-0";
  return (
    <dl className="max-w-xl space-y-3 text-sm">
      {rows.map((row) => (
        <div key={row.label} className="grid grid-cols-[9rem_minmax(0,1fr)] items-center gap-3">
          <dt className="text-ink-2">{row.label}</dt>
          <dd className="space-y-1">
            <span aria-hidden="true" className="flex h-2.5 overflow-hidden rounded-sm bg-rule/50">
              <span className={`h-full bg-ink ${width(row.recorded)}`} />
              <span className={`h-full bg-ink-3/60 ${width(row.synthetic)}`} />
            </span>
            <span>
              {row.recorded} recorded, {row.synthetic} synthetic
            </span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
