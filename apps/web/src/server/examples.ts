import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/**
 * The repository's example contracts, which the New run page can start a run on in one click (REDESIGN_PLAN §6.2).
 * They are read on the server from `examples/` (the web app runs from `apps/web`, locally and in the container
 * image, which holds the whole repository), so nothing of them is bundled into the page. The ids are a fixed
 * list: a form value only ever selects one of these entries, never a path.
 */
export interface Example {
  id: string;
  label: string;
  base: string;
  head: string;
  traffic?: string;
}

export const EXAMPLES: Example[] = [
  {
    id: "petstore-breaking",
    label: "Petstore, a breaking change, with recorded traffic",
    base: "examples/petstore/v1.yaml",
    head: "examples/petstore/v2-breaking.yaml",
    traffic: "examples/petstore/traffic.jsonl",
  },
  {
    id: "petstore-additive",
    label: "Petstore, an additive change, without traffic",
    base: "examples/petstore/v1.yaml",
    head: "examples/petstore/v2-additive.yaml",
  },
];

export interface ExampleFile {
  name: string;
  text: string;
}

function basename(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

/** The files of an example, or undefined for an unknown id. Throws if the repository's files are missing. */
export async function loadExample(
  id: string,
  root = resolve(process.cwd(), "../..")
): Promise<{ base: ExampleFile; head: ExampleFile; traffic?: ExampleFile } | undefined> {
  const example = EXAMPLES.find((candidate) => candidate.id === id);
  if (!example) return undefined;
  const read = async (path: string): Promise<ExampleFile> => ({
    name: basename(path),
    text: await readFile(resolve(root, path), "utf8"),
  });
  const [base, head, traffic] = await Promise.all([
    read(example.base),
    read(example.head),
    example.traffic === undefined ? undefined : read(example.traffic),
  ]);
  return { base, head, ...(traffic === undefined ? {} : { traffic }) };
}
