import type { Build, Change, Sys } from "../sys.ts";
import { ARCHITECTURE } from "./toy.ts";

/** The `git diff --name-status -z` text of a PR that changes the module `m` and a file of `d` (what `makeToy({...M_CHANGE, ...USE_FOLLOWS})` would give). */
export const DIFF = "M\0m/src/index.ts\0M\0d/src/use.ts\0";

/** A `Sys` whose answers are written by the case: the architecture of the toy, the diff above and the given build for every build it is asked for. */
/** A `Sys` whose baseline build (nothing applied) is clean and whose build with the change of the module (something applied) is the given one. */
export const fakeSysAfterChange = (after: Build, over: Partial<Sys> = {}): Sys =>
  fakeSys((_base, _head, applied) => (applied.length === 0 ? { status: 0, output: "" } : after), over);

export const fakeSys = (build: Build | ((base: string, head: string, applied: readonly Change[]) => Build), over: Partial<Sys> = {}): Sys => ({
  architecture: () => ARCHITECTURE,
  diff: () => DIFF,
  build: typeof build === "function" ? build : () => build,
  ...over,
});
