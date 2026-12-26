import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { designHashFindings } from "../design-hash.ts";
import { checkAll, greenSnapshot, withDesignList, withFile } from "./fixtures.ts";

const LIST = "arch/v3/design-files.sha256";
const sha = (text: string): string => createHash("sha256").update(text, "utf8").digest("hex");
const files = { "arch/v3/a.json": '{"a":1}\n', "arch/v3/b.md": "# b ひとつ\n" };
const paths = Object.keys(files);
const line = (name: string, text: string): string => `${sha(text)}  ${name}`;
/** A list: an empty line between every two lines. */
const listOf = (...lines: readonly string[]): string => `${lines.join("\n\n")}\n`;
const right = listOf(line("a.json", files["arch/v3/a.json"]), line("b.md", files["arch/v3/b.md"]));
/** The message of a line whose hash is not the one of `text`: it says the line that is right. */
const stale = (name: string, text: string): string => `${name} has another sha256 than the list says; its line is "${line(name, text)}"`;
const UNKNOWN = (name: string): string => `${name} is not a tracked file of arch/v3 or a part of interfaces.md`;
const missing = (name: string, text: string): string => `${name} has no line in the list; its line is "${line(name, text)}"`;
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
    expect(messages(list, Object.keys(base), base)).toEqual([missing("b.md", files["arch/v3/b.md"]), missing("c.json", "{}\n")]);
  });

  it("needs no line for a file of a directory under arch/v3 (control)", () => {
    const base = { ...files, "arch/v3/sub/x.json": "{}\n" };
    expect(messages(right, Object.keys(base), base)).toEqual([]);
  });

  it("reads a list without a final line feed", () => {
    expect(run(right.trimEnd())).toEqual([]);
  });

  it("names the list and the file when a hash is not the sha256 of the file", () => {
    const found = run(listOf(line("a.json", "other"), line("b.md", files["arch/v3/b.md"])));
    expect(found).toEqual([{ check: "design-hash", path: LIST, message: stale("a.json", files["arch/v3/a.json"]) }]);
  });

  it("is red on each line that is wrong, not on the first or the last only", () => {
    const found = run(listOf(line("a.json", "other"), line("b.md", "other")));
    expect(found.map((f) => f.message)).toEqual([stale("a.json", files["arch/v3/a.json"]), stale("b.md", files["arch/v3/b.md"])]);
  });

  it("is red on a line that is not a hash, two spaces and a file name", () => {
    for (const bad of ["", "abc  a.json", `${sha("x")} a.json`, `${sha("x").toUpperCase()}  a.json`, `${sha("x")}  `, `${sha("x")}  a.json `, `0${sha("x")}  a.json`, `${sha("x")} *a.json`]) {
      expect(messages(`${right}\n${bad}\n`)).toEqual([`line 5 is not "<64 hex digits>  <file name>"`]);
    }
  });

  it("is red on a file name that is a path or goes up", () => {
    const base = { ...files, "arch/v3/sub/x.json": "{}\n" };
    const tracked = Object.keys(base);
    for (const name of ["sub/x.json", "../x", "a..b"]) {
      expect(messages(`${right}\n${line(name, "{}\n")}\n`, tracked, base)).toEqual([`${name} is a path, not a file name of arch/v3`]);
    }
  });

  it("is red on a wrong line and on an unlisted .py file together", () => {
    const base = { ...files, "arch/v3/c.py": "x = 1\n" };
    const list = listOf(line("a.json", "other"), line("b.md", files["arch/v3/b.md"]));
    expect(messages(list, Object.keys(base), base)).toEqual([stale("a.json", files["arch/v3/a.json"]), missing("c.py", "x = 1\n")]);
  });

  it("is red on a file that is not tracked, whatever its hash", () => {
    expect(messages(`${right}\n${line("c.json", "c")}\n`)).toEqual([UNKNOWN("c.json")]);
    expect(messages(right, ["arch/v3/a.json"])).toEqual([UNKNOWN("b.md")]);
  });

  it("is red on a tracked design file whose text cannot be read, with a line and without one", () => {
    const base = { "arch/v3/a.json": files["arch/v3/a.json"] };
    const unread = "b.md is tracked and its text cannot be read";
    expect(messages(right, paths, base)).toEqual([unread, UNKNOWN("b.md")]);
    expect(messages(listOf(line("a.json", files["arch/v3/a.json"])), paths, base)).toEqual([unread]);
  });

  it("is red on a file whose text holds U+FFFD, whatever the list says, and says so before it judges the hash", () => {
    const broken = { "arch/v3/a.json": '{"a":"\uFFFD"}\n', "arch/v3/b.md": "# \uFFFD\n" };
    const red = (name: string): string => `${name} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`;
    const lists = [listOf(line("a.json", broken["arch/v3/a.json"]), line("b.md", broken["arch/v3/b.md"])), listOf(line("a.json", "other"), line("b.md", "other"))];
    for (const list of lists) expect(messages(list, paths, broken)).toEqual([red("a.json"), red("b.md")]);
  });

  it("is red on a file that is named twice, once", () => {
    expect(messages(`${right}\n${line("a.json", files["arch/v3/a.json"])}\n`)).toEqual(["a.json is named twice"]);
  });

  it("is red on a list that has no line", () => {
    expect(messages("", [])).toEqual(['line 1 is not "<64 hex digits>  <file name>"']);
  });

  it("is red when two lines have no empty line between them, or something else there", () => {
    const [first, second] = [line("a.json", files["arch/v3/a.json"]), line("b.md", files["arch/v3/b.md"])];
    const red = "line 2 is not empty: an empty line stands between two lines of the list";
    expect(messages(`${first}\n${second}\n`)).toEqual([red, missing("b.md", files["arch/v3/b.md"])]);
    expect(messages(`${first}\n \n${second}\n`)).toEqual([red]);
    expect(messages(`${first}\n# note\n${second}\n`)).toEqual([red]);
  });
});

