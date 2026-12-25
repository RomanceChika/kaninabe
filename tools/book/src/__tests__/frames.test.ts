import { describe, expect, it } from "vitest";
import { ARTIFACT, BASE_INDEX, EMPTY, EXPR, EXTRA, FINDINGS, GREEN, MARKS, SECTION_1, SECTION_2, SECTION_3, at, bookOf, check, listed, mark, red, type Marks } from "./support.ts";

const TERM = "export type Term = { readonly op: string };\n";
const THREE = at(3, EXPR);
const bookOnly = (where: string, name: string): string => `${where}: ${name} is in the book but not exported by the code`;
const codeOnly = (where: string, name: string): string => `${where}: ${name} is exported by the code but not by the book`;
const notFrame = (where: string, line: string): string => `${where}: this line is not a frame line: ${line}`;
const notInSection = (where: string, name: string): string => `${where}: ${name} is listed by a mark but not exported by the ts blocks of the section`;
const unmarked = (entry: string, name: string): string => `${entry} exports ${name}, but no section of the book marks it as landed`;
const notOwner = (where: string, name: string, entry: string): string => `${where}: ${name} is exported by ${entry}, which is not its owner`;

const framed = (...lines: string[]): string => [SECTION_3, ...lines].join("\n");

/** Section 3 holds `lines` after `Term` and marks `entries`; the entry of `expr` is `Term` and `code`. */
const three = (lines: readonly string[], code: string, entries: Marks[number] = [EXPR], files: Readonly<Record<string, string>> = {}) =>
  check({ files: { "book.md": bookOf(SECTION_1, SECTION_2, framed(...lines), { ...MARKS, 3: entries }), [`tree/${EXPR}`]: `${TERM}${code}`, ...files } });

const FRAME = "// [frame] Catalog, Table:";

describe("a frame line names declarations of its section, by name only", () => {
  it.each([
    ["one name", "// [frame] Catalog:", "export type Catalog = string;\n"],
    ["several names", "// [frame] Catalog, Table, _a$1:", "export type Catalog = string;\nexport type Table = number;\nexport type _a$1 = 1;\n"],
  ])("is green for an entry without a list that exports %s of a frame", (_what, line, code) => {
    expect(three([line], code)).toEqual(GREEN);
  });

  it("does not ask an entry without a list to export them", () => {
    expect(three([FRAME], "")).toEqual(GREEN);
    expect(three([FRAME], "export type Catalog = string;\n")).toEqual(GREEN);
  });

  it.each([
    ["a class with a method", "export class Catalog { run(): void {} }\n"],
    ["a const arrow function", "export const Catalog = () => 1;\n"],
    ["a renaming export", "const x = 1;\nexport { x as Catalog };\n"],
  ])("does not compare what it is, for %s", (_what, code) => {
    expect(three([FRAME], code)).toEqual(GREEN);
    expect(three([FRAME], code, [listed(EXPR, "Catalog", "Term")])).toEqual(GREEN);
  });

  it("still names an export that the section does not have at all (control)", () => {
    expect(three([FRAME], "export type Other = string;\n")).toEqual(red(codeOnly(THREE, "Other")));
  });

  it("reads the frame lines of every ts block of the section", () => {
    const book = `${bookOf(SECTION_1, SECTION_2, SECTION_3, { ...MARKS, 3: [EXPR] })}\n\`\`\`ts\n${FRAME}\n\`\`\`\n`;
    expect(check({ files: { "book.md": book, [`tree/${EXPR}`]: `${TERM}export type Table = string;\n` } })).toEqual(GREEN);
  });

  it("still reds a re-export of a frame name from outside the module, for an entry without a list", () => {
    expect(three([FRAME], 'export type { Catalog } from "p";\n')).toEqual(red(`${THREE}: Catalog is re-exported from p, which is outside the module`));
  });
});

describe("a frame name that two export * bring", () => {
  const STARS = 'export * from "./one.ts";\nexport * from "./two.ts";\n';
  const beside = (two: string) => ({ "tree/compiler/expr/src/one.ts": "export type Catalog = string;\n", "tree/compiler/expr/src/two.ts": two });
  const unfit = red(`${THREE}: Catalog is not written in a form that can be compared`);

  it.each([
    ["a mark without a list", EXPR],
    ["a list", listed(EXPR, "Catalog", "Term")],
  ])("is red with %s", (_what, entry) => {
    expect(three([FRAME], STARS, [entry], beside("export type Catalog = string;\n"))).toEqual(unfit);
    expect(three([FRAME], STARS, [entry], beside("export type Catalog = number;\n"))).toEqual(unfit);
    expect(three([FRAME], STARS, [entry], beside("export {};\n"))).toEqual(GREEN);
  });

  it("is green when the entry exports the name by itself too", () => {
    expect(three([FRAME], `export type Catalog = string;\n${STARS}`, [EXPR], beside("export type Catalog = number;\n"))).toEqual(GREEN);
  });
});

