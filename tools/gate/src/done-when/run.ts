import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { execute } from "../brief-run/runner.ts";
import { baseTexts, couldNotRun, usage } from "../commands.ts";
import { paperAt } from "../collect/papers.ts";
import { gitReader } from "../git-read/reader.ts";
import type { GitRead } from "../git-read/reader.ts";
import type { Local } from "../local-pass/local.ts";
import type { Io } from "../main.ts";
import { doneWhenOf } from "../unit-form/check.ts";
import { baseOf, papersIn } from "../unit-form/local.ts";
import { briefPath, paperOf, planPath } from "../unit-form/papers.ts";
import { readBrief } from "../unit-form/typed.ts";
import { scopeInputSchema } from "../input.ts";
import { checks } from "./checks.table.ts";

const TIMEOUT_SECONDS = 3600;

/** One word of a command line, as the shell reads it back. The words are those of the table and a path of the schema; neither holds a quotation mark. */
const quoted = (word: string): string => `'${word}'`;

const commandOf = (id: string, target: readonly string[]): string => [...checks.filter((check) => check.id === id).flatMap(({ argv }) => argv), ...target].map(quoted).join(" ");

const scriptsSchema = z.object({ scripts: z.record(z.string(), z.string()).default({}) });

/** What npm runs for a check of the table: the script of the root, and those around it. A check that is no script of the root has none. */
const scriptsOf = (id: string, root: string | undefined): string => {
  const [program, , name] = checks.filter((check) => check.id === id).flatMap(({ argv }) => argv);
  const { scripts } = scriptsSchema.parse(JSON.parse(String(root)));
  return JSON.stringify(program === "npm" ? ["pre", "", "post"].map((around) => scripts[`${around}${String(name)}`] ?? null) : []);
};

const run = async (unit: string, local: Local, io: Io, git: GitRead): Promise<number> => {
  const root = git.repoTop();
  if (root.kind !== "ok") throw new Error("cannot determine work tree root");
  const files = papersIn(unit, io);
  const paperText = (file: string): string => files.filter((one) => one.path === file).map((one) => one.text).join("");
  const brief = readBrief(paperText(briefPath(unit)));
  if ("errors" in brief) throw new Error(`${briefPath(unit)}: ${String(brief.errors[0])}`);
  const kind = scopeInputSchema.shape.kind.parse(brief.value.kind);
  const named = doneWhenOf(unit, { changes: [], files, sections: [], missing: [], changedSections: [], misplaced: [] }, baseTexts(io), kind);
  io.out(`done-when sha256 ${createHash("sha256").update(paperText(planPath(unit))).digest("hex")}`);
  const dir = path.join(".build/logs/done-when", unit);
  mkdirSync(path.join(root.value, dir), { recursive: true });
  const [now, atBase] = [io.read("package.json"), paperAt(git, baseOf(git), "package.json").text];
  let code = 0;
  for (const [i, { check, target }] of named.entries()) {
    if (scriptsOf(check, now) !== scriptsOf(check, atBase)) {
      io.out(`done_when[${i}] ${check} red: not run, its script is not that of the base`);
      code = 1;
      continue;
    }
    const log = path.join(dir, `${i}.log`);
    writeFileSync(path.join(root.value, log), "");
    const result = await execute(commandOf(check, target === undefined ? [] : [target]), root.value, process.env, path.join(root.value, log), TIMEOUT_SECONDS);
    const green = result.code === 0 && result.failure === undefined;
    io.out([`done_when[${i}]`, check, green ? "green" : "red", result.code, log].join(" "));
    if (!green) code = 1;
  }
  return code;
};

/** `gate done-when <unit>`: runs, one after the other, the checks that the plan of the unit names, and writes the output of each to a log. */
export const doneWhen = (words: readonly string[], local: Local, io: Io, git = gitReader(local)): Promise<number> | number => {
  const [unit, ...more] = words;
  if (unit === undefined || more.length > 0 || paperOf(briefPath(unit))?.unit !== unit) return usage(io);
  return run(unit, local, io, git).catch((error: unknown) => couldNotRun(io, error));
};
