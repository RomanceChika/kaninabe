import path from "node:path/posix";
import { classify, moduleNameOf, unitOf } from "../../shared/src/path-class.ts";
import type { PathClass, PathTable } from "../../shared/src/path-class.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { readImports } from "./imports.ts";
import type { ImportRef } from "./imports.ts";

export interface Context {
  readonly architecture: Architecture;
  readonly table: PathTable;
}

/** Where an import points: a module, and the unit of that module when the specifier or path names one. */
interface Target {
  readonly module: string;
  readonly unit?: string;
  /** Set only for a specifier `@kaninabe/<module>/<name>` where `<name>` is no unit of the module. */
  readonly unknownUnit?: true;
}

const PREFIX = "@kaninabe/";

const named = (specifier: string, ctx: Context): Target | undefined => {
  const rest = specifier.slice(PREFIX.length);
  const slash = rest.indexOf("/");
  const module = slash < 0 ? rest : rest.slice(0, slash);
  const unit = slash < 0 ? undefined : rest.slice(slash + 1);
  const row = ctx.architecture.tree.modules.find((m) => m.name === module);
  if (row === undefined) return undefined;
  if (unit === undefined) return { module };
  return row.units.includes(unit) ? { module, unit } : { module, unknownUnit: true };
};

const relative = (file: string, specifier: string, ctx: Context): Target | undefined => {
  const resolved = path.join(path.dirname(file), specifier);
  const module = moduleNameOf(resolved, ctx.table);
  if (module === undefined) return undefined;
  const unit = unitOf(resolved, ctx.table);
  return unit === undefined ? { module } : { module, unit };
};

const keyOf = (module: string, unit: string): string => `${module}/${unit}`;

const reachesModule = (file: string, specifier: string, ctx: Context): boolean =>
  specifier.startsWith(PREFIX) || (specifier.startsWith(".") && relative(file, specifier, ctx) !== undefined);

const fromTools = (file: string, ref: ImportRef, ctx: Context): Finding[] =>
  reachesModule(file, ref.specifier, ctx) ? [finding("tools-import-module", file, `tools/ imports no module of the tree: ${ref.specifier}`)] : [];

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

const fromModule = (file: string, ref: ImportRef, from: Target, ctx: Context): Finding[] => {
  if (ref.specifier.startsWith(PREFIX)) {
    const to = named(ref.specifier, ctx);
    if (to === undefined) return [finding("import-not-in-table", file, `${ref.specifier} is not a module of the table`)];
    if (to.unknownUnit) return [finding("unit-name-not-in-table", file, `${ref.specifier} names no unit of ${to.module}`)];
    return checkEdge(file, from, to, ctx);
  }
  if (!ref.specifier.startsWith(".")) return [];
  const to = relative(file, ref.specifier, ctx);
  if (to?.module === from.module) return checkEdge(file, from, to, ctx);
  return [finding("relative-escape", file, `${ref.specifier} leaves the directory of ${from.module}; name the module instead`)];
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
  return [...required, ...others.flatMap((r) => fromModule(file, r, from, ctx))];
};
