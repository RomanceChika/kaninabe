import { factsSchema, isChain } from "./facts.ts";
import type { Facts } from "./facts.ts";
import type { Io } from "./main.ts";

/** A run that cannot give a verdict; the reason is fixed text (brief S0-2b1, 4.8): nothing of the input is in it. */
class CouldNotRun extends Error {}

/** Ends the run with a fixed reason. */
export const stop = (reason: string): never => {
  throw new CouldNotRun(reason);
};

/** The facts of a PR from the input file: a schema and a chain, or a fixed reason why not. The commands that read facts share it. */
export const loadFacts = (file: string, io: Io): Facts => {
  const text = io.read(file);
  if (text === undefined) return stop("the facts file is not there");
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return stop("the facts file is not JSON");
  }
  const parsed = factsSchema.safeParse(json);
  if (!parsed.success) return stop(`the facts do not fit the schema (${parsed.error.issues.length} issue(s))`);
  return isChain(parsed.data) ? parsed.data : stop("the commits are not a chain from the merge base to the head");
};
