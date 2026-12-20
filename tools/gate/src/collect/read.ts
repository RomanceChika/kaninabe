import type { Result } from "../git-read/reader.ts";
import { stop } from "../load-facts.ts";
import { REASONS } from "./reasons.ts";

export const required = <T>(result: Result<T>, malformed: string = REASONS.gitRead): T => {
  if (result.kind === "ok") return result.value;
  if (result.kind === "not-started") return stop(REASONS.gitStart);
  return stop(result.kind === "malformed" ? malformed : REASONS.gitRead);
};
