import { matchCommand, usageLines } from "../../shared/src/commands.ts";
import type { Handlers } from "../../shared/src/commands.ts";
import { classify, pathTableOf } from "../../shared/src/path-class.ts";
import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { check } from "./check.ts";
import type { Snapshot } from "./check.ts";
import { checkRows } from "../../checks.table.ts";
import { commands } from "./commands.table.ts";
import { readme } from "./readme.ts";
import { judgeStoppers, ruleIdsSchema, stoppersOpenSchema, stoppersSchema, unitIdsSchema } from "./stoppers.ts";
import { sync } from "./sync.ts";
import { tables } from "./tables.ts";
import { judgeWorkUnits, workUnitsSchema } from "./work-units.ts";
import { judgeWorkflows } from "./workflows.ts";

/** Everything `arch` does to the outside world; the tests pass a fake. */
export interface Io {
  /** The tracked files, as `git ls-files` lists them. */
  tracked(): string[];
  /** The text of a file, or undefined when it is not there (a tracked file that was deleted). */
  read(path: string): string | undefined;
  write(path: string, text: string): void;
  out(line: string): void;
}

const TREES = ["compiler/", "packages/", "conformance/"];

const need = (io: Io, path: string): unknown => {
  const text = io.read(path);
  if (text === undefined) throw new Error(`${path} is not there`);
  return JSON.parse(text);
};

const architectureOf = (io: Io): Architecture =>
  architectureSchema.parse({ tree: need(io, "arch/v3/module-tree.json"), gate: need(io, "arch/v3/gate-data.json") });

const snapshotOf = (io: Io, architecture: Architecture, paths: readonly string[]): Snapshot => {
  const table = pathTableOf(architecture);
  const files: Record<string, string> = {};
  for (const path of paths) {
    const wanted = TREES.some((t) => path.startsWith(t)) || classify(path, table).class !== "frozen";
    const text = wanted ? io.read(path) : undefined;
    if (text !== undefined) files[path] = text;
  }
  return files;
};

const runCheck = (io: Io): number => {
  const paths = io.tracked();
  const findings = check(snapshotOf(io, architectureOf(io), paths), paths);
  for (const f of findings) io.out(`${f.check} ${f.path}: ${f.message}`);
  io.out(findings.length === 0 ? "arch check: green" : `arch check: ${findings.length} finding(s)`);
  return findings.length === 0 ? 0 : 1;
};

const runSync = (io: Io): number => {
  const files = { ...sync(architectureOf(io)), "tools/README.md": readme(tables) };
  for (const [path, text] of Object.entries(files)) io.write(path, text);
  io.out(`arch sync: wrote ${Object.keys(files).length} file(s)`);
  return 0;
};

const RECORD_PATH = /^records\/([A-Za-z0-9][A-Za-z0-9-]*)\.json$/;

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The text read as a JSON object (not an array, not null), or undefined. */
const objectOf = (text: string): Record<string, unknown> | undefined => {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  return isObject(body) ? body : undefined;
};

/** True when `path` is the record of a `frozen-security-fix` PR: a record file of the right name and shape, read from the work tree. Anything else is false. */
const opensException = (io: Io, path: string): boolean => {
  const name = RECORD_PATH.exec(path)?.[1];
  const text = name === undefined ? undefined : io.read(path);
  const record = text === undefined ? undefined : objectOf(text);
  return record !== undefined && record.record === 1 && record.id === name && Array.isArray(record.rounds) && record.kind === "frozen-security-fix";
};

/**
 * The records and the paths of `arch frozen` (ST-111): from the start, one or more pairs `--record <value>` and then a lone `--` give the records (a value is
 * read greedily, so `--record -- --` has the value `--`) and every word after the `--` is a path. Any other list has no record, and every word of it is a path.
 */
const frozenArguments = (words: readonly string[]): { records: string[]; paths: string[] } => {
  const records: string[] = [];
  let at = 0;
  while (words[at] === "--record") {
    const value = words[at + 1];
    if (value === undefined) break;
    records.push(value);
    at += 2;
  }
  return records.length > 0 && words[at] === "--" ? { records, paths: words.slice(at + 1) } : { records: [], paths: [...words] };
};

