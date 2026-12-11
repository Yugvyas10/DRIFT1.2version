"use client";

import { useActionState, useRef, useState, type DragEvent } from "react";
import type { FormState } from "@/app/actions";
import { formatBytes, MAX_BROWSER_UPLOAD_BYTES } from "@/lib/canvas";
import { Button } from "../ui/button";
import { cx } from "../ui/cx";
import { controlClass, labelClass } from "../ui/field";
import { Notice } from "../ui/misc";

type Slot = "base" | "head" | "traffic";

interface Chosen {
  name: string;
  size: number;
  /** Why the file is refused before upload (wrong type), if it is. */
  problem?: string;
}

const SLOTS: { slot: Slot; label: string; hint: string; accept: string[]; required: boolean }[] = [
  {
    slot: "base",
    label: "Old contract (base)",
    hint: "OpenAPI 3.0 or 3.1, YAML or JSON",
    accept: [".yaml", ".yml", ".json"],
    required: true,
  },
  {
    slot: "head",
    label: "New contract (head)",
    hint: "OpenAPI 3.0 or 3.1, YAML or JSON",
    accept: [".yaml", ".yml", ".json"],
    required: true,
  },
  {
    slot: "traffic",
    label: "Traffic (optional; drift-traffic/v1 JSONL or HAR)",
    hint: "Recorded requests and responses; secrets are redacted before use",
    accept: [".jsonl", ".ndjson", ".har", ".json"],
    required: false,
  },
];

const FAIL_ON = [
  { value: "", label: "Project policy" },
  { value: "breaking", label: "BREAKING" },
  { value: "risky", label: "RISKY or BREAKING" },
] as const;

function check(file: File, accept: string[]): Chosen {
  const lower = file.name.toLowerCase();
  const ok = accept.some((extension) => lower.endsWith(extension));
  return {
    name: file.name,
    size: file.size,
    ...(ok ? {} : { problem: `Not a ${accept.join(", ")} file` }),
  };
}

/**
 * One drop zone: a labelled file input drawn as a dashed sheet. Dropping a file on it puts the file into the input,
 * so the form submits it exactly as if it had been chosen in the file dialog.
 */
function FileDrop({
  slot,
  label,
  hint,
  accept,
  required,
  chosen,
  onChosen,
}: (typeof SLOTS)[number] & { chosen: Chosen | undefined; onChosen: (chosen: Chosen | undefined) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const id = `run-${slot}`;
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (!file || !input.current) return;
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.current.files = transfer.files;
    onChosen(check(file, accept));
  };
  return (
    <label
      htmlFor={id}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => {
        setOver(false);
      }}
      onDrop={onDrop}
      className={cx(
        "flex min-h-40 cursor-pointer flex-col justify-between gap-3 rounded-md border-[1.5px] border-dashed p-4 transition-colors duration-150",
        "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-3 has-[:focus-visible]:outline-stamp",
        over
          ? "border-stamp bg-stamp-tint"
          : chosen?.problem !== undefined
            ? "border-breaking bg-breaking-tint"
            : chosen
              ? "border-ink-3 bg-paper"
              : "border-rule bg-sheet hover:border-ink-3"
      )}
    >
      <span>
        <span className={labelClass}>{label}</span>
        <span className="mt-1 block text-xs text-ink-2">{hint}</span>
      </span>
      <input
        ref={input}
        id={id}
        name={slot}
        type="file"
        required={required}
        accept={accept.join(",")}
        aria-invalid={chosen?.problem !== undefined || undefined}
        aria-describedby={`${id}-state`}
        className="sr-only"
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          onChosen(file ? check(file, accept) : undefined);
        }}
      />
      <span id={`${id}-state`} className="text-sm">
        {chosen === undefined ? (
          <span className="text-ink-2">
            Drop a file here or <span className="font-semibold text-stamp underline">choose one</span>
          </span>
        ) : (
          <>
            <span className="block font-mono text-[13px] font-semibold break-all text-ink">{chosen.name}</span>
            <span className={chosen.problem === undefined ? "text-ink-2" : "font-medium text-breaking"}>
              {chosen.problem ?? formatBytes(chosen.size)}
            </span>
          </>
        )}
      </span>
    </label>
  );
}

/**
 * The New run form (REDESIGN_PLAN §6.2): three drop zones, a meter of the files' total against the 25 MiB browser
 * limit (submit is blocked above it, with the `drift run` alternative), one-click examples, and the advanced
 * options folded away. The server checks everything again; this only saves a wasted upload.
 */
