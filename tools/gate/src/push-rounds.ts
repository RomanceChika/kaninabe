import { configRound } from "./ai-tool-config.ts";
import { chainOf, isValid } from "./chain.ts";
import type { Chain } from "./chain.ts";
import type { ChainFacts } from "./facts.ts";
import { PR, finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import type { RecordFile, Round } from "./record.ts";
import { closes, lastOf } from "./review-record.ts";
import { answersInOrder, retakes } from "./round-order.ts";

/** The rules of `pushRoundRules`: the tests of this file hold a red and a silent case of each (`config-round` is the rule of the gate's config check). */
export const pushRoundRuleIds = ["answer", "round-commit", "config-round"] as const;

const REVIEWERS = ["reviewer-a", "reviewer-b"] as const;

/**
 * A commit a round of the PR may name when a commit adds it: this commit and the commits of the PR before it (a commit of the base or of an older chain is
 * history). A round that names another commit is not counted by the gate (`isValid`), so it is a finding only while no later round of the same reviewer and
 * the same scope names a commit of the PR (`retakes`): a mistake is stopped when it is added, and a record that has been corrected after it is not red for
 * ever (ST-114). A later round of another scope does not correct it: the gate would still find the earlier scope without a valid round.
 */
const addedNames = (chain: Chain, head: RecordFile): Finding[] => {
  let before: RecordFile | undefined;
  return chain.entries.flatMap(({ sha, version }, i) => {
    if (version === null || version === "malformed") return [];
    const prior = before;
    before = version;
    // The first version carries the rounds of an older chain after a restack as history (development-flow.md, 積み直し): it is not judged.
    if (prior === undefined) return [];
    const known = chain.facts.commits.slice(0, i + 1).map((commit) => commit.sha);
    const corrected = (round: Round, at: number): boolean => head.rounds.slice(at + 1).some((later) => retakes(round, later) && isValid(chain, later));
    return version.rounds.flatMap((round, at) =>
      at < prior.rounds.length || round.commit === "" || known.includes(round.commit) || corrected(round, at)
        ? []
        : [finding("round-commit", sha.slice(0, 8), `a round added here names ${round.commit.slice(0, 8)}, which is not a commit of the PR up to this one`)],
    );
  });
};

/** The `config` of the last valid full round of each reviewer that stands and is clear, against the listed paths of the PR; a reviewer without a round is not judged here. */
const configRounds = (chain: Chain, rounds: readonly Round[], paths: ReadonlySet<string>): Finding[] =>
  REVIEWERS.flatMap((role) => {
    const last = lastOf(chain, rounds, { scope: "full", role });
    return closes(chain, last) ? configRound(role, paths, last.config) : [];
  });

/**
 * The findings that the rules of the record gate give about the rounds of a head but that `pushRules` does not (ST-114): the answer comments out of order,
 * a round that a commit of the PR adds and that names a commit the gate does not count, and the `config` of a reviewer's full round, reviewer-b's too once it
 * has one. `paths` are the paths of the PR's net diff that the base's list names. A head with no readable record has none (`pushRules` says so).
 */
export const pushRoundRules = (facts: ChainFacts, paths: ReadonlySet<string>): Finding[] => {
  const chain = chainOf(facts);
  const head = chain.versions.at(-1);
  if (head === undefined || head === null || head === "malformed") return [];
  return [
    ...(answersInOrder(head.rounds) ? [] : [finding("answer", PR, "the comments of the answers are not in the order of the rounds")]),
    ...addedNames(chain, head),
    ...configRounds(chain, head.rounds, paths),
  ];
};
