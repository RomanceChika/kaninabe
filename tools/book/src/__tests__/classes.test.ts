import { describe, expect, it } from "vitest";
import { EXPR, GREEN, MARKS, SECTION_1, SECTION_2, SECTION_3, at, bookOf, check, listed, red, type Marks } from "./support.ts";

const WHERE = at(3, EXPR);
const differs = (name: string): string => `${WHERE}: ${name} differs between the book and the code`;
const unfit = (name: string): string => `${WHERE}: ${name} is not written in a form that can be compared`;
const TERM = "export type Term = { readonly op: string };\n";

/** Section 3 declares `block` beside `Term`, and the entry of `expr` holds `code` beside it. */
const run = (block: string, code: string, entries: Marks[number] = [EXPR]) =>
  check({ files: { "book.md": bookOf(SECTION_1, SECTION_2, `${SECTION_3}\n${block}`, { ...MARKS, 3: entries }), [`tree/${EXPR}`]: `${TERM}${code}\n` } });

const BOOK = "export class DbError extends Error { commit: 'yes' | 'no' }";
const PLAIN = 'export class DbError extends Error { readonly commit: "yes" | "no"; }';

describe("a class of the book and a class of the code", () => {
  it.each([
    ["the property as the book writes it, with readonly (K1)", PLAIN],
    ["a property with public", 'export class DbError extends Error { public readonly commit: "yes" | "no"; }'],
    ["a constructor whose body and plain parameters are not compared", 'export class DbError extends Error { readonly commit: "yes" | "no";\n  constructor(message: string, commit: "yes" | "no") { super(message); this.commit = commit; } }'],
    ["a parameter property with readonly", 'export class DbError extends Error { constructor(readonly commit: "yes" | "no") { super(); } }'],
    ["a parameter property with public readonly", 'export class DbError extends Error { constructor(message: string, public readonly commit: "yes" | "no") { super(message); } }'],
    ["a parameter property with a default", 'export class DbError extends Error { constructor(readonly commit: "yes" | "no" = "no") { super(); } }'],
    ["comments and the initialiser of a typed property", 'export class DbError extends Error { /** c */ readonly commit: "yes" | "no" = "no"; // d\n}'],
  ])("is green for %s", (_what, code) => {
    expect(run(BOOK, code)).toEqual(GREEN);
  });

  it("is green for a class with no member and for no extends", () => {
    expect(run("export class E extends Error {}", "export class E extends Error {}")).toEqual(GREEN);
    expect(run("export class E {}", "export class E { constructor(x: number) { void x; } }")).toEqual(GREEN);
  });

  it("does not compare the order of the properties", () => {
    const book = "export class E { a: string; b: number }";
    expect(run(book, "export class E { readonly b: number; readonly a: string }")).toEqual(GREEN);
    expect(run(book, "export class E { readonly b: number; constructor(readonly a: string) {} }")).toEqual(GREEN);
    expect(run(book, "export class E { constructor(readonly b: number, readonly a: string) {} }")).toEqual(GREEN);
  });

  it("compares a class that a list names", () => {
    expect(run(BOOK, PLAIN, [listed(EXPR, "DbError", "Term")])).toEqual(GREEN);
    expect(run(BOOK, "export class DbError extends Error {}", [listed(EXPR, "DbError", "Term")])).toEqual(red(differs("DbError")));
  });

  it("adds readonly to the property of a class of the book in every place of K1", () => {
    const book = "export class E { tags: string[]; index: Map<string, number>; items: { a: string }[] }";
    const code = "export class E { readonly tags: readonly string[]; readonly index: ReadonlyMap<string, number>; readonly items: readonly { readonly a: string }[] }";
    expect(run(book, code)).toEqual(GREEN);
    expect(run(book, code.replace("readonly tags:", "tags:"))).toEqual(red(differs("E")));
    expect(run(book, code.replace("readonly string[]", "string[]"))).toEqual(red(differs("E")));
  });

  it("keeps a readonly that the book writes", () => {
    expect(run("export class E { readonly a: string }", "export class E { readonly a: string }")).toEqual(GREEN);
  });

  it("compares ?", () => {
    const book = "export class E { hint?: string }";
    expect(run(book, "export class E { readonly hint?: string }")).toEqual(GREEN);
    expect(run(book, "export class E { constructor(readonly hint?: string) {} }")).toEqual(GREEN);
    expect(run(book, "export class E { readonly hint: string }")).toEqual(red(differs("E")));
    expect(run("export class E { hint: string }", "export class E { readonly hint?: string }")).toEqual(red(differs("E")));
    expect(run("export class E { hint: string }", "export class E { constructor(readonly hint?: string) {} }")).toEqual(red(differs("E")));
  });
});

