import { describe, expect, it } from "vitest";
import { BookError, generatedBlock, readBook, sectionNumbered } from "../book-reader.ts";
import { readRoot } from "./read-root.ts";

const text = [
  "# Title",
  "",
  "## 1. First",
  "| a | b |",
  "|---|---|",
  "| 1 | 2 |",
  "",
  "text between",
  "| c |",
  "|---|",
  "### 1.1 Not a section",
  "```ts",
  "export type X = 1;",
  "```",
  "```sh",
  "echo not-ts",
  "```",
  "## 2. Second",
  "<!-- generated:block-one (note; do not edit) -->",
  "| x |",
  "<!-- /generated:block-one -->",
  "## Not numbered",
  "line after",
].join("\n");

describe("readBook", () => {
  const book = readBook(text);

  it("starts a section at `## <number>. ` and at nothing else", () => {
    expect(book.sections.map((s) => s.number)).toEqual([1, 2]);
    expect(sectionNumbered(book, 1)?.heading).toBe("First");
    expect(sectionNumbered(book, 3)).toBeUndefined();
  });

  it("reads a table as a run of lines starting with `|`, and two runs as two tables", () => {
    expect(sectionNumbered(book, 1)?.tables).toEqual([
      ["| a | b |", "|---|---|", "| 1 | 2 |"],
      ["| c |", "|---|"],
    ]);
  });

  it("reads the fenced blocks tagged ts and no others", () => {
    expect(sectionNumbered(book, 1)?.tsBlocks).toEqual(["export type X = 1;"]);
  });

  it("returns the lines between the markers of a generated block, markers excluded", () => {
    expect(generatedBlock(book, "block-one")).toEqual(["| x |"]);
    expect(generatedBlock(book, "missing")).toBeUndefined();
  });

  it("keeps a `## Not numbered` heading inside the previous section", () => {
    expect(sectionNumbered(book, 2)?.lines.at(-1)).toBe("line after");
  });
});

describe("readBook, malformed input", () => {
  it("refuses a generated block that is not closed", () => {
    expect(() => readBook("## 1. A\n<!-- generated:x -->\n| a |")).toThrow(BookError);
  });

  it("refuses a closing marker without an opening one", () => {
    expect(() => readBook("## 1. A\n<!-- /generated:x -->")).toThrow(BookError);
  });

  it("refuses two blocks with one name", () => {
    const one = "<!-- generated:x -->\n| a |\n<!-- /generated:x -->";
    expect(() => readBook(`## 1. A\n${one}\n${one}`)).toThrow(BookError);
  });

  it("refuses a fenced block that is not closed", () => {
    expect(() => readBook("## 1. A\n```ts\nexport {};")).toThrow(BookError);
  });
});

describe("the real book", () => {
  const book = readBook(readRoot("arch/v3/interfaces.md"));

  it("has section 26 with the module-table block of 22 rows after the header and the separator", () => {
    expect(sectionNumbered(book, 26)?.heading).toContain("Final module table");
    expect(generatedBlock(book, "module-table")?.length).toBe(2 + 22);
  });
});

describe("readBook, nested markers", () => {
  it("refuses a generated block that opens inside another", () => {
    expect(() => readBook("## 1. A\n<!-- generated:a -->\n<!-- generated:b -->\n<!-- /generated:b -->")).toThrow(BookError);
  });
});

/** The preamble of a book, read without the type of the reader: this file is written before the reader has the field. */
const preambleOf = (book: object): unknown => "preamble" in book ? book.preamble : undefined;

describe("the preamble of a book (brief S0-2b3b, 4.3)", () => {
  it("is the lines before the first section heading, kept as the lines of a section are kept", () => {
    expect(preambleOf(readBook(text))).toEqual(["# Title", ""]);
    expect(preambleOf(readBook(readRoot("arch/v3/interfaces.md")))).toEqual(readRoot("arch/v3/interfaces.md").split("\n## 0. ")[0]?.split("\n"));
  });

  it("keeps a fenced block, a table and a generated marker of the preamble as they are", () => {
    const lines = ["```ts", "## 9. not a heading", "```", "| a |", "<!-- generated:x -->", "<!-- /generated:x -->", "text"];
    expect(preambleOf(readBook([...lines, "## 1. First", "body"].join("\n")))).toEqual(lines);
  });

  it("has every line of a book without a heading", () => {
    expect(preambleOf(readBook("a\nb\n"))).toEqual(["a", "b", ""]);
    expect(preambleOf(readBook(""))).toEqual([""]);
  });

  it("is empty for a book that starts with a heading", () => {
    expect(preambleOf(readBook("## 1. First\nbody\n"))).toEqual([]);
  });
});
