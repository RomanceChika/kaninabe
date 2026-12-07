import { readFileSync } from "node:fs";
import path from "node:path";
import type { Io } from "./main.ts";

/** The real Io over the root of a checkout: text from disk, lines on standard output. */
export const nodeIo = (root: string): Io => ({
  read: (file) => {
    try {
      return readFileSync(path.resolve(root, file), "utf8");
    } catch {
      return undefined;
    }
  },
  out: (line) => {
    process.stdout.write(`${line}\n`);
  },
});
