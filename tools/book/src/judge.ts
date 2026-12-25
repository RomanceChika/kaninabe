import type { Exports } from "./exports.ts";
import type { Form } from "./form.ts";
import { inOrder, type Finding } from "./finding.ts";
import type { BookText } from "./marks.ts";
import { removedFindings } from "./removed.ts";
import type { Declared } from "./section.ts";
import type { Module } from "./tree.ts";
import { listedNames, worldOf, type Entry, type World } from "./world.ts";

export interface Input {
  readonly book: BookText;
  /** The marks of the base book, when it is given. */
  readonly base: BookText | undefined;
  readonly modules: readonly Module[];
  readonly read: (file: string) => string;
}

const at = (world: World, section: number): string =>
  `section ${section} (${world.marks.filter((m) => m.section === section).map((m) => m.path).join(", ")})`;

const finding = (world: World, section: number, name: string, message: string): Finding => ({ section, name, text: `${at(world, section)}: ${message}` });

type Exported = NonNullable<ReturnType<Exports["get"]>>;

/** The name as a finding says it: each `export * from` outside the module is `*`. */
const shown = (name: string): string => (name.startsWith("* from ") ? "*" : name);

/** What one entry says of a name, and the texts of the section that it may agree with (`undefined`: the section does not have the name). */
interface Said {
  readonly code: Exported;
  readonly books: readonly (string | null | undefined)[];
}

const NO_FORM: Form = { texts: [], fit: false };

/** What is wrong with what the entries say of one name; nothing when they agree with the section. */
const compareName = (name: string, said: readonly Said[]): string | undefined => {
  if (said.length === 0) return `${shown(name)} is in the book but not exported by the code`;
  const [from] = said.flatMap(({ code }) => ("from" in code ? [code.from] : []));
  if (from !== undefined) return `${shown(name)} is re-exported from ${from}, which is outside the module`;
  const forms = said.map(({ code, books }) => ({ ...NO_FORM, ...code, books })); // none comes from outside past this line
  const agrees = ({ texts, books }: (typeof forms)[number]): boolean => books.some((book) => typeof book === "string" && texts.includes(book));
  const unfit = (form: (typeof forms)[number]): boolean => form.books.every((book) => book === null) || (!form.fit && !agrees(form));
  if (forms.some(unfit)) return `${name} is not written in a form that can be compared`;
  if (forms.some((form) => form.books.includes(undefined))) return `${name} is exported by the code but not by the book`;
  return forms.every(agrees) ? undefined : `${name} differs between the book and the code`;
};

/** A marked entry of one section: `listed` is the list of its mark there, `path` the names of all the lists of its path. */
interface Marked {
  readonly entry: Entry;
  readonly listed: readonly string[] | undefined;
  readonly path: ReadonlySet<string> | undefined;
}

const markedIn = (world: World, section: number): Marked[] =>
  [...world.entries.values()].flatMap((entry) =>
    world.marks.filter((m) => m.section === section && m.path === entry.path).map((m) => ({ entry, listed: m.names, path: listedNames(world.marks, m.path) })),
  );

/** Whether a mark of the section has no list: then every entry of the section is compared, else only those that list the name. */
type Compared = "every entry" | "listing entries";

/** One name of a marked section. */
const nameFinding = (name: string, declared: Declared, marked: readonly Marked[], who: Compared): string | undefined => {
  const claimants = marked.filter((m) => m.listed?.includes(name) === true);
  if (claimants.length > 0 && !declared.texts.has(name)) return `${name} is listed by a mark but not exported by the ts blocks of the section`;
  if (claimants.some((m) => !m.entry.exports.has(name))) return compareName(name, []);
  const compared = who === "every entry" ? marked : claimants;
  const each = declared.each.get(name) ?? [];
  const exporting = compared.flatMap((m) => [m.entry.exports.get(name)].flatMap((code) => (code === undefined ? [] : [{ ...m, code }])));
  // An export that no list of the path has is a finding of its own, so it is not compared.
  const said = exporting
    .filter((m) => m.path?.has(name) !== false)
    .map((m) => ({ code: m.code, books: m.listed?.includes(name) === true ? each : [declared.texts.get(name)] }));
  return said.length === 0 && exporting.length > 0 ? undefined : compareName(name, said);
};

/** The marked entries of a section against what its `ts` blocks export: the names of the lists, and every name when a mark has no list. */
const sectionFindings = (world: World, section: number, declared: Declared): Finding[] => {
  const marked = markedIn(world, section);
  const wholes = marked.filter((m) => m.listed === undefined);
  const names = new Set([
    ...marked.flatMap((m) => m.listed ?? []),
    ...(wholes.length === 0 ? [] : [...declared.texts.keys(), ...wholes.flatMap((m) => [...m.entry.exports.keys()])]),
  ]);
  return [...names].flatMap((name) => {
    const message = nameFinding(name, declared, marked, wholes.length > 0 ? "every entry" : "listing entries");
    return message === undefined ? [] : [finding(world, section, name, message)];
  });
};

/** The first section that owns `name`, when every owner has a mark that covers it and none marks an entry in the module in `dir`. */
const otherOwner = (world: World, name: string, dir: string): number | undefined => {
  const owners = [...world.sections].filter(([, d]) => d.owned.has(name)).map(([n]) => n);
  const marks = owners.map((n) => world.marks.filter((m) => m.section === n));
  const uncovered = marks.some((list) => !list.some((m) => m.names?.includes(name) !== false));
  if (uncovered || marks.flat().some((m) => world.entries.get(m.path)?.dir === dir)) return undefined;
  return owners.sort((a, b) => a - b)[0];
};

const ownerFindings = (world: World, entry: Entry): Finding[] =>
  [...entry.exports.keys()].flatMap((name) => {
    const owner = otherOwner(world, name, entry.dir);
    return owner === undefined ? [] : [finding(world, owner, name, `${name} is exported by ${entry.path}, which is not its owner`)];
  });

/** What an entry exports that no mark says has landed: all of it without a mark, and what no list has when its marks have lists. */
const unsaidFindings = (world: World, entry: Entry): Finding[] => {
  const marked = world.marks.some((m) => m.path === entry.path);
  const covered = marked ? listedNames(world.marks, entry.path) : new Set<string>();
  if (covered === undefined) return [];
  const why = marked ? "no mark of it lists the name" : "no section of the book marks it as landed";
  const text = (name: string): string => `${entry.path} exports ${marked ? shown(name) : name}, but ${why}`;
  return [...entry.exports.keys()].filter((name) => !covered.has(name)).map((name) => ({ section: Infinity, entry: entry.path, name, text: text(name) }));
};

/** The findings, as the lines say them and in their order. */
export const judge = ({ book, base, modules, read }: Input): string[] => {
  const world = worldOf(book, modules, read);
  const findings = [
    ...[...world.sections].flatMap(([section, declared]) => sectionFindings(world, section, declared)),
    ...[...world.entries.values()].flatMap((entry) => [...ownerFindings(world, entry), ...unsaidFindings(world, entry)]),
    ...(base === undefined ? [] : removedFindings(base.marks, book.marks)),
  ];
  return inOrder(findings).map((f) => f.text);
};
