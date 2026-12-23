import { basisClass, parseBasisPaths } from "../../../shared/src/basis-paths.ts";
import type { BasisList } from "../../../shared/src/basis-paths.ts";
import { guarded } from "../commands.ts";
import { globMatches, isTestPath } from "../glob.ts";
import { stop } from "../load-facts.ts";
import type { Io } from "../main.ts";
import type { Hook } from "./hook.ts";
import { recordShape } from "./record-shape.ts";
import { ROWS } from "./rows.ts";
import type { Row } from "./rows.ts";
import { notAsStaged, stagedPaths, unstagedLines } from "./staged.ts";

const LOGS = ".build/logs/pre-commit";
const MOST_PATHS = 1000;
const BASE_REF = "refs/remotes/origin/dev";
const BASIS_LIST = "basis-paths.tsv";
const TEST_FIRST = "skipped (test code is staged and no implementation: judged at the implementation commit and before the push)";
const TABLE_FIRST = "skipped (a definition table of the tools is staged and no implementation: judged at the commit of the code and before the push)";
/** The definition tables of the tools (tool-interface.md): the table of the commands of a program of `tools/`, and the table of the tools outside `tools/`. */
const DEFINITION_TABLES = ["tools/*/src/commands.table.ts", "tools/outside.table.ts"] as const;
/** The place of the tools that are of the class basis: a row of a key of the root scripts is committed with its key, and that commit is whole, so it is judged. */
const ROOT_SCRIPTS = "package.json";

const selected = (row: Row, paths: readonly string[]): boolean => {
  const { when } = row;
  return when === "always" || paths.some((path) => when.some((glob) => globMatches(glob, path)));
};

/** `basis-paths.tsv` of the work tree (which step 3 has shown to be the staged content); a file that is not there or that the reader refuses stops the command. */
const basisList = (io: Io): BasisList => {
  const text = io.read(BASIS_LIST);
  if (text === undefined) return stop("basis-paths.tsv could not be read");
  try {
    return parseBasisPaths(text);
  } catch {
    return stop("basis-paths.tsv could not be read");
  }
};

const ended = (started: ReturnType<Hook["start"]>): boolean => started.kind === "done" && started.status === 0;

/**
 * The records that the PR added (ST-111): the paths of `records/` that the staged tree has and the merge base of HEAD and the remote tracking ref of `dev`
 * does not. The row `frozen` passes them to `arch frozen`, which decides what they open. A base that is not one commit id, or a listing that cannot be
 * read, gives none: the exception is then not opened.
 */
const addedRecords = (hook: Hook): string[] => {
  const merged = hook.git(["merge-base", "--all", "HEAD", BASE_REF]);
  const base = merged.kind === "done" && merged.status === 0 ? /^([0-9a-f]{40})\n$/.exec(merged.stdout.toString("utf8"))?.[1] : undefined;
  if (base === undefined) return [];
  const added = hook.git(["diff", "--cached", "--name-only", "-z", "--no-renames", "--diff-filter=A", base, "--", "records/"]);
  const text = added.kind === "done" && added.status === 0 ? added.stdout.toString("utf8") : "";
  return text.endsWith("\0") ? text.slice(0, -1).split("\0") : [];
};

/** Runs one row; the row `frozen` is completed with the records that the PR added and the staged paths, in calls of at most 1,000 that append to its log. Green when every call ended with 0. */
const runRow = (row: Row, paths: readonly string[], records: readonly string[], hook: Hook): boolean => {
  const log = `${LOGS}/${row.id}.log`;
  if (row.id !== "frozen") return ended(hook.start(row.argv, log, false));
  const options = records.length === 0 ? [] : [...records.flatMap((record) => ["--record", record]), "--"];
  const results: boolean[] = [];
  for (let from = 0; from < paths.length; from += MOST_PATHS) {
    results.push(ended(hook.start([...row.argv, ...options, ...paths.slice(from, from + MOST_PATHS)], log, from > 0)));
  }
  return results.every(Boolean);
};

/**
 * Why the rows `headOnly` are not run on these staged paths, or nothing when they run (tool-interface.md, 止める時点). They run when the commit
 * stages a path of the class `implementation`, and when it stages a definition table of the tools together with the root `package.json` (a script
 * key and its row are complete in that commit, whatever else it stages). Otherwise they are skipped when it stages test code, and when it stages a
 * definition table: a definition that waits for its code is judged at the commit of the code and before the push.
 */
export const skipReason = (paths: readonly string[], head: BasisList): string | undefined => {
  if (paths.some((path) => basisClass(head, path) === "implementation")) return undefined;
  const table = paths.some((path) => DEFINITION_TABLES.some((glob) => globMatches(glob, path)));
  if (table && paths.includes(ROOT_SCRIPTS)) return undefined;
  if (paths.some(isTestPath)) return TEST_FIRST;
  return table ? TABLE_FIRST : undefined;
};

/** Steps 5 to 7: the rows that the staged paths select, each printed when it has ended; all of them run even after one is red. */
const runRows = (chosen: readonly Row[], paths: readonly string[], head: BasisList | undefined, hook: Hook, io: Io): boolean => {
  const records = addedRecords(hook);
  const skip = head === undefined ? undefined : skipReason(paths, head);
  let green = true;
  for (const row of chosen) {
    if (row.headOnly === true && skip !== undefined) {
      io.out(`${row.id}: ${skip}`);
      continue;
    }
    const ok = runRow(row, paths, records, hook);
    io.out(ok ? `${row.id}: green` : `${row.id}: red, log ${LOGS}/${row.id}.log`);
    green = green && ok;
  }
  return green;
};

/** Prints the verdict of the exit code (0 green, 1 red) and returns the code. */
const verdict = (code: 0 | 1, io: Io): number => {
  io.out(code === 0 ? "gate pre-commit: green" : "gate pre-commit: red");
  return code;
};

/** The verdict of a commit that stages record files only: the shape of the records, with its lines printed. */
const recordsOnly = (hook: Hook, io: Io): number => {
  const only = recordShape(hook);
  for (const line of only.lines) io.out(line);
  return verdict(only.green ? 0 : 1, io);
};

/**
 * `gate pre-commit` (ST-40, 4.3): the static checks that the staged paths select, on a work tree that is first shown to be what is staged.
 * Exit 0 green, 1 red, 2 could not run.
 */
export const preCommit = (hook: Hook, io: Io): number =>
  guarded(io, () => {
    const paths = stagedPaths(hook);
    if (paths.length === 0) {
      io.out("gate pre-commit: green (nothing staged)");
      return 0;
    }
    const withRecords = paths.some((path) => path.startsWith("records/"));
    if (paths.every((path) => path.startsWith("records/"))) {
      return recordsOnly(hook, io);
    }
    const offending = notAsStaged(hook);
    if (offending.length > 0) {
      for (const line of unstagedLines(offending)) io.out(line);
      return 1;
    }
    const chosen = ROWS.filter((row) => selected(row, paths));
    const head = chosen.some((row) => row.headOnly === true) ? basisList(io) : undefined;
    const record = withRecords ? recordShape(hook) : { lines: [], green: true };
    for (const line of record.lines) io.out(line);
    return verdict(runRows(chosen, paths, head, hook, io) && record.green ? 0 : 1, io);
  });
