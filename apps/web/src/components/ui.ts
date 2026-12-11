import { buttonClass } from "./ui/button";
import { controlClass, labelClass } from "./ui/field";

/**
 * Shared class names of the pages not yet rebuilt on the components in ./ui/ (REDESIGN_PLAN §5.2). They draw on
 * the same Case file tokens, so every page shares one look while the pages move to the components.
 */
export const ui = {
  input: controlClass,
  label: labelClass,
  button: buttonClass({ variant: "primary" }),
  buttonQuiet: buttonClass({ variant: "quiet", size: "sm" }),
  panel: "sheet-panel p-6",
  th: "px-3 py-2 text-left text-xs font-semibold tracking-wide text-ink-2 uppercase font-narrow",
  td: "px-3 py-2.5 text-sm",
  error: "rounded-md border border-breaking/50 bg-breaking-tint px-3 py-2 text-sm text-breaking",
} as const;
