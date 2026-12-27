import path from "node:path/posix";
import { classify, moduleNameOf, unitOf } from "../../shared/src/path-class.ts";
import type { PathClass, PathTable } from "../../shared/src/path-class.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { readImports } from "./imports.ts";
import type { ImportRef } from "./imports.ts";
import { hasDotPart, isOutsideName, isPlainName, isPlainPath, isRelative } from "./names.ts";

export interface Context {
  readonly architecture: Architecture;
  readonly table: PathTable;
  /** The paths of the snapshot: an imported entry must have its file among them. */
  readonly files: ReadonlySet<string>;
  /** The names of the packages that the root `package.json` lists with a version. */
  readonly packages: ReadonlySet<string>;
}

/** Where an import points: a module, and the unit of that module when the specifier or path names one. */
interface Target {
  readonly module: string;
  readonly unit?: string;
  /** Set only for a specifier that names an entry of the module: the file that the entry must have. */
  readonly entryFile?: string;
  /** Set only for a specifier `@kaninabe/<module>/<name>` where `<name>` is no unit and no entry of the module. */
  readonly unknownUnit?: true;
  /** Set only for the specifier `@kaninabe/<module>` of a module that has no root entry. */
  readonly noRoot?: true;
}

const PREFIX = "@kaninabe/";

const named = (specifier: string, ctx: Context): Target | undefined => {
  const rest = specifier.slice(PREFIX.length);
  const slash = rest.indexOf("/");
  const module = slash < 0 ? rest : rest.slice(0, slash);
  const unit = slash < 0 ? undefined : rest.slice(slash + 1);
  const row = ctx.architecture.tree.modules.find((m) => m.name === module);
  if (row === undefined) return undefined;
  if (unit === undefined) return row.root === false ? { module, noRoot: true } : { module };
  if (row.units.includes(unit)) return { module, unit };
  return row.entries?.includes(unit) === true ? { module, entryFile: `${row.dir}/src/${unit}/index.ts` } : { module, unknownUnit: true };
};

const relative = (file: string, specifier: string, ctx: Context): Target | undefined => {
  const resolved = path.join(path.dirname(file), specifier);
  const module = moduleNameOf(resolved, ctx.table);
  if (module === undefined) return undefined;
  const unit = unitOf(resolved, ctx.table);
  return unit === undefined ? { module } : { module, unit };
};

const keyOf = (module: string, unit: string): string => `${module}/${unit}`;

