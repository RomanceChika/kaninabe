import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";
import { ARTIFACT, BASE_INDEX, CODE_1, CODE_2, EMPTY, EXPR, FINDINGS, GREEN, MARKS, MODULES, SECTION_1, SECTION_2, at, bookOf, check, edit, listed, red } from "./support.ts";

const SIDE = "compiler/expr/src/side/index.ts";
const DEEP = "compiler/expr/src/deep/er/index.ts";
const TERM = "export type Term = { readonly op: string };\n";

/** The module tree of the small book, with `entries` for the module `expr`. */
const tree = (entries: unknown): string =>
  edit(MODULES, '"compiler/expr","units":[]', `"compiler/expr","units":[],"entries":${JSON.stringify(entries)}`);
const WITH = tree(["side", "deep/er"]);
const unmarked = (entry: string, name: string): string => `${entry} exports ${name}, but no section of the book marks it as landed`;

const run = (side: string, deep: string = EMPTY, book: string = bookOf()) => check({ files: { "m.json": WITH, "book.md": book, [`tree/${SIDE}`]: side, [`tree/${DEEP}`]: deep } });

describe("an entry that the entries of the module tree give", () => {
  it("is red without a mark when it exports something, in the words of any entry", () => {
    expect(run(TERM)).toEqual(red(unmarked(SIDE, "Term")));
    expect(run(EMPTY, "export const one = 1;\n")).toEqual(red(unmarked(DEEP, "one")));
  });

  it("is green without a mark when it is empty (control)", () => {
    expect(run(EMPTY)).toEqual(GREEN);
    expect(run("type Local = string;\nexport {};\n")).toEqual(GREEN);
  });

  it("follows a re-export inside the module", () => {
    const files = { "m.json": WITH, [`tree/${DEEP}`]: EMPTY, [`tree/${SIDE}`]: 'export * from "./t.ts";\n', "tree/compiler/expr/src/side/t.ts": TERM };
    expect(check({ files })).toEqual(red(unmarked(SIDE, "Term")));
  });

  it("is owned by its module: a name that it may not export is named", () => {
    const book = bookOf(SECTION_1, SECTION_2, undefined, { 1: [FINDINGS], 2: [ARTIFACT] });
    expect(run("export type Severity = string;\n", EMPTY, book)).toEqual(
      red(`${at(1, FINDINGS)}: Severity is exported by ${SIDE}, which is not its owner`, unmarked(SIDE, "Severity")),
    );
  });

  const marked = (side: string, entry = SIDE) => bookOf(SECTION_1, SECTION_2, undefined, { ...MARKS, 3: [side === "list" ? listed(entry, "Term") : entry] });

  it("is compared by the rules of the mark when it is marked", () => {
    expect(run(TERM, EMPTY, marked("whole"))).toEqual(GREEN);
    expect(run("export type Term = { readonly op: number };\n", EMPTY, marked("whole"))).toEqual(red(`${at(3, SIDE)}: Term differs between the book and the code`));
    expect(run(EMPTY, EMPTY, marked("whole"))).toEqual(red(`${at(3, SIDE)}: Term is in the book but not exported by the code`));
    expect(run(`${TERM}export type X = string;\n`, EMPTY, marked("list"))).toEqual(red(`${SIDE} exports X, but no mark of it lists the name`));
  });

  it("exits 2 when a marked one is not there", () => {
    const report = check({ files: { "m.json": WITH, "book.md": marked("whole"), [`tree/${DEEP}`]: EMPTY } });
    expect(report).toEqual({ code: 2, out: "", err: `book: cannot read ${SIDE}\n` });
  });

  it("is green for no entries and for an empty list (control)", () => {
    expect(check({ files: { "m.json": tree([]) } })).toEqual(GREEN);
    expect(check()).toEqual(GREEN);
  });
});

describe("no verdict: entries of the module tree that are not a list of names", () => {
  it.each([
    ["a name", "side"],
    ["a list of numbers", [1]],
    ["a list with an object", ["side", {}]],
    ["null", null],
    ["an object", {}],
  ])("exits 2 for %s", (_what, entries) => {
    const report = check({ files: { "m.json": tree(entries) } });
    expect(report).toMatchObject({ code: 2, out: "" });
    expect(report.err).toMatch(/^book: .+\n$/u);
  });
});

