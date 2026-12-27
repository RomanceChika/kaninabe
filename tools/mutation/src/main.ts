import { globLists, parseRows } from "../../gate/src/ai-tool-config.ts";
import { SECURITY_PATHS } from "../../gate/src/security-paths.ts";
import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import { untouchedLines } from "./changed-lines.ts";
import { commands } from "./commands.table.ts";
import { leftSection, notRunSection, untouchedSection } from "./print.ts";
import { judgeFiles, readReport } from "./report.ts";
import type { Verdict } from "./report.ts";
import { readChanges, sortPaths } from "./targets.ts";
import type { NotRun } from "./targets.ts";

/** What became of one run of Stryker: it ended (with an exit code, or none when a signal ended it, and with the text of its report when there is one), it did not end in time, or it could not be started. */
export type Run = { readonly kind: "ended"; readonly code: number | null; readonly report: string | undefined } | { readonly kind: "timeout" } | { readonly kind: "not-started" };

/** What `main` does to the outside world. `git` gives the output, or nothing when git did not exit with 0. `run` starts Stryker on the given files; each run has a folder of its own, and only the report in it is read. */
export interface Io {
  git(args: readonly string[]): string | undefined;
  run(paths: readonly string[]): Promise<Run>;
  now(): number;
  out(text: string): void;
}

/** What the program reads before it decides anything. */
interface Input {
  readonly base: string;
  readonly head: string;
  readonly fork: string;
  readonly run: readonly string[];
  readonly notRun: readonly NotRun[];
}

const ask = (io: Io, args: readonly string[], what: string): string => {
  const text = io.git(args);
  if (text === undefined) throw new Error(`git ${what} が読めない`);
  return text;
};

const commitOf = (io: Io, name: string): string => ask(io, ["rev-parse", "--verify", "--quiet", `${name}^{commit}`], `rev-parse ${name}`).trim();

/** `git status` alone leaves out the files that a setting of this machine hides, and Stryker copies those too. An entry that git was told not to look at has another letter than `H`. */
const isCommitted = (io: Io): boolean =>
  ask(io, ["status", "--porcelain=v1", "-z", "--untracked-files=no", "--ignore-submodules=none"], "status") === "" &&
  ask(io, ["ls-files", "--others", "--exclude-per-directory=.gitignore", "-z"], "ls-files") === "" &&
  ask(io, ["ls-files", "-v", "-z"], "ls-files").split("\0").every((entry) => entry === "" || entry.startsWith("H "));

const DIFF = ["diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--text", "--inter-hunk-context=0"];

const readInput = (io: Io, name: string): Input => {
  const base = commitOf(io, name);
  const head = commitOf(io, "HEAD");
  if (!isCommitted(io)) throw new Error("commit していない変更が在る。commit してから流す");
  const fork = ask(io, ["merge-base", base, head], "merge-base").trim();
  const table = [...parseRows(io.git(["show", `${base}:${SECURITY_PATHS}`]), SECURITY_PATHS).keys()];
  const changes = readChanges(ask(io, [...DIFF, "--name-status", "-z", fork, head], "diff"));
  return { base, head, fork, ...sortPaths(changes, (path) => table.some((glob) => globLists(glob, path))) };
};

const verdictOf = (run: Run, paths: readonly string[]): Verdict => {
  if (run.kind === "timeout") throw new Error("道具の時間の上限を過ぎた");
  if (run.kind === "not-started") throw new Error("Stryker を起動できない");
  if (run.code === null) throw new Error("Stryker が途中で止められた");
  if (run.code !== 0) throw new Error(`Stryker が exit ${run.code} で終わった(理由は標準 error の log に在る)`);
  if (run.report === undefined) throw new Error("報告の file が無い");
  try {
    return judgeFiles(readReport(run.report), paths);
  } catch {
    throw new Error("報告が読めない");
  }
};

/** Stryker reads the work tree, so a list is about HEAD only when nothing changed while it ran. */
const checkUnchanged = (io: Io, { head }: Input): void => {
  if (commitOf(io, "HEAD") !== head || !isCommitted(io)) throw new Error("流している間に木が変わった。もう一度流す");
};

/** The reason as it goes into the output, which is pasted into pull requests: an error of the system is given by its code, because its message holds a path of the machine. */
const messageOf = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error);
  return "code" in error ? `file か process を扱えない(${String(error.code)})` : error.message;
};

const write = (io: Io, lines: readonly string[]): void => {
  io.out(`${lines.join("\n")}\n`);
};

/** The untouched lines of each file with a verdict. */
const untouchedOf = (io: Io, { fork, head }: Input, ran: Verdict["ran"]) =>
  ran.map(({ path, lines }) => ({ path, lines: untouchedLines(ask(io, ["show", `${head}:${path}`], "show"), ask(io, [...DIFF, "-U0", fork, head, "--", path], "diff"), lines) }));

/** Runs Stryker on the files and writes what is left (0), or why there is no list (2). */
const runFiles = async (io: Io, input: Input, commits: string): Promise<number> => {
  const started = io.now();
  const secondLine = (): string => `${commits}、${Math.round((io.now() - started) / 1000)} 秒`;
  try {
    const run = await io.run(input.run);
    checkUnchanged(io, input);
    const verdict = verdictOf(run, input.run);
    const second = secondLine();
    const notRun = [...input.notRun, ...verdict.notRun];
    if (verdict.ran.length === 0) {
      write(io, ["流れていない: 判定の出た file が 1 つも無い", second, ...notRunSection(notRun)]);
      return 2;
    }
    const first = `変更 ${verdict.count} 通り、残り ${verdict.left} 件、時間切れ ${verdict.timedOut} 件、流れていない ${notRun.length} 件`;
    write(io, [first, second, ...leftSection(verdict.rows), ...untouchedSection(untouchedOf(io, input, verdict.ran)), ...notRunSection(notRun)]);
    return 0;
  } catch (error) {
    const reason = messageOf(error);
    write(io, [`流れていない: ${reason}`, secondLine(), ...notRunSection([...input.notRun, ...input.run.map((path) => ({ path, reason }))])]);
    return 2;
  }
};

/** Checks the changed files with mutation testing and returns the exit code: 0 when a file ran, whatever is left, or when there is none to run; 2 when there is no verdict. */
export const main = async (argv: readonly string[], io: Io): Promise<number> => {
  const base = matchCommand(commands, argv)?.rest[0];
  if (base === undefined || base.startsWith("-")) {
    write(io, ["流れていない: base の commit を 1 つ渡す", ...usageLines("mutation", commands)]);
    return 2;
  }
  let input: Input;
  try {
    input = readInput(io, base);
  } catch (error) {
    write(io, [`流れていない: ${messageOf(error)}`]);
    return 2;
  }
  const commits = `base \`${input.base}\`、head \`${input.head}\``;
  if (input.run.length > 0) return runFiles(io, input, commits);
  write(io, [`流した file は無い(流れていない ${input.notRun.length} 件)`, commits, ...notRunSection(input.notRun)]);
  return 0;
};
