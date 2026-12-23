import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { Io, Outcome } from "./main.ts";

/** The command runs from the root with standard input closed; both output streams reach `onChunk` in the order they arrive. */
const run = (root: string, command: string, args: readonly string[], onChunk: (chunk: string) => void): Promise<Outcome> =>
  new Promise((resolve) => {
    const child = spawn(command, args, { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [child.stdout, child.stderr]) {
      stream.setEncoding("utf8");
      stream.on("data", onChunk);
    }
    child.on("error", () => {
      resolve({ kind: "not-started" });
    });
    child.on("close", (code, signal) => {
      // Exactly one of `code` and `signal` is not null.
      resolve(signal === null ? { kind: "exit", code: Number(code) } : { kind: "signal", name: signal });
    });
  });

const createExclusive = (file: string, text: string): boolean => {
  try {
    writeFileSync(file, text, { flag: "wx" });
    return true;
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "EEXIST")) throw error;
    return false;
  }
};

/** The real Io over a repository root: files below the root, the clock, the environment, standard output, a child process. */
export const nodeIo = (root: string): Io => {
  const at = (file: string): string => path.join(root, file);
  return {
    root: () => root,
    env: (name) => process.env[name],
    now: () => Date.now(),
    pid: () => process.pid,
    mkdirp: (dir) => {
      mkdirSync(at(dir), { recursive: true });
    },
    createExclusive: (file, text) => createExclusive(at(file), text),
    read: (file) => {
      try {
        return readFileSync(at(file), "utf8");
      } catch {
        return undefined;
      }
    },
    write: (file, text) => {
      writeFileSync(at(file), text);
    },
    remove: (file) => {
      rmSync(at(file), { force: true });
    },
    out: (text) => {
      process.stdout.write(text);
    },
    run: (command, args, onChunk) => run(root, command, args, onChunk),
  };
};
