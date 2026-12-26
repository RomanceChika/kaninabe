import { relPath } from "./rel-path.ts";
import type { FileTree, RelPath } from "./types.ts";

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : 1);

const hasFileAbove = (path: string, files: ReadonlyMap<string, string>): boolean => {
  const segments = path.split("/");
  return segments.some((_, i) => i > 0 && files.has(segments.slice(0, i).join("/")));
};

const checked = (text: string, files: ReadonlyMap<string, string>): RelPath => {
  const path = relPath(text);
  if (path === null) throw new Error(`treeOf: not a relative path: ${JSON.stringify(text)}`);
  if (hasFileAbove(text, files)) throw new Error(`treeOf: a file and a folder at once above: ${JSON.stringify(text)}`);
  return path;
};

/** The in-memory tree. It copies the record, so a later change of the record does not reach it. */
export function treeOf(files: Readonly<Record<string, string>>): FileTree {
  const contents = new Map(Object.entries(files));
  const paths = [...contents.keys()].sort(byCodeUnit).map((text) => checked(text, contents));
  return {
    list: (dir) => paths.filter((path) => path.startsWith(`${dir}/`)),
    read: (file) => contents.get(file) ?? null,
    has: (file) => contents.has(file),
    unreadable: [],
  };
}
