import ts from "typescript";
import { z } from "zod";
import { isWrap } from "../../shared/src/commands.ts";
import type { CommandRow } from "../../shared/src/commands.ts";
import { finding } from "./finding.ts";
import type { Finding, Snapshot } from "./finding.ts";
import { readme } from "./readme.ts";
import type { Tables } from "./tables.ts";

const README = "tools/README.md";
const TABLE = "commands.table.ts";
const PROGRAM = /^tools\/([^/]+)\/src\/cli\.ts$/;
const SCRIPT = /^scripts\/.*\.(?:sh|mjs)$/;

const scriptsRecord = z.record(z.string(), z.string());
/** `scripts` is checked to be a record of strings but passed on as the file's own object (a schema read of a record would drop a key such as `__proto__`). */
const packageSchema = z.object({ scripts: z.custom<object>((value) => scriptsRecord.safeParse(value).success).optional() });

/** The names of the programs of `tools/`: the directories that hold `src/cli.ts`, in the order of the paths. */
export const programsOf = (paths: readonly string[]): string[] => paths.flatMap((p) => PROGRAM.exec(p)?.[1] ?? []);

const tableOf = (program: string): string => `tools/${program}/src/${TABLE}`;

/** The texts of the sources directly in `tools/<program>/src/`: the `.ts` files, without the table itself and without declaration files (`.d.ts`). */
const sourcesOf = (files: Snapshot, program: string): string[] =>
  Object.entries(files)
    .filter(([p]) => p.startsWith(`tools/${program}/src/`) && !p.slice(`tools/${program}/src/`.length).includes("/") && p.endsWith(".ts") && !p.endsWith(".d.ts") && p !== tableOf(program))
    .map(([, text]) => text);

/**
 * Whether a source takes the value `commands` from the table beside it: an import declaration of `./commands.table.ts` that names
 * `commands` (under any local name) and is no type import, as a whole or for that name. An import for its effects, an empty list of
 * names, a namespace, an `export ... from` and a dynamic import take no value by that name, and do not count.
 */
const takesCommands = (text: string): boolean =>
  ts.createSourceFile("source.ts", text, ts.ScriptTarget.ES2023, true).statements.some((statement) => {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier) || statement.moduleSpecifier.text !== `./${TABLE}`) return false;
    const clause = statement.importClause;
    if (clause === undefined || clause.isTypeOnly || clause.namedBindings === undefined || !ts.isNamedImports(clause.namedBindings)) return false;
    return clause.namedBindings.elements.some((element) => !element.isTypeOnly && (element.propertyName ?? element.name).text === "commands");
  });

const namesTwice = (names: readonly string[]): string[] => names.filter((name, i, all) => all.indexOf(name) !== i);

/**
 * The check `commands-impl`: what a type cannot say about a program and its table. A command without a handler, or a handler without a
 * command, is a type error already (`Handlers`). Here: the program is listed in `tables` (as a key of its own: a name such as
 * `constructor` is no key because an object inherits it), a source of the program imports the value `commands` from its table
 * (`takesCommands`), the table names no command twice, and `tables` lists no program that is gone.
 */
export const commandsImpl = (files: Snapshot, paths: readonly string[], tables: Tables): Finding[] => {
  const present = programsOf(paths);
  const unlisted = present.filter((p) => !Object.hasOwn(tables.programs, p)).map((p) => finding("commands-impl", `tools/${p}/src/cli.ts`, `the program ${p} is not in tools/arch/src/tables.ts, so the tool list cannot show it`));
  const gone = Object.keys(tables.programs).filter((p) => !present.includes(p)).map((p) => finding("commands-impl", tableOf(p), `tools/arch/src/tables.ts lists the program ${p}, which has no tools/${p}/src/cli.ts`));
  const unused = present.filter((p) => !sourcesOf(files, p).some(takesCommands)).map((p) => finding("commands-impl", `tools/${p}/src`, `no source of ${p} imports the value commands from ./${TABLE}: the program must take its commands from the table`));
  const twice = Object.entries(tables.programs).flatMap(([p, rows]) => namesTwice(rows.map((r) => r.name)).map((name) => finding("commands-impl", tableOf(p), `the command "${name}" is in the table twice`)));
  return [...unlisted, ...gone, ...unused, ...twice];
};

