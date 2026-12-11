"use client";

import { useId, useRef, type ReactNode } from "react";
import { Button, type ButtonVariant } from "./button";

/**
 * A native modal dialog opened by a button: focus moves into it, Escape and the close button end it, and focus
 * returns to the trigger (all native `<dialog>` behaviour). Use it only for tasks that need protected focus, such
 * as confirming a revoke or showing a secret once.
 */
export function Dialog({
  trigger,
  triggerVariant = "secondary",
  title,
  children,
}: {
  trigger: string;
  triggerVariant?: ButtonVariant;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  return (
    <>
      <Button
        variant={triggerVariant}
        onClick={() => {
          ref.current?.showModal();
        }}
      >
        {trigger}
      </Button>
      <dialog
        ref={ref}
        aria-labelledby={titleId}
        className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-md border border-rule bg-sheet p-0 text-ink shadow-lift backdrop:bg-ink/35"
      >
        <div className="flex items-center justify-between gap-4 border-b border-rule px-5 py-3">
          <h2 id={titleId} className="font-bold">
            {title}
          </h2>
          <Button
            variant="quiet"
            size="sm"
            aria-label="Close"
            onClick={() => {
              ref.current?.close();
            }}
          >
            Close
          </Button>
        </div>
        <div className="p-5">{children}</div>
      </dialog>
    </>
  );
}
