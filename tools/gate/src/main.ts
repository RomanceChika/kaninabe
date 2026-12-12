import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { FINDING_COMMANDS, findingsOf, guarded, report } from "./commands.ts";
import { collect } from "./collect/collect.ts";
import { commitIdentity } from "./commit-identity.ts";
import type { Sys } from "./collect/sys.ts";
import { judge } from "./judge.ts";
import { check } from "./local-pass/check.ts";
import type { Local } from "./local-pass/local.ts";
import { ROWS } from "./local-pass/rows.ts";
import { run } from "./local-pass/run.ts";
import type { Hook } from "./pre-commit/hook.ts";
import { preCommit } from "./pre-commit/run.ts";
import { jsonOf } from "./read-json.ts";

/** Everything `gate` does to the outside world; the tests pass a fake. Paths are relative to the root of the base checkout. */
export interface Io {
  /** The text of a file, or undefined when it is not there. */
  read(path: string): string | undefined;
  out(line: string): void;
}

const USAGE = ["usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>", "       gate local-pass <run <base>|check <head> <git dir> <work tree>>"];

const usage = (io: Io): number => {
  for (const line of USAGE) io.out(line);
  return 2;
};

const SHA = /^[0-9a-f]{40}$/;

/** `gate local-pass run <base>` and `gate local-pass check <head> <git dir> <work tree>` (ST-26, 4.1); anything else is the usage. */
const localPass = (args: readonly string[], io: Io, local: Local | undefined): number => {
  const [word, first = "", second = "", third = ""] = args;
  if (local === undefined || !SHA.test(first)) return usage(io);
  if (word === "run" && args.length === 2) return run(first, ROWS, local, io);
  const absolute = second.startsWith("/") && third.startsWith("/");
  return word === "check" && args.length === 4 && absolute ? check(first, second, third, ROWS, local, io) : usage(io);
};

/** `gate commit-identity <commit>` (ST-41, 4.2): a full id of 40 lower-case hexadecimal digits and the interface of git; anything else is the usage. */
const identityCommand = (args: readonly string[], io: Io, sys: Sys | undefined): number => {
  const [, id = ""] = args;
  return sys !== undefined && args.length === 2 && SHA.test(id) ? commitIdentity(id, sys, io) : usage(io);
};

/** The exit code of `gate <command> <input.json>`: 0 pass, 1 red, 2 could not run. `collect` and `judge` need the interface of git, `local-pass` the interface of 4.3, `pre-commit` the interface of the commit hook (ST-40, 4.4). */
export const main = (args: readonly string[], io: Io, sys?: Sys, local?: Local, hook?: Hook): number => {
  const [command, file, ...extra] = args;
  if (command === "local-pass") return localPass(args.slice(1), io, local);
  if (command === "commit-identity") return identityCommand(args, io, sys);
  if (command === "pre-commit") return args.length === 1 && hook !== undefined ? preCommit(hook, io) : usage(io);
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
