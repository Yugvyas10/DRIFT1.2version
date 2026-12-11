import Link from "next/link";
import type { ReactNode } from "react";
import { signOutEverywhereAction } from "@/app/actions";
import { db } from "@/server/context";
import { SignOutButton } from "./auth-forms";
import { Logo } from "./logo";
import { SpineNav } from "./spine-nav";
import { Breadcrumbs } from "./ui/misc";
import { Stamp } from "./ui/verdict";

export interface Crumb {
  label: string;
  href?: string;
}

/**
 * The violet spine: the mark, the organisation's sections, and who is signed in. The phone menu leaves the mark
 * out (`brand={false}`): the top bar above it already carries it.
 */
function Spine({
  user,
  org,
  demo,
  live,
  brand = true,
}: {
  user: { email: string };
  org?: string;
  demo: boolean;
  live: boolean;
  brand?: boolean;
}) {
  return (
    <div className="flex h-full flex-col gap-8 px-4 py-6">
      {brand && (
        <Link href="/dashboard" className="flex items-center gap-2.5 px-2 text-white focus-visible:outline-white">
          <Logo className="size-8" tone="mono" spinning={live} />
          <span className="font-wide text-lg font-extrabold tracking-wide">DRIFT</span>
        </Link>
      )}
      {org !== undefined && (
        <div className="space-y-2">
          <p className="px-3 font-mono text-xs break-all text-stamp-tint/80">{org}</p>
          <SpineNav org={org} />
        </div>
      )}
      {demo && (
        <div className="px-2">
          <Stamp tone="ink" size="sm" decorative className="rotate-[-4deg] border-white text-white mix-blend-normal">
            DEMO
          </Stamp>
        </div>
      )}
      <div className="mt-auto space-y-3 border-t border-white/20 px-2 pt-4 text-sm">
        <p className="break-all text-stamp-tint" title="Signed in as">
          {user.email}
        </p>
        <div className="flex flex-wrap gap-2 [&_button]:border-white/40 [&_button]:bg-transparent [&_button]:text-white [&_button:hover]:bg-white/12">
          <SignOutButton />
          <form action={signOutEverywhereAction}>
            <button
              type="submit"
              title="Ends your sessions on every device"
              className="rounded-md border px-3 py-1.5 text-sm font-semibold transition-colors duration-150"
            >
              Sign out everywhere
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

/**
 * The frame of every signed-in page (REDESIGN_PLAN §5.3): the violet spine rail with the organisation's sections,
 * breadcrumbs, the page title with its actions, and the page. Below 768 px the spine becomes a top bar whose menu
 * opens the same rail. A demonstration organisation (PLAN Q12) is labelled DEMO on every one of its pages.
 */
export async function Shell({
  user,
  org,
  title,
  crumbs,
  actions,
  live = false,
  children,
}: {
  user: { email: string };
  /** The organisation the page is about, for its navigation. */
  org?: string;
  title: string;
  /** Where the page sits; by default the organisation list and the organisation. */
  crumbs?: Crumb[];
  /** Buttons or links beside the title. */
  actions?: ReactNode;
  /** A run on this page is live: the mark turns. */
  live?: boolean;
  children: ReactNode;
}) {
  // The page has already checked that the user belongs to the organisation; this reads one flag of it.
  const demo =
    org !== undefined &&
    ((await db.organization.findUnique({ where: { slug: org }, select: { demo: true } }))?.demo ?? false);
  const trail: Crumb[] = crumbs ?? [
    { label: "Organisations", href: "/dashboard" },
    ...(org === undefined ? [] : [{ label: org, href: `/dashboard/${org}` }]),
  ];
  return (
    <div className="min-h-screen md:grid md:grid-cols-[15rem_minmax(0,1fr)]">
      {/* Phone and small tablet: a top bar whose menu opens the spine. */}
      <header className="sticky top-0 z-20 flex items-center justify-between bg-stamp px-4 py-3 text-white md:hidden">
        <Link href="/dashboard" className="flex items-center gap-2 focus-visible:outline-white">
          <Logo className="size-7" tone="mono" spinning={live} />
          <span className="font-wide font-extrabold tracking-wide">DRIFT</span>
        </Link>
        <button
          type="button"
          popoverTarget="spine-menu"
          className="rounded-md border border-white/40 px-3 py-1.5 text-sm font-semibold focus-visible:outline-white"
        >
          Menu
        </button>
      </header>
      <div
        id="spine-menu"
        popover="auto"
        className="inset-x-0 top-14 bottom-0 m-0 h-auto w-full bg-stamp text-white backdrop:bg-ink/30 md:hidden"
      >
        <Spine user={user} org={org} demo={demo} live={live} brand={false} />
      </div>

      <aside className="sticky top-0 hidden h-screen bg-stamp text-white md:block">
        <Spine user={user} org={org} demo={demo} live={live} />
      </aside>

      <div className="min-w-0">
        {demo && (
          <p
            role="note"
            data-testid="demo-banner"
            className="border-b border-risky-fill bg-risky-tint px-6 py-2 text-sm font-medium text-risky"
          >
            DEMO organisation: its runs come from the drift CLI on the example contracts in the repository, not from a
            real API.
          </p>
        )}
        <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 lg:px-10">
          <Breadcrumbs items={[...trail, { label: title }]} />
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4 border-b-2 border-ink pb-4">
            <h1 className="font-semiwide min-w-0 text-3xl font-extrabold tracking-tight break-words">{title}</h1>
            {actions !== undefined && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
          </div>
          <div className="mt-8 space-y-8">{children}</div>
        </main>
      </div>
    </div>
  );
}

/** Shown when a member opens a page their role does not allow. */
export function NotAllowed({ what }: { what: string }) {
  return (
    <div className="sheet-panel p-6">
      <p className="font-bold">Not part of your role</p>
      <p className="mt-1 text-sm text-ink-2">Your role in this organisation does not include {what}.</p>
    </div>
  );
}
