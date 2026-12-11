import type { ComponentProps, ReactNode } from "react";
import { cx } from "./cx";

/** Class names of text inputs, selects and textareas. */
export const controlClass =
  "w-full rounded-md border border-rule bg-paper px-3 py-2 text-sm text-ink placeholder:text-ink-3 " +
  "transition-colors duration-150 hover:border-ink-3 focus-visible:border-stamp focus-visible:outline-offset-0 " +
  "disabled:cursor-not-allowed disabled:bg-hover aria-invalid:border-breaking";

export const labelClass = "block text-sm font-semibold text-ink";

/**
 * A labelled form control with an optional hint and error. The control is passed as children and must carry
 * `id={id}`; the hint and error ids are `${id}-hint` and `${id}-error`, for its `aria-describedby`.
 */
export function Field({
  id,
  label,
  hint,
  error,
  children,
  className,
}: {
  id: string;
  label: ReactNode;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cx("space-y-1.5", className)}>
      <label htmlFor={id} className={labelClass}>
        {label}
      </label>
      {children}
      {hint !== undefined && (
        <p id={`${id}-hint`} className="text-xs text-ink-2">
          {hint}
        </p>
      )}
      {error !== undefined && (
        <p id={`${id}-error`} className="text-xs font-medium text-breaking">
          {error}
        </p>
      )}
    </div>
  );
}

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cx(controlClass, className)} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cx(controlClass, "pr-8", className)} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={cx(controlClass, "min-h-24", className)} />;
}
