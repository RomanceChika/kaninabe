import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { matchCommand } from "../../shared/src/commands.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { findingsOf, guarded, report, usage } from "./commands.ts";
import type { FindingCommand } from "./commands.ts";
import { commands } from "./commands.table.ts";
import { collect } from "./collect/collect.ts";
import { commitIdentity } from "./commit-identity.ts";
import type { Sys } from "./collect/sys.ts";
import { judge } from "./judge.ts";
import { datesRun } from "./dates/run.ts";
import { gitReader } from "./git-read/reader.ts";
import { check } from "./local-pass/check.ts";
import type { Local } from "./local-pass/local.ts";
import { ROWS } from "./local-pass/rows.ts";
import { run } from "./local-pass/run.ts";
import type { Hook } from "./pre-commit/hook.ts";
import { preCommit } from "./pre-commit/run.ts";
import { jsonOf } from "./read-json.ts";
import { resultsFindings } from "./results/run.ts";
import { stageRun } from "./stage/run.ts";
import { stageExitRun } from "./stage-exit/run.ts";
import { unitPapers } from "./unit-form/local.ts";
import { keyTable } from "./unit-form/print.ts";

/** Everything `gate` does to the outside world; the tests pass a fake. Paths are relative to the root of the base checkout. */
export interface Io {
  /** The text of a file, or undefined when absent or refused by strict UTF-8 decoding. */
  read(path: string, strictUtf8?: boolean): string | undefined;
  out(line: string): void;
}

const SHA = /^[0-9a-f]{40}$/;

type Runner<T> = (args: readonly string[], local: Local, io: Io) => T;

/** One handler per row of `commands`: the table and this object cannot differ, a missing or an extra handler is a type error. The arguments are as many as the row's `args` allow. */
const handlersOf = <T>(io: Io, sys: Sys | undefined, local: Local | undefined, hook: Hook | undefined, briefRunner?: Runner<T>, planRunner?: Runner<T>): Handlers<typeof commands, number | T> => {
  const architecture = (): Architecture => architectureSchema.parse(jsonOf(io, "architecture.json"));
  const found =
    (command: FindingCommand) =>
    ([file]: readonly string[]): number =>
      guarded(io, () => report(command, findingsOf(command, String(file), io), io));
  return {
    freeze: found("freeze"),
    "pr-scope": found("pr-scope"),
    "brief-scope": found("brief-scope"),
    "brief-form": found("brief-form"),
    "unit-form": found("unit-form"),
    unit: ([unit]) => (sys === undefined ? usage(io) : guarded(io, () => unitPapers(String(unit), io, gitReader(sys)))),
    keys: () => (keyTable().forEach((line) => io.out(line)), 0),
    carry: found("carry"),
    "brief-run": (args) => local && briefRunner ? briefRunner(args, local, io) : usage(io),
    "done-when": (args) => local && planRunner ? planRunner(args, local, io) : usage(io),
    results: ([file]) => guarded(io, () => report("results", resultsFindings(String(file), io), io)),
    "review-record": found("review-record"),
    basis: found("basis"),
    collect: ([file]) =>
      sys === undefined
        ? usage(io)
        : guarded(io, () => {
            collect(String(file), io, sys, architecture);
            return 0;
          }),
    judge: ([file]) => (sys === undefined ? usage(io) : judge(String(file), io, sys, architecture)),
    "local-pass run": ([base]) => (local === undefined || !SHA.test(String(base)) ? usage(io) : run(String(base), ROWS, local, io)),
    "local-pass check": ([head, gitDir, workTree]) => {
      const absolute = String(gitDir).startsWith("/") && String(workTree).startsWith("/");
      return local === undefined || !SHA.test(String(head)) || !absolute ? usage(io) : check(String(head), String(gitDir), String(workTree), ROWS, local, io);
    },
    dates: () => (sys === undefined ? usage(io) : datesRun(io, gitReader(sys))),
    stage: ([file]) => stageRun(String(file), io),
    "stage exit": ([list, record]) => stageExitRun(String(list), String(record), io),
    "pre-commit": () => (hook === undefined ? usage(io) : preCommit(hook, io)),
    "commit-identity": ([id]) => (sys === undefined || !SHA.test(String(id)) ? usage(io) : commitIdentity(String(id), sys, io)),
  };
};

/** The exit code of `gate <command> ...`: 0 pass, 1 red, 2 could not run or the usage. `collect` and `judge` need the interface of git, `local-pass` the interface of 4.3, `pre-commit` the interface of the commit hook (ST-40, 4.4). */
export const main = <T = never>(args: readonly string[], io: Io, sys?: Sys, local?: Local, hook?: Hook, briefRunner?: Runner<T>, planRunner?: Runner<T>): number | T => {
  const matched = matchCommand(commands, args);
  if (matched === undefined) return usage(io);
  return handlersOf(io, sys, local, hook, briefRunner, planRunner)[matched.row.name](matched.rest);
};
