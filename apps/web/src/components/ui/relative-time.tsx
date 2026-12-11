"use client";

import { useSyncExternalStore } from "react";

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 31_536_000],
  ["month", 2_592_000],
  ["week", 604_800],
  ["day", 86_400],
  ["hour", 3_600],
  ["minute", 60],
  ["second", 1],
];

/** "3 minutes ago" for a moment, from now. */
export function relative(iso: string, now: number): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const format = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size || unit === "second") return format.format(Math.round(seconds / size), unit);
  }
  return format.format(0, "second");
}

/** The exact UTC time, as the server renders it and as the tooltip shows it. */
export function exactUtc(iso: string): string {
  return `${iso.replace("T", " ").slice(0, 16)} UTC`;
}

/** A clock that ticks once a minute, shared by every relative time on the page. */
let minute = Math.floor(Date.now() / 60_000) * 60_000;
function subscribe(onTick: () => void): () => void {
  const timer = setInterval(() => {
    minute = Math.floor(Date.now() / 60_000) * 60_000;
    onTick();
  }, 15_000);
  return () => {
    clearInterval(timer);
  };
}

/**
 * A time shown relative to now ("3 minutes ago") with the exact UTC time in its tooltip. The server renders the
 * exact time, so the first paint matches; the relative form replaces it once the page runs, and every minute.
 */
export function RelativeTime({ iso }: { iso: string }) {
  const now = useSyncExternalStore<number | undefined>(
    subscribe,
    () => minute,
    () => undefined
  );
  return (
    <time dateTime={iso} title={exactUtc(iso)}>
      {now === undefined ? exactUtc(iso) : relative(iso, now)}
    </time>
  );
}
