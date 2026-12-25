import path from "node:path";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type { Io } from "./main.ts";

/** The folders that hold no file of the tree: the repository's own store, installed packages and the output of the tools. */
const SKIPPED: ReadonlySet<string> = new Set([".git", "node_modules", ".build"]);

/** The files under a folder, by the path from it; a folder that is skipped is not entered, and a link is neither listed nor followed. */
const walk = (root: string, from: string): string[] =>
  readdirSync(path.join(root, from), { withFileTypes: true }).flatMap((entry) => {
    const relative = from === "" ? entry.name : `${from}/${entry.name}`;
    if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : walk(root, relative);
    return entry.isFile() ? [relative] : [];
  });

/** The real `Io`: files from disk, the files of a folder (not those of the skipped folders), the two streams. */
export const nodeIo = (): Io => ({
  read: (path) => readFileSync(path, "utf8"),
  files: (dir) => walk(dir, ""),
  has: (tree, relative) => existsSync(`${tree}/${relative}`),
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
