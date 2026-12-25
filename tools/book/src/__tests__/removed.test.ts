import { describe, expect, it } from "vitest";
import { ARTIFACT, BASE, CODE_1, CODE_2, EMPTY, EXPR, EXTRA, FINDINGS, GREEN, MARKS, SECTION_1, SECTION_2, SECTION_3, at, bookOf, check, listed, mark, marked, red, type Marks } from "./support.ts";

const SEVERITY = "export type Severity = 'error' | 'warning';\n";
const TERM = "export type Term = { readonly op: string };\n";

const gone = (entry: string): string => `${entry} is marked as landed in the base book, but not in the book`;
const narrowed = (entry: string): string => `${entry} is marked without a list in the base book, but only with lists in the book`;
const goneName = (entry: string, name: string): string => `${entry}: ${name} is marked as landed in the base book, but not in the book`;
const notListed = (entry: string, name: string): string => `${entry} exports ${name}, but no mark of it lists the name`;
const unmarked = (entry: string, name: string): string => `${entry} exports ${name}, but no section of the book marks it as landed`;

/** The book has `head` marks and the base book `base` marks; the entries hold what these arguments give. */
const run = (base: Marks, head: Marks, files: Readonly<Record<string, string | undefined>> = {}) =>
  check({ base: marked(base), files: { "book.md": marked(head), [`tree/${FINDINGS}`]: EMPTY, [`tree/${ARTIFACT}`]: EMPTY, ...files } });

const SEVERITY_ONLY = { [`tree/${FINDINGS}`]: SEVERITY };
const list = (...names: string[]): Marks => ({ 1: [listed(FINDINGS, ...names)] });

describe("a path of the base book that the book does not mark", () => {
  it("is one finding that names the path, however many names its lists had", () => {
    expect(run({ 1: [listed(FINDINGS, "Severity", "SourceLoc")], 3: [listed(FINDINGS, "Term")] }, {})).toEqual(red(gone(FINDINGS)));
    expect(run({ 1: [FINDINGS] }, {})).toEqual(red(gone(FINDINGS)));
  });

  it("is found for each path, by the path, after the findings of the sections", () => {
    const report = run({ 2: [ARTIFACT], 3: [EXPR], 1: [FINDINGS] }, { 3: [EXTRA] }, { [`tree/${EXTRA}`]: EMPTY });
    expect(report).toEqual(red(`${at(3, EXTRA)}: Term is in the book but not exported by the code`, gone(ARTIFACT), gone(FINDINGS), gone(EXPR)));
  });

  it("stands before the exports of the entry, which has no mark now", () => {
    expect(run(list("Severity"), {}, SEVERITY_ONLY)).toEqual(red(gone(FINDINGS), unmarked(FINDINGS, "Severity")));
  });

  it("is not read from the tree (a base entry whose file is not there)", () => {
    expect(run({ 3: [EXTRA] }, {})).toEqual(red(gone(EXTRA)));
  });
});

describe("a name of a list of the base book", () => {
  it("is red when no mark of the path covers it, by the name", () => {
    const report = run(list("hasError", "Severity", "SourceLoc"), list("Severity"), SEVERITY_ONLY);
    expect(report).toEqual(red(goneName(FINDINGS, "SourceLoc"), goneName(FINDINGS, "hasError")));
  });

  it("is not covered by the same name of another path", () => {
    const head = { 1: [listed(FINDINGS, "Severity"), listed(EXPR, "SourceLoc")] };
    const expr = "export interface SourceLoc { readonly file: string; readonly line?: number }\n";
    expect(run(list("Severity", "SourceLoc"), head, { ...SEVERITY_ONLY, [`tree/${EXPR}`]: expr })).toEqual(red(goneName(FINDINGS, "SourceLoc")));
  });

  it("is ordered after the export of the same name when the entry still has it", () => {
    const report = run(list("Severity", "SourceLoc"), list("Severity"), { [`tree/${FINDINGS}`]: `${SEVERITY}export type SourceLoc = never;\n` });
    expect(report).toEqual(red(notListed(FINDINGS, "SourceLoc"), goneName(FINDINGS, "SourceLoc")));
  });

  it("is ordered with the other findings of no section by the path, then by the name", () => {
    const report = run({ 1: [listed(FINDINGS, "Severity", "b")], 3: [EXPR] }, list("Severity"), { [`tree/${FINDINGS}`]: `${SEVERITY}export type a = 1;\nexport type c = 1;\n` });
    expect(report).toEqual(red(notListed(FINDINGS, "a"), goneName(FINDINGS, "b"), notListed(FINDINGS, "c"), gone(EXPR)));
  });
});

describe("a path that two sections of the base book mark with lists", () => {
  const both: Marks = { 1: [listed(FINDINGS, "Severity")], 3: [listed(FINDINGS, "Term")] };

  it("keeps what both lists say", () => {
    expect(run(both, { 3: [listed(FINDINGS, "Term")] }, { [`tree/${FINDINGS}`]: TERM })).toEqual(red(goneName(FINDINGS, "Severity")));
    expect(run(both, list("Severity"), SEVERITY_ONLY)).toEqual(red(goneName(FINDINGS, "Term")));
  });

  it("is green while the book keeps both", () => {
    expect(run(both, both, { [`tree/${FINDINGS}`]: `${SEVERITY}${TERM}` })).toEqual(GREEN);
  });
});

