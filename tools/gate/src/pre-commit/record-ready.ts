import { chainOf } from "../chain.ts";
import { chainFactsOf } from "../collect/facts.ts";
import { history } from "../collect/history.ts";
import { required } from "../collect/read.ts";
import type { Finding } from "../finding.ts";
import { gitReader } from "../git-read/reader.ts";
import { checkedChainFacts } from "../local-pass/check.ts";
import { addedReady, asked } from "../ready.ts";
import type { RecordFile } from "../record.ts";
import { mergeBase } from "./base.ts";
import type { Hook } from "./hook.ts";

/**
 * The findings of the rule `ready` about the rounds that the staged record adds (ST-260). Nothing is asked of git when no round reads a commit, or when the unit is not asked for evidence. A clone that does
 * not say what the commits of the PR are (it is shallow, there is no one merge base, its ref of `dev` is so old that a record of another PR is among the commits) gives none, and so does a PR without a commit: the check before a push judges them.
 */
export const addedReadyFindings = (hook: Hook, staged: RecordFile): Finding[] => {
  if (!asked(staged) || staged.rounds.every((round) => round.commit === "")) return [];
  const git = gitReader(hook);
  const base = mergeBase(hook);
  const head = required(git.headCommit());
  if (base === undefined || head === null || head === base || required(git.repoShallow())) return [];
  const facts = checkedChainFacts(chainFactsOf(hook, { base, head }, history(hook, base, head, git), git).facts);
  return facts.records.length > 1 ? [] : addedReady(chainOf(facts), staged);
};
