import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Io } from "./main.ts";

/** The real Io over a repository root: tracked files from git, text from disk. */
export const nodeIo = (root: string): Io => ({
  tracked: () => execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 }).split("\0").filter((p) => p !== ""),
  read: (file) => {
    try {
      return readFileSync(path.join(root, file), "utf8");
    } catch {
      return undefined;
    }
  },
  write: (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  },
  out: (line) => {
    process.stdout.write(`${line}\n`);
  },
});
