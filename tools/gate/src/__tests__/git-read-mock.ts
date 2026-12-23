import { isDeepStrictEqual } from "node:util";
import type { GitRead } from "../git-read/reader.ts";

export type Input<K extends keyof GitRead> = Parameters<GitRead[K]>;
export type Answer<K extends keyof GitRead> = ReturnType<GitRead[K]>;

/** The planned answers of one read: what `give` plans, `read` answers by its input, and an unplanned input fails. */
const slot = <K extends keyof GitRead>(key: K) => {
  const rows: { input: Input<K>; answer: Answer<K> }[] = [];
  return {
    give: (input: Input<K>, answer: Answer<K>): void => {
      rows.push({ input, answer });
    },
    read: (...input: Input<K>): Answer<K> => {
      const row = rows.find((r) => isDeepStrictEqual(r.input, input));
      if (!row) throw new Error(`unexpected read: ${key}`);
      return row.answer;
    },
  };
};

/** Supply typed values by read and input. An unplanned read fails even if another input has an answer. */
export const mockGit = () => {
  const slots = {
    repoLayout: slot("repoLayout"),
    repoTop: slot("repoTop"),
    gitPath: slot("gitPath"),
    repoShallow: slot("repoShallow"),
    headCommit: slot("headCommit"),
    commitKind: slot("commitKind"),
    mergeBases: slot("mergeBases"),
    isAncestor: slot("isAncestor"),
    revCount: slot("revCount"),
    firstParentRange: slot("firstParentRange"),
    commitParents: slot("commitParents"),
    commitObjectSize: slot("commitObjectSize"),
    commitObjectBytes: slot("commitObjectBytes"),
    blobSize: slot("blobSize"),
    blobBytes: slot("blobBytes"),
    diffNames: slot("diffNames"),
    diffRaw: slot("diffRaw"),
    diffNameStatus: slot("diffNameStatus"),
    diffNumstat: slot("diffNumstat"),
    treeEntry: slot("treeEntry"),
    treeListing: slot("treeListing"),
    worktreeStatus: slot("worktreeStatus"),
    indexFlags: slot("indexFlags"),
    ignoredFiles: slot("ignoredFiles"),
    ignoreSource: slot("ignoreSource"),
    trackedCheck: slot("trackedCheck"),
  };
  /** Plan an answer of any shape: for the tests that give a read a value that its type does not allow. */
  const givenAny = (key: keyof GitRead, input: unknown, answer: unknown): void => {
    Reflect.apply(slots[key].give, undefined, [input, answer]);
  };
  const given = <K extends keyof GitRead>(key: K, input: Input<K>, answer: Answer<K>): void => givenAny(key, input, answer);
  const reader: GitRead = {
    repoLayout: slots.repoLayout.read,
    repoTop: slots.repoTop.read,
    gitPath: slots.gitPath.read,
    repoShallow: slots.repoShallow.read,
    headCommit: slots.headCommit.read,
    commitKind: slots.commitKind.read,
    mergeBases: slots.mergeBases.read,
    isAncestor: slots.isAncestor.read,
    revCount: slots.revCount.read,
    firstParentRange: slots.firstParentRange.read,
    commitParents: slots.commitParents.read,
    commitObjectSize: slots.commitObjectSize.read,
    commitObjectBytes: slots.commitObjectBytes.read,
    blobSize: slots.blobSize.read,
    blobBytes: slots.blobBytes.read,
    diffNames: slots.diffNames.read,
    diffRaw: slots.diffRaw.read,
    diffNameStatus: slots.diffNameStatus.read,
    diffNumstat: slots.diffNumstat.read,
    treeEntry: slots.treeEntry.read,
    treeListing: slots.treeListing.read,
    worktreeStatus: slots.worktreeStatus.read,
    indexFlags: slots.indexFlags.read,
    ignoredFiles: slots.ignoredFiles.read,
    ignoreSource: slots.ignoreSource.read,
    trackedCheck: slots.trackedCheck.read,
  };
  return { reader, given, givenAny };
};
