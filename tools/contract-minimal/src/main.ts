import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import { commands } from "./commands.table.ts";
import { architectureSchema } from "./input.ts";
import { DEPENDENT_COMPILES, cleanBase, diagnosedFiles, parseChanges, planOf, unreadable } from "./judge.ts";
import type { Sys } from "./sys.ts";

const COMMIT = /^[0-9a-f]{40}$/;

/** The paths of the changed dependent files that compile in the base tree with only the change of the module. */
const redFiles = (module: string, base: string, head: string, sys: Sys): string[] => {
  for (const id of [base, head]) if (!COMMIT.test(id)) throw new Error(`${id} is not the full id of a commit`);
  const tables = [base, head].map((id) => architectureSchema.parse(JSON.parse(sys.architecture(id))).tree.modules);
  const plan = planOf(tables, module, parseChanges(sys.diff(base, head)));
  if (!cleanBase(sys.build(base, head, []))) throw new Error("the base tree has a diagnostic or does not build by itself, so the diagnostics of the change cannot be told apart");
  const built = sys.build(base, head, plan.applied);
  const files = diagnosedFiles(built.output);
  const reason = unreadable(tables.flat(), built, files);
  if (reason !== undefined) throw new Error(reason);
  return plan.dependents.filter((path) => !files.has(path));
};

/** The exit code of `contract-minimal <module> <base> <head>`: 0 green, 1 a changed file of a dependent compiles without the change of the module, 2 it could not be judged or the usage. */
export const main = (argv: readonly string[], sys: Sys, out: (line: string) => void): number => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) {
    for (const line of usageLines("contract-minimal", commands)) out(line);
    return 2;
  }
  try {
    const red = redFiles(String(matched.rest[0]), String(matched.rest[1]), String(matched.rest[2]), sys);
    for (const path of red) out(`${DEPENDENT_COMPILES} ${path}: ${path} compiles against the base with only the change of the module, so its change is not needed by the contract`);
    out(red.length === 0 ? "contract-minimal: green" : `contract-minimal: ${red.length} finding(s)`);
    return red.length === 0 ? 0 : 1;
  } catch (error) {
    out(`contract-minimal: could not run (${String(error).replace(/\s*\n\s*/g, " ")})`);
    return 2;
  }
};
