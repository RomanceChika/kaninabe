import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { FINDING_COMMANDS, findingsOf, guarded, report } from "./commands.ts";
import { collect } from "./collect/collect.ts";
import type { Sys } from "./collect/sys.ts";
import { judge } from "./judge.ts";
import type { Local } from "./local-pass/local.ts";
import { ROWS } from "./local-pass/rows.ts";
import { run } from "./local-pass/run.ts";
import { jsonOf } from "./read-json.ts";

/** Everything `gate` does to the outside world; the tests pass a fake. Paths are relative to the root of the base checkout. */
export interface Io {
  /** The text of a file, or undefined when it is not there. */
  read(path: string): string | undefined;
  out(line: string): void;
}

const USAGE = ["usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>", "       gate local-pass run <base>"];

const usage = (io: Io): number => {
  for (const line of USAGE) io.out(line);
  return 2;
};

const SHA = /^[0-9a-f]{40}$/;

/** `gate local-pass run <base>` (ST-26a, 4.1); anything else under `local-pass` (`check` too, until ST-26b) is the usage. */
const localPass = (args: readonly string[], io: Io, local: Local | undefined): number => {
  const [word, base = ""] = args;
  return local !== undefined && word === "run" && args.length === 2 && SHA.test(base) ? run(base, ROWS, local, io) : usage(io);
};

/** The exit code of `gate <command> <input.json>`: 0 pass, 1 red, 2 could not run. `collect` and `judge` need the interface of git, `local-pass` the interface of 4.3. */
export const main = (args: readonly string[], io: Io, sys?: Sys, local?: Local): number => {
  const [command, file, ...extra] = args;
  if (command === "local-pass") return localPass(args.slice(1), io, local);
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
