import { describe, expect, it } from "vitest";
import { ARTIFACT, CODE_1, CODE_2, EMPTY, EXPR, EXTRA, FINDINGS, GREEN, SECTION_1, SECTION_2, SECTION_3, at, bookOf, check, edit, listed, mark, marked, red, type Marks } from "./support.ts";

const ONE = at(1, FINDINGS);
const SEVERITY = "export type Severity = 'error' | 'warning';\n";
const TERM = "export type Term = { readonly op: string };\n";
const A = "export type A = string;\n";
const B = "export type B = number;\n";

const differs = (where: string, name: string): string => `${where}: ${name} differs between the book and the code`;
const bookOnly = (where: string, name: string): string => `${where}: ${name} is in the book but not exported by the code`;
const codeOnly = (where: string, name: string): string => `${where}: ${name} is exported by the code but not by the book`;
const unfit = (where: string, name: string): string => `${where}: ${name} is not written in a form that can be compared`;
const notInSection = (where: string, name: string): string => `${where}: ${name} is listed by a mark but not exported by the ts blocks of the section`;
const notListed = (entry: string, name: string): string => `${entry} exports ${name}, but no mark of it lists the name`;
const notOwner = (where: string, name: string, entry: string): string => `${where}: ${name} is exported by ${entry}, which is not its owner`;
const unmarked = (entry: string, name: string): string => `${entry} exports ${name}, but no section of the book marks it as landed`;

/** Section 1 marks the findings entry with this list, and the entry holds `code`. */
const one = (names: readonly string[], code: string, section = SECTION_1) =>
  check({ files: { "book.md": bookOf(section, SECTION_2, SECTION_3, { 1: [listed(FINDINGS, ...names)], 2: [ARTIFACT] }), [`tree/${FINDINGS}`]: code } });

describe("a mark with a list: the names of the list are what has landed", () => {
  it("compares the listed names only, and asks no other declaration of the section", () => {
    expect(one(["Severity"], SEVERITY)).toEqual(GREEN);
  });

  it("is green with every name listed, in any order", () => {
    expect(one(["SourceLoc", "Severity", "hasError"], CODE_1)).toEqual(GREEN);
    expect(one(["hasError", "Severity", "SourceLoc"], CODE_1)).toEqual(GREEN);
  });

  it.each([
    ["differs", "export type Severity = 'error';\n", differs(ONE, "Severity")],
    ["is not exported", "type Severity = 'error' | 'warning';\nexport {};\n", bookOnly(ONE, "Severity")],
    ["is a class", "export class Severity { run(): void {} }\n", unfit(ONE, "Severity")],
    ["comes from outside the module", 'export type { Severity } from "p";\n', `${ONE}: Severity is re-exported from p, which is outside the module`],
  ])("is red when the listed export %s", (_what, code, finding) => {
    expect(one(["Severity"], code)).toEqual(red(finding));
  });

  it("follows a re-export inside the module", () => {
    const files = { "tree/compiler/base/src/findings/types.ts": SEVERITY };
    const book = marked({ 1: [listed(FINDINGS, "Severity")], 2: [ARTIFACT] });
    expect(check({ files: { ...files, "book.md": book, [`tree/${FINDINGS}`]: 'export * from "./types.ts";\n' } })).toEqual(GREEN);
  });

  it("is red for each listed name that fails, by name", () => {
    expect(one(["hasError", "Severity"], "export type Severity = 'error';\n")).toEqual(red(differs(ONE, "Severity"), bookOnly(ONE, "hasError")));
  });

  it("is red for a name that the ts blocks of the section do not export, whether the entry exports it or not", () => {
    expect(one(["Severity", "Extra"], `${SEVERITY}export type Extra = string;\n`)).toEqual(red(notInSection(ONE, "Extra")));
    expect(one(["Severity", "Extra"], SEVERITY)).toEqual(red(notInSection(ONE, "Extra")));
    expect(one(["Severity", "Local"], `${SEVERITY}export type Local = string;\n`, `${SECTION_1}\ntype Local = string;`)).toEqual(red(notInSection(ONE, "Local")));
  });
});

