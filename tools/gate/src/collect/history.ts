import { stop } from "../load-facts.ts";
import { countOf, gitAs, gitOk, linesOf } from "./git.ts";
import { REASONS } from "./reasons.ts";
import type { Sys } from "./sys.ts";

const SHA = /^[0-9a-f]{40}$/;
const MOST_COMMITS = 500;

export interface Commit {
  readonly sha: string;
  readonly parents: string[];
}

const shaOf = (text: string): string => (SHA.test(text) ? text : stop(REASONS.gitRead));

/** The shas, one per line, that a call printed (none when it printed nothing). */
const shasOf = (bytes: Buffer): string[] => (bytes.length === 0 ? [] : linesOf(bytes, bytes.toString("utf8").split("\n").length - 1).map(shaOf));

export const isCommit = (sys: Sys, sha: string): boolean => {
  const verify = gitAs(sys, ["rev-parse", "--verify", "--end-of-options", `${sha}^{commit}`], [0, 128]);
  const kind = gitAs(sys, ["cat-file", "-t", sha], [0, 128]);
  return verify.stdout.toString() === `${sha}\n` && kind.stdout.toString() === "commit\n";
};

/** The one merge base, proved to be the only one by the identity of today's script (`check-basis-record.sh`). */
const mergeBaseOf = (sys: Sys, base: string, head: string): string => {
  const found = gitAs(sys, ["merge-base", "--all", base, head], [0, 1]);
  const shas = shasOf(found.stdout);
  if (found.status === 1 && found.stdout.length === 0) return stop(REASONS.noSharedHistory);
  if (found.status !== 0 || shas.length === 0) return stop(REASONS.gitRead);
  const [only] = shas as [string];
  if (shas.length > 1) return stop(REASONS.severalMergeBases);
  const sides = [base, head].map((side) => gitAs(sys, ["merge-base", "--is-ancestor", only, side], [0, 1]).status);
  const count = (...revisions: string[]): number => countOf(sys, ["rev-list", "--count", "--end-of-options", ...revisions, "--"]);
  if (sides.some((status) => status !== 0) || count(base) + count(head) - count(base, head) !== count(only)) return stop(REASONS.mergeBaseNotProved);
  return only;
};

/** The commits of the first-parent path from the merge base to the head, oldest first, proven complete and a chain (brief S0-2b3a, 4.3 points 1 to 5). */
export const history = (sys: Sys, base: string, head: string): { readonly mergeBase: string; readonly commits: Commit[] } => {
  if (gitOk(sys, ["rev-parse", "--is-shallow-repository"]).toString() !== "false\n") return stop(REASONS.shallow);
  if (![base, head].every((sha) => isCommit(sys, sha))) return stop(REASONS.notCommit);
  const mergeBase = mergeBaseOf(sys, base, head);
  if (head === mergeBase) return stop(REASONS.noCommit);
  const range = ["--end-of-options", head, `^${base}`, "--"];
  const total = countOf(sys, ["rev-list", "--first-parent", "--count", ...range]);
  if (total > MOST_COMMITS) return stop(REASONS.tooManyCommits); // the list is not asked for
  const rows = linesOf(gitOk(sys, ["rev-list", "--first-parent", "--parents", "--reverse", ...range]), total);
  const commits = rows.map((row) => {
    const [sha, ...parents] = row.split(" ").map(shaOf) as [string, ...string[]];
    return { sha, parents };
  });
  const chained = commits.every((commit, i) => commit.parents[0] === (i === 0 ? mergeBase : commits[i - 1]?.sha));
  return chained ? { mergeBase, commits } : stop(REASONS.chain);
};
