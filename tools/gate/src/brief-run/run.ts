import { gitReader, type GitRead } from "../git-read/reader.ts";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { couldNotRun, usage } from "../commands.ts";
import type { Local } from "../local-pass/local.ts";
import type { Io } from "../main.ts";
import { argumentsOf } from "./arguments.ts";
import { summary } from "./print.ts";
import { execute } from "./runner.ts";
import { select } from "./select.ts";

const run = async (words: readonly string[], local: Local, io: Io, git: GitRead): Promise<number> => {
  const options = argumentsOf(words);
  if (!options) return usage(io);
  const bytes = readFileSync(path.resolve(local.sys.root, options.file));
  io.out(`brief-run sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
  const entries = select(bytes.toString(), options);
  const root = git.repoTop();
  if (root.kind !== "ok") throw new Error("cannot determine work tree root");
  const cwd = root.value;
  const stem = path.basename(options.file, ".md");
  if (/^\.*$/.test(stem)) throw new Error("the name of the brief file leaves no folder for its logs");
  const dir = path.join(".build/logs/brief-run", stem);
  mkdirSync(path.join(cwd, dir), { recursive: true });
  const jobs = entries.map(({ item, number, command, expected }) => {
    const id = `${item}.${number}`;
    const log = path.join(dir, `${id}.log`);
    const file = path.join(cwd, log);
    writeFileSync(file, "");
    return { id, command, expected, log, file };
  });

  const env = { ...process.env, ...Object.fromEntries(options.variables) };
  let code = 0;
  for (const job of jobs) {
    const result = await execute(job.command, cwd, env, job.file, options.timeout);
    const { red, line } = summary(job.id, job.expected, result, job.log);
    io.out(line);
    if (red) code = 1;
  }
  return code;
};

export const briefRun = (words: readonly string[], local: Local, io: Io, git = gitReader(local)): Promise<number> =>
  run(words, local, io, git).catch((error: unknown) => couldNotRun(io, error));
