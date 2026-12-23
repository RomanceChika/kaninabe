import type { Facts } from "../facts.ts";
import type { ScopeInput } from "../input.ts";
import { stop } from "../load-facts.ts";
import { within } from "../carry/list.ts";
import type { CarryList } from "../carry/list.ts";
import type { GitRead } from "../git-read/reader.ts";
import { required } from "./read.ts";
import { REASONS } from "./reasons.ts";

/**
 * The facts of a carry PR (R74): what the diff of the head against the merge base says of each path (mode and object of the head),
 * and the files of the source trees of the list at the base (the commit of the base, not the merge base). Data only: nothing of the candidate runs.
 */
export const carryOf = (git: GitRead, facts: Pick<Facts, "base" | "mergeBase" | "head">, paths: readonly string[], list: CarryList | undefined): NonNullable<ScopeInput["carry"]> => {
  if (list === undefined) return stop(REASONS.gitRead);
  const rows = required(git.diffRaw(facts.mergeBase, facts.head));
  if (rows.length !== paths.length) return stop(REASONS.gitRead);
  const changes = paths.map((path, i) => {
    const row = rows[i] as typeof rows[number];
    if (!row.path.equals(Buffer.from(path))) return stop(REASONS.gitRead);
    return { path, status: row.status, mode: row.mode, object: row.object };
  });
  const roots = list.moves.flatMap((m) => m.parts.map((p) => p.from));
  const sources = required(git.treeListing(facts.base))
    .filter((entry) => roots.some((root) => within(entry.path, root)))
    .map(({ path, mode, object }) => ({ path, mode, object }));
  return { changes, sources };
};
