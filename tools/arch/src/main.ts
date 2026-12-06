import { classify, pathTableOf } from "../../shared/src/path-class.ts";
import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { check } from "./check.ts";
import type { Snapshot } from "./check.ts";
import { sync } from "./sync.ts";

/** Everything `arch` does to the outside world; the tests pass a fake. */
export interface Io {
  /** The tracked files, as `git ls-files` lists them. */
  tracked(): string[];
  /** The text of a file, or undefined when it is not there (a tracked file that was deleted). */
  read(path: string): string | undefined;
  write(path: string, text: string): void;
  out(line: string): void;
}

const USAGE = "usage: arch check | arch sync | arch frozen <path>...";
const TREES = ["compiler/", "packages/", "conformance/"];

const need = (io: Io, path: string): unknown => {
  const text = io.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return JSON.parse(text);
};

const architectureOf = (io: Io): Architecture =>
  architectureSchema.parse({ tree: need(io, "arch/v3/module-tree.json"), gate: need(io, "arch/v3/gate-data.json") });

const snapshotOf = (io: Io, architecture: Architecture): Snapshot => {
  const table = pathTableOf(architecture);
  const files: Record<string, string> = {};
  for (const path of io.tracked()) {
    const wanted = TREES.some((t) => path.startsWith(t)) || classify(path, table).class !== "frozen";
    const text = wanted ? io.read(path) : undefined;
    if (text !== undefined) files[path] = text;
  }
  return files;
};

const runCheck = (io: Io): number => {
  const findings = check(snapshotOf(io, architectureOf(io)));
  for (const f of findings) io.out(`${f.check} ${f.path}: ${f.message}`);
  io.out(findings.length === 0 ? "arch check: green" : `arch check: ${findings.length} finding(s)`);
  return findings.length === 0 ? 0 : 1;
};

const runSync = (io: Io): number => {
  const files = sync(architectureOf(io));
  for (const [path, text] of Object.entries(files)) io.write(path, text);
  io.out(`arch sync: wrote ${Object.keys(files).length} file(s)`);
  return 0;
};

/** `arch frozen <path>...`: red when any of the changed paths is of a frozen tree (the CI step passes the merge-base diff). */
const runFrozen = (io: Io, paths: readonly string[]): number => {
  const table = pathTableOf(architectureOf(io));
  const frozen = paths.filter((p) => classify(p, table).class === "frozen");
  for (const p of frozen) io.out(`frozen ${p}`);
  io.out(`arch frozen: ${frozen.length} frozen path(s)`);
  return frozen.length === 0 ? 0 : 1;
};

/** The exit code of `arch <command>`: 0 green, 1 findings, 2 could not run. */
export const main = (args: readonly string[], io: Io): number => {
  const [command, ...rest] = args;
  try {
    if (command === "check") return runCheck(io);
    if (command === "sync") return runSync(io);
    if (command === "frozen") return runFrozen(io, rest);
  } catch (error) {
    io.out(`arch: could not run (${error instanceof Error ? error.message : "unknown error"})`);
    return 2;
  }
  io.out(USAGE);
  return 2;
};
