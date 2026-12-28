import { globMatches } from "../glob.ts";
import { OLD, briefPath } from "./papers.ts";
import { partsOf } from "./touches.ts";

/** A new name is a name and not a sentence. */
const NEW_NAME_MOST = 30;

/** The entries of a brief and a plan that name paths, and the ids of the units beside this one. */
export interface Named {
  readonly touches: readonly string[];
  readonly notOurs: readonly string[];
  readonly designAt: readonly string[];
  readonly contentAt: readonly string[];
  readonly targets: readonly string[];
}

const foldersOf = (paths: readonly string[]): ReadonlySet<string> =>
  new Set(["", ...new Set(paths.flatMap((path) => path.split("/").slice(0, -1).map((_part, i, parts) => parts.slice(0, i + 1).join("/"))))]);

/** The parts of an entry before its first star. */
const fixedParts = (entry: string): string[] => {
  const parts = partsOf(entry).path.replace(/\/$/, "").split("/");
  const star = parts.findIndex((part) => part.includes("*"));
  return star === -1 ? parts : parts.slice(0, star);
};

/**
 * The entries that name a place that cannot be there, before anything is built. Each entry of the scope brings at most one new folder or file, inside a folder
 * of the base; what a plan names stands in such a folder, or under the new one in folders whose names the tree already uses. A document of a design change is
 * there at the base. A name that the base does not have is short. A unit beside this one has a brief.
 */
export const misplaced = ({ touches, notOurs, designAt, contentAt, targets }: Named, before: readonly string[], after: readonly string[]): string[] => {
  const folders = foldersOf([...before, ...after]);
  const names = new Set([...folders].map((folder) => folder.slice(folder.lastIndexOf("/") + 1)));
  const atBase = new Set([...before, ...foldersOf(before)]);
  const short = (entry: string): boolean =>
    partsOf(entry).path.split("/").every((part, i, parts) => part.length <= NEW_NAME_MOST || atBase.has(parts.slice(0, i + 1).join("/")));
  const stands = (entry: string): boolean => folders.has(fixedParts(entry).slice(0, -1).join("/"));
  const brought = touches.filter(stands).map((entry) => `${fixedParts(entry).join("/")}/`);
  const underNew = (entry: string): boolean => {
    const folder = `${fixedParts(entry).slice(0, -1).join("/")}/`;
    return brought.some((own) => folder.startsWith(own) && folder.slice(own.length).split("/").every((part) => part === "" || names.has(part)));
  };
  const planned = (entry: string): boolean => short(entry) && (stands(entry) || underNew(entry));
  const files = new Set(before);
  return [
    ...touches.filter((entry) => !short(entry) || !atBase.has(fixedParts(entry).slice(0, -1).join("/")) || !partsOf(entry).path.split("/").slice(fixedParts(entry).length, -1).every((part) => [...names].some((name) => globMatches(part, name)))),
    ...[...contentAt, ...targets].filter((entry) => !planned(entry)),
    ...designAt.filter((entry) => !files.has(partsOf(entry).path)),
    ...notOurs.filter((id) => !files.has(briefPath(id)) && !files.has(`${OLD}${id}.md`)),
  ];
};
