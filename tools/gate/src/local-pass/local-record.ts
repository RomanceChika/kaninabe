import path from "node:path";
import { gitAs, linesOf } from "../collect/git.ts";
import type { Sys } from "../collect/sys.ts";
import { z } from "zod";
import { stop } from "../load-facts.ts";
import { sha, sha256 } from "../record.ts";
import type { Local } from "./local.ts";
import { LOCAL_REASONS } from "./reasons.ts";

/** The local record (ST-26, 4.5): strict, exact types, the four keys, nothing of the machine. */
const localRecordSchema = z.strictObject({ localPass: z.literal(1), key: sha256, mergeBase: sha, checks: z.array(z.string()) });
export type LocalRecord = z.infer<typeof localRecordSchema>;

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

/** The file of the lock of this work tree. */
const lockOf = (sys: Sys): string => path.join(folderOf(sys), "lock");

/**
 * The record of a key as `check` uses it (4.7 step 2): read, then the lock, then the record again, so that a run that holds the lock or went by in
 * between stops `check`. Undefined when the record is not there, is not the strict form, or names another key.
 */
export const readRecord = (local: Local, key: string): LocalRecord | undefined => {
  const file = path.join(folderOf(local.sys), `${key}.json`);
  const text = onFile(() => local.read(file));
  if (onFile(() => local.read(lockOf(local.sys))) !== undefined || onFile(() => local.read(file)) !== text) return stop(LOCAL_REASONS.running);
  if (text === undefined) return undefined;
  try {
    const parsed = localRecordSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.key === key ? parsed.data : undefined;
  } catch {
    return undefined;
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
  const file = lockOf(local.sys);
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
