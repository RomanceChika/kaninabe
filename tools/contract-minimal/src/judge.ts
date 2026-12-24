import type { Modules } from "./input.ts";
import type { Build, Change } from "./sys.ts";

/** The one rule id of `contract-minimal`. */
export const DEPENDENT_COMPILES = "dependent-compiles";

/** The changes of a `git diff --name-status -z` text: a status and a path, each ended by a NUL. */
export const parseChanges = (raw: string): Change[] => {
  const parts = raw.split("\0");
  const changes: Change[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) changes.push({ status: String(parts[i]), path: String(parts[i + 1]) });
  return changes;
};

const under = (dir: string, path: string): boolean => path.startsWith(`${dir}/`);

const isSource = (modules: Modules, path: string): boolean => path.endsWith(".ts") && modules.some((m) => under(m.dir, path));

/** What the change asks of the build: the changes inside the module (applied to the base) and the changed files of its dependents that still exist at the head. */
export interface Plan {
  readonly applied: readonly Change[];
  readonly dependents: readonly string[];
}

/** The rows of one module table that own a path: those whose directory contains it and is the longest such directory (a module can sit inside the directory of another; its files are its own). */
const ownersOf = (table: Modules, path: string): Modules => {
  const containing = table.filter((m) => under(m.dir, path));
  const longest = Math.max(...containing.map((m) => m.dir.length));
  return containing.filter((m) => m.dir.length === longest);
};

/**
 * `tables` are the module tables of the base and of the head, and the owners of a path are decided in each table by itself. A path is a path of a dependent when, in
 * either table, its owners are not the module and one of them imports it (the extension is not looked at); only the changed `.ts` files of the dependents that still exist
 * are measured, and one that the head adds cannot be (the base tree does not have it). A path that is not a dependent's is applied to the base when the module owns it in
 * the base table, or, where the base table has no owner for it, in the head table.
 */
export const planOf = (tables: readonly Modules[], name: string, changes: readonly Change[]): Plan => {
  if (!tables.some((table) => table.some((m) => m.name === name))) throw new Error(`${name} is not a module of architecture.json`);
  const [base = [], head = []] = tables;
  const owned = changes.map((change) => {
    const owners = tables.map((table) => ownersOf(table, change.path));
    const dependent = owners.some((own) => own.length > 0 && !own.some((m) => m.name === name) && own.some((m) => m.imports.includes(name)));
    const baseOwners = ownersOf(base, change.path);
    const ofModule = (baseOwners.length > 0 ? baseOwners : ownersOf(head, change.path)).some((m) => m.name === name);
    return { change, dependent, ofModule };
  });
  const measured = owned.filter((o) => o.dependent && o.change.path.endsWith(".ts"));
  const added = measured.find((o) => o.change.status === "A");
  if (added !== undefined) throw new Error(`${added.change.path} is a dependent file that the head adds, and the base tree does not have it, so nothing measures it`);
  return {
    applied: owned.filter((o) => !o.dependent && o.ofModule).map((o) => o.change),
    dependents: measured.filter((o) => o.change.status !== "D").map((o) => o.change.path),
  };
};

/** The files that `tsc --pretty false` names with a position in an error line (`path(line,column): error TSnnnn`). */
export const diagnosedFiles = (output: string): Set<string> =>
  new Set([...output.matchAll(/^(.+?)\(\d+,\d+\): error TS\d+/gm)].map((m) => String(m[1])));

const LOCATED = /^.+?\(\d+,\d+\): error TS\d+/;

/** Whether the build of the base tree with nothing applied is clean: it ended by itself with status 0 and printed no `error TS` line at all. */
export const cleanBase = (build: Build): boolean => build.status === 0 && !/error TS\d+/.test(build.output);

/** Why the build cannot be read as a set of files of modules: it did not end by itself, a line has no place, one is placed in a file that is no source file of a module, or it failed with no placed diagnostic. */
export const unreadable = (modules: Modules, build: Build, files: ReadonlySet<string>): string | undefined => {
  if (build.status === null) return "tsc did not end by itself";
  const unplaced = build.output.split("\n").find((line) => /error TS\d+/.test(line) && !LOCATED.test(line));
  if (unplaced !== undefined) return "tsc has a diagnostic with no place";
  const stray = [...files].find((file) => !isSource(modules, file));
  if (stray !== undefined) return `tsc has a diagnostic in ${stray}, which is no source file of a module`;
  return build.status !== 0 && files.size === 0 ? `tsc ended with status ${String(build.status)} and no diagnostic with a place` : undefined;
};
