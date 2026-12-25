import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import { ARTIFACT, CODE_1, EXPR, FINDINGS, SECTION_1, SECTION_2, bookOf, check } from "./support.ts";
import type { Scenario } from "./support.ts";

describe("no verdict: a file is missing or unreadable", () => {
  it.each([
    ["the book", "book.md", "book: cannot read the book\n"],
    ["the module tree", "m.json", "book: cannot read the module tree\n"],
    ["a marked entry", `tree/${ARTIFACT}`, `book: cannot read ${ARTIFACT}\n`],
    ["the entry of a module without a mark", `tree/${EXPR}`, `book: cannot read ${EXPR}\n`],
  ])("exits 2 and says nothing on the standard output, for %s", (_what, file, err) => {
    expect(check({ files: { [file]: undefined } })).toEqual({ code: 2, out: "", err });
  });
});

describe("no verdict: the file of a relative re-export is missing", () => {
  it.each([
    ["export *", 'export * from "./nope.ts";'],
    ["export { }", 'export type { Other } from "./nope.ts";'],
  ])("exits 2 and names it, for %s", (_what, line) => {
    const report = check({ files: { [`tree/${FINDINGS}`]: `${CODE_1}${line}\n` } });
    expect(report).toEqual({ code: 2, out: "", err: "book: cannot read compiler/base/src/findings/nope.ts\n" });
  });
});

describe("no verdict: a file is malformed", () => {
  const cases: [string, Scenario][] = [
    ["the book leaves a fence open", { files: { "book.md": `${bookOf()}\n\`\`\`ts\nexport type Open = string;\n` } }],
    ["a ts block of a marked section does not parse", { files: { "book.md": bookOf(`${SECTION_1}\nexport interface {`) } }],
    ["a ts block of a section without a mark does not parse", { files: { "book.md": bookOf(SECTION_1, SECTION_2, "export interface {") } }],
    ["an entry does not parse", { files: { [`tree/${FINDINGS}`]: `${CODE_1}export interface {\n` } }],
    ["the module tree is not JSON", { files: { "m.json": "{" } }],
    ["the module tree has no list of modules", { files: { "m.json": "{}" } }],
    ["a module of the module tree has no dir", { files: { "m.json": '{"modules":[{"name":"base","units":[]}]}' } }],
  ];

  it.each(cases)("exits 2 and says why, when %s", (_what, scenario) => {
    const report = check(scenario);
    expect(report).toMatchObject({ code: 2, out: "" });
    expect(report.err).toMatch(/^book: .+\n$/);
  });
});

describe("no verdict: two headings of the book have the same number", () => {
  it("exits 2 and names the number", () => {
    const report = check({ files: { "book.md": `${bookOf()}\n## 3. section 3 again\n` } });
    expect(report).toEqual({ code: 2, out: "", err: "book: two sections have the number 3\n" });
  });
});

describe("the arguments", () => {
  it("exits 2 with the usage made from the table when they do not fit, and reads nothing", () => {
    let out = "";
    const code = main(["book.md"], {
      read: (file) => {
        throw new Error(`read ${file}`);
      },
      out: (text) => {
        out += text;
      },
      err: () => undefined,
    });
    expect([code, out]).toEqual([2, "usage: book <book> <modules> <tree> [<base book>]\n"]);
  });
});