export function NewRunForm({
  action,
  examples,
}: {
  action: (state: FormState, form: FormData) => Promise<FormState>;
  examples: { id: string; label: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const [chosen, setChosen] = useState<Partial<Record<Slot, Chosen | undefined>>>({});
  const [commit, setCommit] = useState("");
  const files = SLOTS.flatMap(({ slot }) => chosen[slot] ?? []);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  const tooLarge = total > MAX_BROWSER_UPLOAD_BYTES;
  const badType = files.some((file) => file.problem !== undefined);
  const commitBad = commit !== "" && !/^[0-9a-fA-F]{40}$/.test(commit);
  const share = Math.min(1, total / MAX_BROWSER_UPLOAD_BYTES);

  return (
    <form
      action={formAction}
      // React resets the form's file inputs once the action returns; clear what the drop zones show with them.
      onReset={() => {
        setChosen({});
      }}
      className="space-y-6"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 md:grid-cols-3">
        {SLOTS.map((slot) => (
          <FileDrop
            key={slot.slot}
            {...slot}
            chosen={chosen[slot.slot]}
            onChosen={(file) => {
              setChosen((current) => ({ ...current, [slot.slot]: file }));
            }}
          />
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span id="run-size-label" className="font-semibold">
            Upload size
          </span>
          <span className={cx("font-mono text-[13px]", tooLarge ? "font-semibold text-breaking" : "text-ink-2")}>
            {formatBytes(total)} of {formatBytes(MAX_BROWSER_UPLOAD_BYTES)}
          </span>
        </div>
        <meter
          aria-labelledby="run-size-label"
          min={0}
          max={MAX_BROWSER_UPLOAD_BYTES}
          value={total}
          className="sr-only"
        />
        <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-rule/60">
          <div
            className={cx(
              "h-full origin-left scale-x-0 rounded-full transition-transform duration-300 ease-out",
              tooLarge ? "bg-breaking" : "bg-stamp"
            )}
            // Set through the DOM, not a style attribute: the CSP allows no inline style attributes.
            ref={(element) => {
              if (element) element.style.transform = `scaleX(${String(share)})`;
            }}
          />
        </div>
        {tooLarge && (
          <p className="text-sm font-medium text-breaking" role="alert">
            Together the files may be at most 25 MiB here. Use <code className="font-mono">drift run</code> for larger
            ones.
          </p>
        )}
      </div>

      <details className="group rounded-md border border-rule bg-sheet">
        <summary className="cursor-pointer list-none px-4 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <span className="mr-2 inline-block transition-transform duration-150 group-open:rotate-90" aria-hidden="true">
            ›
          </span>
          Advanced: commit, branch, fail on, seed
        </summary>
        <div className="grid gap-5 border-t border-rule px-4 py-5 md:grid-cols-2">
          <div className="space-y-1.5">
            <label htmlFor="run-commit" className={labelClass}>
              Commit (optional; the full 40-character SHA)
            </label>
            <input
              id="run-commit"
              name="commit"
              autoComplete="off"
              spellCheck={false}
              pattern="[0-9a-fA-F]{40}"
              value={commit}
              onChange={(event) => {
                setCommit(event.currentTarget.value.trim());
              }}
              aria-invalid={commitBad || undefined}
              aria-describedby="run-commit-hint"
              className={cx(controlClass, "font-mono")}
            />
            <p id="run-commit-hint" className={cx("text-xs", commitBad ? "font-medium text-breaking" : "text-ink-2")}>
              {commitBad
                ? `${String(commit.length)} of 40 hexadecimal characters`
                : "Leave it empty and the run records no commit."}
            </p>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="run-branch" className={labelClass}>
              Branch (optional)
            </label>
            <input id="run-branch" name="branch" maxLength={255} autoComplete="off" className={controlClass} />
          </div>
          <fieldset className="space-y-1.5">
            <legend className={labelClass}>Fail on</legend>
            <div className="inline-flex flex-wrap rounded-md border border-rule bg-paper p-0.5">
              {FAIL_ON.map((option) => (
                <label
                  key={option.value}
                  className="cursor-pointer rounded-sm px-3 py-1.5 text-sm font-semibold text-ink-2 has-checked:bg-stamp has-checked:text-white has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-stamp"
                >
                  <input
                    type="radio"
                    name="failOn"
                    value={option.value}
                    defaultChecked={option.value === ""}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              ))}
            </div>
            <p className="text-xs text-ink-2">The project policy fails on BREAKING unless it says otherwise.</p>
          </fieldset>
          <div className="space-y-1.5">
            <label htmlFor="run-seed" className={labelClass}>
              Seed (optional)
            </label>
            <input id="run-seed" name="seed" type="number" min={0} step={1} className={controlClass} />
            <p className="text-xs text-ink-2">The same seed generates the same synthetic samples.</p>
          </div>
        </div>
      </details>

      {state.error !== undefined && (
        <Notice tone="breaking" role="alert">
          {state.error}
        </Notice>
      )}

      <div className="flex flex-wrap items-center gap-x-6 gap-y-4 border-t border-rule pt-5">
        <Button type="submit" pending={pending} disabled={tooLarge || badType}>
          {pending ? "Starting…" : "Start run"}
        </Button>
        {examples.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-2">or use an example:</span>
            {examples.map((example) => (
              <Button
                key={example.id}
                type="submit"
                name="example"
                value={example.id}
                formNoValidate
                variant="quiet"
                size="sm"
                disabled={pending}
              >
                {example.label}
              </Button>
            ))}
          </div>
        )}
      </div>
    </form>
  );
}
