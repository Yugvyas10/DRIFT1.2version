"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/**
 * `[` and `]` open the previous and next change of the run (REDESIGN_PLAN §6.4). Ignored while typing in a field,
 * and with a modifier held, so the browser's own shortcuts keep working.
 */
export function ChangeKeys({ previous, next }: { previous?: string; next?: string }) {
  const router = useRouter();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      const href = event.key === "[" ? previous : event.key === "]" ? next : undefined;
      if (href === undefined) return;
      event.preventDefault();
      router.push(href);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [router, previous, next]);
  return null;
}