describe("an export that no list of the path has", () => {
  it.each([
    ["the section declares it in the same text", "export interface SourceLoc { readonly file: string; readonly line?: number }", "SourceLoc"],
    ["the section declares it in another text", "export type SourceLoc = never;", "SourceLoc"],
    ["the section does not declare it", "export type Extra = string;", "Extra"],
  ])("is one finding of no section when %s", (_what, code, name) => {
    expect(one(["Severity"], `${SEVERITY}${code}\n`)).toEqual(red(notListed(FINDINGS, name)));
  });

  it("names export * from outside the module as *", () => {
    expect(one(["Severity"], `${SEVERITY}export * from "p";\n`)).toEqual(red(notListed(FINDINGS, "*")));
  });

  it("stands after the findings of the sections, by the name", () => {
    const report = one(["Severity"], "export type b = string;\nexport type B = string;\n");
    expect(report).toEqual(red(bookOnly(ONE, "Severity"), notListed(FINDINGS, "B"), notListed(FINDINGS, "b")));
  });

  it("is ordered with the unmarked entries by the path", () => {
    const files = { "book.md": marked({ 3: [listed(EXTRA, "Term")] }), [`tree/${EXTRA}`]: `${TERM}export type X = string;\n`, [`tree/${EXPR}`]: "export type Y = string;\n", [`tree/${FINDINGS}`]: "export type Z = string;\n", [`tree/${ARTIFACT}`]: EMPTY };
    expect(check({ files })).toEqual(red(unmarked(FINDINGS, "Z"), notListed(EXTRA, "X"), unmarked(EXPR, "Y")));
  });
});

/** Section 3 declares `block` and has these marks; `extra` and `expr` are the two entries of the module `expr`. */
const two = (block: string, entries: Marks[number], extra: string, expr: string) =>
  check({ files: { "book.md": bookOf(SECTION_1, SECTION_2, block, { 1: [FINDINGS], 2: [ARTIFACT], 3: entries }), [`tree/${EXTRA}`]: extra, [`tree/${EXPR}`]: expr } });

