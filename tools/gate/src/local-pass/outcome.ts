import { stop } from "../load-facts.ts";
import { REASONS } from "../collect/reasons.ts";
import type { GitOutcome } from "../collect/sys.ts";

/**
 * The outcome of one git call of the readings of a clean work tree (ST-26, 4.4, "Statuses"): a call that cannot be started or ends with 129 stops with the
 * reason of the collecting units; one that passes the limit or is ended by a signal stops with `git could not be read`; status 0 gives its output; any other
 * status gives undefined (the reading fails).
 */
export const gitStartOrRead = (out: GitOutcome): Buffer | undefined => {
  if (out.kind === "not-started") return stop(REASONS.gitStart);
  if (out.kind === "over-limit" || out.status === null) return stop(REASONS.gitRead);
  if (out.status === 129) return stop(REASONS.gitStart);
  return out.status === 0 ? out.stdout : undefined;
};
