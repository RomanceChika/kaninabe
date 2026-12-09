import path from "node:path";
import { z } from "zod";
import { gitAs, linesOf } from "../collect/git.ts";
import type { Sys } from "../collect/sys.ts";
import { stop } from "../load-facts.ts";
import { sha, sha256 } from "../record.ts";
import type { Local } from "./local.ts";
import { LOCAL_REASONS } from "./reasons.ts";

/** The local record (ST-26, 4.5): strict, exact types, nothing of the machine. */
const localRecordSchema = z.strictObject({ localPass: z.literal(1), key: sha256, mergeBase: sha, checks: z.array(z.string()) });
export type LocalRecord = z.infer<typeof localRecordSchema>;

/** The file of the record of a key: inside the git directory of this work tree, where git itself says the folder is. */
const placeOf = (sys: Sys, key: string): string => {
  const [printed] = linesOf(gitAs(sys, ["rev-parse", "--git-path", "kaninabe/local-pass"], [0]).stdout, 1) as [string];
  return path.join(path.resolve(sys.root, printed), `${key}.json`);
};

/** A step on the file of a record: any failure is the one fixed reason. */
const onFile = <T>(step: () => T): T => {
  try {
    return step();
  } catch {
    return stop(LOCAL_REASONS.gitDir);
  }
};

/** The record of a key; undefined when it is not there, is not the strict form, or names another key. */
export const readRecord = (local: Local, key: string): LocalRecord | undefined => {
  const file = placeOf(local.sys, key);
  const text = onFile(() => local.read(file));
  if (text === undefined) return undefined;
  try {
    const parsed = localRecordSchema.safeParse(JSON.parse(text));
    return parsed.success && parsed.data.key === key ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

export const writeRecord = (local: Local, record: LocalRecord): void => {
  const file = placeOf(local.sys, record.key);
  onFile(() => local.replace(file, `${JSON.stringify(record, null, 2)}\n`));
};

export const removeRecord = (local: Local, key: string): void => {
  const file = placeOf(local.sys, key);
  onFile(() => local.remove(file));
};