describe("one name with two texts in a section, listed by an entry", () => {
  const AS_NUMBER = "export type T = number;\n";
  const AS_STRING = "export type T = string;\n";
  const BOTH = [AS_NUMBER + AS_STRING, AS_STRING + AS_NUMBER];
  const both = [listed(EXTRA, "T"), listed(EXPR, "T")];

  it.each(BOTH)("is green when the export is the same as any one of the texts", (block) => {
    expect(two(block, [listed(EXTRA, "T")], AS_NUMBER, EMPTY)).toEqual(GREEN);
    expect(two(block, [listed(EXTRA, "T")], AS_STRING, EMPTY)).toEqual(GREEN);
    expect(two(block, both, AS_NUMBER, AS_STRING)).toEqual(GREEN);
    expect(two(block, both, AS_STRING, AS_NUMBER)).toEqual(GREEN);
    expect(two(block, both, AS_STRING, AS_STRING)).toEqual(GREEN);
  });

  it.each(BOTH)("is red when an export is none of the texts", (block) => {
    const finding = differs(at(3, EXTRA, EXPR), "T");
    const other = "export type T = boolean;\n";
    expect(two(block, both, other, AS_STRING)).toEqual(red(finding));
    expect(two(block, both, AS_STRING, other)).toEqual(red(finding));
  });

  it("is red when one of the listing entries does not export the name", () => {
    expect(two(BOTH[0] ?? "", both, AS_NUMBER, EMPTY)).toEqual(red(bookOnly(at(3, EXTRA, EXPR), "T")));
    expect(two(BOTH[0] ?? "", both, EMPTY, AS_NUMBER)).toEqual(red(bookOnly(at(3, EXTRA, EXPR), "T")));
  });

  it("is not comparable when one of the listing entries writes a form that cannot be compared", () => {
    const finding = red(unfit(at(3, EXTRA, EXPR), "T"));
    expect(two(AS_NUMBER, both, "export class T { run(): void {} }\n", AS_NUMBER)).toEqual(finding);
    expect(two(AS_NUMBER, both, AS_NUMBER, "export class T { run(): void {} }\n")).toEqual(finding);
  });

  it("stays not comparable for a mark without a list", () => {
    expect(two(BOTH[0] ?? "", [EXTRA], AS_NUMBER, EMPTY)).toEqual(red(unfit(at(3, EXTRA), "T")));
  });

  it.each(BOTH)("does not let an entry without a list take any one of the texts beside an entry that lists the name", (block) => {
    for (const [entries, section] of [[[EXTRA, listed(EXPR, "T")], at(3, EXTRA, EXPR)], [[listed(EXPR, "T"), EXTRA], at(3, EXPR, EXTRA)]] as const) {
      const finding = red(unfit(section, "T"));
      expect(two(block, entries, AS_NUMBER, AS_STRING)).toEqual(finding);
      expect(two(block, entries, AS_STRING, AS_NUMBER)).toEqual(finding);
    }
  });

  it("does not take the export of an entry whose mark in the section does not list the name", () => {
    const book = bookOf("export type T = number;", SECTION_2, `${A}${AS_NUMBER}${AS_STRING}`, { 1: [listed(EXPR, "T")], 2: [ARTIFACT], 3: [EXTRA, listed(EXPR, "A")] });
    const run = (extra: string) => check({ files: { "book.md": book, [`tree/${FINDINGS}`]: EMPTY, [`tree/${EXTRA}`]: extra, [`tree/${EXPR}`]: `${A}${AS_NUMBER}` } });
    expect(run(EMPTY)).toEqual(red(bookOnly(at(3, EXTRA, EXPR), "T")));
    expect(run(AS_NUMBER)).toEqual(red(unfit(at(3, EXTRA, EXPR), "T")));
  });

  it("is green for each of three texts", () => {
    const block = `${AS_NUMBER}${AS_STRING}export type T = boolean;`;
    for (const code of [AS_NUMBER, AS_STRING, "export type T = boolean;\n"]) expect(two(block, [listed(EXTRA, "T")], code, EMPTY)).toEqual(GREEN);
  });

  it("is green for one of the texts although another one cannot be compared", () => {
    for (const block of [`${AS_NUMBER}export class T {}`, `export class T {}\n${AS_NUMBER}`]) expect(two(block, [listed(EXTRA, "T")], AS_NUMBER, EMPTY)).toEqual(GREEN);
  });

  it("takes a value as the book writes it, with or without the initialiser", () => {
    const block = "export const V: number = 1;\nexport const V: string;";
    expect(two(block, [listed(EXTRA, "V")], "export const V: number = 1;\n", EMPTY)).toEqual(GREEN);
    expect(two(block, [listed(EXTRA, "V")], 'export const V: string = "a";\n', EMPTY)).toEqual(GREEN);
    expect(two(block, [listed(EXTRA, "V")], "export const V: number = 2;\n", EMPTY)).toEqual(red(differs(at(3, EXTRA), "V")));
    expect(two(block, [listed(EXTRA, "V")], "export const V = 2;\n", EMPTY)).toEqual(red(unfit(at(3, EXTRA), "V")));
  });
});

