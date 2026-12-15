import { createHash } from "node:crypto";
import { recordSchema } from "../record.ts";
import type { RecordFile } from "../record.ts";
import { stop } from "../load-facts.ts";
import { objectFactsOf } from "./commit-object.ts";
import { UTF8, countOf, fieldsOf, gitOk } from "./git.ts";
import type { Commit } from "./history.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

const MOST_PATH_BYTES = 64 * 1024 * 1024;
const MOST_RECORD_BYTES = 16 * 1024 * 1024;
const RECORD_BLOB = 256 * 1024;
const BRIEF_BLOB = 1024 * 1024;
const FIXED_DIFF = [
  "diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--no-relative", "--ignore-submodules=none", "-O/dev/null",
  "--diff-algorithm=myers", "-z",
];
const RAW_ENTRY = /^:[0-7]{6} ([0-7]{6}) [0-9a-f]{40} [0-9a-f]{40} [ADMT]$/;
const STATUS: Readonly<Record<string, string>> = { A: "added", D: "deleted", M: "modified", T: "modified" };

/** The fields of one listing of a pair of commits (`--name-only`, `--raw` or `--name-status`), each ended by a NUL. */
export const listing = (sys: Sys, kinds: readonly string[], from: string, to: string, pathspec: readonly string[] = []): Buffer[] =>
  fieldsOf(gitOk(sys, [...FIXED_DIFF, ...kinds, "--end-of-options", from, to, "--", ...pathspec]));

/** Reads paths and adds up their bytes; a path that is not UTF-8 or holds a control character, or a total above the limit, ends the run. */
export const pathReader = (): ((field: Buffer) => string) => {
  let spent = 0;
  return (field) => {
    if (field.length === 0) return stop(REASONS.gitRead); // an empty path is not in the form of a listing
    spent += field.length;
    if (spent > MOST_PATH_BYTES) return stop(REASONS.pathsTooBig);
    try {
      const text = UTF8.decode(field);
      return /[\u0000-\u001f\u007f]/.test(text) ? stop(REASONS.badPath) : text;
    } catch {
      return stop(REASONS.badPath);
    }
  };
};

/** Pair each name with its new mode (000000 for deletions), checking the two listings agree byte for byte. */
const diffOf = (sys: Sys, read: (field: Buffer) => string, from: string, to: string): { path: string; mode: string }[] => {
  const names = listing(sys, ["--name-only"], from, to);
  const raw = listing(sys, ["--raw", "--no-abbrev"], from, to);
  if (raw.length !== names.length * 2) return stop(REASONS.gitRead);
  return names.map((name, i) => {
    const path = read(name);
    const mode = RAW_ENTRY.exec((raw[2 * i] as Buffer).toString("latin1"))?.[1];
    if (mode === undefined || !name.equals(raw[2 * i + 1] as Buffer)) return stop(REASONS.gitRead);
    return { path, mode };
  });
};

/** The paths of a checked diff, for a single commit or a local run. */
export const changedPaths = (sys: Sys, read: (field: Buffer) => string, from: string, to: string): string[] =>
  diffOf(sys, read, from, to).map(({ path }) => path);

const recordsOf = (sys: Sys, read: (field: Buffer) => string, from: string, to: string): { path: string; status: string }[] => {
  const fields = listing(sys, ["--name-status"], from, to, ["records/"]);
  if (fields.length % 2 === 1) return stop(REASONS.gitRead);
  return Array.from({ length: fields.length / 2 }, (_, i) => {
    const letter = (fields[2 * i] as Buffer).toString("latin1");
    const path = read(fields[2 * i + 1] as Buffer);
    const status = Object.hasOwn(STATUS, letter) ? STATUS[letter] : undefined;
    return status !== undefined && path.startsWith("records/") ? { path, status } : stop(REASONS.gitRead);
  });
};

/** A version of a file: no entry, the empty text, or a blob whose content is to be read. */
type Version = null | string | { readonly object: string; readonly size: number };

export interface Entry {
  readonly mode: string;
  readonly type: string;
  readonly object: string;
}

/** The entry of `target` in a commit (`ls-tree`), or null when there is none. */
export const entryAt = (sys: Sys, sha: string, target: string): Entry | null => {
  const found = fieldsOf(gitOk(sys, ["ls-tree", "--full-tree", "-z", sha, "--", target]));
  if (found.length === 0) return null;
  const parts = /^(\d{6}) (blob|tree|commit) ([0-9a-f]{40})\t([^]*)$/.exec((found[0] as Buffer).toString("utf8"));
  return found.length === 1 && parts?.[4] === target ? { mode: parts[1] as string, type: parts[2] as string, object: parts[3] as string } : stop(REASONS.gitRead);
};

