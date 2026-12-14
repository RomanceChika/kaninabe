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

const run = async (words: readonly string[], local: Local, io: Io): Promise<number> => {
  const options = argumentsOf(words);
  if (!options) return usage(io);
  const bytes = readFileSync(path.resolve(local.sys.root, options.file));
  io.out(`brief-run sha256 ${createHash("sha256").update(bytes).digest("hex")}`);
  const entries = select(bytes.toString(), options);
  const root = local.gitPlain(["rev-parse", "--show-toplevel"]);
  if (root.kind !== "done" || root.status !== 0) throw new Error("cannot determine work tree root");
  const cwd = root.stdout.toString().replace(/\n$/, "");
  const dir = path.join(".build/logs/brief-run", path.basename(options.file, ".md"));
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

export const briefRun = (words: readonly string[], local: Local, io: Io): Promise<number> =>
  run(words, local, io).catch((error: unknown) => couldNotRun(io, error));
