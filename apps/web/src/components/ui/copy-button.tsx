"use client";

import { useEffect, useState } from "react";
import { cx } from "./cx";

/** Copies a text to the clipboard and says so for two seconds, to sighted and screen-reader users alike. */
export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => {
      setState("idle");
    }, 2000);
    return () => {
      clearTimeout(timer);
    };
  }, [state]);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(text).then(
          () => {
            setState("copied");
          },
          () => {
            setState("failed");
          }
        );
      }}
      className={cx(
        "inline-flex items-center gap-1.5 rounded-sm border border-rule bg-paper px-2 py-1 text-xs font-semibold text-ink-2 transition-colors duration-150 hover:border-ink-3 hover:text-ink",
        className
      )}
    >
      <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
        {state === "copied" ? (
          <path
            d="M3 8.5 6.5 12 13 4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ) : (
          <>
            <rect x="5.5" y="5.5" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <path
              d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.4"
            />
          </>
        )}
      </svg>
      <span aria-live="polite">{state === "copied" ? "Copied" : state === "failed" ? "Copy failed" : label}</span>
    </button>
  );
}
