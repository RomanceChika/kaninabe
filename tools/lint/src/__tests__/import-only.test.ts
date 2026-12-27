import { builtinModules, isBuiltin } from "node:module";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { builtins, names } from "../import-only.table.ts";
import { SILENT, lint } from "./support.ts";

const found = (code: string): string[] => lint("import-only", code, "compiler/x/src/a.ts");
/** What each finding says, without the reason that all of them share. */
const said = (code: string): string[] => found(code).map((message) => message.split(": a module gets")[0] ?? "");
const free = (name: string): string => `\`${name}\` is not made in this file and has no row in \`import-only.table.ts\``;
const part = (name: string): string => `\`${name}\` is a part of Node without a row in \`import-only.table.ts\``;
const use = (name: string): string => `\`${name}\` of \`node:crypto\` is not in its row in \`import-only.table.ts\``;
const CONSTRUCTOR = "the member `constructor`";
const HOOK = "the name `prepareStackTrace`";
const TEXT = "the text `constructor` outside `new Set([…])`";

const rows = new Set<string>(names);
const isName = (name: string): boolean => /^[A-Za-z_$][\w$]*$/.test(name);
/** The values that every realm of the language has, without those of Node. */
const ofLanguage: string[] = runInNewContext("Object.getOwnPropertyNames(globalThis)");

describe("LC-090 a name that the file does not make itself", () => {
  it("is an error for every global value of Node without a row, and for the names that a CommonJS file has", () => {
    const outside = [...new Set([...Object.getOwnPropertyNames(globalThis), ...ofLanguage, "require", "module", "exports", "__filename", "__dirname", "window", "self", "document", "Worker", "importScripts"])].filter((name) => isName(name) && !rows.has(name));
    expect(outside).toEqual(expect.arrayContaining(["eval", "Function", "globalThis", "process", "require"]));
    for (const name of outside) expect(said(`export const a = ${name};`), name).toEqual([free(name)]);
  });
  it("LC-090 control: is silent for every name with a row", () => {
    for (const name of names) expect(found(`export const a = ${name};`), name).toEqual(SILENT);
  });

  it("has rows for values that exist, and only three that are not of the language", () => {
    expect(names.filter((name) => !(name in globalThis))).toEqual([]);
    expect(names.filter((name) => !ofLanguage.includes(name))).toEqual(["TextEncoder", "URL", "structuredClone"]);
    expect(rows.size).toBe(names.length);
  });
  it("has a row for every value of the language but these", () => {
    expect(ofLanguage.filter((name) => !rows.has(name)).sort()).toEqual(["AsyncDisposableStack", "Atomics", "DisposableStack", "Float16Array", "Function", "SharedArrayBuffer", "SuppressedError", "WebAssembly", "console", "escape", "eval", "globalThis", "unescape"]);
  });

  it("tells the letter case of a row", () => {
    for (const name of ["object", "JSon", "MATH", "url"]) expect(said(`export const a = ${name};`)).toEqual([free(name)]);
  });
  it("says the reason", () => {
    expect(found("process;")).toEqual([`${free("process")}: a module gets the code that it runs only by an import`]);
  });

  it.each([
    ["a call", "x('a');"],
    ["a member", "export const a = x.b;"],
    ["a second name", "const a = x; a('b');"],
    ["a key of an object", "export const a = { x };"],
    ["a pattern", "const { b } = x;"],
    ["a default value", "export const f = (a = x): unknown => a;"],
    ["a heritage", "export class A extends x {}"],
    ["a computed key of a class", "export class A { [x.b] = 1; }"],
    ["a decorator", "@x class A {}"],
    ["a write", "x = 1;"],
    ["`typeof` of a value", "export const a = typeof x;"],
    ["a function in a function", "export const f = () => () => x;"],
    ["a cast", "export const a = (x as unknown);"],
    ["the name of an import equals", "import a = x.b; a();"],
    ["an argument of `import`", "export const a = import(x);"],
    ["the default export", "export default x;"],
    ["a template", "export const a = `${x}`;"],
    ["a tag", "x`a`;"],
    ["a `new`", "new x();"],
    ["a static block", "export class A { static { x; } }"],
    ["the value of an enum", "enum A { B = x }"],
    ["a namespace", "namespace N { x; }"],
    ["a `satisfies`", "export const a = x satisfies unknown;"],
    ["a `!`", "export const a = x!;"],
    ["a cast in front", "export const a = <unknown>x;"],
    ["the value of an `accessor`", "export class A { accessor a = x; }"],
    ["the default value of a parameter property", "export class A { constructor(readonly a = x) {} }"],
    ["a `++`", "x++;"],
    ["a `delete`", "delete x.a;"],
  ])("is an error in %s, and its control makes the name first", (_, code) => {
    expect(said(code)).toEqual([free("x")]);
    expect(found(`import { x } from "./x.ts";\n${code}`)).toEqual(SILENT);
  });

  it.each([
    ["a declare const", "declare const x: { a: number };"],
    ["a declare let", "declare let x: { a: number };"],
    ["a declare function", "declare function x(): void;"],
    ["a declare class", "declare class x { static a: number; }"],
    ["a declare enum", "declare enum x { a }"],
    ["a declare namespace", "declare namespace x { const a: number; }"],
    ["a declare global", "declare global { const x: { a: number }; }"],
    ["a type", "type x = 1;"],
    ["an interface", "interface x { a: number }"],
    ["a type and a declare const", "type x = 1; declare const x: { a: number };"],
    ["a namespace that holds a value", "namespace x { export const a = 1; }"],
    ["a namespace that holds a type", "namespace x { export type A = 1; }"],
    ["an import of a type", 'import type { x } from "./x.ts";'],
    ["a type among the names of an import", 'import { type x } from "./x.ts";'],
    ["a function without a body", "function x(): void;"],
    ["a comment that names a global", "/* global x */"],
  ])("is an error after %s, which makes no value", (_, declaration) => {
    expect(said(`${declaration}\nexport const b = x.a;`)).toEqual([free("x")]);
  });
  it.each([
    ["a const", "const x = { a: 1 };"],
    ["a function", "function x(): void {}"],
    ["a function with an overload", "function x(a: string): void; function x(a: unknown): void {}"],
    ["a function with a namespace of types", "function x(): void {} namespace x { export type A = 1; }"],
    ["a class", "class x { static a = 1; }"],
    ["an enum", "enum x { a }"],
    ["an import", 'import * as x from "./x.ts";'],
    ["a default import", 'import x from "./x.ts";'],
  ])("LC-090 control: is silent after %s", (_, declaration) => {
    expect(found(`${declaration}\nexport const b = x.a;`)).toEqual(SILENT);
  });
  it.each(["export function f(): number { return arguments.length; }", "export const f = (x: number): number => x;", "try { f(); } catch (x) { throw x; } function f(): void {}", "for (const x of []) x;", "label: for (;;) break label;", "export const a = { process: 1 }.process;", "export class A { process(): void { this.process(); } }"])("LC-090 control: is silent for %s", (code) => {
    expect(found(code)).toEqual(SILENT);
  });
  it("names `arguments` outside a function, and each place of a name", () => {
    expect(said("export const a = arguments;")).toEqual([free("arguments")]);
    expect(said("export const a = [x, y, x];")).toEqual([free("x"), free("y"), free("x")]);
  });
});

