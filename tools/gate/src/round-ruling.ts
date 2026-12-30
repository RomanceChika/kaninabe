import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { answerParts } from "./record.ts";
import type { Round } from "./record.ts";

/** The number of rounds of one role in one stage that may leave something to fix before the strategist rules on it (development-flow.md, 収束しないとき。). */
const LIMIT = 3;

/** The stage of a round for one role: a `diff` round reads a part of what a `full` round reads, so the two are one stage. */
const stageOf = ({ role, scope }: Round): string => `${role}/${scope === "diff" ? "full" : scope}`;
const idsOf = (links: readonly string[]): bigint[] => links.filter((link) => link !== "").map((link) => answerParts(link).id);

/**
 * After `LIMIT` rounds of one stage with findings, every later round of it links the ruling to go on (ST-253). The ruling is a comment of its own, not an answer
 * of a reviewer, and it is newer than every comment that the record links up to the last round with findings of the stage, of any role: a ruling lets the
 * work go on until something is left to fix again, and the ruling of an earlier stage is not taken again. Every round of the record counts, also one that names a commit or a file of before.
 */
export const rulingFindings = (rounds: readonly Round[]): Finding[] => {
  const answers = idsOf(rounds.map((round) => round.answer));
  return rounds.flatMap((round, i) => {
    const open = rounds.slice(0, i).flatMap((earlier, at) => (stageOf(earlier) === stageOf(round) && earlier.verdict === "findings" ? [at] : []));
    if (open.length < LIMIT) return [];
    const [ruling] = idsOf([round.ruling]);
    if (ruling === undefined) return [finding("round-ruling", `rounds[${i}]`, "three rounds of this role and stage had something left to fix: the round links the ruling to go on")];
    const before = idsOf(rounds.slice(0, Math.max(...open) + 1).flatMap((earlier) => [earlier.answer, earlier.ruling]));
    return !answers.includes(ruling) && before.every((id) => id < ruling)
      ? []
      : [finding("round-ruling", `rounds[${i}]`, "the ruling is an answer of a reviewer, or is not newer than every comment that the record links up to the round with findings that it rules on")];
  });
};