const BOOK = "arch/v3/interfaces.md";
const TAIL = "\n## 3. Three\n\nlast words\n";
const broken = (part: string): string => `interfaces.md#${part} holds U+FFFD or bytes that are not UTF-8, so its sha256 cannot be checked from the snapshot`;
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
/** The parts of a book of this file, cut apart from the check: every heading `## <number>. ` of these texts starts a part, but for the ones a test names itself. */
const partsOf = (text: string): (readonly [string, string])[] =>
  text.split(/^(?=## \d+\. )/m).map((part) => [`interfaces.md#${/^## (\d+)\. /.exec(part)?.[1] ?? "start"}`, part]);
/** The list that has the sha256 of each part of `text`, its marks (if any) not left out. */
const bookList = (text: string): string => listOf(...partsOf(text).map(([name, part]) => line(name, part)));
/** The findings on a book, with a list that has the sha256 of the parts of `hashed` for it. */
const onBook = (text: string, hashed: string = book): string[] => messages(bookList(hashed), [BOOK], { [BOOK]: text });
/** The part names that the findings on a book call out of date. */
const staleParts = (text: string, hashed: string = book): string[] =>
  onBook(text, hashed).map((message) => /^interfaces\.md#(\S+) has another sha256 than the list says; its line is "[0-9a-f]{64} {2}interfaces\.md#\1"$/.exec(message)?.[1] ?? message);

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
    expect(staleParts(one.replace(mark(), ""))).toEqual(["1"]);
  });

  it("takes out one empty line after a run, not two", () => {
    expect(staleParts(under(book, "## 1. One", `${mark()}\n\n`))).toEqual(["1"]);
  });

  it("is green for a mark and its empty line in a paragraph or in a table (the text does not change)", () => {
    for (const after of ["first words\n", "| - | - |\n"]) expect(onBook(insert(book, after, `${mark()}\n`))).toEqual([]);
  });

  it("keeps a line of spaces after a mark", () => {
    expect(staleParts(under(book, "## 1. One", `${mark()} \n`))).toEqual(["1"]);
  });

  it("takes a mark at the end of the book, and only the mark, when no empty line follows it", () => {
    expect(onBook(`${book}${mark()}`)).toEqual([]);
    expect(onBook(`${book}${mark().trimEnd()}`)).toEqual([]);
    expect(staleParts(`${book}\n${mark()}`)).toEqual(["3"]);
  });

  it.each([
    ["a word of the body", book.replace("first words", "first word")],
    ["a word in a ts block", book.replace("type A", "type B")],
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
    expect(staleParts(text)).toEqual(["1"]);
  });

  it.each([
    ["after a line with three backticks in its middle", "1", (added: string) => insert(book, "export type A = string;\n\n", `x \`\`\` y\n${added}`)],
    ["after a ```ts line in a fence", "1", (added: string) => insert(book, "export type A = string;\n\n", `\`\`\`ts\n${added}`)],
    ["in a fence without a language name", "3", (added: string) => `${book}\n\`\`\`\n${added}\`\`\`\n`],
    ["in a fence that is not closed", "3", (added: string) => `${book}\n\`\`\`\nx\n${added}`],
  ])("hashes a mark %s", (_name, part, withAdded) => {
    expect(onBook(withAdded(""), withAdded(""))).toEqual([]);
    expect(staleParts(withAdded(mark()), withAdded(""))).toEqual([part]);
  });

  it.each([
    ["an indented fence", "  ```"],
    ["a ~~~ fence", "~~~"],
  ])("does not count %s as a fence: a mark in it is left out", (_name, fence) => {
    const block = (added: string): string => `${book}\n${fence}\n${added}${fence}\n`;
    expect(onBook(block(mark()), block(""))).toEqual([]);
    expect(staleParts(block(mark()), block(mark()))).toEqual(["3"]);
  });

  it("is red on a book whose text holds U+FFFD, though the list has the sha256 of that text", () => {
    const text = `${book}\uFFFD\n`;
    expect(onBook(text, text)).toEqual([broken("3")]);
  });

  it("is red on a mark-shaped line that holds U+FFFD: it is not a mark", () => {
    for (const bad of [mark(": `a\uFFFD`"), mark(": `a`, `b\uFFFD`"), "Landed: `a\uFFFDb`\n"]) expect(onBook(under(book, "## 1. One", `${bad}\n`))).toEqual([broken("1")]);
  });

  it("is green for the value without the marks and red for the value of the file, when the book has a mark", () => {
    expect(onBook(one, book)).toEqual([]);
    expect(staleParts(one, one)).toEqual(["1"]);
  });

  it("hashes a mark-shaped line of another design file", () => {
    const text = `a\n\n${mark()}\n`;
    const base = { "arch/v3/b.md": text };
    expect(messages(`${line("b.md", text)}\n`, ["arch/v3/b.md"], base)).toEqual([]);
    expect(messages(`${line("b.md", "a\n\n")}\n`, ["arch/v3/b.md"], base)).toEqual([stale("b.md", text)]);
  });

  it("stays green on the green tree of `arch check` once its book has marks, and a fenced mark in it", () => {
    const green = greenSnapshot();
    const marked = `${under(green[BOOK] ?? "", "## 0. How to read this book")}\n\`\`\`text\n${mark()}\n\`\`\`\n`;
    expect(checkAll(withDesignList(withFile(green, BOOK, marked)))).toEqual([]);
  });
});

