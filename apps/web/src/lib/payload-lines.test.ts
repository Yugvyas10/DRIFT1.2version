import { describe, expect, it } from "vitest";
import { payloadLines, redactedKind } from "./payload-lines";

describe("payloadLines", () => {
  const body = { name: "Rex", tags: ["a", { "x/y": 1 }], owner: { email: "[REDACTED:email]" }, empty: {}, none: [] };

  it("prints exactly what JSON.stringify(value, null, 2) prints", () => {
    const text = payloadLines(body)
      .map((line) => `${"  ".repeat(line.depth)}${line.key ?? ""}${line.value}`)
      .join("\n");
    expect(text).toBe(JSON.stringify(body, null, 2));
  });

  it("gives each line the pointer of the value it starts, escaping ~ and /", () => {
    const pointers = payloadLines(body).map((line) => line.pointer);
    expect(pointers).toEqual([
      "",
      "/name",
      "/tags",
      "/tags/0",
      "/tags/1",
      "/tags/1/x~1y",
      null,
      null,
      "/owner",
      "/owner/email",
      null,
      "/empty",
      "/none",
      null,
    ]);
  });

  it("prints a scalar on one line", () => {
    expect(payloadLines("x")).toEqual([{ depth: 0, value: '"x"', pointer: "" }]);
  });
});

describe("redactedKind", () => {
  it("reads the corpus stage's marker and nothing else", () => {
    expect(redactedKind("[REDACTED:email]")).toBe("email");
    expect(redactedKind("[REDACTED:api-key]")).toBe("api-key");
    expect(redactedKind("REDACTED")).toBeUndefined();
    expect(redactedKind(4)).toBeUndefined();
  });
});