describe("a frame name in a section with two marks", () => {
  const DECLARED = "export type Catalog = string;\n";
  const OUTER = 'export type { Catalog } from "p";\n';
  const outer = (first: string, second: string) => red(`${at(3, first, second)}: Catalog is re-exported from p, which is outside the module`);
  const two = (extra: Marks[number][number], code: string, other: string) =>
    three([FRAME], code, [extra, EXPR], { [`tree/${EXTRA}`]: other });

  it.each([
    ["two marks without a list", EXTRA],
    ["one mark with a list and one without", listed(EXTRA, "Catalog")],
  ])("is red when one entry declares it and the other re-exports it from outside, with %s", (_what, extra) => {
    expect(two(extra, DECLARED, OUTER)).toEqual(outer(EXTRA, EXPR));
    expect(two(extra, OUTER, DECLARED)).toEqual(outer(EXTRA, EXPR));
    expect(two(extra, DECLARED, DECLARED)).toEqual(GREEN);
  });
});

/** `ends`: the finding that the export of `Catalog` gets by the table of SPEC; `green` is a form of the closed list. */
type Ends = "green" | "outside" | "unfit";

describe("a frame name that reaches the entry from another module", () => {
  const unfit = red(`${THREE}: Catalog is not written in a form that can be compared`);
  const verdict = { green: GREEN, unfit, outside: red(`${THREE}: Catalog is re-exported from zod, which is outside the module`) };
  const beside = (name: string, text: string) => ({ [`tree/compiler/expr/src/${name}.ts`]: text });
  const DECLARED = "export type Catalog = string;\n";
  const both = { ...beside("one", DECLARED), ...beside("two", DECLARED) };
  const stars = 'export * from "./one.ts";\nexport * from "./two.ts";\n';
  const each = [
    ["a mark without a list", EXPR],
    ["a list", listed(EXPR, "Catalog", "Term")],
  ] as const;

  const imported = (from: string): readonly string[] => [
    `import { Catalog } from "${from}";\nexport { Catalog };`,
    `import { Q as Catalog } from "${from}";\nexport { Catalog };`,
    `import Catalog, { Q } from "${from}";\nexport { Catalog };`,
    `import type Catalog from "${from}";\nexport type { Catalog };`,
    `import * as Catalog from "${from}";\nexport { Catalog };`,
    `import Catalog = require("${from}");\nexport { Catalog };`,
    `import { Q } from "${from}";\nexport { Q as Catalog };`,
    `export import Catalog = require("${from}");`,
    `import * as Ns from "${from}";\nimport Catalog = Ns.Q;\nexport { Catalog };`,
    `import * as Ns from "${from}";\nexport import Catalog = Ns.Q;`,
  ];
  /** A file that gives `Catalog` itself: a green row of the table, or a form of another row. */
  const named: readonly (readonly [string, Ends])[] = [
    ...[
      // an exported declaration statement
      DECLARED,
      "export interface Catalog {}",
      "export const Catalog = 1;",
      "export let Catalog = 1;",
      "export var Catalog = 1;",
      "export const { Catalog } = { Catalog: 1 };",
      "export function Catalog() {}",
      "export class Catalog {}",
      "export enum Catalog {}",
      "export namespace Catalog {}",
      "export module Catalog {}",
      // a local export of such a declaration
      "type Catalog = 1;\nexport type { Catalog };",
      "interface Catalog {}\nexport { Catalog };",
      "const Catalog = 1;\nexport { Catalog };",
      "const Q = 1;\nexport { Q as Catalog };",
      "function Q() {}\nexport { Q as Catalog };",
      "class Q {}\nexport { Q as Catalog };",
      "enum Q {}\nexport { Q as Catalog };",
      "namespace Q {}\nexport { Q as Catalog };",
      // export * as
      'export * as Catalog from "./one.ts";',
    ].map((code) => [code, "green"] as const),
    ...['export { Catalog } from "zod";', 'export { Q as Catalog } from "zod";', 'export * as Catalog from "zod";'].map((code) => [code, "outside"] as const),
    ...["zod", "./y.ts", "./gone.ts"].flatMap(imported).map((code) => [code, "unfit"] as const),
    ...[
      stars,
      // nothing that the resolution finds
      "export { Catalog };",
      'export { Catalog } from "./y.ts";',
      'export { Catalog as Catalog } from "./y.ts";',
      'export { Math as Catalog };',
      // a declaration that an import of the file binds too
      'import { Catalog } from "zod";\nconst Catalog = 1;\nexport { Catalog };',
    ].map((code) => [code, "unfit"] as const),
  ];
  /** How the entry takes `Catalog` from `x.ts` while it keeps the name; the first is the file as the entry itself. */
  const keeping = [undefined, 'export * from "./x.ts";\n', 'export { Catalog } from "./x.ts";\n'];

  /** A renaming at the entry over what `x.ts` gives as `Q` or as `default`. */
  const renamings: readonly (readonly ["Q" | "default", string, Ends])[] = [
    ["Q", "export type Q = 1;", "green"],
    ["Q", 'export { Catalog as Q } from "./one.ts";', "green"],
    ["Q", 'export * as Q from "./one.ts";', "green"],
    ["default", "export default class {}", "green"],
    ["default", "export default class Q {}", "green"],
    ["default", "export default abstract class {}", "green"],
    ["default", "export default function () {}", "green"],
    ["default", "export default async function Q() {}", "green"],
    ["default", "const Q = 1;\nexport { Q as default };", "green"],
    ["Q", 'export { Q } from "zod";', "unfit"],
    ["Q", 'export * from "zod";', "unfit"],
    ["Q", 'export * as Q from "zod";', "unfit"],
    ["Q", 'export * from "./y.ts";\nexport * from "./z.ts";', "unfit"],
    ["Q", 'import { Q } from "zod";\nexport { Q };', "unfit"],
    ["Q", "export type Other = 1;", "unfit"],
    ["default", "export default 1;", "unfit"],
    ["default", "export default () => 1;", "unfit"],
    ["default", "const Q = 1;\nexport default Q;", "unfit"],
    ["default", "const Q = 1;\nexport default (Q);", "unfit"],
    ["default", "const Q = 1;\nexport default Q as number;", "unfit"],
    ["default", 'import Q from "zod";\nexport default Q;', "unfit"],
    ["default", 'import { Q } from "./gone.ts";\nexport default Q;', "unfit"],
    ["default", 'import * as Q from "zod";\nexport default Q;', "unfit"],
    ["default", 'import { Q } from "zod";\nexport { Q as default };', "unfit"],
    ["default", "const Q = 1;\nexport = Q;", "unfit"],
    ["default", 'export { default } from "zod";', "unfit"],
    // a form that is not in the table is red (control)
    ["default", "export default interface Q {}", "unfit"],
  ];

  describe.each(each)("with %s", (_mark, entry) => {
    it.each(named)("ends as the table says, at the entry and through re-exports that keep the name: %j", (code, ends) => {
      const files = { ...both, ...beside("x", code), ...beside("y", "export type Q = 1;") };
      for (const taken of keeping) expect(three([FRAME], taken ?? `${code}\n`, [entry], files), taken).toEqual(verdict[ends]);
    });

    it.each(renamings)("ends as the table says, through a renaming of %s from a file: %j", (name, code, ends) => {
      const files = { ...both, ...beside("x", code), ...beside("y", "export type Q = 1;"), ...beside("z", "export type Q = 1;") };
      expect(three([FRAME], `export { ${name} as Catalog } from "./x.ts";\n`, [entry], files)).toEqual(verdict[ends]);
    });
  });

  it("names the export * of another module, and asks a list for the name, when only export * reaches it", () => {
    const files = beside("x", 'export * from "zod";\n');
    const report = (entry: Marks[number][number]) => three([FRAME], 'export * from "./x.ts";\n', [entry], files);
    expect(report(EXPR)).toEqual(red(`${THREE}: * is re-exported from zod, which is outside the module`));
    expect(report(listed(EXPR, "Catalog", "Term"))).toEqual(red(bookOnly(THREE, "Catalog"), `${EXPR} exports *, but no mark of it lists the name`));
    const twice = { ...files, ...beside("y", 'export * from "zod";\n') };
    expect(three([FRAME], 'export * from "./x.ts";\nexport * from "./y.ts";\n', [EXPR], twice)).toEqual(red(`${THREE}: * is re-exported from zod, which is outside the module`));
  });

  it("is red for an import that comes back to the file that is being read", () => {
    const code = 'export type Q = 1;\nexport type { Catalog } from "./x.ts";\n';
    const x = 'import type { Q } from "./index.ts";\nexport type { Q as Catalog };\n';
    expect(three([FRAME, "export type Q = 1;"], code, [EXPR], beside("x", x))).toEqual(unfit);
  });

  it.each([
    ["the frame is declared beyond the cycle", ["export type B = 1;"], "export type B = 1;\n", 'export * from "./index.ts";\nexport type Catalog = 1;\n'],
    ["the frame is declared at the entry", ["export type B = 1;"], "export type B = 1;\nexport type Catalog = 1;\n", 'export * from "./index.ts";\n'],
    ["a plain re-export comes back", ["export type B = 1;"], "export type B = 1;\n", 'export { B } from "./index.ts";\nexport type Catalog = 1;\n'],
  ])("is green for an export * cycle in which %s", (_what, lines, code, x) => {
    expect(three([FRAME, ...lines], `export * from "./x.ts";\n${code}`, [EXPR], beside("x", x))).toEqual(GREEN);
  });

  it("does not judge an import that is not exported", () => {
    expect(three(["export type B = 1;"], 'import zz = require("zod");\nexport type B = 1;\n')).toEqual(GREEN);
  });

  it("reads no file for an import, also beside export { }", () => {
    const code = 'import "./gone.ts";\nimport { Q } from "./away.ts";\nconst x = 1;\nexport { x as Catalog };\n';
    expect(three([FRAME], code)).toEqual(GREEN);
  });

  it("keeps the finding of ST-12b for an export of an import of a missing file, without frames", () => {
    const code = 'import { B } from "./gone.ts";\nexport { B };\n';
    expect(three(["export type B = 1;"], code)).toEqual(red(`${THREE}: B is not written in a form that can be compared`));
  });

  it("is red when one of two entries declares it and the other brings it through two export *", () => {
    const files = { [`tree/${EXTRA}`]: DECLARED, ...beside("one", DECLARED), ...beside("two", DECLARED) };
    expect(three([FRAME], stars, [EXTRA, EXPR], files)).toEqual(red(`${at(3, EXTRA, EXPR)}: Catalog is not written in a form that can be compared`));
  });
});

