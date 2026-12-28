import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { execute } from "../brief-run/runner.ts";
import { baseTexts, couldNotRun, usage } from "../commands.ts";
import { blobBytes, entryAt, textOf } from "../collect/facts.ts";
import { required } from "../collect/read.ts";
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

const RUNNERS = /^(?:vitest\.v3\.config\.mts|tsconfig\.base\.json|tools\/tsconfig\.json|legacy\/spec-tools\/package\.json|tools\/(?:arch\/src\/eslint\.config\.mjs|quiet\/src\/(?!.*__tests__).*))$/;
const scriptsSchema = z.object({ scripts: z.record(z.string(), z.string()).default({}) });

/** What a check of the table runs, as one text: the script of the root with those that npm would run around it, the settings of npm and of the programs that it calls with the program that calls them (`RUNNERS`; what `arch sync` writes is left to `v3:arch`), and the file that its words name. */
const definitionOf = (id: string, read: (path: string) => string | undefined, before: readonly string[]): string => {
  const words = checks.filter((check) => check.id === id).flatMap(({ argv }) => argv);
  const { scripts } = scriptsSchema.parse(JSON.parse(String(read("package.json"))));
  const isScript = words[0] === "npm";
  const named = isScript ? ["pre", "", "post"].map((around) => scripts[`${around}${String(words[2])}`]) : [];
  const files = isScript ? before.filter((file) => RUNNERS.test(file)) : words.filter((word) => /\.(?:py|mts)$/.test(word));
  return JSON.stringify([...named, ...[".npmrc", "legacy/spec-tools/.npmrc", ...files].map((file) => read(file))].map((text) => text ?? null));
};

/** The reader of the files of the commit that the work started from. */
const readerOfBase = (git: GitRead): ((path: string) => string | undefined) => {
  const base = baseOf(git);
  return (path) => {
    const entry = entryAt(git, base, path);
    return entry === null ? undefined : textOf(blobBytes(git, entry.object));
  };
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
  const atBase = readerOfBase(git);
  const before = required(git.treeListing(baseOf(git))).map((entry) => entry.path);
  let code = 0;
  for (const [i, { check, target }] of named.entries()) {
    if (definitionOf(check, (file) => io.read(file), before) !== definitionOf(check, atBase, before)) {
      io.out(`done_when[${i}] ${check} red: not run, its definition is not that of the base`);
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
