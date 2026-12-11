import Link from "next/link";
import { Logo } from "./logo";
import { cx } from "./ui/cx";

export interface PublicLink {
  label: string;
  href: string;
}

const DEFAULT_LINKS: PublicLink[] = [
  { label: "Docs", href: "/docs" },
  { label: "About", href: "/about" },
];

/**
 * The header of the public pages: the mark and folder-tab links (plain links styled as the tabs of a case file).
 * Below 640 px the tabs move into a menu, so every link stays reachable on a phone (REDESIGN_PLAN F3).
 */
export function PublicHeader({
  links = DEFAULT_LINKS,
  current,
  homeHref = "/",
  mark = true,
  width = "max-w-6xl",
}: {
  links?: PublicLink[];
  /** The href of the page being shown, drawn as the open tab. */
  current?: string;
  homeHref?: string;
  /** False where the violet spine rail already carries the mark (the landing page on wide screens). */
  mark?: boolean;
  /** The max-width class of the header's content, to line up with the page below it. */
  width?: string;
}) {
  const all = [...links, { label: "Sign in", href: "/login" }];
  return (
    <header className="sticky top-0 z-20 border-b border-rule bg-ground/95 backdrop-blur-sm">
      <nav aria-label="Main" className={cx("mx-auto flex items-end justify-between gap-6 px-5 pt-3 sm:px-8", width)}>
        <Link href={homeHref} className="flex items-center gap-2.5 pb-3 text-ink">
          <Logo className={cx("size-8", !mark && "lg:hidden")} />
          <span className="font-wide text-xl font-extrabold tracking-wide">DRIFT</span>
        </Link>
        <ul className="hidden items-end gap-1 sm:flex">
          {all.map((link) => {
            const open = link.href === current;
            return (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={open ? "page" : undefined}
                  className={cx(
                    "-mb-px block rounded-t-md border border-b-0 px-4 py-2.5 text-sm font-semibold transition-colors duration-150",
                    open
                      ? "border-rule bg-sheet text-ink"
                      : "border-transparent text-ink-2 hover:border-rule hover:bg-hover hover:text-ink"
                  )}
                >
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          popoverTarget="public-menu"
          className="mb-3 rounded-md border border-ink px-3 py-1.5 text-sm font-semibold sm:hidden"
        >
          Menu
        </button>
        <div
          id="public-menu"
          popover="auto"
          className="inset-x-0 top-16 m-0 w-full border-y border-rule bg-sheet p-4 shadow-lift backdrop:bg-ink/20 sm:hidden"
        >
          <ul className="space-y-1">
            {all.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  aria-current={link.href === current ? "page" : undefined}
                  className="block rounded-sm px-3 py-2.5 font-semibold text-ink hover:bg-hover aria-[current=page]:bg-stamp-tint aria-[current=page]:text-stamp"
                >
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </nav>
    </header>
  );
}