describe("no verdict: entries of the module tree whose names are not of the form of a name", () => {
  it.each(["", "Side", "side/", "/side", "side//er", "-side", "side-", "side/-er", "../side", "side.ts", "si de", "side\\er", "sidé", "sIde", "side/Er", "side/er-", "side/e.r", "si_de", "side\nx"])("exits 2 for the name %j", (name) => {
    const report = check({ files: { "m.json": tree(["deep/er", name]), [`tree/${DEEP}`]: EMPTY, [`tree/compiler/expr/src/${name}/index.ts`]: EMPTY } });
    expect(report).toMatchObject({ code: 2, out: "" });
    expect(report.err).toMatch(/^book: the module tree .+\n$/u);
  });

  it.each(["side", "s", "9", "side-2/deep-er", "a/b/c", "a--b", "a/b/c/d"])("judges as usual for the name %j (control)", (name) => {
    const entry = `tree/compiler/expr/src/${name}/index.ts`;
    expect(check({ files: { "m.json": tree([name]), [entry]: EMPTY } })).toEqual(GREEN);
    expect(check({ files: { "m.json": tree([name]), [entry]: TERM } })).toEqual(red(unmarked(entry.slice(5), "Term")));
  });
});

/** The small book and its tree as real files, so that a file that is not there and one that cannot be read are told apart. */
describe("the file of an entry that only entries gives, on disk", () => {
  let root = "";
  const put = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const onDisk = (book: string = bookOf()) => {
    put("book.md", book);
    const written = { out: "", err: "" };
    const spy = (stream: NodeJS.WriteStream, key: "out" | "err") =>
      vi.spyOn(stream, "write").mockImplementation((chunk: string | Uint8Array) => {
        written[key] += String(chunk);
        return true;
      });
    try {
      spy(process.stdout, "out");
      spy(process.stderr, "err");
      return { code: main([join(root, "book.md"), join(root, "m.json"), root], nodeIo()), ...written };
    } finally {
      vi.restoreAllMocks();
    }
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "book-"));
    put("m.json", tree(["side"]));
    put(FINDINGS, CODE_1);
    put(ARTIFACT, CODE_2);
    put(BASE_INDEX, EMPTY);
    put(EXPR, EMPTY);
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const cannot = { code: 2, out: "", err: `book: cannot read ${SIDE}\n` };

  it("is as an entry that exports nothing when it is not there", () => {
    expect(onDisk()).toEqual(GREEN);
    put("compiler/expr/src/side", "not a folder");
    expect(onDisk()).toEqual(GREEN);
  });

  it("is no verdict when it is there and cannot be read", () => {
    mkdirSync(join(root, SIDE), { recursive: true });
    expect(onDisk()).toEqual(cannot);
  });

  it("is red when it is there and exports something (control)", () => {
    put(SIDE, TERM);
    expect(onDisk()).toEqual(red(unmarked(SIDE, "Term")));
  });

  it("is no verdict when a mark names it and it is not there", () => {
    expect(onDisk(bookOf(SECTION_1, SECTION_2, undefined, { ...MARKS, 3: [SIDE] }))).toEqual(cannot);
  });

  it("is no verdict when a file that it re-exports is not there", () => {
    put(SIDE, 'export * from "./nope.ts";\n');
    expect(onDisk()).toEqual({ code: 2, out: "", err: "book: cannot read compiler/expr/src/side/nope.ts\n" });
  });

  it("keeps the file of a unit and of a module required", () => {
    rmSync(join(root, ARTIFACT));
    expect(onDisk(bookOf(SECTION_1, SECTION_2, undefined, { 1: [FINDINGS] }))).toEqual({ code: 2, out: "", err: `book: cannot read ${ARTIFACT}\n` });
    put(ARTIFACT, CODE_2);
    rmSync(join(root, EXPR));
    expect(onDisk()).toEqual({ code: 2, out: "", err: `book: cannot read ${EXPR}\n` });
  });
});