describe("a section with marks with and without a list", () => {
  const block = `${A}${B}`;
  const mixed = (extra: string, expr: string, names: readonly string[] = ["B"]) => two(block, [EXTRA, listed(EXPR, ...names)], extra, expr);
  const where = at(3, EXTRA, EXPR);

  it("asks every declaration of the union of the exports that the marks of the section cover", () => {
    expect(mixed(A, B)).toEqual(GREEN);
    expect(two(block, [listed(EXPR, "B"), EXTRA], A, B)).toEqual(GREEN);
    expect(mixed(EMPTY, B)).toEqual(red(bookOnly(where, "A")));
    expect(mixed(`${A}${B}`, B)).toEqual(GREEN);
  });

  it("is red for a listed name that the ts blocks of the section do not export", () => {
    expect(mixed(A, `${B}export type Z = string;\n`, ["B", "Z"])).toEqual(red(notInSection(where, "Z")));
  });

  it("asks each listed name of the entry that lists it, also when another entry exports it", () => {
    expect(mixed(`${A}${B}`, EMPTY)).toEqual(red(bookOnly(where, "B")));
  });

  it("compares the export of each entry", () => {
    expect(mixed("export type A = number;\n", B)).toEqual(red(differs(where, "A")));
    expect(mixed(A, "export type B = string;\n")).toEqual(red(differs(where, "B")));
    expect(mixed(`${A}export type B = string;\n`, B)).toEqual(red(differs(where, "B")));
    expect(mixed(`${A}export type C = string;\n`, B)).toEqual(red(codeOnly(where, "C")));
  });

  it.each([
    ["before", [EXTRA, listed(EXPR, "A")], at(3, EXTRA, EXPR)],
    ["after", [listed(EXPR, "A"), EXTRA], at(3, EXPR, EXTRA)],
  ])("does not compare here an export of a name that the entry lists only in another section (the whole mark %s the list)", (_where, entries, section) => {
    const book = bookOf("export type T = number;", SECTION_2, `${A}export type T = string;`, { 1: [listed(EXPR, "T")], 2: [ARTIFACT], 3: entries });
    const run = (extra: string) => check({ files: { "book.md": book, [`tree/${FINDINGS}`]: EMPTY, [`tree/${EXTRA}`]: extra, [`tree/${EXPR}`]: `${A}export type T = number;\n` } });
    expect(run("export type T = string;\n")).toEqual(GREEN);
    expect(run(EMPTY)).toEqual(red(bookOnly(section, "T")));
  });

  // EXPR lists X in one section and Y in another; the section of X is mixed (EXTRA has no list) and declares Y too.
  const X = "export type X = string;\n";
  const Y = "export type Y = number;\n";
  it.each<[string, Marks, string, string, string]>([
    ["the first section", { 1: [listed(EXPR, "X"), EXTRA], 3: [listed(EXPR, "Y")] }, `${X}${Y}`, Y, at(1, EXPR, EXTRA)],
    ["the last section", { 1: [listed(EXPR, "Y")], 3: [EXTRA, listed(EXPR, "X")] }, Y, `${X}${Y}`, at(3, EXTRA, EXPR)],
  ])("does not take for a declaration the export that only a list of another section covers (the mixed one is %s)", (_which, marks, first, third, where) => {
    const book = bookOf(first, SECTION_2, third, { ...marks, 2: [ARTIFACT] });
    const run = (extra: string) => check({ files: { "book.md": book, [`tree/${FINDINGS}`]: EMPTY, [`tree/${EXTRA}`]: extra, [`tree/${EXPR}`]: `${X}${Y}` } });
    expect(run(EMPTY)).toEqual(red(bookOnly(where, "Y")));
    expect(run(Y)).toEqual(GREEN);
  });

  it.each([EXPR, ARTIFACT])("does not say so beside the export that no list has, when one of two listing entries of the section has it: %s", (over) => {
    const C = "export type C = boolean;\n";
    const book = bookOf(SECTION_1, SECTION_2, `${block}${C}`, { 3: [EXTRA, listed(EXPR, "B"), listed(ARTIFACT, "C")] });
    const files: Record<string, string> = { "book.md": book, [`tree/${FINDINGS}`]: EMPTY, [`tree/${EXTRA}`]: EMPTY, [`tree/${EXPR}`]: B, [`tree/${ARTIFACT}`]: C };
    files[`tree/${over}`] += A;
    expect(check({ files })).toEqual(red(notListed(over, "A")));
  });

  it.each([
    ["the list of the name first", [EXTRA, listed(EXPR, "B"), listed(ARTIFACT, "C")]],
    ["the list of the name last", [listed(ARTIFACT, "C"), listed(EXPR, "B"), EXTRA]],
  ])("does not say so beside the export that no list has, although the entry that lists the name does not export it: %s", (_what, entries) => {
    const C = "export type C = boolean;\n";
    const book = bookOf(SECTION_1, SECTION_2, `${block}${C}`, { 3: entries });
    const files = { "book.md": book, [`tree/${FINDINGS}`]: EMPTY, [`tree/${EXTRA}`]: A, [`tree/${EXPR}`]: EMPTY, [`tree/${ARTIFACT}`]: `${C}${B}` };
    expect(check({ files })).toEqual(red(notListed(ARTIFACT, "B")));
  });

  it("says that a name is in the book only beside an export that no list has, of an entry that the section does not mark", () => {
    const book = bookOf("export type Severity = 'error' | 'warning';", SECTION_2, block, { 1: [listed(FINDINGS, "Severity")], 2: [ARTIFACT], 3: [EXTRA, listed(EXPR, "B")] });
    const files = { "book.md": book, [`tree/${FINDINGS}`]: `${SEVERITY}${A}`, [`tree/${EXTRA}`]: EMPTY, [`tree/${EXPR}`]: B };
    expect(check({ files })).toEqual(red(bookOnly(where, "A"), notOwner(where, "A", FINDINGS), notListed(FINDINGS, "A")));
  });

  it("gives one finding for an export that no list has, and no comparison of it", () => {
    expect(mixed(A, `${B}${A}`)).toEqual(red(notListed(EXPR, "A")));
    expect(mixed(EMPTY, `${B}${A}`)).toEqual(red(notListed(EXPR, "A")));
    expect(mixed(EMPTY, `${B}export type A = boolean;\n`)).toEqual(red(notListed(EXPR, "A")));
    expect(mixed(A, `${B}export type A = boolean;\n`)).toEqual(red(notListed(EXPR, "A")));
  });

  it("still compares the export of another entry beside the finding for an export that no list has", () => {
    expect(mixed("export type A = number;\n", `${B}${A}`)).toEqual(red(differs(where, "A"), notListed(EXPR, "A")));
  });

  it("still compares the export of another entry although the entry that lists the name does not export it", () => {
    const C = "export type C = boolean;\n";
    const book = bookOf(SECTION_1, SECTION_2, `${block}${C}`, { 3: [EXTRA, listed(EXPR, "B"), listed(ARTIFACT, "C")] });
    const files = { "book.md": book, [`tree/${FINDINGS}`]: EMPTY, [`tree/${EXTRA}`]: `${A}export type B = string;\n`, [`tree/${EXPR}`]: EMPTY, [`tree/${ARTIFACT}`]: `${C}${B}` };
    expect(check({ files })).toEqual(red(differs(at(3, EXTRA, EXPR, ARTIFACT), "B"), notListed(ARTIFACT, "B")));
  });

  it("does not take a name that the entry lists in another section as a name of the code only", () => {
    const book = bookOf(SECTION_1, SECTION_2, block, { 1: [listed(FINDINGS, "Severity")], 2: [ARTIFACT], 3: [EXPR, listed(FINDINGS, "B")] });
    expect(check({ files: { "book.md": book, [`tree/${FINDINGS}`]: `${SEVERITY}${B}`, [`tree/${EXPR}`]: A } })).toEqual(GREEN);
  });
});

