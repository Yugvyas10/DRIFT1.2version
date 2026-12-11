import { cx } from "./cx";

/**
 * A manila exhibit tag carrying a short address (E-1, S-4). The address is the visible text, so it is read as is;
 * the punched hole is drawn with a pseudo-element.
 */
export function ExhibitTag({ address, className }: { address: string; className?: string }) {
  return (
    <span
      className={cx(
        "font-wide relative inline-flex h-9 items-center rounded-l-sm rounded-r-xl border border-manila-edge bg-manila py-1 pr-7 pl-3 text-base font-extrabold text-ink",
        "after:absolute after:top-1/2 after:right-2.5 after:size-2 after:-translate-y-1/2 after:rounded-full after:border after:border-manila-edge after:bg-sheet",
        className
      )}
    >
      {address}
    </span>
  );
}
