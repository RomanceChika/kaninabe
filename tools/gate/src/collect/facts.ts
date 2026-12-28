import { createHash } from "node:crypto";
import { recordSchema } from "../record.ts";
import type { RecordFile } from "../record.ts";
import { stop } from "../load-facts.ts";
import { objectFactsOf } from "./commit-object.ts";
import { gitReader, type GitRead, type DiffResult } from "../git-read/reader.ts";
import { required } from "./read.ts";
import type { Entry } from "../git-read/parse.ts";
import { UTF8 } from "./git.ts";
import type { Commit } from "./history.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

const MOST_PATH_BYTES = 64 * 1024 * 1024;
const MOST_RECORD_BYTES = 16 * 1024 * 1024;
const RECORD_BLOB = 256 * 1024;
const BRIEF_BLOB = 1024 * 1024;
const STATUS = { A: "added", D: "deleted", M: "modified", T: "modified" };

// Framing must be valid before any path is read. Check each path before its metadata.
const ordered = <T>(result: DiffResult<T>) => "rows" in result ? result.rows : required(result);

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
const diffOf = (git: GitRead, read: (field: Buffer) => string, from: string, to: string): { path: string; mode: string }[] => {
  const names = required(git.diffNames(from, to));
  const raw = ordered(git.diffRaw(from, to, "rows"));
  if (raw.length !== names.length) return stop(REASONS.gitRead);
  return names.map((name, i) => {
    const path = read(name);
    const row = raw[i];
    if (row?.status === undefined || !name.equals(row.path)) return stop(REASONS.gitRead);
    return { path, mode: row.mode };
  });
};

/** The paths of a checked diff, for a single commit or a local run. */
export const changedPaths = (git: GitRead, read: (field: Buffer) => string, from: string, to: string): string[] =>
  diffOf(git, read, from, to).map(({ path }) => path);

const recordsOf = (git: GitRead, read: (field: Buffer) => string, from: string, to: string): { path: string; status: string }[] => {
  const rows = ordered(git.diffNameStatus(from, to, "records/", "rows"));
  return rows.map((row) => {
    const path = read(row.path);
    if (row.status === undefined || !path.startsWith("records/")) return stop(REASONS.gitRead);
    return { path, status: STATUS[row.status] };
  });
};

/** A version of a file: no entry, the empty text, or a blob whose content is to be read. */
type Version = null | string | { readonly object: string; readonly size: number };

export const entryAt = (git: GitRead, sha: string, target: string): Entry | null => required(git.treeEntry(sha, target));

/** The version of an entry; a blob above `most` bytes, a link, a directory or a submodule is the empty text, and its content is not asked for. */
export const versionOfEntry = (git: GitRead, entry: Entry, most: number): Version => {
  if (entry.type !== "blob" || (entry.mode !== "100644" && entry.mode !== "100755")) return "";
  const size = required(git.blobSize(entry.object));
  return size <= most ? { object: entry.object, size } : "";
};

const versionAt = (git: GitRead, sha: string, target: string, most: number): Version => {
  const entry = entryAt(git, sha, target);
  return entry === null ? null : versionOfEntry(git, entry, most);
};

export const blobBytes = (git: GitRead, object: string): Buffer => required(git.blobBytes(object));
/** The text of a blob; empty when it is not UTF-8. */
export const textOf = (bytes: Buffer): string => {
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
const recordTexts = (git: GitRead, commits: readonly Commit[], target: string): (string | null)[] => {
  const versions = commits.map((commit) => versionAt(git, commit.sha, target, RECORD_BLOB));
  const total = versions.reduce((sum, v) => sum + (v !== null && typeof v === "object" ? v.size : 0), 0);
  if (total > MOST_RECORD_BYTES) return stop(REASONS.recordsTooBig);
  return versions.map((v) => (v !== null && typeof v === "object" ? textOf(blobBytes(git, v.object)) : v));
};

/** Hash the original bytes for review-record and decode the same blob for brief-scope. */
const briefOf = (git: GitRead, head: string, record: RecordFile | undefined): { brief: { sha256: string } | null; briefText: string | undefined } => {
  const version = record?.unit === undefined ? null : versionAt(git, head, `docs/handoffs/${record.unit}.md`, BRIEF_BLOB);
  if (version === null || typeof version === "string") return { brief: null, briefText: version ?? undefined };
  const bytes = blobBytes(git, version.object);
  return { brief: { sha256: createHash("sha256").update(bytes).digest("hex") }, briefText: textOf(bytes) };
};

/** The chain facts from git for a proven history (brief S0-2b3a, 4.3 points 6 to 10, without the identity of the PR: ST-26, 4.6). */
export const chainFactsOf = (sys: Sys, request: { base: string; head: string }, past: { mergeBase: string; commits: Commit[] }, git = gitReader(sys)): PrFacts => {
  const read = pathReader();
  const paths = past.commits.map((commit) => changedPaths(git, read, String(commit.parents[0]), commit.sha));
  const netDiff = diffOf(git, read, past.mergeBase, request.head);
  const records = recordsOf(git, read, past.mergeBase, request.head);
  const only = records.length === 1 && records[0]?.status === "added" ? records[0].path : undefined;
  const texts = only === undefined ? past.commits.map(() => null) : recordTexts(git, past.commits, only);
  const record = recordOf(texts.at(-1) ?? null);
  const { brief, briefText } = briefOf(git, request.head, record);
  // The objects of the commits come after every other call, one commit at a time (brief ST-33, 4.3).
  const objects = past.commits.map((commit) => objectFactsOf(sys, commit.sha, commit.parents, git));
  const commits = past.commits.map((commit, i) => ({ ...commit, paths: paths[i], record: texts[i], ...objects[i] }));
  const facts = { ...request, mergeBase: past.mergeBase, ...(only === undefined ? {} : { recordPath: only }), records, commits, netDiff, brief };
  return { facts, record, briefText, read };
};

/** The PR facts from git for a proven history: the chain facts and the two keys that say whose PR it is. */
export const prFacts = (
  sys: Sys,
  request: { base: string; head: string; repository: string; pr: number },
  past: { mergeBase: string; commits: Commit[] },
  git: GitRead,
): PrFacts => {
  const made = chainFactsOf(sys, { base: request.base, head: request.head }, past, git);
  return { ...made, facts: { ...made.facts, repository: request.repository, pr: request.pr } };
};