describe("a section of the base book with two marks with lists", () => {
  const both: Marks = { 1: [listed(FINDINGS, "Severity"), listed(EXPR, "SourceLoc")] };
  const location = "export interface SourceLoc { readonly file: string; readonly line?: number }\n";

  it("is green while the book keeps both", () => {
    expect(run(both, both, { ...SEVERITY_ONLY, [`tree/${EXPR}`]: location })).toEqual(GREEN);
  });

  it("finds the removal of the first mark and of the second", () => {
    expect(run(both, { 1: [listed(EXPR, "SourceLoc")] }, { [`tree/${EXPR}`]: location })).toEqual(red(gone(FINDINGS)));
    expect(run(both, list("Severity"), SEVERITY_ONLY)).toEqual(red(gone(EXPR)));
  });
});

describe("a mark without a list in the base book that is a list now", () => {
  it("is one finding that names the path, even when the lists have every name", () => {
    expect(run({ 1: [FINDINGS] }, list("SourceLoc", "Severity", "hasError"), { [`tree/${FINDINGS}`]: CODE_1 })).toEqual(red(narrowed(FINDINGS)));
    expect(run({ 3: [FINDINGS] }, { 1: [listed(FINDINGS, "Severity")] }, SEVERITY_ONLY)).toEqual(red(narrowed(FINDINGS)));
  });
});

describe("marks that only grow", () => {
  it.each<[string, Marks, Marks, string]>([
    ["the same marks", list("Severity"), list("Severity"), SEVERITY],
    ["more names", list("Severity"), list("hasError", "Severity", "SourceLoc"), CODE_1],
    ["a list that became a mark without one", list("Severity"), { 1: [FINDINGS] }, CODE_1],
    ["two lists that became a mark without one", { 1: [listed(FINDINGS, "Severity")], 3: [listed(FINDINGS, "Term")] }, { 1: [FINDINGS] }, CODE_1],
    ["a mark without a list that moved to another section", { 3: [FINDINGS] }, { 1: [FINDINGS] }, CODE_1],
    ["a mark that is new", {}, list("Severity"), SEVERITY],
  ])("is green for %s", (_what, base, head, code) => {
    expect(run(base, head, { [`tree/${FINDINGS}`]: code })).toEqual(GREEN);
  });

  it("is green for a name that moves to the list of the path in another section", () => {
    const base = { 1: [listed(FINDINGS, "Severity")], 3: [listed(FINDINGS, "Term")] };
    const head = { 3: [listed(FINDINGS, "Term", "Severity")] };
    const book = bookOf(SECTION_1, SECTION_2, `${SECTION_3}\nexport type Severity = 'error' | 'warning';`, head);
    expect(check({ base: marked(base), files: { "book.md": book, [`tree/${FINDINGS}`]: `${TERM}${SEVERITY}`, [`tree/${ARTIFACT}`]: EMPTY } })).toEqual(GREEN);
  });

  it("is green for the real shape: the base book is the book", () => {
    expect(check({ base: bookOf() })).toEqual(GREEN);
  });
});

describe("without the base book", () => {
  it("does not look for removed marks and says nothing of them", () => {
    expect(check({ files: { "book.md": marked({}), [`tree/${FINDINGS}`]: EMPTY, [`tree/${ARTIFACT}`]: EMPTY, [BASE]: marked(MARKS) } })).toEqual(GREEN);
  });
});

describe("only the marks of the base book are read", () => {
  it("does not parse its ts blocks", () => {
    expect(check({ base: bookOf("export interface {", SECTION_2, SECTION_3) })).toEqual(GREEN);
  });
});

describe("no verdict: the base book", () => {
  const none = (err: string) => ({ code: 2, out: "", err });

  it("is not there", () => {
    expect(check({ base: bookOf(), files: { [BASE]: undefined } })).toEqual(none("book: cannot read the base book\n"));
  });

  it("leaves a fence open", () => {
    const report = check({ base: `${bookOf()}\n\`\`\`ts\n${CODE_2}` });
    expect(report).toMatchObject({ code: 2, out: "" });
    expect(report.err).toMatch(/^book: the base book: .+\n$/);
  });

  it.each([
    ["a line that is not a mark", `${bookOf()}\nLanded: soon\n`, "this line is not a mark: Landed: soon"],
    ["a mark before the first section", `${mark(EXPR)}\n${bookOf()}`, `this mark stands before the first section: ${mark(EXPR)}`],
    ["two headings with one number", `${bookOf()}\n## 3. again\n`, "two sections have the number 3"],
    ["a path marked twice", marked({ 1: [FINDINGS], 3: [FINDINGS] }), `${FINDINGS} is marked twice`],
    ["a name listed twice", marked(list("Severity", "Severity")), `${FINDINGS} lists Severity twice`],
  ])("has %s", (_what, base, reason) => {
    expect(check({ base })).toEqual(none(`book: the base book: ${reason}\n`));
  });
});

describe("a base book with no section", () => {
  it("is not one with a single section and no mark (control)", () => {
    expect(check({ base: "## 1. section 1\n" })).toEqual(GREEN);
  });

  it.each([
    ["is empty", ""],
    ["has only text", "# a small book\n\nNothing yet.\n"],
    ["has its heading inside a fence", "```text\n## 1. section 1\n```\n"],
  ])("is no verdict when it %s", (_what, base) => {
    expect(check({ base })).toEqual({ code: 2, out: "", err: "book: the base book: it has no section\n" });
  });

  it("is asked of the base book only: an empty book is read, and the export of an entry is red", () => {
    expect(check({ files: { "book.md": "", [`tree/${ARTIFACT}`]: EMPTY, [`tree/${FINDINGS}`]: SEVERITY } })).toEqual(red(unmarked(FINDINGS, "Severity")));
  });
});