describe("a list that names a frame", () => {
  const one = (code: string) => three([FRAME], code, [listed(EXPR, "Catalog", "Term")]);

  it.each([
    ["a type alias", "export type Catalog = string;\n"],
    ["an interface", "export interface Catalog { readonly a: string }\n"],
    ["a class", "export class Catalog {}\n"],
    ["a function", "export function Catalog() {}\n"],
    ["a value without a type", "export const Catalog = /a/u;\n"],
    ["an arrow function", "export const Catalog = () => 1;\n"],
    ["a destructuring", "export const { Catalog } = { Catalog: 1 };\n"],
    ["a local export", "const Catalog = 1;\nexport { Catalog };\n"],
    ["a namespace", "export namespace Catalog { export const a = 1; }\n"],
  ])("is green for %s under the name", (_what, code) => {
    expect(one(code)).toEqual(GREEN);
  });

  it("is green for a re-export inside the module", () => {
    const beside = { "tree/compiler/expr/src/types.ts": "export type Catalog = string;\n" };
    expect(three([FRAME], 'export type { Catalog } from "./types.ts";\n', [listed(EXPR, "Catalog", "Term")], beside)).toEqual(GREEN);
  });

  it("is red for a name that the entry does not export", () => {
    expect(one("type Catalog = string;\n")).toEqual(red(bookOnly(THREE, "Catalog")));
  });

  it("is red for a re-export across modules", () => {
    expect(one('export type { Catalog } from "p";\n')).toEqual(red(`${THREE}: Catalog is re-exported from p, which is outside the module`));
  });

  it("asks only the names of the list", () => {
    expect(three([FRAME], "export type Catalog = string;\n", [listed(EXPR, "Catalog")])).toEqual(red(`${EXPR} exports Term, but no mark of it lists the name`));
  });

  it("reds a frame that the entry exports and no list of its path has", () => {
    const report = three([FRAME], "export type Catalog = string;\nexport type Table = string;\n", [listed(EXPR, "Catalog", "Term")]);
    expect(report).toEqual(red(`${EXPR} exports Table, but no mark of it lists the name`));
  });

  it("asks each listed frame of the entry that lists it, also when an entry without a list exports it", () => {
    const report = three([FRAME], "", [EXTRA, listed(EXPR, "Catalog")], { [`tree/${EXTRA}`]: "export type Catalog = string;\n", [`tree/${EXPR}`]: EMPTY });
    expect(report).toEqual(red(bookOnly(at(3, EXTRA, EXPR), "Catalog"), bookOnly(at(3, EXTRA, EXPR), "Term")));
  });

  it("does not say that it is in the book only beside an entry whose list does not have it", () => {
    const report = three([FRAME], "", [listed(EXPR, "Catalog", "Term"), listed(EXTRA, "Table")], {
      [`tree/${EXTRA}`]: "export type Catalog = string;\nexport type Table = string;\n",
    });
    expect(report).toEqual(red(`${EXTRA} exports Catalog, but no mark of it lists the name`));
  });

  it("is red for a listed name that neither a frame line nor a declaration gives", () => {
    expect(three([FRAME], "export type Catalog = string;\nexport type Nope = string;\n", [listed(EXPR, "Catalog", "Nope", "Term")])).toEqual(red(notInSection(THREE, "Nope")));
  });
});

