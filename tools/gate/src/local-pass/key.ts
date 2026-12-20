import { createHash } from "node:crypto";
import { stop } from "../load-facts.ts";
import { gitReader, type GitRead } from "../git-read/reader.ts";
import { required } from "../collect/read.ts";
import { serialize, tree, type TreeEntry } from "../git-read/parse.ts";
import { REASONS } from "../collect/reasons.ts";
import type { Sys } from "../collect/sys.ts";
import { LOCAL_REASONS } from "./reasons.ts";

const RECORDS = "records/";

/**
 * The key of a tree (ST-26, 4.5): the sha256 of its listing in which the object ids under `records/` are replaced by zeros, so that a commit that only
 * changes the content of a record file keeps the key. Mode, type, path and every separator stay.
 */
const hashOf = (entries: TreeEntry[]): string => {
  const hash = createHash("sha256");
  for (const entry of entries) {
    const object = entry.path.startsWith(RECORDS) ? "0".repeat(40) : entry.object;
    hash.update(serialize({ ...entry, object }));
  }
  return hash.digest("hex");
};

export const keyOfListing = (bytes: Buffer): string => hashOf(tree(bytes) ?? stop(REASONS.gitRead));
export const keyOf = (sys: Sys, head: string): string => hashOf(required(gitReader(sys).treeListing(head)));

/** The key of a head, and the stop for a tree that holds a submodule (the local pass does not cover a submodule). */
export const keyOfHead = (git: GitRead, head: string): string => {
  const listing = required(git.treeListing(head));
  if (listing.some((entry) => entry.mode === "160000")) return stop(LOCAL_REASONS.submodule);
  return hashOf(listing);
};
