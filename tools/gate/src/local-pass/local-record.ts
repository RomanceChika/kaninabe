import path from "node:path";
import { gitAs, linesOf } from "../collect/git.ts";
import type { Sys } from "../collect/sys.ts";
import { stop } from "../load-facts.ts";
import type { Local } from "./local.ts";
import { LOCAL_REASONS } from "./reasons.ts";

/** The local record (ST-26a, 4.5): the four keys, nothing of the machine. */
export interface LocalRecord {
  readonly localPass: 1;
  readonly key: string;
  readonly mergeBase: string;
  readonly checks: readonly string[];
}

/** The folder of the records and of the lock of this work tree: inside its git directory, where git itself says it is. */
const folderOf = (sys: Sys): string => {
  const [printed] = linesOf(gitAs(sys, ["rev-parse", "--git-path", "kaninabe/local-pass"], [0]).stdout, 1) as [string];
  return path.resolve(sys.root, printed);
};

/** A step on a file of the folder: any failure is the one fixed reason. */
const onFile = <T>(step: () => T): T => {
  try {
    return step();
  } catch {
    return stop(LOCAL_REASONS.gitDir);
  }
};

export const writeRecord = (local: Local, record: LocalRecord): void => {
  const file = path.join(folderOf(local.sys), `${record.key}.json`);
  onFile(() => local.replace(file, `${JSON.stringify(record, null, 2)}\n`));
};

export const removeRecord = (local: Local, key: string): void => {
  const file = path.join(folderOf(local.sys), `${key}.json`);
  onFile(() => local.remove(file));
};

/** Takes the lock of this work tree (4.4 step 5): the file when it was created, undefined when it is already there. */
export const takeLock = (local: Local): string | undefined => {
  const file = path.join(folderOf(local.sys), "lock");
  return onFile(() => local.lock(file)) ? file : undefined;
};

/** Removes the lock the run took; a failure of that removal, and only of that one, is not reported. */
export const dropLock = (local: Local, file: string): void => {
  try {
    local.remove(file);
  } catch {
    // the next run and every check then stop with `running`, until the recovery of the documents
  }
};
