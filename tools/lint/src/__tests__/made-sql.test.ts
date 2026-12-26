import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const made = (code: string): string[] => lint("made-sql", code, "compiler/emit/src/sql/table.ts");

describe("LC-070 no type says that something is a piece of SQL without making one", () => {
  it.each([
    ["a cast", "const x = t as Sql;"],
    ["a cast through unknown", "const x = t as unknown as Sql;"],
    ["a cast in angle brackets", "const x = <Sql>t;"],
    ["a cast to a list", "const x = t as readonly Sql[];"],
    ["a list in angle brackets", "const x = <Sql[]>t;"],
    ["a cast behind a module name", "const x = t as m.Sql;"],
    ["a predicate", "const f = (x: unknown): x is Sql => true;"],
    ["an assertion predicate", "function f(x: unknown): asserts x is Statement {}"],
    ["a declare const", "declare const x: Sql;"],
    ["a predicate with an import", 'const f = (x: unknown): x is import("./text.ts").Sql => true;'],
    ["a cast with an import", 'const x = t as import("./text.ts").Statement;'],
    ["a const of declare global", "declare global { const x: Sql }"],
    ["a const of a declared module", 'declare module "m" { const x: Sql; }'],
    ["a const of a declared namespace", "declare namespace N { const x: Sql; }"],
    ["a name with !", "let x!: Sql;"],
    ["a member with declare", "class A { declare x: Sql; }"],
    ["a member of a declare class", "declare class A { static x: Sql; }"],
    ["an accessor with !", "class A { accessor x!: Sql; }"],
    ["a cast with an import behind a name", 'const x = t as import("./m.ts").ns.Sql;'],
    ["a parameter in the type of a declare const", "declare const f: (x: Sql) => void;"],
    ["a parameter in the type of a member with !", "class A { f!: (x: Sql) => void; }"],
    ["a member with !", "class A { x!: Sql; }"],
    ["a declare const of a list", "declare const x: readonly Sql[];"],
    ["a declare function", "declare function f(): Statement;"],
    ["an overload", "function f(t: string): Sql; function f(t: string): string | Sql { return t; }"],
    ["a method overload", "class A { f(t: string): Sql; f(t: string): string { return t; } }"],
  ])("is an error for %s, and its control names another type", (_, code) => {
    expect(made(code).length).toBeGreaterThan(0);
    expect(made(code.replace(/\b(Sql|Statement)\b/g, "Name"))).toEqual(SILENT);
  });

  it("names a piece of SQL", () => {
    expect(names(made("const x = t as Sql;"), "piece of SQL")).toBe(true);
  });

  it.each(["const f = (x: Sql): Sql => x;", "function f(x: Statement): Statement { return x; }", "let x: Sql;", "namespace N { const x: Sql = made(1); }", "namespace N { export const f = (x: Sql): Statement => made(x); }", "declare function f(x: Sql): void;", "declare class A { f(x: Sql): void; }", "class A { x: Sql = made; }", "const x = t as SqlName;"])("LC-070 control: is silent for %s", (code) => {
    expect(made(code)).toEqual(SILENT);
  });
});
