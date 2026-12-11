import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cx } from "./cx";

export type ButtonVariant = "primary" | "secondary" | "quiet" | "danger";
export type ButtonSize = "md" | "sm";

const BASE =
  "inline-flex items-center justify-center gap-2 rounded-md font-semibold whitespace-nowrap transition-colors duration-150 " +
  "disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-stamp text-white hover:bg-stamp-strong active:bg-stamp-strong",
  secondary: "border border-ink bg-transparent text-ink hover:bg-hover",
  quiet: "border border-rule bg-paper text-ink-2 hover:border-ink-3 hover:text-ink",
  danger: "border border-breaking bg-paper text-breaking hover:bg-breaking-tint",
};

const SIZES: Record<ButtonSize, string> = {
  md: "px-4 py-2.5 text-sm",
  sm: "px-3 py-1.5 text-sm",
};

/** The class names of a button, for elements that are not one of the components below. */
export function buttonClass({ variant = "primary", size = "md" }: { variant?: ButtonVariant; size?: ButtonSize } = {}) {
  return cx(BASE, VARIANTS[variant], SIZES[size]);
}

/** A small spinner for a button that is working; hidden from assistive technology (the label says it). */
export function Spinner() {
  return (
    <svg viewBox="0 0 16 16" className="size-3.5 motion-safe:animate-spin" aria-hidden="true">
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeOpacity="0.3" strokeWidth="2" />
      <path d="M14 8a6 6 0 0 0-6-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function Button({
  variant,
  size,
  pending = false,
  className,
  children,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant; size?: ButtonSize; pending?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled === true || pending}
      aria-busy={pending || undefined}
      className={cx(buttonClass({ variant, size }), className)}
    >
      {pending && <Spinner />}
      {children}
    </button>
  );
}

export function LinkButton({
  variant,
  size,
  className,
  children,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize; children: ReactNode }) {
  return (
    <Link {...props} className={cx(buttonClass({ variant, size }), className)}>
      {children}
    </Link>
  );
}
