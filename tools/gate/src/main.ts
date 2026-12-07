import { readBook } from "../../shared/src/book-reader.ts";
import { architectureSchema } from "../../shared/src/schemas.ts";
import { BOOK } from "./book-rule.ts";
import { collect } from "./collect/collect.ts";
import type { Sys } from "./collect/sys.ts";
import type { Finding } from "./finding.ts";
import { freeze } from "./freeze.ts";
import { headingsOf } from "./headings.ts";
import { scopeInputSchema } from "./input.ts";
import { judgeOf } from "./judges.ts";
import { prScope } from "./pr-scope.ts";
import { reviewRecordFindings } from "./review-input.ts";
import { riderPathsSchema } from "./riders.ts";
import { ZodError } from "zod";

/** Everything `gate` does to the outside world; the tests pass a fake. Paths are relative to the root of the base checkout. */
export interface Io {
  /** The text of a file, or undefined when it is not there. */
  read(path: string): string | undefined;
  out(line: string): void;
}

const USAGE = "usage: gate <freeze|pr-scope|review-record|collect> <input.json>";
const RIDERS = "arch/v3/rider-paths.json";

const need = (io: Io, path: string): string => {
  const text = io.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return text;
};

const jsonOf = (io: Io, path: string): unknown => {
  try {
    return JSON.parse(need(io, path));
  } catch (error) {
    throw error instanceof SyntaxError ? new Error(`${path} is not JSON`) : error;
  }
};

/** The findings of freeze and pr-scope; every file they read comes from the base checkout (the input file is data about the PR). */
const scopeFindings = (command: "freeze" | "pr-scope", file: string, io: Io): Finding[] => {
  const architecture = architectureSchema.parse(jsonOf(io, "architecture.json"));
  const input = scopeInputSchema.parse(jsonOf(io, file));
  judgeOf(input.kind, input.place, architecture); // the input contract is common: a module or contract kind needs a place of the table
  if (command === "freeze") return freeze(input, architecture);
  const riders = riderPathsSchema.parse(jsonOf(io, RIDERS));
  return prScope(input, architecture, headingsOf(readBook(need(io, BOOK))), riders);
};

const findingsOf = (command: "freeze" | "pr-scope" | "review-record", file: string, io: Io): Finding[] =>
  command === "review-record" ? reviewRecordFindings(file, io) : scopeFindings(command, file, io);

const report = (command: string, found: readonly Finding[], io: Io): number => {
  for (const f of found) io.out(`${f.rule} ${f.path}: ${f.message}`);
  io.out(found.length === 0 ? `gate ${command}: green` : `gate ${command}: ${found.length} finding(s)`);
  return found.length === 0 ? 0 : 1;
};

/** One line for any failure: a schema error lists each issue as `path: message`. */
const reasonOf = (error: unknown): string => {
  if (error instanceof ZodError) return error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
  return error instanceof Error ? error.message.replace(/\s*\n\s*/g, " ") : "unknown error";
};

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

/** The exit code of `gate <command> <input.json>`: 0 pass, 1 red, 2 could not run. `collect` needs the interface of git. */
export const main = (args: readonly string[], io: Io, sys?: Sys): number => {
  const [command, file, ...extra] = args;
  if (file === undefined || extra.length > 0) return usage(io);
  if (command === "collect" && sys !== undefined) {
    return guarded(io, () => {
      collect(file, io, sys, () => void architectureSchema.parse(jsonOf(io, "architecture.json")));
      return 0;
    });
  }
  if (command !== "freeze" && command !== "pr-scope" && command !== "review-record") return usage(io);
  return guarded(io, () => report(command, findingsOf(command, file, io), io));
};