describe("red: classes that differ", () => {
  it.each([
    ["another extends", PLAIN.replace("extends Error", "extends TypeError")],
    ["no extends", PLAIN.replace(" extends Error", "")],
    ["a property only in the code", PLAIN.replace("}", "readonly more: string; }")],
    ["a property only in the book", "export class DbError extends Error {}"],
    ["another type", PLAIN.replace('"no"', '"maybe"')],
    ["another name of the property", PLAIN.replace("commit:", "committed:")],
    ["a property without readonly", PLAIN.replace("readonly ", "")],
    ["a parameter property without readonly", 'export class DbError extends Error { constructor(public commit: "yes" | "no") { super(); } }'],
    ["a parameter property that the book does not have", 'export class DbError extends Error { readonly commit: "yes" | "no"; constructor(readonly more: string) { super(); } }'],
    ["a parameter property of another type", "export class DbError extends Error { constructor(readonly commit: string) { super(); } }"],
  ])("names %s", (_what, code) => {
    expect(run(BOOK, code)).toEqual(red(differs("DbError")));
  });

  it("names another type argument of extends", () => {
    const of = (type: string): string => `export class E extends B<${type}> {}`;
    expect(run(of("string"), of("number"))).toEqual(red(differs("E")));
    expect(run(of("string"), of("string"))).toEqual(GREEN);
  });

  it("names an extends that the book does not have", () => {
    expect(run("export class E {}", "export class E extends Error {}")).toEqual(red(differs("E")));
  });

  it("takes a parameter with public and no readonly as a property", () => {
    expect(run("export class E {}", "export class E { constructor(public a: string) {} }")).toEqual(red(differs("E")));
    expect(run("export class E {}", "export class E { constructor(a: string) { void a; } }")).toEqual(GREEN);
  });

  it("takes a parameter with override, alone or combined, as a property", () => {
    const code = (modifiers: string): string => `export class E extends B { constructor(${modifiers} a: string) { super(); } }`;
    expect(run("export class E extends B {}", code("override"))).toEqual(red(differs("E")));
    // K1 adds readonly to the property of the book, so the code writes it.
    expect(run("export class E extends B { a: string }", code("override"))).toEqual(red(differs("E")));
    expect(run("export class E extends B { a: string }", code("override readonly"))).toEqual(GREEN);
    expect(run("export class E extends B { a: string }", code("public override readonly"))).toEqual(GREEN);
    expect(run("export class E extends B {}", code("public override readonly"))).toEqual(red(differs("E")));
  });

  it("does not let a stray ; change anything", () => {
    expect(run("export class E { a: string }", "export class E { ; readonly a: string; ; }")).toEqual(GREEN);
  });

  it("names both names when the classes have different names", () => {
    expect(run("export class E {}", "export class F {}")).toEqual(
      red(`${WHERE}: E is in the book but not exported by the code`, `${WHERE}: F is exported by the code but not by the book`),
    );
  });
});

describe("red: a class of the book that is not in the comparable form", () => {
  it.each([
    ["a constructor", "export class E { constructor(a: string); }"],
    ["a constructor with a parameter property", "export class E { constructor(readonly a: string); }"],
    ["a method", "export class E { run(): void; }"],
    ["a static property", "export class E { static a: string }"],
    ["a static method", "export class E { static run(): void; }"],
    ["a private property", "export class E { private a: string }"],
    ["a # member", "export class E { #a: string }"],
    ["abstract", "export abstract class E {}"],
    ["implements", "export class E implements I {}"],
    ["a type parameter", "export class E<T> {}"],
  ])("names %s, even when the code writes the same", (_what, book) => {
    expect(run(book, book)).toEqual(red(unfit("E")));
  });
});

describe("red: a class of the code that is not in the comparable form", () => {
  it.each([
    ["a public method", "export class E { run(): void {} }"],
    ["a method with public", "export class E { public run(): void {} }"],
    ["a static property", "export class E { static readonly a: string = 'a' }"],
    ["a static method", "export class E { static run(): void {} }"],
    ["a get accessor", "export class E { get a(): string { return 'a'; } }"],
    ["a set accessor", "export class E { set a(v: string) { void v; } }"],
    ["a property with accessor", "export class E { accessor a: string = 'a' }"],
    ["abstract", "export abstract class E {}"],
    ["a type parameter", "export class E<T> {}"],
    ["implements", "export class E implements I {}"],
  ])("names %s", (_what, code) => {
    expect(run("export class E {}", code)).toEqual(red(unfit("E")));
  });

  it.each([
    ["a property", "export class E { readonly a = 'a' }"],
    ["a parameter property", "export class E { constructor(readonly a = 'a') {} }"],
  ])("is red for %s whose type is not written", (_what, code) => {
    expect(run("export class E { a: string }", code)).toEqual(red(unfit("E")));
  });

  it("is green for the same class without it (control)", () => {
    expect(run("export class E {}", "export class E {}")).toEqual(GREEN);
  });
});