describe("LC-091 `import.meta`", () => {
  it.each(["import.meta;", "import.meta.url;", "import.meta.resolve('./a.ts');", "import.meta['dirname'];", "const { url } = import.meta;", "const m = import.meta;"])("is an error in %s", (code) => {
    expect(said(code)).toEqual(["`import.meta`"]);
  });
  it("LC-091 control: is silent for `new.target` and for a member `meta`", () => {
    expect(found("export function F(): unknown { return new.target; }")).toEqual(SILENT);
    expect(found("export const a = { meta: { url: 1 } }.meta.url;")).toEqual(SILENT);
  });
});

describe("LC-092 the member `constructor`", () => {
  it.each(["f.constructor;", "f?.constructor;", "f.constructor.constructor.name;", "const { constructor: c } = f;", "f.\\u0063onstructor;", "const { constructor } = f;", "const { a: { constructor: c } } = f;", "let c; ({ constructor: c } = f);", "for (const { constructor: c } of f) c;", "const g = ({ constructor: c }) => c;", "f.constructor = 1;", "delete f.constructor;", "export class A extends f { a(): unknown { return super.constructor; } }"])("is an error in %s, and its control reads another member", (code) => {
    const whole = `import { f } from "./f.ts"; ${code}`;
    expect(new Set(said(whole))).toEqual(new Set([CONSTRUCTOR]));
    expect(found(whole.replaceAll(/constructor|\\u0063onstructor/g, "other"))).toEqual(SILENT);
  });
  it.each(["f['constructor'];", "f?.['constructor'];", "f[`constructor`];", "f['\\u0063onstructor'];", "f[`\\u0063onstructor`];", "f['constructor' as string];", "['constructor'];", "new Map(['constructor']);", "new Set('constructor');", "new Set([f['constructor']]);", "new Set([{ a: 'constructor' }]);", "new Set([true ? 'constructor' : '']);", "const { 'constructor': c } = f;", "const { ['constructor']: c } = f;", "const { [`constructor`]: c } = f;", "const k = 'constructor'; f[k];", "const g = (k = 'constructor') => f[k];", "f('constructor');", "Reflect.get(f, 'constructor');", "Object.getOwnPropertyDescriptor(f, `constructor`);", "export class A { a = 'constructor'; }", "export const a = { b: 'constructor' };", "export const a = { ['constructor']: 1 };", "export class A { ['constructor'](): void {} }"])("is an error for the text in %s, and its control is another text", (code) => {
    const whole = `import { f } from "./f.ts"; ${code}`;
    expect(said(whole)).toEqual([TEXT]);
    expect(found(whole.replaceAll(/constructor|\\u0063onstructor/g, "other"))).toEqual(SILENT);
  });
  it.each(["export class A { constructor() {} }", "export class A { 'constructor'() {} }", "export const a = { constructor: 1 };", "export const a = { 'constructor': 1 };", "export const a = new Set(['constructor']);", "export const a = 'the constructor';", "export const a = `constructor${1}`;", "export const a = `${1}constructor`;", "export type A = 'constructor';", "export const f = (a: 'constructor'): string => a;"])("LC-092 control: is silent for %s", (code) => {
    expect(found(code)).toEqual(SILENT);
  });
  it("judges a key in brackets that is a name by the name", () => {
    expect(found("export const f = (o: Record<string, unknown>, constructor: string): unknown => o[constructor];")).toEqual(SILENT);
    expect(found("export const f = (o: Record<string, unknown>, constructor: string): unknown => { const { [constructor]: a } = o; return a; };")).toEqual(SILENT);
  });
});

