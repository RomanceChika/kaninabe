import path from "node:path";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import type { Io } from "./main.ts";

/** The folders that hold no file of the tree: the repository's own store, installed packages and the output of the tools. */
const SKIPPED: ReadonlySet<string> = new Set([".git", "node_modules", ".build"]);

const isSkipped = (path: string): boolean => path.split("/").some((segment) => SKIPPED.has(segment));

/** The real `Io`: files from disk, the files of a folder (not those of the skipped folders), the two streams. */
export const nodeIo = (): Io => ({
  read: (path) => readFileSync(path, "utf8"),
  files: (dir) =>
    readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)))
      .filter((path) => !isSkipped(path)),
  has: (tree, relative) => existsSync(`${tree}/${relative}`),
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
