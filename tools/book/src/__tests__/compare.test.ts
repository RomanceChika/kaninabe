import { describe, expect, it } from "vitest";
import { ARTIFACT, CODE_1, CODE_2, EMPTY, EXPR, EXTRA, FINDINGS, GREEN, MARKS, MODULES, SECTION_1, SECTION_2, SECTION_3, at, bookOf, check, edit, mark, marked, red, type Marks } from "./support.ts";

const ONE = at(1, FINDINGS);
const differs = (name: string): string => `${ONE}: ${name} differs between the book and the code`;
const code1 = (from: string, to: string) => check({ files: { [`tree/${FINDINGS}`]: edit(CODE_1, from, to) } });
const book1 = (from: string, to: string) => check({ files: { "book.md": bookOf(edit(SECTION_1, from, to)) } });

describe("the marked entries agree with their sections", () => {
  it("is green when they do (a function with a body in the code, and without one in the book)", () => {
    expect(check()).toEqual(GREEN);
  });
});

describe("red: the code and the book differ", () => {
  it("names a member that is in the code only", () => {
    expect(code1("readonly line?: number", "readonly line?: number; readonly owner?: string")).toEqual(red(differs("SourceLoc")));
  });

  it("names a member that is in the book only", () => {
    expect(book1("line?: number", "line?: number; pointer?: string")).toEqual(red(differs("SourceLoc")));
  });

  it("names a declaration that has the same name and a different text", () => {
    expect(code1("'error' | 'warning'", "'error' | 'info'")).toEqual(red(differs("Severity")));
    const more = "export interface SourceLoc { readonly extra: string }\n";
    for (const text of [`${CODE_1}${more}`, `${more}${CODE_1}`]) expect(check({ files: { [`tree/${FINDINGS}`]: text } })).toEqual(red(differs("SourceLoc")));
    expect(code1("export type Severity", "export class SourceLoc { run(): void {} }\nexport type Severity")).toEqual(red(`${ONE}: SourceLoc is not written in a form that can be compared`));
  });

  it("names a function whose signature differs, and not one whose body differs (control)", () => {
    expect(code1("findings: readonly Severity[]", "findings: readonly string[]")).toEqual(red(differs("hasError")));
    expect(code1("return findings.includes('error');", "return findings.length > 0;")).toEqual(GREEN);
  });

  it("names a declaration that the entry exports and its section does not have", () => {
    expect(code1("export type Severity", "export type Extra = string;\nexport type Severity")).toEqual(red(`${ONE}: Extra is exported by the code but not by the book`));
  });

  it("is green when the declaration that the book does not have is not exported (control)", () => {
    expect(code1("export type Severity", "type Extra = string;\nexport type Severity")).toEqual(GREEN);
  });

  it("names a declaration that the section exports and the entry does not", () => {
    expect(code1("export type Severity", "type Severity")).toEqual(red(`${ONE}: Severity is in the book but not exported by the code`));
  });

  it("does not ask for a declaration that the book does not export (control)", () => {
    expect(book1("export type Severity", "type Local = string;\nexport type Severity")).toEqual(GREEN);
  });

  it("compares the second section with the entry of its own unit", () => {
    const report = check({ files: { [`tree/${ARTIFACT}`]: edit(CODE_2, "readonly at: SourceLoc", "readonly at: string") } });
    expect(report).toEqual(red(`${at(2, ARTIFACT)}: Note differs between the book and the code`));
  });
});

describe("comments and spacing do not count", () => {
  it("is green when only the comments and the spacing of the code differ", () => {
    expect(code1("export type Severity = 'error' | 'warning';", "/** how bad */\nexport type Severity   =\n  'error'  /* e */ | 'warning' ; // w")).toEqual(GREEN);
  });

  it("is green when only the comments and the spacing of the book differ", () => {
    expect(book1("// where", "// somewhere else\n\n")).toEqual(GREEN);
  });
});

describe("the quote style is not compared", () => {
  it("is green when the code writes with double quotes what the book writes with single quotes", () => {
    expect(code1("'error' | 'warning'", '"error" | "warning"')).toEqual(GREEN);
  });

  it("is red when the value of a string differs, whatever the quotes (control)", () => {
    expect(code1("'error' | 'warning'", '"error" | "info"')).toEqual(red(differs("Severity")));
    expect(code1("'error' | 'warning'", "'error' | 'warn ing'")).toEqual(red(differs("Severity")));
  });
});

