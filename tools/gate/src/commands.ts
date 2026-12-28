import { readBook } from "../../shared/src/book-reader.ts";
import { usageLines } from "../../shared/src/commands.ts";
import { architectureSchema } from "../../shared/src/schemas.ts";
import { ZodError } from "zod";
import { basisFindings } from "./basis-input.ts";
import { BOOK } from "./book-rule.ts";
import { briefForm } from "./brief-form.ts";
import { briefScope } from "./brief-scope.ts";
import { carryFindings } from "./carry/judge.ts";
import { CARRY_LIST, carryListSchema } from "./carry/list.ts";
import { commands } from "./commands.table.ts";
import type { Finding } from "./finding.ts";
import { freeze } from "./freeze.ts";
import { headingsOf } from "./headings.ts";
import { scopeInputSchema } from "./input.ts";
import { judgeOf } from "./judges.ts";
import type { Io } from "./main.ts";
import { prScope } from "./pr-scope.ts";
import { jsonOf, need } from "./read-json.ts";
import { reviewRecordFindings } from "./review-input.ts";
import { riderPathsSchema } from "./riders.ts";
import { unitForm } from "./unit-form/check.ts";
import type { BaseTexts } from "./unit-form/check.ts";
import { PBIS } from "./unit-form/papers.ts";

/** The commands that read one input file and answer with findings. */
export type FindingCommand = "freeze" | "pr-scope" | "brief-scope" | "brief-form" | "unit-form" | "review-record" | "basis" | "carry";

const RIDERS = "arch/v3/rider-paths.json";

/** The findings of freeze and pr-scope; every file they read comes from the base checkout (the input file is data about the PR). */
const scopeFindings = (command: "freeze" | "pr-scope", file: string, io: Io): Finding[] => {
  const architecture = architectureSchema.parse(jsonOf(io, "architecture.json"));
  const input = scopeInputSchema.parse(jsonOf(io, file));
  judgeOf(input.kind, input.place, architecture, input.unit); // the input contract is common: a module or contract kind needs a place of the table
  if (command === "freeze") return freeze(input, architecture);
  const riders = riderPathsSchema.parse(jsonOf(io, RIDERS));
  return prScope(input, architecture, headingsOf(readBook(need(io, BOOK))), riders);
};

/** `gate carry`: nothing of a PR of another kind; for a carry PR, the list of the base and the facts of the scope input. */
const carryCommand = (file: string, io: Io): Finding[] => {
  const input = scopeInputSchema.parse(jsonOf(io, file));
  return input.kind === "carry" ? carryFindings(input, carryListSchema.parse(jsonOf(io, CARRY_LIST))) : [];
};

/** What the judge of the forms reads from the base. */
export const baseTexts = (io: Io): BaseTexts => ({ pbis: io.read(PBIS, true), book: need(io, BOOK), units: need(io, "arch/v3/work-units.json") });

export const findingsOf = (command: FindingCommand, file: string, io: Io): Finding[] => {
  if (command === "brief-scope" || command === "brief-form") {
    const input = scopeInputSchema.parse(jsonOf(io, file));
    return command === "brief-scope" ? briefScope(input) : briefForm(input);
  }
  if (command === "unit-form") return unitForm(scopeInputSchema.parse(jsonOf(io, file)), baseTexts(io));
  if (command === "review-record") return reviewRecordFindings(file, io);
  if (command === "carry") return carryCommand(file, io);
  return command === "basis" ? basisFindings(file, io) : scopeFindings(command, file, io);
};

/** Prints the findings of a command and its last line; the exit code is 1 when there is a finding. */
export const report = (command: string, found: readonly Finding[], io: Io): number => {
  for (const f of found) io.out(`${f.rule} ${f.path}: ${f.message}`);
  io.out(found.length === 0 ? `gate ${command}: green` : `gate ${command}: ${found.length} finding(s)`);
  return found.length === 0 ? 0 : 1;
};

/** One line for any failure: a schema error lists each issue as `path: message`. */
export const reasonOf = (error: unknown): string => {
  if (error instanceof ZodError) return error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
  return error instanceof Error ? error.message.replace(/\s*\n\s*/g, " ") : "unknown error";
};

/** Prints the usage lines of every command and answers with the exit code of a call that could not be matched. */
export const usage = (io: Io): number => {
  for (const line of usageLines("gate", commands)) io.out(line);
  return 2;
};

export const couldNotRun = (io: Io, error: unknown): number => {
  io.out(`gate: could not run (${reasonOf(error)})`);
  return 2;
};

/** Runs one command; any failure is one line `gate: could not run (<reason>)` and exit 2. */
export const guarded = (io: Io, run: () => number): number => {
  try {
    return run();
  } catch (error) {
    return couldNotRun(io, error);
  }
};
