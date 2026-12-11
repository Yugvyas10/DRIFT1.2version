/**
 * Splits one line of a YAML (or JSON) contract into coloured parts for the diff view. It is a reading aid, not a
 * parser: it only separates indentation, a list dash, a mapping key, a value and a trailing comment, and the parts
 * always join back to the line exactly (tested). Anything it does not recognise stays plain text.
 */
export type YamlTokenKind = "plain" | "punct" | "key" | "string" | "number" | "literal" | "comment";

export interface YamlToken {
  kind: YamlTokenKind;
  text: string;
}

const LITERALS = new Set(["true", "false", "null", "~", "yes", "no"]);
const NUMBER = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/;

/** The index of a ` #` comment start outside quotes, or -1. */
function commentStart(text: string): number {
  let quote: string | undefined;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (quote !== undefined) {
      if (char === "\\" && quote === '"') index += 1;
      else if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "#" && (index === 0 || /\s/.test(text.charAt(index - 1)))) {
      return index;
    }
  }
  return -1;
}

function valueTokens(text: string): YamlToken[] {
  if (text === "") return [];
  const leading = /^\s*/.exec(text)?.[0] ?? "";
  const trailing = /\s*,?\s*$/.exec(text.slice(leading.length))?.[0] ?? "";
  const core = text.slice(leading.length, text.length - trailing.length);
  const tokens: YamlToken[] = [];
  if (leading !== "") tokens.push({ kind: "plain", text: leading });
  if (core !== "") {
    let kind: YamlTokenKind = "plain";
    if (/^(["']).*\1$/.test(core)) kind = "string";
    else if (NUMBER.test(core)) kind = "number";
    else if (LITERALS.has(core.toLowerCase())) kind = "literal";
    tokens.push({ kind, text: core });
  }
  if (trailing !== "") tokens.push({ kind: "punct", text: trailing });
  return tokens;
}

export function yamlTokens(line: string): YamlToken[] {
  const tokens: YamlToken[] = [];
  const hash = commentStart(line);
  const body = hash === -1 ? line : line.slice(0, hash);
  const comment = hash === -1 ? "" : line.slice(hash);

  const indent = /^\s*/.exec(body)?.[0] ?? "";
  if (indent !== "") tokens.push({ kind: "plain", text: indent });
  let rest = body.slice(indent.length);

  const dash = /^-(?:\s+|$)/.exec(rest)?.[0];
  if (dash !== undefined) {
    tokens.push({ kind: "punct", text: dash });
    rest = rest.slice(dash.length);
  }

  // A key: a quoted string or a run without ": ", followed by ":" and a space or the end of the line.
  const key = /^("(?:[^"\\]|\\.)*"|'[^']*'|[^\s"'{[#][^:]*?)(\s*:)(?=\s|$)/.exec(rest);
  if (key?.[1] !== undefined && key[2] !== undefined) {
    tokens.push({ kind: "key", text: key[1] }, { kind: "punct", text: key[2] });
    rest = rest.slice(key[0].length);
  }

  tokens.push(...valueTokens(rest));
  if (comment !== "") tokens.push({ kind: "comment", text: comment });
  return tokens;
}
