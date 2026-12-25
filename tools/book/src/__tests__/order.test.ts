import { describe, expect, it } from "vitest";
import { ARTIFACT, BASE_INDEX, CODE_1, CODE_2, EXPR, EXTRA, FINDINGS, at, bookOf, check, edit, marked, red, sectionOf } from "./support.ts";

describe("the order of the findings", () => {
  it("is by the number of the section, then by the name in code unit order", () => {
    const report = check({
      files: {
        // Section 10 stands first in the text: the order is by number, not by place.
        "book.md": edit(bookOf(), "## 1. section 1", `${sectionOf(10, "export type Zed = string;", [EXPR])}\n## 1. section 1`),
        [`tree/${EXPR}`]: "export type Aaa = string;\n",
        [`tree/${ARTIFACT}`]: edit(CODE_2, "at: SourceLoc", "at: string"),
        [`tree/${FINDINGS}`]: `export type alpha = string;\n${edit(CODE_1, "export type Severity", "type Severity")}export type Beta = string;\n`,
      },
    });
    const codeOnly = (where: string, name: string): string => `${where}: ${name} is exported by the code but not by the book`;
    const bookOnly = (where: string, name: string): string => `${where}: ${name} is in the book but not exported by the code`;
    expect(report).toEqual(
      red(
        codeOnly(at(1, FINDINGS), "Beta"),
        bookOnly(at(1, FINDINGS), "Severity"),
        codeOnly(at(1, FINDINGS), "alpha"),
        `${at(2, ARTIFACT)}: Note differs between the book and the code`,
        codeOnly(at(10, EXPR), "Aaa"),
        bookOnly(at(10, EXPR), "Zed"),
      ),
    );
  });
});

describe("the order of the findings of no section", () => {
  it("is after every section, by the path of the entry, then by the name in code unit order", () => {
    const report = check({
      files: {
        "book.md": marked({ 3: [EXTRA] }),
        [`tree/${EXTRA}`]: "export type Term = { readonly op: number };\n",
        [`tree/${EXPR}`]: "export type a = string;\n",
        [`tree/${BASE_INDEX}`]: "export type b = string;\nexport type B = string;\n",
        [`tree/${FINDINGS}`]: "export type m = string;\n",
        [`tree/${ARTIFACT}`]: "export type z = string;\n",
      },
    });
    const unmarked = (entry: string, name: string): string => `${entry} exports ${name}, but no section of the book marks it as landed`;
    expect(report).toEqual(
      red(
        `${at(3, EXTRA)}: Term differs between the book and the code`,
        unmarked(ARTIFACT, "z"),
        unmarked(FINDINGS, "m"),
        unmarked(BASE_INDEX, "B"),
        unmarked(BASE_INDEX, "b"),
        unmarked(EXPR, "a"),
      ),
    );
  });
});
