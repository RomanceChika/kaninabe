import type { Exports } from "./exports.ts";
import { inOrder, type Finding } from "./finding.ts";
import type { BookText } from "./marks.ts";
import type { Declared } from "./section.ts";
import type { Module } from "./tree.ts";
import { worldOf, type Entry, type World } from "./world.ts";

export interface Input {
  readonly book: BookText;
  readonly modules: readonly Module[];
  readonly read: (file: string) => string;
}

const at = (world: World, section: number): string =>
  `section ${section} (${world.marks.filter((m) => m.section === section).map((m) => m.path).join(", ")})`;

const finding = (world: World, section: number, name: string, message: string): Finding => ({ section, name, text: `${at(world, section)}: ${message}` });

type Exported = NonNullable<ReturnType<Exports["get"]>>;

/** The name as a finding says it: each `export * from` outside the module is `*`. */
const shown = (name: string): string => (name.startsWith("* from ") ? "*" : name);

/** What one name of a marked section is: `book` is its text in the section, `code` what each marked entry that exports it says. */
const compareName = (name: string, book: string | null | undefined, code: readonly Exported[]): string | undefined => {
  if (code.length === 0) return `${shown(name)} is in the book but not exported by the code`;
  const [from] = code.flatMap((c) => ("from" in c ? [c.from] : []));
  if (from !== undefined) return `${shown(name)} is re-exported from ${from}, which is outside the module`;
  const forms = code.filter((c) => "texts" in c);
  const agrees = (texts: readonly string[]): boolean => typeof book === "string" && texts.includes(book);
  if (book === null || forms.some((f) => !f.fit && !agrees(f.texts))) return `${name} is not written in a form that can be compared`;
  if (book === undefined) return `${name} is exported by the code but not by the book`;
  return forms.every((f) => agrees(f.texts)) ? undefined : `${name} differs between the book and the code`;
};

/** The union of the marked entries of a section against what its `ts` blocks export. */
const sectionFindings = (world: World, section: number, { texts }: Declared): Finding[] => {
  const marked = new Set(world.marks.filter((m) => m.section === section).map((m) => m.path));
  const entries = [...world.entries.values()].filter((entry) => marked.has(entry.path));
  if (marked.size === 0) return [];
  const names = new Set([...texts.keys(), ...entries.flatMap((entry) => [...entry.exports.keys()])]);
  return [...names].flatMap((name) => {
    const code = entries.map((entry) => entry.exports.get(name)).filter((text) => text !== undefined);
    const message = compareName(name, texts.get(name), code);
    return message === undefined ? [] : [finding(world, section, name, message)];
  });
};

/** The first section that owns `name`, when every owner has a mark and none marks an entry in the module in `dir`. */
const otherOwner = (world: World, name: string, dir: string): number | undefined => {
  const owners = [...world.sections].filter(([, d]) => d.owned.has(name)).map(([n]) => n);
  const dirs = owners.map((n) => world.marks.filter((m) => m.section === n).map((m) => world.entries.get(m.path)?.dir));
  if (dirs.some((list) => list.length === 0 || list.includes(dir))) return undefined;
  return owners.sort((a, b) => a - b)[0];
};

const ownerFindings = (world: World, entry: Entry): Finding[] =>
  [...entry.exports.keys()].flatMap((name) => {
    const owner = otherOwner(world, name, entry.dir);
    return owner === undefined ? [] : [finding(world, owner, name, `${name} is exported by ${entry.path}, which is not its owner`)];
  });

const unmarkedFindings = (world: World, entry: Entry): Finding[] => {
  if (world.marks.some((m) => m.path === entry.path)) return [];
  const text = (name: string): string => `${entry.path} exports ${name}, but no section of the book marks it as landed`;
  return [...entry.exports.keys()].map((name) => ({ section: Infinity, entry: entry.path, name, text: text(name) }));
};

/** The findings, as the lines say them and in their order. */
export const judge = ({ book, modules, read }: Input): string[] => {
  const world = worldOf(book, modules, read);
  const findings = [
    ...[...world.sections].flatMap(([section, declared]) => sectionFindings(world, section, declared)),
    ...[...world.entries.values()].flatMap((entry) => [...ownerFindings(world, entry), ...unmarkedFindings(world, entry)]),
  ];
  return inOrder(findings).map((f) => f.text);
};
