import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { FINDING_COMMANDS, findingsOf, reasonOf, report } from "./commands.ts";
import { collect } from "./collect/collect.ts";
import type { Sys } from "./collect/sys.ts";
import { judge } from "./judge.ts";
import { jsonOf } from "./read-json.ts";

/** Everything `gate` does to the outside world; the tests pass a fake. Paths are relative to the root of the base checkout. */
export interface Io {
  /** The text of a file, or undefined when it is not there. */
  read(path: string): string | undefined;
  out(line: string): void;
}

const USAGE = "usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>";

const usage = (io: Io): number => {
  io.out(USAGE);
  return 2;
};

/** Runs one command; any failure is one line `gate: could not run (<reason>)` and exit 2. */
const guarded = (io: Io, run: () => number): number => {
  try {
    return run();
  } catch (error) {
    io.out(`gate: could not run (${reasonOf(error)})`);
    return 2;
  }
};

/** The exit code of `gate <command> <input.json>`: 0 pass, 1 red, 2 could not run. `collect` and `judge` need the interface of git. */
export const main = (args: readonly string[], io: Io, sys?: Sys): number => {
  const [command, file, ...extra] = args;
  if (file === undefined || extra.length > 0) return usage(io);
  const architecture = (): Architecture => architectureSchema.parse(jsonOf(io, "architecture.json"));
  if (command === "collect" && sys !== undefined) {
    return guarded(io, () => {
      collect(file, io, sys, architecture);
      return 0;
    });
  }
  if (command === "judge" && sys !== undefined) return judge(file, io, sys, architecture);
  const found = FINDING_COMMANDS.find((name) => name === command);
  return found === undefined ? usage(io) : guarded(io, () => report(found, findingsOf(found, file, io), io));
};
