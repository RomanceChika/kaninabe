import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { designHashFindings } from "../design-hash.ts";
import { checkAll, greenSnapshot, withDesignList, withFile } from "./fixtures.ts";

const LIST = "arch/v3/design-files.sha256";
const sha = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
const files = { "arch/v3/a.json": '{"a":1}\n', "arch/v3/b.md": "# b ひとつ\n" };
const paths = Object.keys(files);
const line = (name: string, text: string): string => `${sha(text)}  ${name}`;
const right = `${line("a.json", files["arch/v3/a.json"])}\n${line("b.md", files["arch/v3/b.md"])}\n`;
const run = (list: string | undefined, tracked: readonly string[] = paths, base: Record<string, string> = files) =>
  designHashFindings(list === undefined ? base : { ...base, [LIST]: list }, [...tracked, ...(list === undefined ? [] : [LIST])]);
/** The messages of the findings; every finding is of the check `design-hash` and names the list. */
const messages = (list: string, tracked?: readonly string[], base?: Record<string, string>): string[] => {
  const found = run(list, tracked, base);
  expect(found.map((f) => [f.check, f.path])).toEqual(found.map(() => ["design-hash", LIST]));
  return found.map((f) => f.message);
};

describe("design hash", () => {
  it("says nothing when every line is the sha256 of its file", () => {
    expect(run(right)).toEqual([]);
  });

  it("is red once when a design file is tracked and there is no list", () => {
    expect(run(undefined)).toEqual([{ check: "design-hash", path: LIST, message: "there is no list, and arch/v3 has a tracked file" }]);
  });

  it("says nothing without a list when no file is directly under arch/v3 (control)", () => {
    expect(run(undefined, [], {})).toEqual([]);
    expect(run(undefined, ["arch/v3/sub/x.json"], { "arch/v3/sub/x.json": "{}\n" })).toEqual([]);
  });

  it("is red once when the list is tracked and its text cannot be read, with or without another file of arch/v3", () => {
    const found = [{ check: "design-hash", path: LIST, message: "the list is tracked and its text cannot be read" }];
    expect(designHashFindings(files, [...paths, LIST])).toEqual(found);
    expect(designHashFindings({}, [LIST])).toEqual(found);
  });

  it("says nothing of an unreadable list when it is read, or when it is not tracked and no design file is (control)", () => {
    expect(run(right)).toEqual([]);
    expect(designHashFindings({}, [])).toEqual([]);
  });

  it("is red on each tracked file that has no line, and names it", () => {
    const base = { ...files, "arch/v3/c.json": "{}\n" };
    const list = `${line("a.json", files["arch/v3/a.json"])}\n`;
    expect(messages(list, Object.keys(base), base)).toEqual(["b.md has no line in the list", "c.json has no line in the list"]);
  });

  it("needs no line for a file of a directory under arch/v3 (control)", () => {
    const base = { ...files, "arch/v3/sub/x.json": "{}\n" };
    expect(messages(right, Object.keys(base), base)).toEqual([]);
  });

  it("reads a list without a final line feed", () => {
    expect(run(right.trimEnd())).toEqual([]);
  });

  it("names the list and the file when a hash is not the sha256 of the file", () => {
    const found = run(`${line("a.json", "other")}\n${line("b.md", files["arch/v3/b.md"])}\n`);
    expect(found).toEqual([{ check: "design-hash", path: LIST, message: "a.json has another sha256 than the list says" }]);
  });

  it("is red on each line that is wrong, not on the first or the last only", () => {
    const found = run(`${line("a.json", "other")}\n${line("b.md", "other")}\n`);
    expect(found.map((f) => f.message)).toEqual(["a.json has another sha256 than the list says", "b.md has another sha256 than the list says"]);
  });

  it("is red on a line that is not a hash, two spaces and a file name", () => {
    for (const bad of ["", "abc  a.json", `${sha("x")} a.json`, `${sha("x").toUpperCase()}  a.json`, `${sha("x")}  `, `${sha("x")}  a.json `, `0${sha("x")}  a.json`, `${sha("x")} *a.json`]) {
      expect(messages(`${right}${bad}\n`)).toEqual([`line 3 is not "<64 hex digits>  <file name>"`]);
    }
  });

  it("is red on a file name that is a path or goes up", () => {
    const base = { ...files, "arch/v3/sub/x.json": "{}\n" };
    const tracked = Object.keys(base);
    for (const name of ["sub/x.json", "../x", "a..b"]) {
      expect(messages(`${right}${line(name, "{}\n")}\n`, tracked, base)).toEqual([`${name} is a path, not a file name of arch/v3`]);
    }
  });

  it("is red on a wrong line and on an unlisted .py file together", () => {
    const base = { ...files, "arch/v3/c.py": "x = 1\n" };
    const list = `${line("a.json", "other")}\n${line("b.md", files["arch/v3/b.md"])}\n`;
    expect(messages(list, Object.keys(base), base)).toEqual(["a.json has another sha256 than the list says", "c.py has no line in the list"]);
  });

  it("is red on a file that is not tracked, whatever its hash", () => {
    expect(messages(`${right}${line("c.json", "c")}\n`)).toEqual(["c.json is not a tracked file of arch/v3"]);
    expect(messages(right, ["arch/v3/a.json"])).toEqual(["b.md is not a tracked file of arch/v3"]);
    expect(messages(right, paths, { "arch/v3/a.json": files["arch/v3/a.json"] })).toEqual(["b.md is not a tracked file of arch/v3"]);
  });

  it("is red on a file whose text holds U+FFFD, whatever the list says, and says so before it judges the hash", () => {
    const broken = { "arch/v3/a.json": '{"a":"\uFFFD"}\n', "arch/v3/b.md": "# \uFFFD\n" };
    const red = (name: string): string => `${name} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`;
    const lists = [`${line("a.json", broken["arch/v3/a.json"])}\n${line("b.md", broken["arch/v3/b.md"])}\n`, `${line("a.json", "other")}\n${line("b.md", "other")}\n`];
    for (const list of lists) expect(messages(list, paths, broken)).toEqual([red("a.json"), red("b.md")]);
  });

  it("is red on a file that is named twice, once", () => {
    expect(messages(`${right}${line("a.json", files["arch/v3/a.json"])}\n`)).toEqual(["a.json is named twice"]);
  });

  it("is red on a list that has no line", () => {
    expect(messages("", [])).toEqual(['line 1 is not "<64 hex digits>  <file name>"']);
  });
});

