import { describe, expect, it } from "vitest";
import { CODE_1, FINDINGS, GREEN, at, check, edit, red } from "./support.ts";

const HEAD = "export function hasError(findings: readonly Severity[]): boolean {\n  return findings.includes('error');\n}";
const unfit = red(`${at(1, FINDINGS)}: hasError is not written in a form that can be compared`);
const written = (to: string) => check({ files: { [`tree/${FINDINGS}`]: edit(CODE_1, HEAD, to) } });

describe("red: a declaration of an entry cannot be brought to the comparable form", () => {
  it.each([
    ["a const arrow function", "export const hasError = (findings: readonly Severity[]): boolean => findings.includes('error');"],
    ["a function without its return type", "export function hasError(findings: readonly Severity[]) {\n  return findings.includes('error');\n}"],
  ])("names %s", (_what, code) => {
    expect(written(code)).toEqual(unfit);
  });

  it("is green for export function with its return type, and a const arrow that is not exported (control)", () => {
    expect(written(`const has = (all: readonly Severity[]) => all.includes('error');\n${edit(HEAD, "findings.includes('error')", "has(findings)")}`)).toEqual(GREEN);
  });
});

describe("red: a form of export that is not in the comparable form", () => {
  const LINE = "export type Severity = 'error' | 'warning';";
  const LOCAL = "type Severity = 'error' | 'warning';";
  const OTHER = { "tree/compiler/base/src/findings/types.ts": "export type Kind = 'error' | 'warning';\nexport type Severity = Kind;\n" };
  const run = (to: string) => check({ files: { ...OTHER, [`tree/${FINDINGS}`]: edit(CODE_1, LINE, to) } });
  const severity = red(`${at(1, FINDINGS)}: Severity is not written in a form that can be compared`);

  it.each([
    ["a renaming re-export", 'export type { Kind as Severity } from "./types.ts";'],
    ["a renaming export of a local name", "type Kind = 'error' | 'warning';\nexport type { Kind as Severity };"],
    ["a local export without from", `${LOCAL}\nexport type { Severity };`],
  ])("names %s", (_what, code) => {
    expect(run(code)).toEqual(severity);
  });

  it("is green for a re-export that does not rename (control)", () => {
    const beside = { "tree/compiler/base/src/findings/types.ts": `${LINE}\n` };
    const entry = edit(CODE_1, LINE, 'import type { Severity } from "./types.ts";\nexport type { Severity } from "./types.ts";');
    expect(check({ files: { ...beside, [`tree/${FINDINGS}`]: entry } })).toEqual(GREEN);
  });

  it.each([
    ["an expression", "export default 1;"],
    ["a function", "export default function extra(): void {}"],
  ])("names export default of %s", (_what, line) => {
    const report = run(`${LINE}\n${line}`);
    expect(report.code).toBe(1);
    expect(report.out.split("\n").slice(1)).toEqual(["book: 1 finding(s)", ""]);
    expect(report.out.startsWith(`book: ${at(1, FINDINGS)}: `)).toBe(true);
    expect(report.out).toContain("default");
  });

  it("is green for the same declaration without an export (control)", () => {
    expect(run(`${LINE}\nfunction extra(): void {}`)).toEqual(GREEN);
  });
});

describe("red: a declaration that is not in the comparable form is named", () => {
  const add = (code: string) => check({ files: { "tree/compiler/base/src/findings/types.ts": "export type Kind = string;\n", [`tree/${FINDINGS}`]: `${CODE_1}${code}\n` } });
  const named = (...names: string[]) => red(...names.map((name) => `${at(1, FINDINGS)}: ${name} is not written in a form that can be compared`));

  it.each([
    ["a class", "export class Extra { run(): void {} }", ["Extra"]],
    ["an object pattern", "export const { a, b: { c } } = { a: 1, b: { c: 2 } };", ["a", "c"]],
    ["an array pattern", "export const [d, ...e] = [1, 2];", ["d", "e"]],
    ["a namespace", "export namespace Space { export const a = 1; }", ["Space"]],
    ["export import", "namespace N {}\nexport import M = N;", ["M"]],
    ["export * as", 'export * as kinds from "./types.ts";', ["kinds"]],
  ])("names %s", (_what, code, names) => {
    expect(add(code)).toEqual(named(...names));
  });

  it("is green for the same without an export (control)", () => {
    expect(add("class Extra {}\nconst { a } = { a: 1 };\nnamespace N {}\nimport M = N;")).toEqual(GREEN);
  });
});