/** The check `tools-readme-drift`: `tools/README.md` is what `arch sync` writes from the tables now. */
export const readmeDrift = (files: Snapshot, tables: Tables): Finding[] =>
  files[README] === readme(tables) ? [] : [finding("tools-readme-drift", README, `${README} differs from what arch sync writes from the tables`)];

/** The keys of the root scripts, read from the file's own object: a schema read would drop a key such as `__proto__`. */
const keysOf = (files: Snapshot): string[] => {
  return Object.keys(packageSchema.parse(JSON.parse(files["package.json"] ?? "{}")).scripts ?? {});
};

const isOutsideTool = (path: string): boolean => SCRIPT.test(path) || path.startsWith(".githooks/") || path.startsWith("bin/");

/**
 * The check `outside-table`: the tools outside `tools/` (the files of `scripts/`, `.githooks/` and `bin/`, the root scripts) and the
 * rows of `outside` agree in both directions. The paths are all the tracked paths, frozen ones included. A name is a tracked path or a
 * key of the root scripts, and nothing in the name says which: so a key that is also a tracked path is refused (one row could not stand
 * for both), and a row whose name is neither has no tool. A `wraps` names a program of `tools/`.
 */
export const outsideTable = (files: Snapshot, paths: readonly string[], tables: Tables): Finding[] => {
  const rows = tables.outside;
  const named = new Set(rows.map((r) => r.name));
  const keys = keysOf(files);
  const noRow = paths.filter((p) => isOutsideTool(p) && !named.has(p)).map((p) => finding("outside-table", p, `${p} is a tool with no row in tools/outside.table.ts`));
  const noKeyRow = keys.filter((k) => !named.has(k)).map((k) => finding("outside-table", "package.json", `the script ${k} has no row in tools/outside.table.ts`));
  const both = keys.filter((k) => paths.includes(k)).map((k) => finding("outside-table", "package.json", `the script ${k} has the name of a tracked path: a row of tools/outside.table.ts could not say which of the two it defines`));
  const noTool = rows.filter((r) => !paths.includes(r.name) && !keys.includes(r.name)).map((r) => finding("outside-table", "tools/outside.table.ts", `the row ${r.name} names no tracked path and no script of package.json`));
  const programs = programsOf(paths);
  const noProgram = rows.filter(isWrap).filter((r) => !programs.includes(r.wraps)).map((r) => finding("outside-table", "tools/outside.table.ts", `the row ${r.name} wraps ${r.wraps}, which is no program of tools/`));
  const twice = namesTwice(rows.map((r) => r.name)).map((name) => finding("outside-table", "tools/outside.table.ts", `the row ${name} is in the table twice`));
  return [...noRow, ...noKeyRow, ...both, ...noTool, ...noProgram, ...twice];
};

/** The check `commands-table-missing`: a directory with `src/cli.ts` has `src/commands.table.ts`. */
export const tableMissing = (paths: readonly string[]): Finding[] =>
  programsOf(paths)
    .filter((p) => !paths.includes(tableOf(p)))
    .map((p) => finding("commands-table-missing", tableOf(p), `the program ${p} has no ${TABLE}`));

/** The four static checks of the tool interface standard, over a snapshot, all the tracked paths and the tables. */
export const toolFindings = (files: Snapshot, paths: readonly string[], tables: Tables): Finding[] => [
  ...commandsImpl(files, paths, tables),
  ...readmeDrift(files, tables),
  ...outsideTable(files, paths, tables),
  ...tableMissing(paths),
];
