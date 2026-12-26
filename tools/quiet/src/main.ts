import { z } from "zod";
import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { extraArguments, refusedArgument } from "./args.ts";
import { commands } from "./commands.table.ts";
import { parsers } from "./parsers/registry.ts";
import { failureLines, okLine } from "./print.ts";
import { rows } from "./rows.table.ts";
import type { Row } from "./rows.table.ts";

/** How a command ended: it exited, a signal ended it, or it could not be started. */
export type Outcome = { readonly kind: "exit"; readonly code: number } | { readonly kind: "signal"; readonly name: string } | { readonly kind: "not-started" };

/** Everything `quiet` does to the outside world; the tests pass a fake. Paths are relative to the repository root. */
export interface Io {
  root(): string;
  env(name: string): string | undefined;
  now(): number;
  pid(): number;
  mkdirp(dir: string): void;
  /** Creates a file that must not exist; false when it exists. Any other failure is thrown, not turned into false. */
  createExclusive(file: string, text: string): boolean;
  read(file: string): string | undefined;
  write(file: string, text: string): void;
  remove(file: string): void;
  /** Raw text on standard output; no line feed is added. */
  out(text: string): void;
  run(command: string, args: readonly string[], onChunk: (chunk: string) => void): Promise<Outcome>;
}

const LOGS = ".build/logs";

const fileName = (row: Row): string => row.name.replaceAll(":", "-");

const say = (io: Io, lines: readonly string[]): void => {
  io.out(`${lines.join("\n")}\n`);
};

const listRows = (io: Io, first: readonly string[]): number => {
  say(io, [...first, ...rows.map((r) => `  ${r.name}`)]);
  return 2;
};

/** Runs the command and returns what it printed. Under CI every chunk is also passed through as it arrives. */
const execute = async (row: Row, extra: readonly string[], io: Io): Promise<{ outcome: Outcome; capture: string }> => {
  const passThrough = io.env("CI") === "true";
  const chunks: string[] = [];
  const outcome = await io.run(row.command, [...row.args, ...extra], (chunk) => {
    chunks.push(chunk);
    if (passThrough) io.out(chunk);
  });
  const capture = chunks.join("");
  if (passThrough && /[^\n]$/.test(capture)) io.out("\n");
  return { outcome, capture };
};

const errorSchema = z.object({ message: z.string() });

const oneLine = (error: unknown): string => errorSchema.parse(error).message.replace(/\s*[\r\n]+\s*/g, " ");

/** Step 3: writes the log; the reason (on one line) when it cannot be written. */
const writeLog = (log: string, capture: string, io: Io): string | undefined => {
  try {
    io.write(log, capture);
    return undefined;
  } catch (error) {
    return oneLine(error);
  }
};

const report = (row: Row, outcome: Outcome, capture: string, millis: number, io: Io): number => {
  const log = `${LOGS}/${fileName(row)}.log`;
  const exitCode = outcome.kind === "exit" ? outcome.code : 1;
  const sideText = row.sideFile === undefined ? undefined : io.read(row.sideFile);
  const parsed = parsers[row.parser]({ capture, exitCode, sideText, root: io.root() });
  if (exitCode === 0 && parsed.green) {
    say(io, [okLine(row.name, parsed.summary, millis, log)]);
    return 0;
  }
  const note = exitCode === 0 ? ", but not every test ran and passed" : "";
  const how = outcome.kind === "signal" ? `signal ${outcome.name}` : `exit ${exitCode}${note}`;
  say(io, failureLines(`${row.name}: failed (${how})`, parsed.items, log));
  return exitCode === 0 ? 1 : exitCode;
};

/** Steps 2b to 7 of 4.1, with the lock held. */
const runRow = async (row: Row, extra: readonly string[], io: Io): Promise<number> => {
  const started = io.now();
  if (row.sideFile !== undefined) io.remove(row.sideFile);
  const { outcome, capture } = await execute(row, extra, io);
  if (outcome.kind === "not-started") {
    say(io, [`quiet: could not start ${row.command}`]);
    return 2;
  }
  const log = `${LOGS}/${fileName(row)}.log`;
  const refused = writeLog(log, capture, io);
  if (refused !== undefined) {
    say(io, [`quiet: could not write the log ${log} (${refused})`]);
    return 2;
  }
  return report(row, outcome, capture, io.now() - started, io);
};

/** Makes the log folder and takes the lock: true when taken, false when it exists; the reason (on one line) when the folder or the lock cannot be made for another one. */
const takeLock = (lock: string, io: Io): boolean | string => {
  try {
    io.mkdirp(LOGS);
    return io.createExclusive(lock, String(io.pid()));
  } catch (error) {
    return oneLine(error);
  }
};

/** Step 2a: one run of a row at a time. The lock is never taken over and always removed by the run that made it. */
const runLocked = async (row: Row, extra: readonly string[], io: Io): Promise<number> => {
  const lock = `${LOGS}/${fileName(row)}.lock`;
  const taken = takeLock(lock, io);
  if (typeof taken === "string") {
    say(io, [`quiet: could not take the lock ${lock} (${taken})`]);
    return 2;
  }
  if (!taken) {
    say(io, [`quiet: ${row.name} is already running, or an earlier run was killed (lock ${lock}; delete that file when no quiet of this row is running)`]);
    return 2;
  }
  try {
    return await runRow(row, extra, io);
  } finally {
    io.remove(lock);
  }
};

/** The handlers of `commands`: one per row of the table, a missing or an extra one is a type error. */
const handlers = (io: Io): Handlers<typeof commands, Promise<number>> => ({
  "": async ([name, ...rest]) => {
    const row = rows.find((r) => r.name === name);
    if (row === undefined) return listRows(io, [`quiet: unknown row ${String(name)}`]);
    const extra = extraArguments(rest);
    const refused = refusedArgument(row, extra);
    if (refused !== undefined) {
      say(io, [`quiet: ${refused} cannot be changed for ${row.name}`]);
      return 2;
    }
    return runLocked(row, extra, io);
  },
});

/** The exit code of `quiet`: the wrapped command's, 1 for a signal and for an exit 0 whose results are not green, 2 for what `quiet` itself refuses or cannot do. */
export const main = async (argv: readonly string[], io: Io): Promise<number> => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) return listRows(io, usageLines("quiet", commands));
  return handlers(io)[matched.row.name](matched.rest);
};
