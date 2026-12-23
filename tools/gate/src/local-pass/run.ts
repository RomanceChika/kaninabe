import { guarded } from "../commands.ts";
import { changedPaths, pathReader } from "../collect/facts.ts";
import { topLevel } from "../collect/checkout.ts";
import { gitReader, type GitRead } from "../git-read/reader.ts";
import { required } from "../collect/read.ts";
import { history } from "../collect/history.ts";
import { stop } from "../load-facts.ts";
import type { Io } from "../main.ts";
import { isClean } from "./clean.ts";
import { keyOfHead } from "./key.ts";
import type { Local } from "./local.ts";
import { dropLock, removeRecord, takeLock, writeRecord } from "./local-record.ts";
import { LOCAL_REASONS } from "./reasons.ts";
import type { Row } from "./rows.ts";

const LOGS = ".build/logs/local-pass";
const MOST_PATHS = 1000;

const headOf = (git: GitRead): string => required(git.headCommit(), LOCAL_REASONS.noHead) ?? stop(LOCAL_REASONS.noHead);

/** A step on the log of a row: any throw is the one fixed reason, which holds nothing of the failure. */
const logging = <T>(step: () => T): T => {
  try {
    return step();
  } catch {
    return stop(LOCAL_REASONS.logWrite);
  }
};

/**
 * The records that the PR added (ST-111): the files of `records/` that the head tree has and the merge base has not, from the one read of the changes of
 * that folder; the head tree alone decides. A read that is not whole stops the command (as every read of the history does): the exception is then not opened. `arch frozen` decides what they open.
 */
const addedRecords = (git: GitRead, mergeBase: string, head: string): string[] => {
  const changes = required(git.diffNameStatus(mergeBase, head, "records/", "rows"));
  return changes.filter(({ status }) => status === "A").map(({ path }) => path.toString("utf8"));
};

/** Runs one row; the row `frozen` is completed with the records that the PR added and the paths of the PR, in calls of at most 1,000, each appending to its log. Green when every call ended with 0. */
const runRow = (row: Row, paths: readonly string[], records: readonly string[], local: Local): boolean => {
  const log = `${LOGS}/${row.id}.log`;
  if (row.id !== "frozen") return ended(logging(() => local.start(row.argv, log, false)));
  if (paths.length === 0) {
    logging(() => local.emptyLog(log));
    return true;
  }
  const options = records.length === 0 ? [] : [...records.flatMap((record) => ["--record", record]), "--"];
  const results: boolean[] = [];
  for (let from = 0; from < paths.length; from += MOST_PATHS) {
    results.push(ended(logging(() => local.start([...row.argv, ...options, ...paths.slice(from, from + MOST_PATHS)], log, from > 0))));
  }
  return results.every(Boolean);
};

const ended = (started: ReturnType<Local["start"]>): boolean => started.kind === "done" && started.status === 0;

/** What `run` does while it holds the lock of the work tree, steps 6 to 9 (4.4). */
const rowsOf = (rows: readonly Row[], paths: readonly string[], head: string, mergeBase: string, key: string, local: Local, io: Io, git: GitRead): number => {
  if (!isClean(local, git)) return stop(LOCAL_REASONS.unclean);
  const records = addedRecords(git, mergeBase, head);
  let green = true;
  for (const row of rows) {
    const ok = runRow(row, paths, records, local);
    io.out(ok ? `${row.id}: green` : `${row.id}: red, log ${LOGS}/${row.id}.log`);
    green = green && ok;
  }
  if (!isClean(local, git) || headOf(git) !== head) return stop(LOCAL_REASONS.changed);
  if (green) writeRecord(local, { localPass: 1, key, mergeBase, checks: rows.map((row) => row.id) }, git);
  io.out(green ? "gate local-pass run: green" : "gate local-pass run: red");
  return green ? 0 : 1;
};

/**
 * `gate local-pass run <base>` (ST-26a, 4.4): the list on a clean work tree and, when every row is green, the local record of the tree. One run at a time in a
 * work tree: the lock is taken at step 5 and removed as the last act however the run ends, except at a stop at the lock itself and at a failed removal of the
 * earlier record. Exit 0 green, 1 red, 2 could not run.
 */
export const run = (base: string, rows: readonly Row[], local: Local, io: Io, git = gitReader(local)): number => {
  let held: string | undefined;
  try {
    return guarded(io, () => {
      const { sys } = local;
      topLevel(sys, git);
      const head = headOf(git);
      const past = history(sys, base, head, git);
      const paths = changedPaths(git, pathReader(), past.mergeBase, head);
      const key = keyOfHead(git, head);
      const lock = takeLock(local, git) ?? stop(LOCAL_REASONS.running);
      removeRecord(local, key, git);
      held = lock;
      return rowsOf(rows, paths, head, past.mergeBase, key, local, io, git);
    });
  } finally {
    if (held !== undefined) dropLock(local, held);
  }
};