describe("LC-093 a part of Node", () => {
  const forms = (name: string): string[] => [`import a from "${name}";`, `import { a } from "${name}";`, `import * as a from "${name}";`, `import "${name}";`, `import { type A } from "${name}";`, `export * from "${name}";`, `export * as a from "${name}";`, `export { a } from "${name}";`, `export const a = import("${name}");`, `export const a = import(\`${name}\`);`];

  it("has one row, with two names", () => {
    expect(builtins.map(({ name, uses }) => [name, ...uses])).toEqual([["node:crypto", "createHash", "randomBytes"]]);
  });
  it("is an error without a row, for every part and with and without `node:`", () => {
    const parts = [...new Set(builtinModules.map((name) => name.replace(/^node:/, "")))];
    const all = [...parts, ...parts.map((name) => `node:${name}`), "node:no-such-part"].filter((name) => (name.startsWith("node:") || isBuiltin(name)) && name !== "node:crypto");
    expect(all.length).toBeGreaterThan(100);
    for (const name of all) expect(said(`import "${name}";`), name).toEqual([part(name)]);
  });
  it.each(forms("node:fs"))("is an error in %s", (code) => {
    expect(said(code)).toEqual([part("node:fs")]);
  });
  it.each(['import "node:\\u0066s";', 'import("\\u006eode:fs");', "import(`\\u006eode:fs`);", 'export const f = (): unknown => (f ? import("node:fs") : 1);'])("is an error in %s, by the text and in any place", (code) => {
    expect(said(code)).toEqual([part("node:fs")]);
  });
  it("LC-093 control: leaves a name with an expression to `arch check`", () => {
    expect(found("export const f = (x: string): unknown => import(`node:fs${x}`);")).toEqual(SILENT);
  });
  it.each([
    ['import { a } from "node:crypto";', ["a"]],
    ['import { createhash } from "node:crypto";', ["createhash"]],
    ['import { a as createHash } from "node:crypto";', ["a"]],
    ['import { "a" as createHash } from "node:crypto";', ["a"]],
    ['import { default as a } from "node:crypto";', ["default"]],
    ['import { createHash, a, b } from "node:crypto";', ["a", "b"]],
    ['import a from "node:crypto";', ["*"]],
    ['import * as a from "node:crypto";', ["*"]],
    ['export { a as createHash } from "node:crypto";', ["a"]],
    ['export * from "node:crypto";', ["*"]],
    ['export * as a from "node:crypto";', ["*"]],
    ['export const a = import("node:crypto");', ["*"]],
  ])("is an error in %s, which takes more than the row", (code, more) => {
    expect(said(code)).toEqual(more.map(use));
  });
  it.each(['import { createHash } from "node:crypto";', 'import { createHash as a, randomBytes } from "node:crypto";', 'import { type Hash, createHash } from "node:crypto";', 'export { randomBytes as a } from "node:crypto";', 'export { type Hash } from "node:crypto";', 'import "node:crypto";'])("LC-093 control: is silent for %s", (code) => {
    expect(found(code)).toEqual(SILENT);
  });
  it.each(["pg", "./module.ts", "../fs/index.ts", "@kaninabe/base/findings", "module-x", "fs-extra"])("LC-093 control: is silent for `%s`, which is no part of Node", (name) => {
    for (const code of forms(name)) expect(found(code), code).toEqual(SILENT);
  });
});