/** Whether a path from the root is a place that tools/ does not read by an import: a module, what the build writes of one, or a place outside the repository. */
const isBarred = (place: string, ctx: Context): boolean => `${place}/`.startsWith("../") || moduleNameOf(place.replace(/^\.build\//, ""), ctx.table) !== undefined;

/** Whether a file of tools/ may import the name: a plain relative path, or a plain name without a part `.` or `..`, that leads to no such place. */
const isForTools = (file: string, name: string, ctx: Context): boolean => {
  if (name.startsWith(PREFIX)) return false;
  if (isRelative(name)) return isPlainPath(name) && !isBarred(path.join(path.dirname(file), name), ctx);
  return isPlainName(name) && !hasDotPart(name) && !isBarred(name, ctx);
};

/** A computed name says nothing to look up. */
const fromTools = (file: string, ref: ImportRef, ctx: Context): Finding[] =>
  ref.specifier === "" || isForTools(file, ref.specifier, ctx) ? [] : [finding("tools-import-module", file, `tools/ imports no module of the tree, and names what it imports in plain characters: ${ref.specifier}`)];

const checkModuleEdge = (file: string, from: Target, to: Target, ctx: Context): Finding[] => {
  if (from.module === to.module) return [];
  const row = ctx.architecture.tree.modules.find((m) => m.name === from.module);
  if (row?.imports.includes(to.module) === true) return [];
  return [finding("import-not-in-table", file, `${from.module} does not import ${to.module}`)];
};

const checkUnitEdge = (file: string, from: Target, to: Target, ctx: Context): Finding[] => {
  if (from.module !== to.module || from.unit === undefined || to.unit === undefined || from.unit === to.unit) return [];
  const allowed = ctx.architecture.tree.unitImports[from.module]?.[from.unit] ?? [];
  if (allowed.includes(to.unit)) return [];
  return [finding("unit-import-not-in-table", file, `${keyOf(from.module, from.unit)} does not import ${keyOf(to.module, to.unit)}`)];
};

const checkBan = (file: string, from: Target, to: Target, ctx: Context): Finding[] => {
  if (from.unit === undefined || from.module === to.module) return [];
  const banned = ctx.architecture.tree.unitBans[keyOf(from.module, from.unit)] ?? [];
  return banned.includes(to.module) ? [finding("unit-ban", file, `${keyOf(from.module, from.unit)} may not import ${to.module}`)] : [];
};

const checkLibrary = (file: string, from: Target, to: Target, ctx: Context): Finding[] => {
  if (from.unit === undefined || from.module === to.module) return [];
  const key = keyOf(from.module, from.unit);
  const allowed = ctx.architecture.tree.libraryUnitImports[key];
  if (allowed === undefined) return [];
  return allowed.includes(to.module) ? [] : [finding("library-unit-import", file, `the library unit ${key} imports only ${allowed.join(", ")}`)];
};

const checkEdge = (file: string, from: Target, to: Target, ctx: Context): Finding[] => [
  ...checkModuleEdge(file, from, to, ctx),
  ...checkUnitEdge(file, from, to, ctx),
  ...checkBan(file, from, to, ctx),
  ...checkLibrary(file, from, to, ctx),
];

const checkEntryFile = (file: string, specifier: string, to: Target, ctx: Context): Finding[] => {
  if (to.entryFile === undefined || ctx.files.has(to.entryFile)) return [];
  return [finding("entry-file-missing", file, `${specifier} is an entry, but ${to.entryFile} does not exist`)];
};

const checkRelative = (file: string, name: string, from: Target, ctx: Context): Finding[] => {
  const to = relative(file, name, ctx);
  if (to?.module === from.module) return checkEdge(file, from, to, ctx);
  return [finding("relative-escape", file, `${name} leaves the directory of ${from.module}; name the module instead`)];
};

const checkOutsideName = (file: string, name: string, ctx: Context): Finding[] =>
  isOutsideName(name, ctx.packages) ? [] : [finding("import-name-unknown", file, `${JSON.stringify(name)} is no relative path in plain characters, no part of Node written node:<name>, no module and no package that the root package.json lists with a version`)];

const fromModule = (file: string, ref: ImportRef, from: Target, ctx: Context): Finding[] => {
  if (ref.specifier.startsWith(PREFIX)) {
    const to = named(ref.specifier, ctx);
    if (to === undefined) return [finding("import-not-in-table", file, `${ref.specifier} is not a module of the table`)];
    if (to.noRoot) return [finding("module-root-not-in-table", file, `${ref.specifier}: ${to.module} has no root entry`)];
    if (to.unknownUnit) return [finding("unit-name-not-in-table", file, `${ref.specifier} names no unit or entry of ${to.module}`)];
    return [...checkEdge(file, from, to, ctx), ...checkEntryFile(file, ref.specifier, to, ctx)];
  }
  return isPlainPath(ref.specifier) ? checkRelative(file, ref.specifier, from, ctx) : checkOutsideName(file, ref.specifier, ctx);
};

/** The names that the check reads. Node decodes or drops other characters (`%5F`, a tab), so that the text would not say what is loaded. */
const isPlain = (name: string): boolean => (isRelative(name) ? isPlainPath(name) : isPlainName(name));

/** A file of a module that is no test names what it imports in a form that the check reads, and imports no file under `__tests__/`. */
const fromSource = (file: string, ref: ImportRef): Finding[] => {
  if (!isPlain(ref.specifier)) return [finding("import-name-form", file, `${ref.specifier === "" ? "import(...) of a computed name" : JSON.stringify(ref.specifier)}: name a relative path, a package or node:<name>, as a string literal in plain characters`)];
  return ref.specifier.split("/").includes("__tests__") ? [finding("test-file-import", file, `${ref.specifier} is a file of the tests; only a test imports it`)] : [];
};

const targetOfOwner = (owner: PathClass): Target | undefined => {
  if (owner.module === undefined) return undefined;
  return owner.unit === undefined ? { module: owner.module } : { module: owner.module, unit: owner.unit };
};

/** Findings of the imports of one source file of a module or of tools/. */
export const importFindings = (file: string, source: string, ctx: Context): Finding[] => {
  const owner = classify(file, ctx.table);
  const from = targetOfOwner(owner);
  const refs = readImports(source, file);
  const required = refs.filter((r) => r.kind === "require").map((r) => finding("require-used", file, `${r.specifier === "" ? "require(...)" : `require("${r.specifier}")`}: use import`));
  const others = refs.filter((r) => r.kind !== "require");
  if (from === undefined) return [...required, ...others.flatMap((r) => fromTools(file, r, ctx))];
  const isTest = owner.class === "test";
  const forms = isTest ? [] : others.flatMap((r) => fromSource(file, r));
  /** A computed name says nothing to look up, and a name in a refused form is already named. */
  const readable = (r: ImportRef): boolean => r.specifier !== "" && (isTest || r.specifier.startsWith(PREFIX) || isPlain(r.specifier));
  return [...required, ...forms, ...others.filter(readable).flatMap((r) => fromModule(file, r, from, ctx))];
};