describe("a section with two marks with lists of different names", () => {
  // EXTRA lists A and EXPR lists B; the marks stand in either order.
  const orders = {
    "EXTRA first": { entries: [listed(EXTRA, "A"), listed(EXPR, "B")], where: at(3, EXTRA, EXPR) },
    "EXPR first": { entries: [listed(EXPR, "B"), listed(EXTRA, "A")], where: at(3, EXPR, EXTRA) },
  };

  it.each<[string, keyof typeof orders, string, string, (where: string) => string]>([
    ["the first", "EXTRA first", "export type A = boolean;\n", B, (where) => differs(where, "A")],
    ["the second", "EXTRA first", A, EMPTY, (where) => bookOnly(where, "B")],
    ["the first", "EXPR first", A, "export type B = boolean;\n", (where) => differs(where, "B")],
    ["the second", "EXPR first", EMPTY, B, (where) => bookOnly(where, "A")],
  ])("is red when only the entry of %s mark fails (%s)", (_which, order, extra, expr, finding) => {
    const { entries, where } = orders[order];
    expect(two(`${A}${B}`, entries, extra, expr)).toEqual(red(finding(where)));
  });
});

/** Sections 1 and 3 mark the findings entry, each with a list. */
const across = (first: readonly string[], third: readonly string[], code: string, block = SECTION_3) =>
  check({ files: { "book.md": bookOf(SECTION_1, SECTION_2, block, { 1: [listed(FINDINGS, ...first)], 2: [ARTIFACT], 3: [listed(FINDINGS, ...third)] }), [`tree/${FINDINGS}`]: code } });

