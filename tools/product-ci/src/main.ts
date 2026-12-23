import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { classify } from "./classify.ts";
import { checkCopies, copyPairs } from "./copies.ts";
import type { CopyPair } from "./copies.ts";
import { commands } from "./commands.table.ts";
import type { Io } from "./io.ts";
import { parseRoots } from "./roots.ts";

const lines = (prefix: string, found: readonly string[]): string => found.map((line) => `${prefix}${line}\n`).join("");

/** The text of `product.md`, or why it cannot be read (it is a plain file, and UTF-8). */
const productMd = (io: Io, root: string): { text: string } | { stop: string } => {
  if (io.state(root, "product.md") !== "file") return { stop: "product.md is missing or is not a plain file" };
  let bytes: Uint8Array;
  try {
    bytes = io.read(root, "product.md");
  } catch {
    return { stop: "cannot read product.md" };
  }
  try {
    return { text: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes) };
  } catch {
    return { stop: "product.md is not UTF-8" };
  }
};

const handlers = (io: Io, pairs: readonly CopyPair[]): Handlers<typeof commands> => ({
  classify: ([root, ...paths]) => {
    const text = productMd(io, root as string); // `matchCommand` has checked that there is a root
    const parsed = "text" in text ? parseRoots(text.text) : text;
    const classified = "roots" in parsed ? classify(parsed.roots, paths) : parsed;
    if ("stop" in classified) {
      io.err(lines("product-ci: ", [classified.stop]));
      return 2;
    }
    io.out(lines("", classified.checks));
    return 0;
  },
  copies: ([root]) => {
    const { stops, red } = checkCopies(io, root as string, pairs);
    io.out(lines("product-ci: ", red));
    if (stops.length !== 0) {
      io.err(lines("product-ci: ", stops));
      return 2;
    }
    if (red.length !== 0) return 1;
    io.out(`product-ci: every copy is the same as its template (${pairs.length} checked)\n`);
    return 0;
  },
});

/** Runs a command and returns the exit code (0 the answer is given or every copy is the same, 1 a copy differs or is missing, 2 it cannot be judged or the arguments do not fit). */
export const main = (argv: readonly string[], io: Io, pairs: readonly CopyPair[] = copyPairs): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    io.out(`${usageLines("product-ci", commands).join("\n")}\n`);
    return 2;
  }
  return handlers(io, pairs)[matched.row.name](matched.rest);
};
