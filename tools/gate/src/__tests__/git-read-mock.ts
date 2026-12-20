import { isDeepStrictEqual } from "node:util";
import type { GitRead } from "../git-read/reader.ts";

export type Input<K extends keyof GitRead> = Parameters<GitRead[K]>;
export type Answer<K extends keyof GitRead> = ReturnType<GitRead[K]>;

/** Supply typed values by read and input. An unplanned read fails even if another input has an answer. */
export const mockGit = () => {
  const rows = new Map<keyof GitRead, { input: unknown; answer: unknown }[]>();
  const given = <K extends keyof GitRead>(key: K, input: Input<K>, answer: Answer<K>): void => {
    rows.set(key, [...(rows.get(key) ?? []), { input, answer }]);
  };
  const bind = <K extends keyof GitRead>(key: K) => (...input: Input<K>): Answer<K> => {
    const row = rows.get(key)?.find((r) => isDeepStrictEqual(r.input, input));
    if (!row) throw new Error(`unexpected read: ${key}`);
    return row.answer as Answer<K>;
  };
  const reader: GitRead = {
    repoLayout: bind("repoLayout"),
    repoTop: bind("repoTop"),
    gitPath: bind("gitPath"),
    repoShallow: bind("repoShallow"),
    headCommit: bind("headCommit"),
    commitKind: bind("commitKind"),
    mergeBases: bind("mergeBases"),
    isAncestor: bind("isAncestor"),
    revCount: bind("revCount"),
    firstParentRange: bind("firstParentRange"),
    commitParents: bind("commitParents"),
    commitObjectSize: bind("commitObjectSize"),
    commitObjectBytes: bind("commitObjectBytes"),
    blobSize: bind("blobSize"),
    blobBytes: bind("blobBytes"),
    diffNames: bind("diffNames"),
    diffRaw: bind("diffRaw"),
    diffNameStatus: bind("diffNameStatus"),
    diffNumstat: bind("diffNumstat"),
    treeEntry: bind("treeEntry"),
    treeListing: bind("treeListing"),
    worktreeStatus: bind("worktreeStatus"),
    indexFlags: bind("indexFlags"),
    ignoredFiles: bind("ignoredFiles"),
    ignoreSource: bind("ignoreSource"),
    trackedCheck: bind("trackedCheck"),
  };
  return { reader, given };
};