describe("the owner of a frame name", () => {
  const CATALOG = "export type Catalog = string;\n";

  it("is red for a module with no section that declares it", () => {
    expect(three([FRAME], "", [EXPR], { [`tree/${BASE_INDEX}`]: CATALOG })).toEqual(
      red(notOwner(THREE, "Catalog", BASE_INDEX), unmarked(BASE_INDEX, "Catalog")),
    );
  });

  it("is green for the module of the declaring section (control)", () => {
    expect(three([FRAME], CATALOG)).toEqual(GREEN);
  });

  it("is green when the module of each declaring section exports it", () => {
    const book = bookOf(`${SECTION_1}\n// [frame] Catalog:`, SECTION_2, framed(FRAME), { 1: [FINDINGS], 3: [EXPR] });
    const report = check({ files: { "book.md": book, [`tree/${FINDINGS}`]: `${CATALOG}export interface SourceLoc { readonly file: string; readonly line?: number }\nexport type Severity = 'error' | 'warning';\nexport function hasError(findings: readonly Severity[]): boolean { return true; }\n`, [`tree/${ARTIFACT}`]: EMPTY, [`tree/${EXPR}`]: `${TERM}${CATALOG}` } });
    expect(report).toEqual(GREEN);
  });

  it("is not named while a declaring section has a list without the name", () => {
    expect(three([FRAME], "", [listed(EXPR, "Term")], { [`tree/${EXPR}`]: TERM, [`tree/${BASE_INDEX}`]: CATALOG })).toEqual(red(unmarked(BASE_INDEX, "Catalog")));
  });
});