describe("K1: readonly is added to the book side", () => {
  const written = `export interface Shape {
  tags: string[];
  pair: [string, number];
  index: Map<string, number>;
  seen: Set<string>;
  nested: { id: string }[];
  list(dir: string): string[];
  more: Array<string>;
}
export function all(items: readonly string[]): string[];`;
  const code = `export interface Shape {
  readonly tags: readonly string[];
  readonly pair: readonly [string, number];
  readonly index: ReadonlyMap<string, number>;
  readonly seen: ReadonlySet<string>;
  readonly nested: readonly { readonly id: string }[];
  list(dir: string): readonly string[];
  readonly more: ReadonlyArray<string>;
}
export function all(items: readonly string[]): readonly string[] { return items; }
`;
  const shape = (entry: string) => check({ files: { "book.md": bookOf(`${SECTION_1}\n${written}`), [`tree/${FINDINGS}`]: `${CODE_1}${entry}` } });

  it("is green when the code writes readonly on every property, array, tuple, map and set, and the book omits it", () => {
    expect(shape(code)).toEqual(GREEN);
    expect(book1("file: string", "readonly file: string")).toEqual(GREEN); // already written: added once
  });

  it.each([
    ["a property", "readonly tags:", "tags:", "Shape"],
    ["an array", "tags: readonly string[]", "tags: string[]", "Shape"],
    ["a tuple", "readonly [string, number]", "[string, number]", "Shape"],
    ["a map", "ReadonlyMap<", "Map<", "Shape"],
    ["a set", "ReadonlySet<", "Set<", "Shape"],
    ["a property of a nested object", "{ readonly id: string }", "{ id: string }", "Shape"],
    ["the array that a function returns", "): readonly string[] { return", "): string[] { return", "all"],
  ])("is red when the code omits readonly on %s", (_what, from, to, name) => {
    expect(shape(edit(code, from, to))).toEqual(red(differs(name)));
  });
});

describe("a type name has its owner in each section that declares it", () => {
  const PLAN = "compiler/plan/src/index.ts";
  const modules = edit(MODULES, "]}]}", ']},{"name":"plan","dir":"compiler/plan","units":[]}]}');
  const marks = { ...MARKS, 3: [EXPR] };
  const TERM = "export type Term = { readonly op: string };\n";
  const SEVERITY = "export type Severity = number;\n";
  const twice = bookOf(SECTION_1, SECTION_2, `${SECTION_3}\nexport type Severity = number;`, marks);
  const owned = (plan: string) => check({ files: { "book.md": twice, "m.json": modules, [`tree/${EXPR}`]: `${TERM}${SEVERITY}`, [`tree/${PLAN}`]: plan } });

  it("is green when the module of each declaring section exports it, each in the text of its own section", () => {
    expect(owned(EMPTY)).toEqual(GREEN);
    expect(check({ files: { "book.md": marked({ ...MARKS, 3: [EXPR, PLAN] }), "m.json": modules, [`tree/${EXPR}`]: TERM, [`tree/${PLAN}`]: TERM } })).toEqual(GREEN);
  });

  it("is red when a module with no declaring section exports it", () => {
    const report = owned("export type Severity = number;\n");
    expect(report.code).toBe(1);
    expect(report.out).toContain(`Severity is exported by ${PLAN}, which is not its owner\n`);
  });

  it("names the name, the section that declares it and the entry that exports it", () => {
    const report = check({ files: { "book.md": marked(marks), [`tree/${EXPR}`]: `${TERM}export interface SourceLoc { readonly file: string; readonly line?: number }\n` } });
    expect(report.code).toBe(1);
    expect(report.out).toContain(`book: ${at(1, FINDINGS)}: SourceLoc is exported by ${EXPR}, which is not its owner\n`);
  });

  it("is green when the other module only imports the name and uses it (control)", () => {
    const uses = 'import type { SourceLoc } from "../../base/src/findings/index.ts";\ntype Local = SourceLoc;\n';
    expect(check({ files: { "book.md": marked(marks), [`tree/${EXPR}`]: `${uses}${TERM}` } })).toEqual(GREEN);
  });
});

describe("a function name has its owner too", () => {
  const TERM = "export type Term = { readonly op: string };\n";
  const HAS = "function hasError(): boolean {\n  return false;\n}\n";
  const other = (more: string) => check({ files: { "book.md": marked({ ...MARKS, 3: [EXPR] }), [`tree/${EXPR}`]: `${TERM}${more}` } });

  it("is red when a module with no declaring section exports it", () => {
    const report = other(`export ${HAS}`);
    expect(report.code).toBe(1);
    expect(report.out).toContain(`book: ${at(1, FINDINGS)}: hasError is exported by ${EXPR}, which is not its owner\n`);
    for (const decl of ["export enum K { A }", "export class K {}"]) expect(check({ files: { "book.md": bookOf(`${SECTION_1}\n${decl}`), [`tree/${EXPR}`]: decl } }).out).toContain(`K is exported by ${EXPR}, which is not its owner\n`);
  });

  it("is green when that module does not export it (control)", () => {
    expect(other(HAS)).toEqual(GREEN);
  });
});

