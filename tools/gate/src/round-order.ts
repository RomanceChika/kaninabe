import { answerParts } from "./record.ts";
import type { Round } from "./record.ts";

/** A round that reads the brief or the plan, before there is a pull request. */
export const isPaperRound = (round: Round): boolean => round.scope === "brief" || round.scope === "plan";

/**
 * Whether the answer comments of the rounds rise strictly in the order of the rounds. The round of a brief or a plan is left out: its answer may be a comment
 * of an issue, so its number is not one of this PR. The rule `answer` of `gate review-record` and the checks before a commit and before a
 * push (ST-114) all use this one function, so that they cannot differ about the order.
 */
export const answersInOrder = (rounds: readonly Round[]): boolean => {
  const ids = rounds.filter((round) => !isPaperRound(round) && round.answer !== "").map((round) => answerParts(round.answer).id);
  return ids.every((id, i) => ids.slice(0, i).every((earlier) => earlier < id));
};

/**
 * Whether `later` takes the place of `earlier` when `earlier` names a commit that the gate does not count: the same reviewer, the same scope (a `diff` round
 * of reviewer-a is also taken again by a later `full` round, which reads the whole of the point), and a round that names a commit. The checks before a commit
 * and before a push both use this one function; each adds that the commit that `later` names is one of the PR (ST-114).
 */
export const retakes = (earlier: Round, later: Round): boolean =>
  later.role === earlier.role && later.commit !== "" && (later.scope === earlier.scope || (earlier.scope === "diff" && later.scope === "full"));