/** The version of an entry; a blob above `most` bytes, a link, a directory or a submodule is the empty text, and its content is not asked for. */
export const versionOfEntry = (sys: Sys, entry: Entry, most: number): Version => {
  if (entry.type !== "blob" || (entry.mode !== "100644" && entry.mode !== "100755")) return "";
  const size = countOf(sys, ["cat-file", "-s", entry.object]);
  return size <= most ? { object: entry.object, size } : "";
};

const versionAt = (sys: Sys, sha: string, target: string, most: number): Version => {
  const entry = entryAt(sys, sha, target);
  return entry === null ? null : versionOfEntry(sys, entry, most);
};

export const blobBytes = (sys: Sys, object: string): Buffer => gitOk(sys, ["cat-file", "blob", object]);
const textOf = (bytes: Buffer): string => {
  try {
    return UTF8.decode(bytes);
  } catch {
    return "";
  }
};

const recordOf = (text: string | null): RecordFile | undefined => {
  try {
    const parsed = recordSchema.safeParse(JSON.parse(text ?? ""));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
};

interface PrFacts {
  /** The facts as plain data; the caller checks them against their schema. */
  readonly facts: Record<string, unknown>;
  /** The head's version of the record when it is well-formed. */
  readonly record: RecordFile | undefined;
  /** Absent for a missing brief, empty for an entry that cannot be read as text. */
  readonly briefText: string | undefined;
  /** The reader of paths of this run, which holds the total of the path lists so far. */
  readonly read: (field: Buffer) => string;
}

/** The versions of one file in every commit, read when their sizes together are within the limit (brief S0-2b3a, 4.3 point 8). */
const recordTexts = (sys: Sys, commits: readonly Commit[], target: string): (string | null)[] => {
  const versions = commits.map((commit) => versionAt(sys, commit.sha, target, RECORD_BLOB));
  const total = versions.reduce((sum, v) => sum + (v !== null && typeof v === "object" ? v.size : 0), 0);
  if (total > MOST_RECORD_BYTES) return stop(REASONS.recordsTooBig);
  return versions.map((v) => (v !== null && typeof v === "object" ? textOf(blobBytes(sys, v.object)) : v));
};

/** Hash the original bytes for review-record and decode the same blob for brief-scope. */
const briefOf = (sys: Sys, head: string, record: RecordFile | undefined): { brief: { sha256: string } | null; briefText: string | undefined } => {
  const version = record?.unit === undefined ? null : versionAt(sys, head, `docs/handoffs/${record.unit}.md`, BRIEF_BLOB);
  if (version === null || typeof version === "string") return { brief: null, briefText: version ?? undefined };
  const bytes = blobBytes(sys, version.object);
  return { brief: { sha256: createHash("sha256").update(bytes).digest("hex") }, briefText: textOf(bytes) };
};

/** The chain facts from git for a proven history (brief S0-2b3a, 4.3 points 6 to 10, without the identity of the PR: ST-26, 4.6). */
export const chainFactsOf = (sys: Sys, request: { base: string; head: string }, past: { mergeBase: string; commits: Commit[] }): PrFacts => {
  const read = pathReader();
  const paths = past.commits.map((commit) => changedPaths(sys, read, commit.parents[0] as string, commit.sha));
  const netDiff = diffOf(sys, read, past.mergeBase, request.head);
  const records = recordsOf(sys, read, past.mergeBase, request.head);
  const only = records.length === 1 && records[0]?.status === "added" ? records[0].path : undefined;
  const texts = only === undefined ? past.commits.map(() => null) : recordTexts(sys, past.commits, only);
  const record = recordOf(texts.at(-1) ?? null);
  const { brief, briefText } = briefOf(sys, request.head, record);
  // The objects of the commits come after every other call, one commit at a time (brief ST-33, 4.3).
  const objects = past.commits.map((commit) => objectFactsOf(sys, commit.sha, commit.parents));
  const commits = past.commits.map((commit, i) => ({ ...commit, paths: paths[i], record: texts[i], ...objects[i] }));
  const facts = { ...request, mergeBase: past.mergeBase, ...(only === undefined ? {} : { recordPath: only }), records, commits, netDiff, brief };
  return { facts, record, briefText, read };
};

/** The PR facts from git for a proven history: the chain facts and the two keys that say whose PR it is. */
export const prFacts = (
  sys: Sys,
  request: { base: string; head: string; repository: string; pr: number },
  past: { mergeBase: string; commits: Commit[] },
): PrFacts => {
  const made = chainFactsOf(sys, { base: request.base, head: request.head }, past);
  return { ...made, facts: { ...made.facts, repository: request.repository, pr: request.pr } };
};
