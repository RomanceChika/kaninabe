import { posix } from "node:path";
import { describe, expect, it } from "vitest";
import { CODE_1, EXPR, FINDINGS, GREEN, at, check, edit, red } from "./support.ts";

const ONE = at(1, FINDINGS);
const DIR = "tree/compiler/base/src/findings";
const ALL = 'export * from "./types.ts";\n';
const NAMED = 'export type { SourceLoc, Severity } from "./types.ts";\nexport { hasError } from "./types.ts";\n';
const OTHER = edit(CODE_1, "'error' | 'warning'", "'error' | 'info'");
const HIDDEN = `${CODE_1}export type Hidden = string;\n`;
const differs = red(`${ONE}: Severity differs between the book and the code`);

/** The entry of section 1 is `entry`; `beside` are the files next to it. */
const through = (entry: string, beside: Readonly<Record<string, string>>) =>
  check({ files: { [`tree/${FINDINGS}`]: entry, ...Object.fromEntries(Object.entries(beside).map(([name, text]) => [posix.join(DIR, name), text])) } });

describe("re-exports inside the module are followed", () => {
  it.each([
    ["export *", ALL],
    ["export { } by name", NAMED],
  ])("compares what %s brings to the entry", (_what, entry) => {
    expect(through(entry, { "types.ts": CODE_1 })).toEqual(GREEN);
    expect(through(entry, { "types.ts": OTHER })).toEqual(differs);
  });

  it("takes every export through export *, and only the named ones through export { }", () => {
    expect(through(ALL, { "types.ts": HIDDEN })).toEqual(red(`${ONE}: Hidden is exported by the code but not by the book`));
    expect(through(NAMED, { "types.ts": HIDDEN })).toEqual(GREEN);
    expect(through(`${ALL}export * from "./more.ts";\n`, { "types.ts": HIDDEN, "more.ts": "export {};\n" })).toEqual(red(`${ONE}: Hidden is exported by the code but not by the book`));
    expect(through(`export type Severity = 'error' | 'info';\n${ALL}`, { "types.ts": CODE_1 })).toEqual(differs);
    expect(through(ALL, { "types.ts": `${CODE_1}export default 1;\n` })).toEqual(GREEN);
    expect(through(ALL, { "types.ts": 'export * from "./nope.ts";\n' }).code).toBe(2); // a file further down is missing
  });

  it.each([
    ["the same text", "export type Severity = 'error' | 'warning';\n"],
    ["another text", "export type Severity = 'error' | 'info';\n"],
  ])("is red for a name that two export * bring, with %s, unless the file exports it by name", (_what, more) => {
    const two = `${ALL}export * from "./more.ts";\n`;
    const beside = { "types.ts": CODE_1, "more.ts": more };
    expect(through(two, beside)).toEqual(red(`${ONE}: Severity is not written in a form that can be compared`));
    expect(through(`export type Severity = 'error' | 'warning';\n${two}`, beside)).toEqual(GREEN);
  });

  it("asks for a name that export { } leaves out", () => {
    expect(through(edit(NAMED, "SourceLoc, Severity", "SourceLoc"), { "types.ts": CODE_1 })).toEqual(red(`${ONE}: Severity is in the book but not exported by the code`));
  });

  it("follows a re-export of a re-export", () => {
    const middle = 'export * from "./last.ts";\n';
    expect(through(ALL, { "types.ts": middle, "last.ts": CODE_1 })).toEqual(GREEN);
    expect(through(ALL, { "types.ts": middle, "last.ts": OTHER })).toEqual(differs);
  });

  it("follows a relative path to another folder of the same module", () => {
    const entry = 'export * from "../shared/types.ts";\n';
    expect(through(entry, { "../shared/types.ts": CODE_1 })).toEqual(GREEN);
    expect(through(entry, { "../shared/types.ts": OTHER })).toEqual(differs);
  });

  it("does not compare a file that no marked entry re-exports (control)", () => {
    expect(through(CODE_1, { "types.ts": HIDDEN })).toEqual(GREEN);
  });

  it("is red when an entry without a mark exports something through a re-export, and not when it brings nothing (control)", () => {
    const term = (text: string) => check({ files: { [`tree/${EXPR}`]: 'export * from "./term.ts";\n', "tree/compiler/expr/src/term.ts": text } });
    expect(term("export type Term = { readonly op: string };\n")).toEqual(red(`${EXPR} exports Term, but no section of the book marks it as landed`));
    expect(term("type Local = string;\nexport {};\n")).toEqual(GREEN);
  });
});

describe("red: a re-export from outside the module", () => {
  const outside = (name: string, specifier: string) => red(`${ONE}: ${name} is re-exported from ${specifier}, which is outside the module`);

  it.each([
    ["a relative path that leaves the module", "../../../expr/src/other.ts"],
    ["a package name", "@kaninabe/contract"],
    ["a folder whose name starts as the module's", "../../../base-extra/src/other.ts"],
  ])("names what from names, for %s", (_what, specifier) => {
    expect(through(`${CODE_1}export type { Other } from "${specifier}";\n`, {})).toEqual(outside("Other", specifier));
    expect(through(`${CODE_1}export * from "${specifier}";\n`, {})).toEqual(outside("*", specifier));
    expect(through(`${CODE_1}export * as kinds from "${specifier}";\n`, {})).toEqual(outside("kinds", specifier));
    expect(through(`${CODE_1}export type { Other, More } from "${specifier}";\nexport * from "p";\nexport * from "${specifier}";\n`, {}).out).toContain("book: 4 finding(s)\n");
  });

  it("names it when a file inside the module re-exports it", () => {
    expect(through(ALL, { "types.ts": `${CODE_1}export type { Other } from "some-package";\n` })).toEqual(outside("Other", "some-package"));
  });

  it("is green when the entry only imports from outside (control)", () => {
    expect(through(`import type { Other } from "some-package";\n${CODE_1}`, {})).toEqual(GREEN);
  });
});