describe("the owner of a name is named only when every declaring section has a mark", () => {
  it("is red by the comparison, not by the owner, for a name that only a section without a mark declares", () => {
    const report = check({ files: { [`tree/${FINDINGS}`]: `${CODE_1}export type Term = { readonly op: string };\n` } });
    expect(report).toEqual(red(`${at(1, FINDINGS)}: Term is exported by the code but not by the book`));
  });

  it("does not name the owner while one of the declaring sections has no mark, and names it once all have (control)", () => {
    const SEVERITY = "export type Severity = 'error' | 'warning';\n";
    const TERM = "export type Term = { readonly op: string };\n";
    const owned = (marks: Marks, artifact: string) =>
      check({ files: { "book.md": bookOf(SECTION_1, `${SECTION_2}\n${SEVERITY}`, SECTION_3, marks), [`tree/${ARTIFACT}`]: artifact, [`tree/${EXPR}`]: `${TERM}${SEVERITY}` } });
    const extra = `${at(3, EXPR)}: Severity is exported by the code but not by the book`;
    expect(owned({ 1: [FINDINGS], 3: [EXPR] }, EMPTY)).toEqual(red(extra));
    expect(owned({ ...MARKS, 3: [EXPR] }, `${CODE_2}${SEVERITY}`)).toEqual(red(`${ONE}: Severity is exported by ${EXPR}, which is not its owner`, extra));
  });
});

describe("the contract file of a section is the union of its marked entries", () => {
  const BLOCK = "export type A = string;\nexport type B = number;";
  const A = "export type A = string;\n";
  const B = "export type B = number;\n";
  const union = (entries: readonly string[], second: string) =>
    check({ files: { "book.md": bookOf(SECTION_1, SECTION_2, BLOCK, { ...MARKS, 3: entries }), [`tree/${EXTRA}`]: A, [`tree/${EXPR}`]: second } });
  const missing = `${at(3, EXTRA)}: B is in the book but not exported by the code`;

  it("is green when each entry exports a part and both are marked", () => {
    expect(union([EXTRA, EXPR], B)).toEqual(GREEN);
  });

  it("is red when only the first is marked and the second is empty", () => {
    expect(union([EXTRA], EMPTY)).toEqual(red(missing));
  });

  it("is red when only the first is marked and the second exports without a mark", () => {
    expect(union([EXTRA], B)).toEqual(red(missing, `${EXPR} exports B, but no section of the book marks it as landed`));
  });

  it("is red when the entry read last has the text of the book and an earlier one another text", () => {
    expect(union([EXPR, EXTRA], `export type A = number;\n${B}`)).toEqual(red(`${at(3, EXPR, EXTRA)}: A differs between the book and the code`));
    expect(union([EXTRA, EXPR], `export type A = number;\n${B}`)).toEqual(red(`${at(3, EXTRA, EXPR)}: A differs between the book and the code`));
    for (const both of [[EXTRA, EXPR], [EXPR, EXTRA]]) {
      expect(union(both, `${B}export type C = string;\n`)).toEqual(red(`${at(3, ...both)}: C is exported by the code but not by the book`));
      expect(union(both, `${B}export type { A } from "p";\n`)).toEqual(red(`${at(3, ...both)}: A is re-exported from p, which is outside the module`));
    }
  });
});

describe("a value: the name and the written type, and the initialiser when the book writes one", () => {
  const value = (book: string, code: string) => check({ files: { "book.md": bookOf(`${SECTION_1}\n${book}`), [`tree/${FINDINGS}`]: `${CODE_1}${code}\n` } });
  const unfit = (name: string) => red(`${ONE}: ${name} is not written in a form that can be compared`);
  const TYPED = "export const P: RegExp;";
  const FIXED = "export const V = 1 as const;";

  it("is green when the book writes no initialiser and the code has one", () => {
    expect(value(TYPED, "export const P: RegExp = /a/u;")).toEqual(GREEN);
    const P = "export const P: RegExp = /a/u;"; // a value has no owner
    expect(check({ files: { "book.md": bookOf(`${SECTION_1}\n${TYPED}`), [`tree/${FINDINGS}`]: `${CODE_1}${P}`, [`tree/${EXPR}`]: P } })).toEqual(red(`${EXPR} exports P, but no section of the book marks it as landed`));
  });

  it("is red when the written type differs", () => {
    expect(value(TYPED, 'export const P: string = "a";')).toEqual(red(differs("P")));
    expect(value(TYPED, "export let P: RegExp;")).toEqual(red(differs("P")));
  });

  it("is red when the code writes no type and the book no initialiser", () => {
    expect(value(TYPED, "export const P = /a/u;")).toEqual(unfit("P"));
    expect(value("export const F: () => void;", "export const F: () => void = () => undefined;")).toEqual(unfit("F"));
  });

  it("is green when the code writes the initialiser that the book writes", () => {
    expect(value(FIXED, FIXED)).toEqual(GREEN);
  });

  it("is red when the code writes another initialiser and no type", () => {
    expect(value(FIXED, "export const V = 2 as const;")).toEqual(unfit("V"));
  });

  it("compares the initialiser that the book writes beside a type", () => {
    const both = "export const N: number = 1;";
    expect(value(both, both)).toEqual(GREEN);
    expect(value(both, "export const N: number = 2;")).toEqual(red(differs("N")));
    expect(value(both, "export const N: number = 1, R: number = 2;")).toEqual(red(`${ONE}: R is exported by the code but not by the book`));
  });

  it("does not count the lines of an initialiser", () => {
    expect(value("export const O = { a: [1, 2] } as const;", "export const O = {\n  a: [\n    1,\n    2\n  ]\n} as const;")).toEqual(GREEN);
  });
});

