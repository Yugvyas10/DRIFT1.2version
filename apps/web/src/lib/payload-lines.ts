/**
 * A JSON payload as pretty-printed lines, each knowing the JSON pointer of the value it starts, so a page can mark
 * the line a validation error points at, or draw a redaction bar over a redacted value, without re-running
 * validation (REDESIGN_PLAN §6.4: "pointer → line mapping done in the web app from the payload JSON").
 */
export interface PayloadLine {
  depth: number;
  /** `"name": ` for an object member; absent for array items and closing brackets. */
  key?: string;
  /** The value's text, or an opening/closing bracket, with its trailing comma. */
  value: string;
  /** The pointer of the value this line starts; null on closing brackets. */
  pointer: string | null;
}

function escape(segment: string): string {
  return segment.replaceAll("~", "~0").replaceAll("/", "~1");
}

function walk(value: unknown, pointer: string, depth: number, key: string | undefined, comma: string): PayloadLine[] {
  const open = (text: string): PayloadLine => ({ depth, ...(key === undefined ? {} : { key }), value: text, pointer });
  if (Array.isArray(value)) {
    if (value.length === 0) return [open(`[]${comma}`)];
    return [
      open("["),
      ...value.flatMap((item, index) =>
        walk(item, `${pointer}/${String(index)}`, depth + 1, undefined, index < value.length - 1 ? "," : "")
      ),
      { depth, value: `]${comma}`, pointer: null },
    ];
  }
  if (value !== null && typeof value === "object") {
    const entries = Object.entries(value);
    if (entries.length === 0) return [open(`{}${comma}`)];
    return [
      open("{"),
      ...entries.flatMap(([name, item], index) =>
        walk(
          item,
          `${pointer}/${escape(name)}`,
          depth + 1,
          `${JSON.stringify(name)}: `,
          index < entries.length - 1 ? "," : ""
        )
      ),
      { depth, value: `}${comma}`, pointer: null },
    ];
  }
  // Payloads are parsed JSON, so every value here stringifies.
  return [open(`${JSON.stringify(value)}${comma}`)];
}

/** The lines of `value` as `JSON.stringify(value, null, 2)` would print them. */
export function payloadLines(value: unknown): PayloadLine[] {
  return walk(value, "", 0, undefined, "");
}

/** "email" for the redaction marker "[REDACTED:email]" that the corpus stage writes, else undefined. */
export function redactedKind(value: unknown): string | undefined {
  return typeof value === "string" ? /^\[REDACTED:([\w-]+)\]$/.exec(value)?.[1] : undefined;
}
