import path from "node:path";
import type { GitRead } from "../git-read/reader.ts";
import { required } from "../collect/read.ts";
import type { Sys } from "../collect/sys.ts";
import { z } from "zod";
import { stop } from "../load-facts.ts";
import { sha, sha256 } from "../record.ts";
import type { Local } from "./local.ts";
import { LOCAL_REASONS } from "./reasons.ts";

/** The local record (ST-26, 4.5): strict, exact types, the four keys, nothing of the machine. */
const localRecordSchema = z.strictObject({ localPass: z.literal(1), key: sha256, mergeBase: sha, checks: z.array(z.string()) });
type LocalRecord = z.infer<typeof localRecordSchema>;

/** The folder of the records and of the lock of this work tree: inside its git directory, where git itself says it is. */
const folderOf = (sys: Sys, git: GitRead): string => path.resolve(sys.root, required(git.gitPath("kaninabe/local-pass")));

/** A step on a file of the folder: any failure is the one fixed reason. */
const onFile = <T>(step: () => T): T => {
  try {
    return step();
  } catch {
    return stop(LOCAL_REASONS.gitDir);
  }
};

/** The file of the lock of this work tree. */
const lockOf = (sys: Sys, git: GitRead): string => path.join(folderOf(sys, git), "lock");

/**
 * The record of a key as `check` uses it (4.7 step 2): read, then the lock, then the record again, so that a run that holds the lock or went by in
 * between stops `check`. Undefined when the record is not there, is not the strict form, or names another key.
 */
export const readRecord = (local: Local, key: string, git: GitRead): LocalRecord | undefined => {
  const file = path.join(folderOf(local.sys, git), `${key}.json`);
  const text = onFile(() => local.read(file));
  if (onFile(() => local.read(lockOf(local.sys, git))) !== undefined || onFile(() => local.read(file)) !== text) return stop(LOCAL_REASONS.running);
  if (text === undefined) return undefined;
  try {
    const parsed = localRecordSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.key === key ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

export const writeRecord = (local: Local, record: LocalRecord, git: GitRead): void => {
  const file = path.join(folderOf(local.sys, git), `${record.key}.json`);
  onFile(() => local.replace(file, `${JSON.stringify(record, null, 2)}\n`));
};

export const removeRecord = (local: Local, key: string, git: GitRead): void => {
  const file = path.join(folderOf(local.sys, git), `${key}.json`);
  onFile(() => local.remove(file));
};

/** Takes the lock of this work tree (4.4 step 5): the file when it was created, undefined when it is already there. */
export const takeLock = (local: Local, git: GitRead): string | undefined => {
  const file = lockOf(local.sys, git);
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