describe("a section without a mark", () => {
  const unread = (lines: readonly string[], files: Readonly<Record<string, string>> = {}) =>
    check({ files: { "book.md": bookOf(SECTION_1, SECTION_2, framed(...lines)), ...files } });

  it.each([
    ["a frame line", FRAME],
    ["a line that is not one", "// [frame] A"],
    ["an indented one", "  // [frame] A:"],
  ])("is green with %s", (_what, line) => {
    expect(unread([line])).toEqual(GREEN);
  });

  it("owns nothing by a frame line", () => {
    const report = unread([FRAME], { [`tree/${BASE_INDEX}`]: "export type Catalog = string;\n" });
    expect(report).toEqual(red(unmarked(BASE_INDEX, "Catalog")));
  });

  it("does not own a frame that a marked section declares too", () => {
    const book = bookOf(SECTION_1, `${SECTION_2}\n${FRAME}`, framed(FRAME), { 1: [FINDINGS], 3: [EXPR] });
    const report = check({ files: { "book.md": book, [`tree/${ARTIFACT}`]: EMPTY, [`tree/${EXPR}`]: TERM, [`tree/${BASE_INDEX}`]: "export type Catalog = string;\n" } });
    expect(report).toEqual(red(notOwner(THREE, "Catalog", BASE_INDEX), unmarked(BASE_INDEX, "Catalog")));
  });
});

