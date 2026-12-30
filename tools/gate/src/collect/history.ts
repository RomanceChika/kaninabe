import { stop } from "../load-facts.ts";
import { gitReader, type GitRead } from "../git-read/reader.ts";
import { required } from "./read.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

const MOST_COMMITS = 500;

export interface Commit {
  readonly sha: string;
  readonly parents: string[];
}

/** The one merge base, proved to be the only one by the identity of today's script (`check-basis-record.sh`). */
const mergeBaseOf = (git: GitRead, base: string, head: string): string => {
  const shas = required(git.mergeBases(base, head));
  if (shas.length === 0) return stop(REASONS.noSharedHistory);
  const only = String(shas[0]);
  if (shas.length > 1) return stop(REASONS.severalMergeBases);
  const sides = [base, head].map((side) => required(git.isAncestor(only, side)));
  const count = (...revisions: string[]): number => required(git.revCount(revisions));
  if (!sides.every(Boolean) || count(base) + count(head) - count(base, head) !== count(only)) return stop(REASONS.mergeBaseNotProved);
  return only;
};

/** The commits of the first-parent path from the merge base to the head, oldest first, proven complete and a chain (brief S0-2b3a, 4.3 points 1 to 5). */
export const history = (sys: Pick<Sys, "git">, base: string, head: string, git = gitReader(sys)): { readonly mergeBase: string; readonly commits: Commit[] } => {
  if (required(git.repoShallow(), REASONS.shallow)) return stop(REASONS.shallow);
  if (![base, head].every((sha) => required(git.commitKind(sha)))) return stop(REASONS.notCommit);
  const mergeBase = mergeBaseOf(git, base, head);
  if (head === mergeBase) return stop(REASONS.noCommit);
  const total = required(git.revCount({ base, head }));
  if (total > MOST_COMMITS) return stop(REASONS.tooManyCommits); // the list is not asked for
  const commits = required(git.firstParentRange(base, head, total));
  const chained = commits.every((commit, i) => commit.parents[0] === (i === 0 ? mergeBase : commits[i - 1]?.sha));
  return chained ? { mergeBase, commits } : stop(REASONS.chain);
};