const BOOK = "arch/v3/interfaces.md";
const TAIL = "\n## 3. Three\n\nlast words\n";
const book = [
  "# book\n\n## 1. One\n\nfirst words\nmore words\n\n```ts\nexport type A = string;\n\n```\n",
  "\n## 2. Two\n\n| k | v |\n| - | - |\n| a | b |\n",
  TAIL,
].join("");
const mark = (names = ""): string => `Landed: \`compiler/base/src/a.ts\`${names}\n`;
const insert = (text: string, after: string, added: string): string => {
  expect(text).toContain(after);
  return text.replace(after, `${after}${added}`);
};
const under = (text: string, heading: string, added = `${mark()}\n`): string => insert(text, `${heading}\n\n`, added);
/** The findings on a book, with a list that has the sha256 of `hashed` for it. */
const onBook = (text: string, hashed: string = book): string[] =>
  messages(`${line("interfaces.md", hashed)}\n`, [BOOK], { [BOOK]: text });
const STALE = ["interfaces.md has another sha256 than the list says"];

describe("design hash of the book: the mark lines are left out", () => {
  const one = under(book, "## 1. One");

  it("is green for a mark and its empty line under a heading, the list unchanged", () => {
    expect(onBook(one)).toEqual([]);
  });

  it.each([
    ["two sections apart", "## 1. One", "## 3. Three"],
    ["two sections next to each other", "## 1. One", "## 2. Two"],
  ])("is green for each of two marks and for both, in %s", (_name, first, second) => {
    for (const text of [under(book, first), under(book, second), under(under(book, first), second)]) expect(onBook(text)).toEqual([]);
  });

  it("is green for a second mark below a mark, for another name of a mark, and without the one mark and its empty line", () => {
    expect(onBook(under(book, "## 1. One", `${mark()}${mark(": `a`")}\n`))).toEqual([]);
    expect(onBook(under(book, "## 1. One", `${mark(": `a`, `b`")}\n`))).toEqual([]);
    expect(onBook(book, one.replace(`${mark()}\n`, ""))).toEqual([]);
  });

  it("is green for a mark with three names", () => {
    expect(onBook(under(book, "## 1. One", `${mark(": `a`, `b`, `c`")}\n`))).toEqual([]);
  });

  it("is red when only the mark line is taken out of empty, mark, empty", () => {
    expect(onBook(one.replace(mark(), ""))).toEqual(STALE);
  });

  it("takes out one empty line after a run, not two", () => {
    expect(onBook(under(book, "## 1. One", `${mark()}\n\n`))).toEqual(STALE);
  });

  it("is green for a mark and its empty line in a paragraph or in a table (the text does not change)", () => {
    for (const after of ["first words\n", "| - | - |\n"]) expect(onBook(insert(book, after, `${mark()}\n`))).toEqual([]);
  });

  it("keeps a line of spaces after a mark", () => {
    expect(onBook(under(book, "## 1. One", `${mark()} \n`))).toEqual(STALE);
  });

  it("takes a mark at the end of the book, and only the mark, when no empty line follows it", () => {
    expect(onBook(`${book}${mark()}`)).toEqual([]);
    expect(onBook(`${book}${mark().trimEnd()}`)).toEqual([]);
    expect(onBook(`${book}\n${mark()}`)).toEqual(STALE);
  });

  it.each([
    ["a word of the body", book.replace("first words", "first word")],
    ["a word in a ts block", book.replace("type A", "type B")],
    ["a section", book.replace(TAIL, "")],
    ["a line `Landed:` with free text", under(book, "## 1. One", "Landed: soon\n\n")],
    ["a mark with a space in the path", under(book, "## 1. One", "Landed: `a b`\n\n")],
    ["a mark with a backtick in the path", under(book, "## 1. One", "Landed: `a`b`\n\n")],
    ["a mark with a name outside backticks", under(book, "## 1. One", `${mark(": a")}\n`)],
    ["a mark with a trailing space", under(book, "## 1. One", `${mark(" ")}\n`)],
    ["a mark with a carriage return", under(book, "## 1. One", `${mark("\r")}\n`)],
    ["an indented mark", under(book, "## 1. One", `  ${mark()}\n`)],
    ["a mark in a code fence", insert(book, "export type A = string;\n", `${mark()}\n`)],
    ["a mark in a code fence, with no empty line", insert(book, "export type A = string;\n", mark())],
    ["a mark between a heading and its empty line", insert(book, "## 1. One\n", `${mark()}`)],
    ["a mark with free text between two names", under(book, "## 1. One", `${mark(": `a` and `b`")}\n`)],
    ["a mark with an empty path", under(book, "## 1. One", "Landed: ``\n\n")],
    ["a mark with an empty name", under(book, "## 1. One", `${mark(": ``")}\n`)],
    ["a mark with a space in a name", under(book, "## 1. One", `${mark(": `a b`")}\n`)],
    ["a mark with a trailing comma", under(book, "## 1. One", `${mark(": `a`,")}\n`)],
    ["a mark whose names are separated by a comma without a space", under(book, "## 1. One", `${mark(": `a`,`b`")}\n`)],
    ["a mark with a colon and no name", under(book, "## 1. One", `${mark(": ")}\n`)],
    ["a mark with a tab in the path", under(book, "## 1. One", "Landed: `a\tb`\n\n")],
    ["a mark with a no-break space in the path", under(book, "## 1. One", "Landed: `a\u00A0b`\n\n")],
    ["a mark with a tab in a name", under(book, "## 1. One", `${mark(": `a\tb`")}\n`)],
    ["a mark with a no-break space in a name", under(book, "## 1. One", `${mark(": `a\u00A0b`")}\n`)],
    ["a mark with a tab after the colon", under(book, "## 1. One", "Landed:\t`a`\n\n")],
    ["a mark with a no-break space after the colon", under(book, "## 1. One", "Landed:\u00A0`a`\n\n")],
    ["a mark with a lower case word", under(book, "## 1. One", "landed: `a`\n\n")],
    ["a mark without a space after the colon", under(book, "## 1. One", "Landed:`a`\n\n")],
    ["a mark with an empty second name", under(book, "## 1. One", `${mark(": `a`, ``")}\n`)],
    ["a mark with a space in a second name", under(book, "## 1. One", `${mark(": `a`, `b c`")}\n`)],
    ["a mark with a tab after the colon of the path", under(book, "## 1. One", `${mark(":\t`a`")}\n`)],
    ["a mark with no space after the colon of the path", under(book, "## 1. One", `${mark(":`a`")}\n`)],
    ["a mark with a tab after a comma", under(book, "## 1. One", `${mark(": `a`,\t`b`")}\n`)],
  ])("is red on %s, the list unchanged", (_name, text) => {
    expect(onBook(text)).toEqual(STALE);
  });

  it.each([
    ["after a line with three backticks in its middle", (added: string) => insert(book, "export type A = string;\n\n", `x \`\`\` y\n${added}`)],
    ["after a ```ts line in a fence", (added: string) => insert(book, "export type A = string;\n\n", `\`\`\`ts\n${added}`)],
    ["in a fence without a language name", (added: string) => `${book}\n\`\`\`\n${added}\`\`\`\n`],
    ["in a fence that is not closed", (added: string) => `${book}\n\`\`\`\nx\n${added}`],
  ])("hashes a mark %s", (_name, withAdded) => {
    expect(onBook(withAdded(""), withAdded(""))).toEqual([]);
    expect(onBook(withAdded(mark()), withAdded(""))).toEqual(STALE);
  });

  it.each([
    ["an indented fence", "  ```"],
    ["a ~~~ fence", "~~~"],
  ])("does not count %s as a fence: a mark in it is left out", (_name, fence) => {
    const block = (added: string): string => `${book}\n${fence}\n${added}${fence}\n`;
    expect(onBook(block(mark()), block(""))).toEqual([]);
    expect(onBook(block(mark()), block(mark()))).toEqual(STALE);
  });

  it("is red on a book whose text holds U+FFFD, though the list has the sha256 of that text", () => {
    const text = `${book}\uFFFD\n`;
    expect(onBook(text, text)).toEqual(["interfaces.md holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot"]);
  });

  it("is green for the value without the marks and red for the value of the file, when the book has a mark", () => {
    expect(onBook(one, book)).toEqual([]);
    expect(onBook(one, one)).toEqual(STALE);
  });

  it("hashes a mark-shaped line of another design file", () => {
    const text = `a\n\n${mark()}\n`;
    const base = { "arch/v3/b.md": text };
    expect(messages(`${line("b.md", text)}\n`, ["arch/v3/b.md"], base)).toEqual([]);
    expect(messages(`${line("b.md", "a\n\n")}\n`, ["arch/v3/b.md"], base)).toEqual(["b.md has another sha256 than the list says"]);
  });

  it("stays green on the green tree of `arch check` once its book has marks, and a fenced mark in it", () => {
    const green = greenSnapshot();
    const marked = `${under(green[BOOK] ?? "", "## 0. How to read this book")}\n\`\`\`text\n${mark()}\n\`\`\`\n`;
    expect(checkAll(withDesignList(withFile(green, BOOK, marked)))).toEqual([]);
  });
});
