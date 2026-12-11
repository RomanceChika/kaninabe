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
const BASIS_LIST = "basis-paths.tsv";
const SKIPPED = "skipped (test code is staged and no implementation: judged at the implementation commit and before the push)";

const selected = (row: Row, paths: readonly string[]): boolean => row.when === "always" || paths.some((path) => (row.when as readonly string[]).some((glob) => globMatches(glob, path)));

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

/** Runs one row; the row `frozen` is completed with the staged paths, in calls of at most 1,000 that append to its log. Green when every call ended with 0. */
const runRow = (row: Row, paths: readonly string[], hook: Hook): boolean => {
  const log = `${LOGS}/${row.id}.log`;
  if (row.id !== "frozen") return ended(hook.start(row.argv, log, false));
  const results: boolean[] = [];
  for (let from = 0; from < paths.length; from += MOST_PATHS) {
    results.push(ended(hook.start([...row.argv, ...paths.slice(from, from + MOST_PATHS)], log, from > 0)));
  }
  return results.every(Boolean);
};

/** Steps 5 to 7: the rows that the staged paths select, each printed when it has ended; all of them run even after one is red. */
const runRows = (rows: readonly Row[], paths: readonly string[], head: BasisList | undefined, hook: Hook, io: Io): boolean => {
  const testFirst = head !== undefined && paths.some(isTestPath) && !paths.some((path) => basisClass(head, path) === "implementation");
  let green = true;
  for (const row of rows.filter((candidate) => selected(candidate, paths))) {
    if (row.headOnly === true && testFirst) {
      io.out(`${row.id}: ${SKIPPED}`);
      continue;
    }
    const ok = runRow(row, paths, hook);
    io.out(ok ? `${row.id}: green` : `${row.id}: red, log ${LOGS}/${row.id}.log`);
    green = green && ok;
  }
  return green;
};

const verdict = (green: boolean, io: Io): number => {
  io.out(green ? "gate pre-commit: green" : "gate pre-commit: red");
  return green ? 0 : 1;
};

/**
 * `gate pre-commit` (ST-40, 4.3): the static checks that the staged paths select, on a work tree that is first shown to be what is staged.
 * Exit 0 green, 1 red, 2 could not run.
 */
export const preCommit = (hook: Hook, io: Io, rows: readonly Row[] = ROWS): number =>
  guarded(io, () => {
    const paths = stagedPaths(hook);
    if (paths.length === 0) {
      io.out("gate pre-commit: green (nothing staged)");
      return 0;
    }
    const withRecords = paths.some((path) => path.startsWith("records/"));
    if (paths.every((path) => path.startsWith("records/"))) {
      const only = recordShape(hook);
      for (const line of only.lines) io.out(line);
      return verdict(only.green, io);
    }
    const offending = notAsStaged(hook);
    if (offending.length > 0) {
      for (const line of unstagedLines(offending)) io.out(line);
      return 1;
    }
    const chosen = rows.filter((row) => selected(row, paths));
    const head = chosen.some((row) => row.headOnly === true) ? basisList(io) : undefined;
    const record = withRecords ? recordShape(hook) : { lines: [], green: true };
    for (const line of record.lines) io.out(line);
    return verdict(runRows(rows, paths, head, hook, io) && record.green, io);
  });