describe("red: a line that starts as a frame line and does not have its form", () => {
  it.each([
    ["no colon", "// [frame] A"],
    ["text after the colon", "// [frame] A: one interface per name"],
    ["a space after the colon", "// [frame] A: "],
    ["a comma before the colon", "// [frame] A,:"],
    ["a comma and a space before the colon", "// [frame] A, :"],
    ["no space after the comma", "// [frame] A,B:"],
    ["two spaces after the comma", "// [frame] A,  B:"],
    ["a space before the colon", "// [frame] A :"],
    ["two spaces after the tag", "// [frame]  A:"],
    ["no space after the tag", "// [frame]A:"],
    ["a name that is not an identifier", "// [frame] A-B:"],
    ["a name that starts with a digit", "// [frame] 1A:"],
    ["a name with a space", "// [frame] A B:"],
    ["no name", "// [frame] :"],
    ["nothing", "// [frame]"],
    ["only a colon", "// [frame]:"],
    ["an indent of spaces", "  // [frame] A:"],
    ["an indent of a tab", "\t// [frame] A:"],
    ["an indent of a line that is wrong too", "  // [frame] A"],
  ])("names the section and the line: %s", (_what, line) => {
    expect(three([line], "")).toEqual(red(notFrame(THREE, line)));
  });

  it.each(["  // [frame] Catalog:", "// [frame] Catalog: "])("does not declare the names of %j either", (line) => {
    expect(three([line], "", [listed(EXPR, "Catalog", "Term")])).toEqual(red(notFrame(THREE, line), notInSection(THREE, "Catalog")));
  });

  it("does not declare its names", () => {
    const line = "// [frame] Catalog: one";
    expect(three([line], "export type Catalog = string;\n")).toEqual(red(notFrame(THREE, line), codeOnly(THREE, "Catalog")));
    expect(three([line], "export type Catalog = string;\n", [listed(EXPR, "Catalog", "Term")])).toEqual(red(notFrame(THREE, line), notInSection(THREE, "Catalog")));
  });
});

describe("lines that are no frame lines", () => {
  it.each([
    ["a comment after a statement", "export type Local = string; // [frame] A"],
    ["a doc comment", "/** [frame] A */"],
    ["a doc comment that says it in a line of its own", "/**\n * // [frame] A\n */"],
    ["a comment without a space", "//[frame] A"],
    ["three slashes", "/// [frame] A"],
  ])("is not read: %s", (_what, line) => {
    expect(three([line], line.startsWith("export") ? "export type Local = string;\n" : "")).toEqual(GREEN);
  });

  it("is not read outside a ts block", () => {
    const book = `${bookOf(SECTION_1, SECTION_2, SECTION_3, { ...MARKS, 3: [EXPR] })}\n// [frame] A\n\n\`\`\`text\n// [frame] B\n\`\`\`\n`;
    expect(check({ files: { "book.md": book, [`tree/${EXPR}`]: TERM } })).toEqual(GREEN);
  });
});

describe("the order of the findings of the lines that are not frame lines", () => {
  const one = "// [frame] Zed";
  const two = "// [frame] Abc";

  it("is by the section, then before the names of the section, in the order of the book", () => {
    const book = `${bookOf(`${SECTION_1}\n${one}`, SECTION_2, `${SECTION_3}\n${one}\n${two}`, { ...MARKS, 3: [EXPR] })}\n\`\`\`ts\n// [frame] Mid\n\`\`\`\n`;
    const report = check({
      files: {
        "book.md": book,
        [`tree/${EXPR}`]: `export type Aaa = string;\n`,
        [`tree/${FINDINGS}`]: "export type Aaa = string;\n",
      },
    });
    expect(report.out.split("\n").filter((line) => /frame line|Aaa/u.test(line))).toEqual([
      `book: ${notFrame(at(1, FINDINGS), one)}`,
      `book: ${codeOnly(at(1, FINDINGS), "Aaa")}`,
      `book: ${notFrame(at(3, EXPR), one)}`,
      `book: ${notFrame(at(3, EXPR), two)}`,
      `book: ${notFrame(at(3, EXPR), "// [frame] Mid")}`,
      `book: ${codeOnly(at(3, EXPR), "Aaa")}`,
    ]);
    expect(report.code).toBe(1);
  });

  it("names every mark of the section", () => {
    const report = three([one], "", [EXPR, EXTRA], { [`tree/${EXTRA}`]: EMPTY });
    expect(report).toEqual(red(notFrame(at(3, EXPR, EXTRA), one)));
  });

  it("says a line twice when it stands twice", () => {
    expect(three([one, one], "")).toEqual(red(notFrame(THREE, one), notFrame(THREE, one)));
  });
});

describe("a mark inside the frame text is not one", () => {
  it("is green for a Landed: line inside a ts block of a frame (control)", () => {
    expect(three([`/*\n${mark(EXPR)}\n*/`], "")).toEqual(GREEN);
  });
});