describe("a path that two sections mark with lists", () => {
  const THREE = at(3, FINDINGS);

  it("compares each list with its own section, and takes the lists together for what is over", () => {
    expect(across(["Severity"], ["Term"], `${SEVERITY}${TERM}`)).toEqual(GREEN);
    expect(across(["Severity"], ["Term"], `${SEVERITY}${TERM}export type Over = string;\n`)).toEqual(red(notListed(FINDINGS, "Over")));
  });

  it("is red in the section of the list that fails", () => {
    expect(across(["Severity"], ["Term"], `export type Severity = never;\n${TERM}`)).toEqual(red(differs(ONE, "Severity")));
    expect(across(["Severity"], ["Term"], `${SEVERITY}export type Term = never;\n`)).toEqual(red(differs(THREE, "Term")));
    expect(across(["Severity"], ["Term"], EMPTY)).toEqual(red(bookOnly(ONE, "Severity"), bookOnly(THREE, "Term")));
  });

  it("does not take the declaration of another section for a list", () => {
    expect(across(["Term"], ["Severity"], `${SEVERITY}${TERM}`)).toEqual(red(notInSection(ONE, "Term"), notInSection(THREE, "Severity")));
  });
});

describe("two paths whose lists have one name", () => {
  const block = "export type Severity = number;";
  const paths = (findings: string, artifact: string) =>
    check({ files: { "book.md": bookOf(SECTION_1, block, SECTION_3, { 1: [listed(FINDINGS, "Severity")], 2: [listed(ARTIFACT, "Severity")] }), [`tree/${FINDINGS}`]: findings, [`tree/${ARTIFACT}`]: artifact } });
  const NUMBER = "export type Severity = number;\n";

  it("compares each with its own section", () => {
    expect(paths(SEVERITY, NUMBER)).toEqual(GREEN);
    expect(paths(NUMBER, SEVERITY)).toEqual(red(differs(ONE, "Severity"), differs(at(2, ARTIFACT), "Severity")));
  });

  it("does not compare with a section of lists the export of an entry that lists the name in another section", () => {
    const location = "export interface SourceLoc { readonly file: string; readonly line?: number }\n";
    const book = bookOf(SECTION_1, SECTION_2, block, { 1: [listed(FINDINGS, "Severity"), listed(EXPR, "SourceLoc")], 3: [listed(EXPR, "Severity")] });
    expect(check({ files: { "book.md": book, [`tree/${FINDINGS}`]: SEVERITY, [`tree/${EXPR}`]: `${location}${NUMBER}`, [`tree/${ARTIFACT}`]: EMPTY } })).toEqual(GREEN);
  });
});