describe("K1 does not add readonly to other forms", () => {
  const form = (book: string, code: string) => check({ files: { "book.md": bookOf(`${SECTION_1}\n${book}`), [`tree/${FINDINGS}`]: `${CODE_1}${code}\n` } });

  it("is red when the code writes readonly on an index signature and the book does not", () => {
    const book = "export type Index = { [k: string]: string };";
    expect(form(book, "export type Index = { [k: string]: string };")).toEqual(GREEN);
    expect(form(book, "export type Index = { readonly [k: string]: string };")).toEqual(red(differs("Index")));
  });

  it("adds it to a tuple and not to its rest element", () => {
    const book = "export type Rest = [string, ...number[]];";
    expect(form(book, "export type Rest = readonly [string, ...number[]];")).toEqual(GREEN);
    expect(form(book, "export type Rest = readonly [string, ...(readonly number[])];")).toEqual(red(differs("Rest")));
    expect(form("export type Named = [a: string, ...b: number[]];", "export type Named = readonly [a: string, ...b: number[]];")).toEqual(GREEN);
  });

  it("does not add it to a rest parameter", () => {
    const book = "export function all(...items: string[]): void;";
    expect(form(book, "export function all(...items: string[]): void {}")).toEqual(GREEN);
    expect(form(book, "export function all(...items: readonly string[]): void {}")).toEqual(red(differs("all")));
    expect(form("export function all(...v: { a: string }[]): void;", "export function all(...v: { readonly a: string }[]): void {}")).toEqual(GREEN);
  });
});

describe("the range of a section", () => {
  const more = ["### more", "", mark(EXPR), "", "```ts", "export type B = number;", "```", ""].join("\n");
  const book = `${bookOf(SECTION_1, SECTION_2, "export type A = string;")}\n${more}`;
  const range = (code: string) => check({ files: { "book.md": book, [`tree/${EXPR}`]: code } });

  it("reads every ts block and a mark below a ### heading as the section's", () => {
    expect(range("export type A = string;\nexport type B = number;\n")).toEqual(GREEN);
    expect(range("export type A = string;\n")).toEqual(red(`${at(3, EXPR)}: B is in the book but not exported by the code`));
  });
});

describe("what a ts block exports is not passed over", () => {
  const form = (book: string, code: string) => check({ files: { "book.md": bookOf(`${SECTION_1}\n${book}`), [`tree/${FINDINGS}`]: `${CODE_1}${code}\n` } });
  const missing = (name: string) => red(`${ONE}: ${name} is in the book but not exported by the code`);

  it("is red for two texts under one name, even when the code writes both, and takes one text written twice as one", () => {
    const both = "export function f(a: string): void;\nexport function f(a: number): void;";
    expect(form(both, both)).toEqual(red(`${ONE}: f is not written in a form that can be compared`));
    expect(form(both, "export function f(a: number): void {}")).toEqual(red(`${ONE}: f is not written in a form that can be compared`));
    expect(form("export const E: A; // one\nexport const E: A; // two", "export const E: A = a;")).toEqual(GREEN);
  });

  it("is red for a re-export across modules in the book, whether the entry writes it or not", () => {
    const line = 'export { a } from "@x/y";';
    expect(form(line, "")).toEqual(missing("a"));
    expect(form(line, line)).toEqual(red(`${ONE}: a is re-exported from @x/y, which is outside the module`));
    expect(form('export * from "@x/y";', "")).toEqual(missing("*"));
  });

  it("is red for a class of the book that the entry does not export", () => {
    expect(form("export class E extends Error {}", "")).toEqual(missing("E"));
  });

  it("is red for export default in the book", () => {
    expect(form("export default 1;", "")).toEqual(missing("default"));
    expect(form("export default function f(): void;", "export function f(): void {}")).toEqual(red(`${ONE}: f is not written in a form that can be compared`));
  });
});