/**
 * `arch frozen [--record <path>... --] [<path>...]`: red when any of the changed paths is of a frozen tree (the CI step passes the merge-base diff).
 * The frozen paths pass only when exactly one record is given and it is of kind `frozen-security-fix` (ARCH-0003); every other call is red as it always was.
 */
const runFrozen = (io: Io, words: readonly string[]): number => {
  const table = pathTableOf(architectureOf(io));
  const { records, paths } = frozenArguments(words);
  const frozen = paths.filter((p) => classify(p, table).class === "frozen");
  const [only, ...others] = records;
  if (frozen.length > 0 && only !== undefined && others.length === 0 && opensException(io, only)) {
    io.out("arch frozen: 0 frozen path(s)");
    return 0;
  }
  for (const p of frozen) io.out(`frozen ${p}`);
  io.out(`arch frozen: ${frozen.length} frozen path(s)`);
  return frozen.length === 0 ? 0 : 1;
};

/** `arch work-units`: judges `arch/v3/work-units.json` against the tree and the riders of the gate data. A line per finding: `<id> <unit>: <message>`. */
const runWorkUnits = (io: Io): number => {
  const findings = judgeWorkUnits(workUnitsSchema.parse(need(io, "arch/v3/work-units.json")), architectureOf(io));
  for (const f of findings) io.out(`${f.id} ${f.unit}: ${f.message}`);
  io.out(findings.length === 0 ? "arch work-units: green" : `arch work-units: ${findings.length} finding(s)`);
  return findings.length === 0 ? 0 : 1;
};

/** `arch stoppers`: judges `arch/v3/stoppers.json` against the list of ids, the table of units and the checks of the tools. A line per break; green says how many rows are unsure. */
const runStoppers = (io: Io): number => {
  const result = judgeStoppers({
    stoppers: stoppersSchema.parse(need(io, "arch/v3/stoppers.json")),
    open: stoppersOpenSchema.parse(need(io, "arch/v3/stoppers-open.json")),
    ids: ruleIdsSchema.parse(need(io, "arch/v3/rule-ids.json")).ids,
    units: unitIdsSchema.parse(need(io, "arch/v3/work-units.json")).units.map((unit) => unit.id),
    tools: checkRows.map((row) => row.id),
  });
  for (const finding of result.findings) io.out(`stoppers ${finding}`);
  io.out(result.findings.length === 0 ? `arch stoppers: unsure ${result.unsure} of ${result.inForce} in force` : `arch stoppers: ${result.findings.length} finding(s)`);
  return result.findings.length === 0 ? 0 : 1;
};

const escaped = (path: string): string => path.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** `arch check-workflows`: a line per tracked workflow file that has the key `continue-on-error` in a job or a step, or that is not read to the end. Exit 2 when no workflow file is tracked. */
const runCheckWorkflows = (io: Io): number => {
  const { files, findings } = judgeWorkflows(io.tracked(), (path) => io.read(path));
  for (const f of findings) io.out(`${f.rule} ${escaped(f.path)}: ${f.message}`);
  io.out(`arch check-workflows: ${findings.length} finding(s) in ${files} file(s)`);
  return files === 0 ? 2 : Number(findings.length > 0);
};

/** One handler per row of `commands`: the table and this object cannot differ. */
const handlersOf = (io: Io): Handlers<typeof commands> => ({
  check: () => runCheck(io),
  sync: () => runSync(io),
  frozen: (paths) => runFrozen(io, paths),
  "work-units": () => runWorkUnits(io),
  "check-workflows": () => runCheckWorkflows(io),
  stoppers: () => runStoppers(io),
});

/** The exit code of `arch <command>`: 0 green, 1 findings, 2 could not run. */
export const main = (args: readonly string[], io: Io): number => {
  const matched = args[0] === "frozen" ? { name: "frozen" as const, rest: args.slice(1) } : matchCommand(commands, args);
  if (matched === undefined) {
    for (const line of usageLines("arch", commands)) io.out(line);
    return 2;
  }
  const name = "name" in matched ? matched.name : matched.row.name;
  try {
    return handlersOf(io)[name](matched.rest);
  } catch (error) {
    io.out(`arch: could not run (${error instanceof Error ? error.message : "unknown error"})`);
    return 2;
  }
};
