import { spawnSync } from "node:child_process";
import { closeSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { GIT_OUTPUT_LIMIT, gitEnvironment, gitOutcome, pathOf, realSys } from "../collect/sys.ts";
import type { GitOutcome, Sys } from "../collect/sys.ts";

/** What happened to a row: it ended (with a status, null when a signal ended it), or it could not be started. */
export type Started = { readonly kind: "done"; readonly status: number | null } | { readonly kind: "not-started" };

/** Everything `gate local-pass` does outside the process (ST-26, 4.3). It reports what happened and decides nothing. */
export interface Local {
  /** The interface of the collecting units for the same root: neutral environment, fixed options. */
  readonly sys: Sys;
  /** A git call with the same environment as `sys.git` and the options `--no-replace-objects --no-optional-locks` only: the work tree's own attributes apply. */
  gitPlain(args: readonly string[], input?: Buffer): GitOutcome;
  /**
   * Starts a row (4.2) and waits for it; `append` adds to the log instead of creating it anew. Throws when the log's folder cannot be made or the log
   * cannot be opened (anew, or for appending); `not-started` is only a child that could not be started.
   */
  start(argv: readonly string[], log: string, append: boolean): Started;
  /** Creates the log empty, making its folder when missing; throws for any failure. */
  emptyLog(log: string): void;
  /** The text of a file, undefined when it is not there; throws for any other failure. */
  read(file: string): string | undefined;
  /** Writes `text` to a new temporary file beside `file` and renames it onto `file`, making the folder when missing. */
  replace(file: string, text: string): void;
  /** Creates an empty file only if it is not there, making its folder when missing: true when it created the file, false when the file was already there; throws for any other failure. */
  lock(file: string): boolean;
  /** Removes a file; a file that is not there is no failure. */
  remove(file: string): void;
}

/** The real form for a root directory and an environment: the root is the working directory of every call, paths are resolved against it. */
export const realLocal = (root: string, env: Readonly<Record<string, string | undefined>>): Local => ({
  sys: realSys(root, GIT_OUTPUT_LIMIT, pathOf(env)),
  gitPlain: (args, input) => {
    const run = spawnSync("git", ["--no-replace-objects", "--no-optional-locks", ...args], {
      cwd: root, env: gitEnvironment(pathOf(env)), maxBuffer: GIT_OUTPUT_LIMIT, stdio: ["pipe", "pipe", "ignore"], ...(input === undefined ? {} : { input }),
    });
    return gitOutcome(run);
  },
  start: (argv, log, append) => {
    const file = path.resolve(root, log);
    mkdirSync(path.dirname(file), { recursive: true });
    const fd = openSync(file, append ? "a" : "w");
    try {
      const [program = "", ...rest] = argv;
      const run = spawnSync(program, rest, { cwd: root, env: { ...env, CI: "true" }, stdio: ["ignore", fd, fd] });
      return run.error === undefined ? { kind: "done", status: run.status } : { kind: "not-started" };
    } finally {
      closeSync(fd);
    }
  },
  emptyLog: (log) => {
    const file = path.resolve(root, log);
    mkdirSync(path.dirname(file), { recursive: true });
    closeSync(openSync(file, "w"));
  },
  read: (file) => {
    try {
      return readFileSync(path.resolve(root, file), "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
      throw error;
    }
  },
  replace: (file, text) => {
    const target = path.resolve(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    const temp = `${target}.tmp-${process.pid}`;
    writeFileSync(temp, text);
    renameSync(temp, target);
  },
  lock: (file) => {
    const target = path.resolve(root, file);
    mkdirSync(path.dirname(target), { recursive: true });
    try {
      closeSync(openSync(target, "wx"));
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") return false;
      throw error;
    }
  },
  remove: (file) => rmSync(path.resolve(root, file), { force: true }),
});
