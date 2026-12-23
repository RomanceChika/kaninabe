import type { Files } from "./io.ts";

/** A copy that a product keeps of a template of the framework mount. */
export interface CopyPair {
  /** From the product root: where the template is, in the mount `kaninabe/`. */
  readonly template: string;
  /** From the product root: where the product keeps the copy. */
  readonly copy: string;
}

/** The templates that are copied, and where: the one place that lists them. */
export const copyPairs: readonly CopyPair[] = [{ template: "kaninabe/templates/workflows/pr-gate.product.yml", copy: ".github/workflows/pr-gate.yml" }];

export interface CopiesResult {
  /** What cannot be judged: any of these means the answer is exit 2. */
  readonly stops: readonly string[];
  /** The copies that differ or are missing. */
  readonly red: readonly string[];
}

type Difference = { readonly stop: string } | { readonly red: string };

/** What is wrong with a copy whose template and copy are plain files, or nothing when they are the same. */
const difference = (files: Files, root: string, pair: CopyPair): Difference | undefined => {
  let template: Uint8Array;
  let copy: Uint8Array;
  try {
    template = files.read(root, pair.template);
  } catch {
    return { stop: `cannot judge ${pair.copy}: cannot read the template ${pair.template}` };
  }
  try {
    copy = files.read(root, pair.copy);
  } catch {
    return { stop: `cannot judge ${pair.copy}: cannot read the copy` };
  }
  return Buffer.compare(template, copy) === 0 ? undefined : { red: `copy differs from its template: ${pair.copy}` };
};

/** Compares every copy with its template, byte for byte, and names every one that is wrong (it stops at none). */
export const checkCopies = (files: Files, root: string, pairs: readonly CopyPair[]): CopiesResult => {
  const stops: string[] = [];
  const red: string[] = [];
  for (const pair of pairs) {
    if (files.state(root, pair.template) !== "file") {
      stops.push(`cannot judge ${pair.copy}: the template ${pair.template} is not a plain file that can be read`);
      continue;
    }
    const copy = files.state(root, pair.copy);
    if (copy === "missing") {
      red.push(`copy is missing: ${pair.copy}`);
      continue;
    }
    if (copy === "other") {
      stops.push(`cannot judge ${pair.copy}: the copy is not a plain file that can be read`);
      continue;
    }
    const found = difference(files, root, pair);
    if (found === undefined) continue;
    if ("stop" in found) stops.push(found.stop);
    else red.push(found.red);
  }
  return { stops, red };
};
