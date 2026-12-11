import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { EXAMPLES, loadExample } from "./examples";

const root = fileURLToPath(new URL("../../../../", import.meta.url));

describe("loadExample", () => {
  it("reads an example's files from the repository", async () => {
    const example = await loadExample("petstore-breaking", root);
    expect(example?.base).toEqual({
      name: "v1.yaml",
      text: readFileSync(`${root}examples/petstore/v1.yaml`, "utf8"),
    });
    expect(example?.head.name).toBe("v2-breaking.yaml");
    expect(example?.traffic?.name).toBe("traffic.jsonl");
  });

  it("has no traffic where the example has none", async () => {
    expect((await loadExample("petstore-additive", root))?.traffic).toBeUndefined();
  });

  it("takes only the listed ids, never a path", async () => {
    expect(await loadExample("../../etc/passwd", root)).toBeUndefined();
    expect(await loadExample("examples/petstore/v1.yaml", root)).toBeUndefined();
  });

  it("lists files that exist", () => {
    for (const example of EXAMPLES) {
      for (const path of [example.base, example.head, example.traffic]) {
        if (path !== undefined) expect(() => readFileSync(`${root}${path}`)).not.toThrow();
      }
    }
  });
});
