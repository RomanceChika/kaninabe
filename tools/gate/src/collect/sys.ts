import { spawnSync } from "node:child_process";
import type { SpawnSyncReturns } from "node:child_process";
import { lstatSync, mkdtempSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/** The most that one git call may print (brief S0-2b3a, 4.2). */
export const GIT_OUTPUT_LIMIT = 64 * 1024 * 1024;

/** What happened to one git call: it ended (with a status, null when a signal ended it), could not be started, or printed more than the limit. */
export type GitOutcome =
  | { readonly kind: "done"; readonly status: number | null; readonly stdout: Buffer }
  | { readonly kind: "not-started" }
  | { readonly kind: "over-limit" };

/** What there is at a path, not following a link at its end for `none`: nothing, a file of 0 bytes (a link is followed), or anything else. */
type EntryKind = "none" | "empty-file" | "other";

/** Everything `gate collect` does outside the process: git, and the output directory. It reports what happened and decides nothing. */
export interface Sys {
  readonly root: string;
  git(args: readonly string[]): GitOutcome;
  /** The real path of an existing directory; undefined for a file or a missing path. */
  realDir(target: string): string | undefined;
  entry(target: string): EntryKind;
  /** A new private directory (mode 0700) in `parent`, with a name that starts with `gate-collect-`. */
  makeTemp(parent: string): string;
  write(target: string, text: string): void;
  rename(from: string, to: string): void;
  remove(target: string): void;
}

const EMPTY_TREE = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";
const NOWHERE = "/nonexistent";
// No replace refs, no attributes file of the work tree, of a commit, or of the configuration; a fixed threshold for big files and a fixed
// driver for paths without attributes: the numbers of a listing do not depend on the configuration of the repository.
const FIXED = [
  "--no-replace-objects", `--attr-source=${EMPTY_TREE}`,
  "-c", "core.bigFileThreshold=512m", "-c", "core.attributesFile=/dev/null", "-c", "diff.default.binary=auto",
];

const exists = (code: unknown): boolean => code !== "ENOENT";

/** The `PATH` that git is started with: the entry of an environment, the empty text when it has none. */
export const pathOf = (env: Readonly<Record<string, string | undefined>>): string => env.PATH ?? "";

/** What one finished `spawnSync` of git says: it ended, printed more than the limit, or could not be started. */
export const gitOutcome = (run: SpawnSyncReturns<Buffer>): GitOutcome => {
  if (run.error === undefined) return { kind: "done", status: run.status, stdout: run.stdout };
  return (run.error as NodeJS.ErrnoException).code === "ENOBUFS" ? { kind: "over-limit" } : { kind: "not-started" };
};

/** The environment that git is started with by the collecting units and by `gate local-pass`: neutral, with only the `PATH` of the caller. */
export const gitEnvironment = (pathValue: string): Record<string, string> => ({
  PATH: pathValue, HOME: NOWHERE, XDG_CONFIG_HOME: NOWHERE, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_ATTR_NOSYSTEM: "1", GIT_NO_REPLACE_OBJECTS: "1", LC_ALL: "C",
});

/** The real interface for a root directory, an output limit and a `PATH`: git runs without a shell and with this environment only. */
export const realSys = (root: string, limit: number, pathValue: string): Sys => ({
  root,
  git: (args) => {
    const run = spawnSync("git", [...FIXED, ...args], { cwd: root, env: gitEnvironment(pathValue), maxBuffer: limit, stdio: ["ignore", "pipe", "ignore"] });
    return gitOutcome(run);
  },
  realDir: (target) => {
    try {
      const real = realpathSync(target);
      return statSync(real).isDirectory() ? real : undefined;
    } catch {
      return undefined;
    }
  },
  entry: (target) => {
    try {
      lstatSync(target);
    } catch (error) {
      return exists((error as NodeJS.ErrnoException).code) ? "other" : "none";
    }
    try {
      const found = statSync(target);
      return found.isFile() && found.size === 0 ? "empty-file" : "other";
    } catch {
      return "other";
    }
  },
  makeTemp: (parent) => mkdtempSync(path.join(parent, "gate-collect-")),
  write: (target, text) => writeFileSync(target, text, { flag: "wx" }),
  rename: renameSync,
  remove: (target) => rmSync(target, { recursive: true, force: true }),
});