describe("LC-094 a type", () => {
  it.each([
    ["`typeof` in a type", "export type A = typeof process;", "export const a = typeof process;", free("process")],
    ["`typeof` in the type of a parameter", "export const f = (a: typeof process): unknown => a;", "export const f = (a = process): unknown => a;", free("process")],
    ["`typeof` in a type argument", "export const a = new Set<typeof process>();", "export const a = new Set([process]);", free("process")],
    ["the key of an interface", "declare const u: unique symbol; export interface A { readonly [u]: never }", "declare const u: unique symbol; export const a = { [u]: 1 };", free("u")],
    ["the key of a type behind `satisfies`", "declare const u: unique symbol; export const a = {} satisfies { [u]?: 1 };", "declare const u: unique symbol; export const a = {}[u];", free("u")],
    ["the text of a type behind `as`", "export const a = 1 as unknown as 'constructor';", "export const a = 'constructor' as unknown;", TEXT],
    ["the text in the bound of a type parameter", "export const f = <T extends 'constructor'>(a: T): T => a;", "export const f = (a = 'constructor'): string => a;", TEXT],
    ["what a function without a body says of its parameter", "export function f(x: unknown): x is string; export function f(x: unknown): boolean { return x === ''; }", "export function f(): unknown { return x; }", free("x")],
    ["what a function asserts of its parameter", "export function f(x: unknown): asserts x; export function f(x: unknown): void { if (!x) throw x; }", "export function f(): void { throw x; }", free("x")],
    ["`import type`", 'import type { A } from "node:fs";', 'import { type A } from "node:fs";', part("node:fs")],
    ["`export type`", 'export type { A } from "node:fs";', 'export { type A } from "node:fs";', part("node:fs")],
    ["`export type *`", 'export type * from "node:fs";', 'export * from "node:fs";', part("node:fs")],
  ])("is silent in %s, and LC-094 control: the same name in the code is an error", (_, type, code, text) => {
    expect(found(type)).toEqual(SILENT);
    expect(said(code)).toEqual([text]);
  });
  it("is silent for the name of a type of the language that has no row as a value, and for `implements`", () => {
    expect(found("export type A = Function; export class B implements Iterable2 {} interface Iterable2 {}")).toEqual(SILENT);
  });
});

describe("LC-095 the name `prepareStackTrace`", () => {
  it.each(["Error.prepareStackTrace = f;", "Error?.prepareStackTrace;", "Error['prepareStackTrace'] = f;", "Error[`prepareStackTrace`] = f;", "Error.prepare\\u0053tackTrace = f;", "Error['prepare\\u0053tackTrace'] = f;", "Error[`prepare\\u0053tackTrace`] = f;", "const { prepareStackTrace: a } = Error;", "const { prepareStackTrace } = Error;", "Object.assign(Error, { prepareStackTrace: f });", "Object.assign(Error, { 'prepareStackTrace': f });", "Object.assign(Error, { ['prepareStackTrace']: f });", "Object.assign(Error, { prepareStackTrace() {} });", "Object.assign(Error, { get prepareStackTrace() { return f; } });", "Reflect.set(Error, 'prepareStackTrace', f);", "Object.defineProperty(Error, `prepareStackTrace`, { value: f });", "export const a = new Set(['prepareStackTrace']);", "export class A { static prepareStackTrace = f; }", "export class A { static prepareStackTrace(): void {} }", "export class A { static accessor prepareStackTrace = f; }", "export function prepareStackTrace(): void {}", "export { f as prepareStackTrace };", "export { f as 'prepareStackTrace' };", "export { prepareStackTrace } from './g.ts';", "import type { prepareStackTrace } from './g.ts';", "export type { prepareStackTrace } from './g.ts';", "export type prepareStackTrace = 1;", "export type A = (prepareStackTrace: unknown) => void;"])("is an error in %s, and its control has another name", (code) => {
    const whole = `import { f } from "./f.ts"; ${code}`;
    expect(new Set(said(whole))).toEqual(new Set([HOOK]));
    expect(found(whole.replaceAll(/prepare(?:S|\\u0053)tackTrace/g, "other"))).toEqual(SILENT);
  });
  it.each(["export interface A { prepareStackTrace: unknown }", "export type A = { prepareStackTrace: unknown };", "export interface prepareStackTrace {}", "export interface A { a(prepareStackTrace: unknown): void }", "export type A = { a: (prepareStackTrace: unknown) => void };", "export const f = (x: unknown): x is { prepareStackTrace: 1 } => x === 1;", "export type A = 'prepareStackTrace';", "export type A = typeof Error.prepareStackTrace;", "export const a = 'the prepareStackTrace';", "export const a = `prepareStackTrace${1}`;", "export const a = { preparestacktrace: 1, prepareStackTraces: 2 };", "Error.stackTraceLimit = 1;"])("LC-095 control: is silent for %s", (code) => {
    expect(found(code)).toEqual(SILENT);
  });
});
