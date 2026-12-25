import { describe, expect, it } from "vitest";
import { SILENT, lint } from "./support.ts";

const table = (code: string, file = "src/rows.table.ts"): string[] => lint("file-class", code, file);

const OK = `import { s } from "./combinators.ts";
export type Row = { readonly id: string };
export interface Shape { readonly rows: readonly Row[] }
export const rows = [{ id: "a", n: 1, on: true, none: null }, { id: "b", n: -2, on: false, none: null }] as const satisfies readonly Row[];
const one = s.text({ min: 1, names: ["a", "b"] });
export const two = one;
`;

describe("LC-030 a typed data-row file holds only data", () => {
  it.each(["src/rows.table.ts", "src/rows.schema.ts"])("is silent for imports, types and constants of literals and calls (control), in %s", (file) => {
    expect(table(OK.replace("export const two = one;\n", ""), file)).toEqual(SILENT);
  });

  it.each([
    ["a function declaration", "export function f(): number { return 1; }\n"],
    ["a class", "export class A {}\n"],
    ["let", "export let a = 1;\n"],
    ["var", "export var a = 1;\n"],
    ["an expression statement", "console.log(1);\n"],
    ["a list of names exported", "const a = 1;\nexport { a };\n"],
  ])("is an error for %s", (_, code) => {
    expect(table(code).length).toBe(1);
  });
});

describe("LC-030 the value of a constant", () => {
  it("is silent for literals, signs, templates without an expression, nested data, `as const`, `satisfies` and calls of names and of members (control)", () => {
    const code = [
      "export const a = [-1, +2, `text`, null, true, { id: 'a', list: [1, 2], nested: { on: false } }] as const;",
      "export const b = s.list(s.text({ min: 1 }), [s.int()]) satisfies unknown;",
      "export const c = row({ id: 'a' });",
      "export const d = { id: 'a' } satisfies Row;",
    ].join("\n");
    expect(table(code)).toEqual(SILENT);
  });

  it.each([
    ["a class expression", "export const a = class {};"],
    ["new", "export const a = new Map();"],
    ["a read of a member", "export const a = process.env.A;"],
    ["an operator", "export const a = 1 + Date.now();"],
    ["a read of a name", "export const a = other;"],
    ["a spread in an array", "export const a = [...other];"],
    ["a spread in an object", "export const a = { ...other };"],
    ["a template with an expression", "export const a = `x${other}`;"],
    ["a computed key", "export const a = { [other]: 1 };"],
    ["a hole in an array", "export const a = [1, , 2];"],
    ["a call of a call", "export const a = f()();"],
    ["a call of a computed member", "export const a = s[other]();"],
    ["a call with an argument that is not data", "export const a = f(other);"],
    ["a method in an object", "export const a = { m() { return 1; } };"],
    ["a signed name", "export const a = -other;"],
    ["an operator that is not a sign", "export const a = !0;"],
    ["a regular expression", "export const a = /a/g;"],
    ["a bigint", "export const a = 10n;"],
    ["a sign before a string", "export const a = -'a';"],
    ["a sign before null", "export const a = -null;"],
    ["a sign before a regular expression", "export const a = +/a/;"],
    ["a cast that is not `as const`", "export const a = {} as unknown as Foo;"],
    ["a name read in the pattern of a constant", "export const { a = other } = f();"],
    ["a computed key in the pattern of a constant", "export const { [other]: a } = f();"],
  ])("is an error for %s", (_, code) => {
    expect(table(`${code}\n`).length).toBeGreaterThan(0);
  });
});

describe("LC-031 a function value in a data-row file", () => {
  it.each([
    ["an arrow function as the value", "export const f = (): number => 1;\n"],
    ["a function expression as the value", "export const f = function (): number { return 1; };\n"],
    ["an arrow function inside an object", "export const rows = [{ id: \"a\", run: (): number => 1 }];\n"],
    ["an arrow function as an argument of a call", "export const rows = list((x: number) => x);\ndeclare const list: (f: (x: number) => number) => number;\n"],
  ])("is an error for %s", (_, code) => {
    expect(table(code).length).toBeGreaterThan(0);
  });
});

describe("LC-032 other files", () => {
  it("is silent for a function in a file with another name (control)", () => {
    expect(table("export function f(): number { return 1; }\n", "src/rows.ts")).toEqual(SILENT);
    expect(table("export function f(): number { return 1; }\n", "src/types.ts")).toEqual(SILENT);
  });
});
