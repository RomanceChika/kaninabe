import { readFileSync } from "node:fs";
import path from "node:path";
import { UTF8 } from "./collect/git.ts";
import type { Io } from "./main.ts";

/** The real Io over the root of a checkout: text from disk, lines on standard output. */
export const nodeIo = (root: string): Io => ({
  read: (file, strictUtf8) => {
    try {
      const bytes = readFileSync(path.resolve(root, file));
      return strictUtf8 ? UTF8.decode(bytes) : bytes.toString("utf8");
    } catch {
      return undefined;
    }
  },
  out: (line) => {
    process.stdout.write(`${line}\n`);
  },
});
