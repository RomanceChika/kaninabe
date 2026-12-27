import { generatedBlock, readBook } from "../../shared/src/book-reader.ts";
import { classify, moduleNameOf, pathTableOf } from "../../shared/src/path-class.ts";
import type { PathTable } from "../../shared/src/path-class.ts";
import { printModuleTable } from "../../shared/src/print-table.ts";
import { architectureSchema } from "../../shared/src/schemas.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { designHashFindings } from "./design-hash.ts";
import { importFindings } from "./edges.ts";
import type { Context } from "./edges.ts";
import { finding } from "./finding.ts";
import type { Finding, Snapshot } from "./finding.ts";
import { gitBoundaryFindings } from "./git-boundary.ts";
import { packagesOf } from "./names.ts";
import { riderPathFindings } from "./rider-paths.ts";
import { scriptDirect } from "./script-direct.ts";
import { sync } from "./sync.ts";
import { tables } from "./tables.ts";
import { toolFindings } from "./tool-checks.ts";

export type { Finding, Snapshot } from "./finding.ts";

const TREE = "arch/v3/module-tree.json";
const GATE = "arch/v3/gate-data.json";
const RIDERS = "arch/v3/rider-paths.json";
const UNITS = "arch/v3/work-units.json";
const BOOK = "arch/v3/interfaces.md";
const TREES = ["compiler/", "packages/", "conformance/"];
const SOURCE = /\.(?:ts|mts|cts|tsx|js|mjs|cjs|jsx)$/;

const read = (files: Snapshot, path: string): string => {
  const text = files[path];
  if (text === undefined) throw new Error(`the snapshot has no ${path}`);
  return text;
};

const architectureOf = (files: Snapshot): Architecture =>
  architectureSchema.parse({ tree: JSON.parse(read(files, TREE)), gate: JSON.parse(read(files, GATE)) });

const owned = (files: Snapshot, table: PathTable, name: string): string[] =>
  Object.keys(files).filter((p) => moduleNameOf(p, table) === name);

const unitStructure = (files: Snapshot, dir: string, unit: string): Finding[] => {
  const folder = `${dir}/src/${unit}`;
  const inside = Object.keys(files).filter((p) => p.startsWith(`${folder}/`));
  if (inside.length === 0) return [finding("unit-folder-missing", folder, `the unit ${unit} has no folder`)];
  return inside.includes(`${folder}/index.ts`) ? [] : [finding("unit-index-missing", folder, `the unit ${unit} has no index.ts`)];
};

const moduleStructure = (files: Snapshot, ctx: Context): Finding[] =>
  ctx.architecture.tree.modules.flatMap((m) => {
    if (owned(files, ctx.table, m.name).length === 0) return [finding("dir-missing", m.dir, `no tracked file under ${m.dir}`)];
    const spec = files[`${m.dir}/SPEC.md`] === undefined ? [finding("spec-missing", `${m.dir}/SPEC.md`, `${m.name} has no SPEC.md`)] : [];
    return [...spec, ...m.units.flatMap((u) => unitStructure(files, m.dir, u))];
  });

const outsideTable = (files: Snapshot, table: PathTable): Finding[] =>
  Object.keys(files)
    .filter((p) => TREES.some((t) => p.startsWith(t)) && moduleNameOf(p, table) === undefined && classify(p, table).class !== "generated")
    .map((p) => finding("dir-outside-table", p, "a tracked file under compiler/, packages/ or conformance/ that is in no module directory"));

const scanned = (path: string, ctx: Context): boolean => {
  if (!SOURCE.test(path)) return false;
  const cls = classify(path, ctx.table);
  return cls.module !== undefined || path.startsWith("tools/");
};

const importsOf = (files: Snapshot, ctx: Context): Finding[] =>
  Object.entries(files)
    .filter(([path]) => scanned(path, ctx))
    .flatMap(([path, source]) => importFindings(path, source, ctx));

const generatedDrift = (files: Snapshot, architecture: Architecture): Finding[] =>
  Object.entries(sync(architecture))
    .filter(([path, text]) => files[path] !== text)
    .map(([path]) => finding("generated-drift", path, `${path} differs from what arch sync writes`));

const bookDrift = (files: Snapshot, architecture: Architecture): Finding[] => {
  const block = generatedBlock(readBook(read(files, BOOK)), "module-table");
  const printed = printModuleTable(architecture.tree);
  const same = block !== undefined && block.length === printed.length && block.every((line, i) => line === printed[i]);
  return same ? [] : [finding("book-table-drift", BOOK, "the module-table block differs from the table printed from the tree")];
};

/**
 * `arch check` over a snapshot of the tracked files that are not frozen, and over all the tracked paths (the frozen ones too: the tools
 * outside `tools/` are mostly in frozen trees). Findings are sorted by path, then by check.
 */
export const check = (files: Snapshot, paths: readonly string[]): Finding[] => {
  const architecture = architectureOf(files);
  const ctx: Context = { architecture, table: pathTableOf(architecture), files: new Set(Object.keys(files)), packages: packagesOf(files["package.json"] ?? "{}") };
  const found = [
    ...moduleStructure(files, ctx),
    ...outsideTable(files, ctx.table),
    ...importsOf(files, ctx),
    ...gitBoundaryFindings(files, paths, SOURCE),
    ...generatedDrift(files, architecture),
    ...bookDrift(files, architecture),
    ...scriptDirect(files),
    ...toolFindings(files, paths, tables),
    ...designHashFindings(files, paths),
    ...riderPathFindings(JSON.parse(read(files, RIDERS)), JSON.parse(read(files, UNITS)), architecture),
  ];
  return found.sort((a, b) => a.path.localeCompare(b.path) || a.check.localeCompare(b.check));
};