describe("design hash of the book: one line per part", () => {
  const parts = partsOf(book);
  const [start, first, second, third] = parts.map(([, text]) => text);
  const lines = parts.map(([name, text]) => line(name, text));

  it("has the parts of the example book: the text before the first section and each section", () => {
    expect(parts.map(([name]) => name)).toEqual(["interfaces.md#start", "interfaces.md#1", "interfaces.md#2", "interfaces.md#3"]);
  });

  it.each([
    ["the text before the first section", "# book", "# books", "start"],
    ["the heading of a section", "## 2. Two", "## 2. Too", "2"],
    ["the end of the heading of a section", "## 2. Two\n", "## 2. Two \n", "2"],
    ["the last line of a section, next to the heading of the next one", "| a | b |", "| a | c |", "2"],
    ["the last line of the book", "last words", "last word", "3"],
  ])("is red on a change of %s, and names that part only", (_name, before, after, part) => {
    expect(staleParts(book.replace(before, after))).toEqual([part]);
    expect(onBook(book)).toEqual([]);
  });

  it("is green when two changes of neighbouring sections, each with its own line, are put together", () => {
    const [one, two] = [`${String(first)}x\n`, `${String(second)}y\n`];
    const [a, b] = [line("interfaces.md#1", one), line("interfaces.md#2", two)];
    const list = listOf(String(lines[0]), a, b, String(lines[3]));
    expect(messages(list, [BOOK], { [BOOK]: [start, one, two, third].join("") })).toEqual([]);
    expect(messages(list, [BOOK], { [BOOK]: [start, one, second, third].join("") })).toEqual([stale("interfaces.md#2", String(second))]);
  });

  it("is red on sections that changed places, until their lines do too", () => {
    const swapped = [start, second, first, third].join("");
    expect(onBook(swapped)).toEqual(["the lines of interfaces.md are not in the order of its parts"]);
    expect(onBook(swapped, swapped)).toEqual([]);
  });

  it("is red on a section that is added or taken away, the list unchanged", () => {
    const added = "\n## 4. Four\n\nmore\n";
    expect(onBook(`${book}${added.slice(1)}`)).toEqual([missing("interfaces.md#4", added.slice(1))]);
    expect(onBook(book.replace(String(third), ""))).toEqual([UNKNOWN("interfaces.md#3")]);
  });

  it("is red on a section that is added in the middle, until its line stands there", () => {
    const added = "## 4. Four\n\nmore\n\n";
    const middle = [start, first, added, second, third].join("");
    expect(onBook(middle)).toEqual([missing("interfaces.md#4", added)]);
    expect(messages(listOf(...lines, line("interfaces.md#4", added)), [BOOK], { [BOOK]: middle })).toEqual(["the lines of interfaces.md are not in the order of its parts"]);
    expect(onBook(middle, middle)).toEqual([]);
  });

  it("is red on every two lines without an empty line between them: two parts, and a part and another file", () => {
    const base = { ...files, [BOOK]: book };
    const all = [line("a.json", files["arch/v3/a.json"]), ...lines, line("b.md", files["arch/v3/b.md"])];
    expect(messages(listOf(...all), Object.keys(base), base)).toEqual([]);
    for (const gap of all.slice(1).map((_line, index) => index + 1)) {
      const list = `${listOf(...all.slice(0, gap)).trimEnd()}\n${listOf(...all.slice(gap))}`;
      expect(messages(list, Object.keys(base), base)).toContain(`line ${2 * gap} is not empty: an empty line stands between two lines of the list`);
    }
  });

  it("is red on an empty line at the end of the list", () => {
    expect(messages(`${bookList(book)}\n`, [BOOK], { [BOOK]: book })).toEqual(["the list ends with an empty line"]);
  });

  it("is red on the line of a part when there is no book", () => {
    expect(messages(listOf(line("a.json", files["arch/v3/a.json"]), line("interfaces.md#start", "")), ["arch/v3/a.json"], files)).toEqual([UNKNOWN("interfaces.md#start")]);
  });

  it("is red on two sections of the same number, whether the list has one line or two for them", () => {
    const again = "## 3. Other\n";
    const twice = `${book}${again}`;
    const red = "arch/v3 has interfaces.md#3 twice, so its line does not say which";
    expect(onBook(twice)).toEqual([red]);
    expect(onBook(twice, twice)).toContain(red);
  });

  it("tells a number apart from the same number with a zero before it", () => {
    const zero = book.replace("## 3. ", "## 03. ");
    expect(onBook(zero)).toEqual([UNKNOWN("interfaces.md#3"), missing("interfaces.md#03", String(third).replace("## 3. ", "## 03. "))]);
  });

  it("does not take a heading in a code fence, or a heading of another form, for the start of a section", () => {
    const more = "```text\n## 7. Seven\n```\n## Seven\n### 8. Eight\n# 8. Eight\n## 8.1 Eight\n ## 8. Eight\n";
    expect(messages(listOf(...lines.slice(0, 3), line("interfaces.md#3", `${String(third)}${more}`)), [BOOK], { [BOOK]: `${book}${more}` })).toEqual([]);
  });

  it("is red on the one line of the whole book, and says the line of each part", () => {
    expect(messages(listOf(line("interfaces.md", book)), [BOOK], { [BOOK]: book })).toEqual([UNKNOWN("interfaces.md"), ...parts.map(([name, text]) => missing(name, text))]);
  });

  it("is red on a design file that has the name of a part, though the line of the part is right", () => {
    const base = { [BOOK]: book, "arch/v3/interfaces.md#3": "x\n" };
    expect(messages(bookList(book), Object.keys(base), base)).toEqual(["arch/v3 has interfaces.md#3 twice, so its line does not say which"]);
  });

  it("lets the lines of other files stand anywhere among the lines of the book", () => {
    const base = { ...files, [BOOK]: book };
    const mixed = listOf(...lines.slice(0, 2), line("b.md", files["arch/v3/b.md"]), ...lines.slice(2), line("a.json", files["arch/v3/a.json"]));
    expect(messages(mixed, Object.keys(base), base)).toEqual([]);
  });
});
