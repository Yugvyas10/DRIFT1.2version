"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cx } from "./ui/cx";

/** The organisation's sections in the spine rail, with the current one marked. */
export function SpineNav({ org }: { org: string }) {
  const path = usePathname();
  const items = [
    { label: "Projects", href: `/dashboard/${org}`, match: (p: string) => p.startsWith(`/dashboard/${org}`) },
    { label: "API keys", href: `/settings/${org}/keys`, match: (p: string) => p.startsWith(`/settings/${org}/keys`) },
    {
      label: "Members",
      href: `/settings/${org}/members`,
      match: (p: string) => p.startsWith(`/settings/${org}/members`),
    },
    {
      label: "Audit log",
      href: `/settings/${org}/audit`,
      match: (p: string) => p.startsWith(`/settings/${org}/audit`),
    },
  ];
  return (
    <nav aria-label="Organisation">
      <ul className="space-y-0.5">
        {items.map((item) => {
          const current = item.match(path);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cx(
                  "block rounded-sm px-3 py-2 text-sm font-semibold transition-colors duration-150",
                  "focus-visible:outline-white",
                  current ? "bg-white text-stamp" : "text-stamp-tint hover:bg-white/12 hover:text-white"
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