describe("the owner of a name, with lists", () => {
  // Section 1 declares Severity; the entry of `expr` (marked by section 3) exports it beside Term.
  const owned = (first: Marks[number], expr: Marks[number] = [EXPR], code = CODE_1, second = SECTION_2, artifact = CODE_2) =>
    check({ files: { "book.md": bookOf(SECTION_1, second, SECTION_3, { 1: first, 2: [ARTIFACT], 3: expr }), [`tree/${EXPR}`]: `${TERM}${SEVERITY}`, [`tree/${FINDINGS}`]: code, [`tree/${ARTIFACT}`]: artifact } });
  const extra = codeOnly(at(3, EXPR), "Severity");

  it("is named when the list of the declaring section has the name, or its mark has no list", () => {
    const finding = notOwner(ONE, "Severity", EXPR);
    expect(owned([listed(FINDINGS, "Severity")], [EXPR], SEVERITY)).toEqual(red(finding, extra));
    expect(owned([FINDINGS])).toEqual(red(finding, extra));
  });

  it("is not named while the declaring section does not cover the name", () => {
    expect(owned([listed(FINDINGS, "SourceLoc")], [EXPR], "export interface SourceLoc { readonly file: string; readonly line?: number }\n")).toEqual(red(extra));
  });

  it("is not named while one of two declaring sections does not cover the name, and is named once both do", () => {
    const second = `${SECTION_2}\nexport type Severity = number;`;
    const code = `${CODE_2}export type Severity = number;\n`;
    const half = [FINDINGS];
    const report = check({ files: { "book.md": bookOf(SECTION_1, second, SECTION_3, { 1: half, 2: [listed(ARTIFACT, "Note")], 3: [EXPR] }), [`tree/${EXPR}`]: `${TERM}${SEVERITY}` } });
    expect(report).toEqual(red(extra));
    expect(owned(half, [EXPR], CODE_1, second, code)).toEqual(red(notOwner(ONE, "Severity", EXPR), extra));
  });

  it("is not named while the first of two declaring sections does not cover the name", () => {
    const location = "export interface SourceLoc { readonly file: string; readonly line?: number }\n";
    const second = `${SECTION_2}\nexport type Severity = number;`;
    const code = `${CODE_2}export type Severity = number;\n`;
    expect(owned([listed(FINDINGS, "SourceLoc")], [EXPR], location, second, code)).toEqual(red(extra));
  });

  it("is given besides the finding for an export that no list of the entry has", () => {
    expect(owned([FINDINGS], [listed(EXPR, "Term")])).toEqual(red(notOwner(ONE, "Severity", EXPR), notListed(EXPR, "Severity")));
    expect(owned([listed(FINDINGS, "SourceLoc")], [listed(EXPR, "Term")], "export interface SourceLoc { readonly file: string; readonly line?: number }\n")).toEqual(red(notListed(EXPR, "Severity")));
  });

  const findingsFirst = at(1, FINDINGS, ARTIFACT);
  const artifactFirst = at(1, ARTIFACT, FINDINGS);
  it.each<[string, Marks[number], string]>([
    ["the first of two lists", [listed(FINDINGS, "Severity"), listed(ARTIFACT, "SourceLoc")], findingsFirst],
    ["the second of two lists", [listed(ARTIFACT, "SourceLoc"), listed(FINDINGS, "Severity")], artifactFirst],
    ["a mark without a list beside a list", [FINDINGS, listed(ARTIFACT, "SourceLoc")], findingsFirst],
    ["a mark without a list after a list", [listed(ARTIFACT, "SourceLoc"), FINDINGS], artifactFirst],
  ])("is named when one mark of the declaring section covers the name: %s", (_what, first, section) => {
    const location = "export interface SourceLoc { readonly file: string; readonly line?: number }\n";
    const book = bookOf(SECTION_1, SECTION_2, SECTION_3, { 1: first, 3: [EXPR] });
    const findings = first.includes(FINDINGS) ? CODE_1 : SEVERITY;
    const files = { "book.md": book, [`tree/${FINDINGS}`]: findings, [`tree/${ARTIFACT}`]: location, [`tree/${EXPR}`]: `${TERM}${SEVERITY}` };
    expect(check({ files })).toEqual(red(notOwner(section, "Severity", EXPR), codeOnly(at(3, EXPR), "Severity")));
  });

  it("takes the modules of every entry that a declaring section marks", () => {
    const book = bookOf(SECTION_1, SECTION_2, SECTION_3, { 1: [listed(FINDINGS, "Severity"), listed(EXPR, "SourceLoc")] });
    const expr = `export interface SourceLoc { readonly file: string; readonly line?: number }\n${SEVERITY}`;
    expect(check({ files: { "book.md": book, [`tree/${FINDINGS}`]: SEVERITY, [`tree/${EXPR}`]: expr, [`tree/${ARTIFACT}`]: EMPTY } })).toEqual(red(notListed(EXPR, "Severity")));
  });
});

