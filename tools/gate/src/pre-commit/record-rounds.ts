import { UTF8 } from "../collect/git.ts";
import { REASONS } from "../collect/reasons.ts";
import { stop } from "../load-facts.ts";
import { recordSchema } from "../record.ts";
import type { Round } from "../record.ts";
import { retakes } from "../round-order.ts";
import type { Hook } from "./hook.ts";
import { gitBytes } from "./staged.ts";

/** The rounds of the record at `HEAD` (a file that is not there, not UTF-8, not JSON or not well formed has none to name), or undefined. */
const rounds = (hook: Hook, path: string): readonly Round[] | undefined => {
  if (gitBytes(hook, ["ls-tree", "-z", "HEAD", "--", path]).length === 0) return undefined;
  try {
    const parsed = recordSchema.safeParse(JSON.parse(UTF8.decode(gitBytes(hook, ["cat-file", "blob", `HEAD:${path}`]))));
    return parsed.success ? parsed.data.rounds : undefined;
  } catch (error) {
    if (error instanceof SyntaxError || error instanceof TypeError) return undefined; // not UTF-8 (TypeError) or not JSON
    throw error;
  }
};

/** Whether `commit` is `HEAD` or one of its ancestors: git answers 0, or 1 / 128 for a commit that is not one of them or that is not there at all. */
const inHistory = (hook: Hook, commit: string): boolean => {
  const out = hook.git(["merge-base", "--is-ancestor", commit, "HEAD"]);
  if (out.kind !== "done") return stop(REASONS.gitRead);
  return out.status === 0 ? true : out.status === 1 || out.status === 128 ? false : stop(REASONS.gitRead);
};

/**
 * The finding about the rounds that the staged record adds to the record at `HEAD` (ST-114), or undefined: a new round that names a commit which is not
 * `HEAD` or one of its ancestors is not counted by the gate, whatever the PR later holds, unless a later round that the same staged record adds takes its
 * place (`retakes`, and names `HEAD` or an ancestor): that is the record-only commit made again after a refusal, which keeps the round of the old commit as
 * history (development-flow.md), and it is the same line as the check before a push. The rounds already at `HEAD` are history and are not judged (a restack
 * keeps old rounds that name old commits), and the first version of a record is not judged for the same reason. A round that replaces one at `HEAD` (an
 * amended commit) is not added by count, so it is left to the check before a push. Nothing is asked of git when no round names a commit.
 */
export const addedRoundFinding = (hook: Hook, path: string, staged: readonly Round[]): string | undefined => {
  if (staged.every((round) => round.commit === "")) return undefined;
  const before = rounds(hook, path);
  const added = before === undefined ? [] : staged.slice(before.length).filter((round) => round.commit !== "");
  const outside = added.find(
    (round, at) => !inHistory(hook, round.commit) && !added.slice(at + 1).some((later) => retakes(round, later) && inHistory(hook, later.commit)),
  );
  return outside === undefined ? undefined : `a round added here names ${outside.commit.slice(0, 8)}, which is not HEAD or a commit before it`;
};
