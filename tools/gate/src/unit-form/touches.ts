import { BOOK } from "../book-rule.ts";
import { globMatches } from "../glob.ts";

/** An entry of `scope.touches`, or a path of a plan: the path without its section, and the number of the section. */
export const partsOf = (entry: string): { readonly path: string; readonly section?: string } => {
  const [path, section] = entry.split("#");
  return { path: String(path), ...(section === undefined ? {} : { section }) };
};

const globOf = (path: string): string => (path.endsWith("/") ? `${path}**` : path);

/** Whether an entry of the scope admits the path. */
export const admits = (entry: string, path: string): boolean => globMatches(globOf(partsOf(entry).path), path);

const sectionInside = (inner: string | undefined, outer: string | undefined): boolean => outer === undefined || inner === outer || inner?.startsWith(`${outer}.`) === true;

/** Whether what a plan names (a file, a folder or a section) lies inside one entry of the scope. */
export const inside = (named: string, touches: readonly string[]): boolean => {
  const own = partsOf(named);
  const probe = own.path.replace(/\/$/, "/x").replace(/\*+/g, "x");
  return touches.some((entry) => admits(entry, probe) && sectionInside(own.section, partsOf(entry).section));
};

/** The first numbers of the sections of the book that the scope names, or `all` when an entry admits the whole book. */
export const bookSectionsOf = (touches: readonly string[]): ReadonlySet<number> | "all" => {
  const rows = touches.filter((entry) => admits(entry, BOOK)).map(partsOf);
  return rows.some((row) => row.section === undefined) ? "all" : new Set(rows.map((row) => Number.parseInt(String(row.section), 10)));
};
