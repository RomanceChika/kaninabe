import { createHash } from "node:crypto";
import { stop } from "../load-facts.ts";
import { fieldsOf, gitAs } from "../collect/git.ts";
import { REASONS } from "../collect/reasons.ts";
import type { Sys } from "../collect/sys.ts";
import { LOCAL_REASONS } from "./reasons.ts";

/** One entry of the recursive listing of a tree: `<mode> <type> <object>\t<path>`. The path stays as bytes (latin1 text). */
export interface TreeEntry {
  readonly mode: string;
  readonly type: string;
  readonly object: string;
  readonly path: string;
}

const ENTRY = /^(\d{6}) (blob|tree|commit) ([0-9a-f]{40})\t([^]*)$/;
const RECORDS = "records/";

/** The entries of a listing made with `-z`; a listing that is not in this form stops, git could not be read. */
export const parseListing = (bytes: Buffer): TreeEntry[] =>
  fieldsOf(bytes).map((field) => {
    const parts = ENTRY.exec(field.toString("latin1"));
    return parts === null ? stop(REASONS.gitRead) : { mode: parts[1] as string, type: parts[2] as string, object: parts[3] as string, path: parts[4] as string };
  });

/** The bytes of `ls-tree -r -z --full-tree <head>`. */
export const treeListing = (sys: Sys, head: string): Buffer => gitAs(sys, ["ls-tree", "-r", "-z", "--full-tree", head], [0]).stdout;

/**
 * The key of a tree (ST-26, 4.5): the sha256 of its listing in which the object ids under `records/` are replaced by zeros, so that a commit that only
 * changes the content of a record file keeps the key. Mode, type, path and every separator stay.
 */
export const keyOfListing = (bytes: Buffer): string => {
  const hash = createHash("sha256");
  for (const entry of parseListing(bytes)) {
    const object = entry.path.startsWith(RECORDS) ? "0".repeat(40) : entry.object;
    hash.update(Buffer.from(`${entry.mode} ${entry.type} ${object}\t${entry.path}\0`, "latin1"));
  }
  return hash.digest("hex");
};

export const keyOf = (sys: Sys, head: string): string => keyOfListing(treeListing(sys, head));

/** The key of a head, and the stop for a tree that holds a submodule (the local pass does not cover a submodule). */
export const keyOfHead = (sys: Sys, head: string): string => {
  const listing = treeListing(sys, head);
  if (parseListing(listing).some((entry) => entry.mode === "160000")) return stop(LOCAL_REASONS.submodule);
  return keyOfListing(listing);
};
