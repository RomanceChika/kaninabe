import { describe, expect, it } from "vitest";
import { ARTIFACT, BASE_INDEX, EMPTY, EXPR, EXTRA, FINDINGS, GREEN, MARKS, SECTION_1, SECTION_2, SECTION_3, at, bookOf, check, edit, mark, marked, red } from "./support.ts";

const TERM = "export type Term = { readonly op: string };\n";
const WRONG = "export type Term = { readonly op: number };\n";
const unmarked = (entry: string, name: string): string => `${entry} exports ${name}, but no section of the book marks it as landed`;
const WITH_EXPR = { ...MARKS, 3: [EXPR] };

describe("a marked entry", () => {
  const term = (text: string, entry = EXPR) => check({ files: { "book.md": marked({ ...MARKS, 3: [entry] }), [`tree/${entry}`]: text } });

  it("is compared in full with its section", () => {
    expect(term(TERM)).toEqual(GREEN);
    expect(term(WRONG)).toEqual(red(`${at(3, EXPR)}: Term differs between the book and the code`));
    expect(term(EMPTY)).toEqual(red(`${at(3, EXPR)}: Term is in the book but not exported by the code`));
  });

  it("is compared when the module tree does not give it", () => {
    expect(term(TERM, EXTRA)).toEqual(GREEN);
    expect(term(WRONG, EXTRA)).toEqual(red(`${at(3, EXTRA)}: Term differs between the book and the code`));
  });
});

describe("a section without a mark", () => {
  it("is red when its entry exports something, even what the book has", () => {
    expect(check({ files: { [`tree/${EXPR}`]: TERM } })).toEqual(red(unmarked(EXPR, "Term")));
  });

  it("is red when its entry exports a value", () => {
    expect(check({ files: { [`tree/${EXPR}`]: "export const one = 1;\n" } })).toEqual(red(unmarked(EXPR, "one")));
  });

  it("is green when its entry is empty (control)", () => {
    expect(check({ files: { "book.md": bookOf(undefined, undefined, `${SECTION_3}\nexport type More = string;`), [`tree/${EXPR}`]: EMPTY } })).toEqual(GREEN);
  });

  it("is green when its entry declares something and exports nothing (control)", () => {
    expect(check({ files: { [`tree/${EXPR}`]: "type Local = string;\nexport {};\n" } })).toEqual(GREEN);
  });

  it("is not inspected for an entry that the module tree does not give (the limit)", () => {
    expect(check({ files: { [`tree/${EXTRA}`]: TERM } })).toEqual(GREEN);
  });

  it("is what a mark inside a fence leaves: the line there is not a mark", () => {
    const fenced = bookOf(SECTION_1, SECTION_2, `${SECTION_3}\n/*\n${mark(EXPR)}\n*/`);
    expect(check({ files: { "book.md": fenced, [`tree/${EXPR}`]: TERM } })).toEqual(red(unmarked(EXPR, "Term")));
  });
});

describe("the own entry of a module with units", () => {
  it("is red when it exports something without a mark", () => {
    expect(check({ files: { [`tree/${BASE_INDEX}`]: TERM } })).toEqual(red(unmarked(BASE_INDEX, "Term")));
  });

  it("is green when it is empty (control)", () => {
    expect(check({ files: { [`tree/${BASE_INDEX}`]: EMPTY } })).toEqual(GREEN);
  });
});

describe("no verdict: a line that starts with Landed: and is not a mark", () => {
  const lines: [string, string][] = [
    ["a path without backticks", `Landed: ${EXPR}`],
    ["no space", `Landed:\`${EXPR}\``],
    ["two spaces", `Landed:  \`${EXPR}\``],
    ["text after the path", `${mark(EXPR)}.`],
    ["a space at the end", `${mark(EXPR)} `],
    ["two paths", `${mark(EXPR)}, \`${EXTRA}\``],
    ["an empty path", "Landed: ``"],
    ["no path", "Landed:"],
  ];
  const withLine = (line: string): string => edit(bookOf(), "## 3. section 3", `## 3. section 3\n\n${line}`);
  const noVerdict = (report: ReturnType<typeof check>) => {
    expect(report).toMatchObject({ code: 2, out: "" });
    expect(report.err).toMatch(/^book: .+\n$/);
  };

  it.each(lines)("exits 2 for %s", (_what, line) => {
    noVerdict(check({ files: { "book.md": withLine(line) } }));
  });

  const before = (line: string): string => edit(bookOf(), "# a small book", `# a small book\n\n${line}`);

  it("exits 2 for such a line before the first section", () => {
    noVerdict(check({ files: { "book.md": before("Landed: soon") } }));
  });

  it("exits 2 for a mark in its correct form before the first section", () => {
    noVerdict(check({ files: { "book.md": before(mark(EXPR)), [`tree/${EXPR}`]: TERM } }));
  });

  it("is green for the same mark inside a section (control)", () => {
    expect(check({ files: { "book.md": withLine(mark(EXPR)), [`tree/${EXPR}`]: TERM } })).toEqual(GREEN);
  });

  it("is green for the word inside a line before the first section (control)", () => {
    expect(check({ files: { "book.md": before("A section is Landed: when its code is in.") } })).toEqual(GREEN);
  });

  it("exits 2 for a mark with a list of names (the named form comes with ST-12b)", () => {
    noVerdict(check({ files: { "book.md": withLine(`${mark(EXPR)}: \`Term\``), [`tree/${EXPR}`]: TERM } }));
  });

  it("is green for the word inside a line (control)", () => {
    expect(check({ files: { "book.md": withLine("A section is Landed: when its code is in.") } })).toEqual(GREEN);
  });

  it("is green for such a line inside a fence (control)", () => {
    expect(check({ files: { "book.md": withLine("```text\nLanded: soon\n```") } })).toEqual(GREEN);
  });
});

describe("no verdict: the same path marked twice by whole-entry marks", () => {
  const twice = (marks: Record<number, string[]>) => check({ files: { "book.md": marked(marks) } });

  it.each([
    ["in one section", { 1: [FINDINGS, FINDINGS], 2: [ARTIFACT] }],
    ["in two sections", { 1: [FINDINGS], 2: [ARTIFACT, FINDINGS] }],
  ])("exits 2 when it is %s", (_what, marks) => {
    const report = twice(marks);
    expect(report).toMatchObject({ code: 2, out: "" });
    expect(report.err).toContain(FINDINGS);
  });

  it("is green for two different paths in one section (control)", () => {
    const report = check({ files: { "book.md": marked({ ...MARKS, 3: [EXPR, EXTRA] }), [`tree/${EXPR}`]: TERM, [`tree/${EXTRA}`]: TERM } });
    expect(report).toEqual(GREEN);
  });
});

describe("no verdict: a file that is not there", () => {
  it.each([
    ["an entry of the module tree", EXPR],
    ["an entry that the module tree does not give", EXTRA],
  ])("exits 2 for the marked path of %s", (_what, entry) => {
    const report = check({ files: { "book.md": marked({ ...MARKS, 3: [entry] }), [`tree/${entry}`]: undefined } });
    expect(report).toEqual({ code: 2, out: "", err: `book: cannot read ${entry}\n` });
  });

  it("is green when the marked file is there (control)", () => {
    expect(check({ files: { "book.md": marked(WITH_EXPR), [`tree/${EXPR}`]: TERM } })).toEqual(GREEN);
  });
});
