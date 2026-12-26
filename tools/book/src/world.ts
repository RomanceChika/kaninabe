import { exportsOf, type Exports } from "./exports.ts";
import type { BookText, Mark } from "./marks.ts";
import { readSection, type Declared } from "./section.ts";
import type { Module } from "./tree.ts";

/** An entry: a marked one, or one that the module tree gives. */
export interface Entry {
  readonly path: string;
  readonly dir: string;
  readonly exports: Exports;
}

export interface World {
  readonly marks: readonly Mark[];
  readonly sections: ReadonlyMap<number, Declared>;
  readonly entries: ReadonlyMap<string, Entry>;
}

/** The module folder of an entry: the part before `src/`. */
const dirOf = (path: string): string => path.replace(/\/src\/.*$/, "");

export const worldOf = (book: BookText, modules: readonly Module[], read: (file: string) => string, absent: (file: string) => boolean): World => {
  const sections = new Map(book.sections.map((s) => [s.number, readSection(s, book.marks.some((m) => m.section === s.number) ? "read" : "unread")]));
  const marked = new Set(book.marks.map((m) => m.path));
  const gone = new Set(modules.flatMap((m) => m.optional).filter((path) => !marked.has(path) && absent(path)));
  const paths = new Set([...marked, ...modules.flatMap((m) => [...m.entries, ...m.optional])]);
  const entries = new Map(
    [...paths].map((path) => {
      const dir = dirOf(path);
      return [path, { path, dir, exports: gone.has(path) ? new Map() : exportsOf(path, dir, read) }];
    }),
  );
  return { marks: book.marks, sections, entries };
};

/** The names of the lists of the marks of `path`; `undefined` when one of its marks has no list, so it covers every name. */
export const listedNames = (marks: readonly Mark[], path: string): ReadonlySet<string> | undefined => {
  const lists = marks.filter((m) => m.path === path).map((m) => m.names);
  return lists.every((names) => names !== undefined) ? new Set(lists.flat()) : undefined;
};
