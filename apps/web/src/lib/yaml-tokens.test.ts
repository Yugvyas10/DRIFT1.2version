import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { yamlTokens, type YamlTokenKind } from "./yaml-tokens";

const kinds = (line: string) =>
  yamlTokens(line)
    .filter((token) => token.text.trim() !== "")
    .map((token): [YamlTokenKind, string] => [token.kind, token.text.trim()]);

describe("yamlTokens", () => {
  it("separates a key from a string value", () => {
    expect(kinds('  title: "Petstore"')).toEqual([
      ["key", "title"],
      ["punct", ":"],
      ["string", '"Petstore"'],
    ]);
  });

  it("marks numbers, literals, list dashes and comments", () => {
    expect(kinds("    - 200 # ok")).toEqual([
      ["punct", "-"],
      ["number", "200"],
      ["comment", "# ok"],
    ]);
    expect(kinds("required: true")).toEqual([
      ["key", "required"],
      ["punct", ":"],
      ["literal", "true"],
    ]);
  });

  it("keeps a # inside quotes and a colon inside a value", () => {
    expect(kinds('pattern: "^#[0-9a-f]{6}$"')).toEqual([
      ["key", "pattern"],
      ["punct", ":"],
      ["string", '"^#[0-9a-f]{6}$"'],
    ]);
    expect(kinds("url: https://example.com/a")).toEqual([
      ["key", "url"],
      ["punct", ":"],
      ["plain", "https://example.com/a"],
    ]);
  });

  it("reads JSON lines too", () => {
    expect(kinds('    "type": "string",')).toEqual([
      ["key", '"type"'],
      ["punct", ":"],
      ["string", '"string"'],
      ["punct", ","],
    ]);
  });

  it("always joins back to the line exactly", () => {
    const root = fileURLToPath(new URL("../../../../examples/petstore/", import.meta.url));
    for (const file of ["v1.yaml", "v2-breaking.yaml"]) {
      for (const line of readFileSync(`${root}${file}`, "utf8").split(/\r?\n/)) {
        expect(
          yamlTokens(line)
            .map((token) => token.text)
            .join("")
        ).toBe(line);
      }
    }
    for (const line of ["", "   ", "- ", "key:", "#only", "a: 'b' # c", '{"a": 1}']) {
      expect(
        yamlTokens(line)
          .map((token) => token.text)
          .join("")
      ).toBe(line);
    }
  });
});
