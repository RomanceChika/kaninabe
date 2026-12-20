import { stop } from "../load-facts.ts";
import { REASONS } from "../collect/reasons.ts";
import type { Result } from "../git-read/reader.ts";

/** A failed cleanliness check means dirty unless the process could not start or was interrupted. */
export const checked = <T>(result: Result<T>): T | undefined => {
  if (result.kind === "not-started") return stop(REASONS.gitStart);
  if (result.kind === "interrupted") return stop(REASONS.gitRead);
  return result.kind === "ok" ? result.value : undefined;
};
