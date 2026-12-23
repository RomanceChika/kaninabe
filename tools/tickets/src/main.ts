import type { Handlers } from "../../shared/src/commands.ts";
import { matchCommand, splitArguments, usageLines } from "../../shared/src/commands.ts";
import { check } from "./check.ts";
import { commands } from "./commands.table.ts";
import { offline } from "./offline.ts";
import type { Files, Issues, Ports, Scan } from "./ports.ts";
import type { Mode, SyncArgs } from "./sync.ts";
import { sync } from "./sync.ts";

/** What `main` is given. The service that holds the issues and the scan are optional: without them the command line plans only, and never sends. */
export interface Env {
  readonly files: Files;
  readonly issues?: Issues;
  readonly scan?: Scan;
  out(line: string): void;
  err(line: string): void;
}

type Options = ReadonlyMap<string, readonly string[]>;
type Parsed<T> = { readonly ok: true; readonly args: T } | { readonly ok: false; readonly message: string };

const STAGE = /^(?:0|[1-9][0-9]*)$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const COMMIT = /^[0-9a-f]{40}$/;

const refuse = (message: string): { readonly ok: false; readonly message: string } => ({ ok: false, message });

type Single = { readonly kind: "missing" } | { readonly kind: "twice" } | { readonly kind: "one"; readonly value: string };

const single = (options: Options, name: string): Single => {
  const [first, ...more] = options.get(name) ?? [];
  if (first === undefined) return { kind: "missing" };
  return more.length > 0 ? { kind: "twice" } : { kind: "one", value: first };
};

type Strings<Names extends readonly string[]> = { readonly [Index in keyof Names]: string };

/** The values of the options, in the order of the names, each given once; otherwise the names that are missing (all of them), or given more than once. */
const read = <Names extends readonly string[]>(options: Options, names: Names): Parsed<Strings<Names>> => {
  const found = names.map((name) => ({ name, single: single(options, name) }));
  const missing = found.filter((f) => f.single.kind === "missing").map((f) => f.name);
  if (missing.length > 0) return refuse(`missing argument: ${missing.join(", ")}`);
  const twice = found.filter((f) => f.single.kind === "twice").map((f) => f.name);
  if (twice.length > 0) return refuse(`given more than once: ${twice.join(", ")}`);
  // Every one is `one` here: the two lists above are empty.
  return { ok: true, args: found.map((f) => (f.single as { value: string }).value) as unknown as Strings<Names> };
};

const stageOf = (value: string): Parsed<number> => {
  const stage = Number(value);
  return STAGE.test(value) && Number.isSafeInteger(stage) ? { ok: true, args: stage } : refuse("--stage must be a whole number such as 0 or 3");
};

const sourceOf = (repo: string, base: string): Parsed<SyncArgs["source"]> => {
  if (!REPO.test(repo)) return refuse("--repo must be owner/name");
  return COMMIT.test(base) ? { ok: true, args: { repo, base } } : refuse("--base must be a full commit id (40 hexadecimal digits)");
};

const syncArgs = (options: Options): Parsed<SyncArgs> => {
  const values = read(options, ["--stage", "--repo", "--base"] as const);
  if (!values.ok) return values;
  const [stageText, repo, base] = values.args;
  const stage = stageOf(stageText);
  const source = sourceOf(repo, base);
  if (!stage.ok) return stage;
  if (!source.ok) return source;
  const mode: Mode = options.has("--send") ? "send" : "dry-run";
  return { ok: true, args: { stage: stage.args, source: source.args, mode } };
};

const checkArgs = (options: Options): Parsed<{ readonly stage: number }> => {
  const values = read(options, ["--stage"] as const);
  if (!values.ok) return values;
  const stage = stageOf(values.args[0]);
  return stage.ok ? { ok: true, args: { stage: stage.args } } : stage;
};

const stop = (env: Env, command: string, message: string): number => {
  env.err(`tickets ${command}: ${message}`);
  for (const line of usageLines("tickets", commands)) env.err(line);
  return 2;
};

const notImplemented = (env: Env, command: string, what: string): number => {
  env.err(`tickets ${command}: not implemented: ${what}`);
  return 2;
};

const unscanned: Scan = () => Promise.resolve("pass");

/** The options of the words after the command name: `matchCommand` has already split them once, so the split is there. */
const optionsOf = (command: 0 | 1, words: readonly string[]): Options => (splitArguments(commands[command], words) as { options: Options }).options;

/** The first statement of a dry run: what is not read, or that nothing is sent; nothing when the scan and the issues are given and the mode sends. */
const firstStatement = (mode: Mode, issues: Issues | undefined, scan: Scan | undefined): string | undefined => {
  if (issues === undefined && scan === undefined) return "dry-run: the issues already there and the scan of words are not read (no way to read them is given); every row is planned as a creation";
  if (issues === undefined) return "dry-run: the issues already there are not read (no way to read them is given); every row is planned as a creation";
  if (scan === undefined) return "dry-run: the scan of words is not read (no way to read it is given)";
  return mode === "dry-run" ? "dry-run: nothing is sent" : undefined;
};

const runSync = (env: Env, args: SyncArgs): Promise<number> | number => {
  const { issues, scan } = env;
  if (args.mode === "send" && (issues === undefined || scan === undefined)) return notImplemented(env, "sync", "the real way to send and the real scan do not exist yet; only the plan can be made");
  const first = firstStatement(args.mode, issues, scan);
  if (first !== undefined) env.out(first);
  const ports: Ports = { files: env.files, issues: issues ?? offline, scan: scan ?? unscanned, out: env.out, err: env.err };
  return sync(ports, args);
};

const handlers = (env: Env): Handlers<typeof commands, Promise<number> | number> => ({
  sync: (words) => {
    const parsed = syncArgs(optionsOf(0, words));
    return parsed.ok ? runSync(env, parsed.args) : stop(env, "sync", parsed.message);
  },
  check: (words) => {
    const parsed = checkArgs(optionsOf(1, words));
    if (!parsed.ok) return stop(env, "check", parsed.message);
    if (env.issues === undefined) return notImplemented(env, "check", "the real way to read the issues does not exist yet, so nothing is judged");
    return check({ files: env.files, issues: env.issues, out: env.out, err: env.err }, parsed.args);
  },
});

/** The options a command cannot run without, in the order they are named in the table. */
const REQUIRED: ReadonlyMap<string, readonly string[]> = new Map([
  ["sync", ["--stage", "--repo", "--base"]],
  ["check", ["--stage"]],
]);

/** Nothing matched: the usage; and, for a known command, a line that names each required option that is not in the words, or is the last word (so has no value). */
const unmatched = (env: Env, argv: readonly string[]): number => {
  const [command, ...words] = argv;
  const missing = (REQUIRED.get(command ?? "") ?? []).filter((name) => !words.includes(name) || words.at(-1) === name);
  if (missing.length > 0) return stop(env, command as string, `missing argument: ${missing.join(", ")}`);
  for (const line of usageLines("tickets", commands)) env.err(line);
  return 2;
};

/** Runs a command and returns the exit code: 0 green, 1 a finding, 2 it could not run (or a mistake in the arguments). */
export const main = async (argv: readonly string[], env: Env): Promise<number> => {
  const matched = matchCommand(commands, argv);
  if (matched === undefined) return unmatched(env, argv);
  return handlers(env)[matched.row.name](matched.rest);
};
