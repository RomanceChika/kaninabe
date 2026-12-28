import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execute } from "../brief-run/runner.ts";
import { baseTexts, couldNotRun, usage } from "../commands.ts";
import { gitReader } from "../git-read/reader.ts";
import type { GitRead } from "../git-read/reader.ts";
import type { Local } from "../local-pass/local.ts";
import type { Io } from "../main.ts";
import { doneWhenOf } from "../unit-form/check.ts";
import { briefPath, planPath } from "../unit-form/papers.ts";
import { readBrief } from "../unit-form/typed.ts";
import { scopeInputSchema } from "../input.ts";
import { checks } from "./checks.table.ts";

const UNIT = /^[A-Za-z0-9-]+$/;
const TIMEOUT_SECONDS = 3600;

/** One word of a command line, as the shell reads it back. The words are those of the table and a path of the schema; neither holds a quotation mark. */
const quoted = (word: string): string => `'${word}'`;

const commandOf = (id: string, target: string | undefined): string => {
  const row = checks.find((check) => check.id === id);
  if (row === undefined) throw new Error(`${id} is not in the table of the checks`);
  return [...row.argv, ...(target === undefined ? [] : [target])].map(quoted).join(" ");
};

const run = async (unit: string, local: Local, io: Io, git: GitRead): Promise<number> => {
  const root = git.repoTop();
  if (root.kind !== "ok") throw new Error("cannot determine work tree root");
  const files = [briefPath(unit), planPath(unit)].flatMap((file) => {
    const text = io.read(file, true);
    return text === undefined ? [] : [{ path: file, text }];
  });
  const brief = readBrief(files.find((file) => file.path === briefPath(unit))?.text ?? "");
  if ("errors" in brief) throw new Error(`${briefPath(unit)}: ${String(brief.errors[0])}`);
  const kind = scopeInputSchema.shape.kind.parse(brief.value.kind);
  const named = doneWhenOf(unit, { changes: [], files, sections: [], missing: [] }, baseTexts(io), kind);
  io.out(`done-when sha256 ${createHash("sha256").update(String(files.find((file) => file.path === planPath(unit))?.text)).digest("hex")}`);
  const dir = path.join(".build/logs/done-when", unit);
  mkdirSync(path.join(root.value, dir), { recursive: true });
  let code = 0;
  for (const [i, { check, target }] of named.entries()) {
    const log = path.join(dir, `${i}.log`);
    writeFileSync(path.join(root.value, log), "");
    const result = await execute(commandOf(check, target), root.value, process.env, path.join(root.value, log), TIMEOUT_SECONDS);
    const green = result.code === 0 && result.failure === undefined;
    io.out([`done_when[${i}]`, check, green ? "green" : "red", result.code, log].join(" "));
    if (!green) code = 1;
  }
  return code;
};

/** `gate done-when <unit>`: runs, one after the other, the checks that the plan of the unit names, and writes the output of each to a log. */
export const doneWhen = (words: readonly string[], local: Local, io: Io, git = gitReader(local)): Promise<number> | number => {
  const [unit, ...more] = words;
  if (unit === undefined || more.length > 0 || !UNIT.test(unit)) return usage(io);
  return run(unit, local, io, git).catch((error: unknown) => couldNotRun(io, error));
};