describe("no verdict: marks that cannot stand together", () => {
  const twice = (entry: string) => ({ code: 2, out: "", err: `book: ${entry} is marked twice\n` });
  const listedTwice = (name: string) => ({ code: 2, out: "", err: `book: ${FINDINGS} lists ${name} twice\n` });
  const run = (marks: Marks) => check({ files: { "book.md": marked(marks) } });

  it.each([
    ["the first has a list", { 1: [listed(FINDINGS, "Severity")], 3: [FINDINGS] }],
    ["the second has a list", { 1: [FINDINGS], 3: [listed(FINDINGS, "Term")] }],
    ["one of three has none", { 1: [listed(FINDINGS, "Severity")], 2: [listed(FINDINGS, "Note")], 3: [FINDINGS] }],
    ["one section has both", { 1: [listed(FINDINGS, "Severity"), FINDINGS] }],
    ["one section has two lists", { 1: [listed(FINDINGS, "Severity"), listed(FINDINGS, "SourceLoc")] }],
  ])("exits 2 for one path marked twice when %s", (_what, marks) => {
    expect(run(marks)).toEqual(twice(FINDINGS));
  });

  it("exits 2 for one name in two lists of a path", () => {
    expect(run({ 1: [listed(FINDINGS, "SourceLoc", "Severity")], 3: [listed(FINDINGS, "Term", "Severity")] })).toEqual(listedTwice("Severity"));
  });

  it.each([
    ["the first and the third", { 1: [listed(FINDINGS, "Severity")], 2: [listed(FINDINGS, "Note")], 3: [listed(FINDINGS, "Severity")] }],
    ["the second and the third", { 1: [listed(FINDINGS, "SourceLoc")], 2: [listed(FINDINGS, "Severity")], 3: [listed(FINDINGS, "Severity")] }],
  ])("exits 2 for one name in %s of three lists of a path", (_what, marks) => {
    expect(run(marks)).toEqual(listedTwice("Severity"));
  });

  it("exits 2 for one name twice in a list", () => {
    expect(run({ 1: [listed(FINDINGS, "Severity", "SourceLoc", "Severity")] })).toEqual(listedTwice("Severity"));
  });

  const path = mark(FINDINGS);
  it.each([
    ["nothing after the colon", `${path}:`],
    ["a space and nothing after the colon", `${path}: `],
    ["no space after the colon", `${path}:\`Severity\``],
    ["two spaces after the colon", `${path}:  \`Severity\``],
    ["a space before the colon", `${path} : \`Severity\``],
    ["a name without backticks", `${path}: Severity`],
    ["no space after the comma", `${path}: \`Severity\`,\`SourceLoc\``],
    ["no comma", `${path}: \`Severity\` \`SourceLoc\``],
    ["a comma at the end", `${path}: \`Severity\`,`],
    ["text after the list", `${path}: \`Severity\`.`],
    ["an empty name", `${path}: \`\``],
    ["two names in one pair of backticks", `${path}: \`Severity, SourceLoc\``],
    ["a name that starts with a digit", `${path}: \`1a\``],
    ["a star", `${path}: \`*\``],
  ])("exits 2 for a list with %s", (_what, line) => {
    const book = edit(bookOf(), "## 3. section 3", `## 3. section 3\n\n${line}`);
    expect(check({ files: { "book.md": book } })).toEqual({ code: 2, out: "", err: `book: this line is not a mark: ${line}\n` });
  });

  it("reads a name with _, $ and digits", () => {
    expect(one(["_a$1"], "export type _a$1 = string;\n", `${SECTION_1}\nexport type _a$1 = string;`)).toEqual(GREEN);
  });

  it("is green for the list inside a fence (control)", () => {
    expect(check({ files: { "book.md": edit(bookOf(), "## 3. section 3", `## 3. section 3\n\n\`\`\`text\n${path}:\n\`\`\``) } })).toEqual(GREEN);
  });
});
