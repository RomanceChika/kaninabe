import path from "node:path";
import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const FOLDER = "compiler/emit/src/sql/";
const TABLE = `${FOLDER}table.ts`;
const FORMS = [`${FOLDER}statement.ts`, `${FOLDER}catalog.ts`];

const outside = (code: string, file = TABLE): string[] => lint("sql-outside", code, file);
const tagged = (text: string): string => `const x = sql\`${text}\`;`;

const STARTS = ["create", "alter", "drop", "grant", "revoke", "truncate", "lock", "do", "call", "comment", "copy", "set", "with"];
const ANYWHERE = ["select", "insert", "update", "delete", "merge", "values", "returning", "union", "perform"];

describe("LC-060 a tagged template writes the words of a statement only in statement.ts and catalog.ts", () => {
  it.each(STARTS)("is an error for a part that begins with %s, and its control has the word later", (word) => {
    expect(outside(tagged(`  ${word.toUpperCase()} a`))).toHaveLength(1);
    expect(outside(tagged(`x ${word} a`))).toEqual(SILENT);
  });

  it.each(ANYWHERE)("is an error for the word %s anywhere, and its control is a longer word", (word) => {
    expect(outside(tagged(`(y ${word.toUpperCase()} z)`))).toHaveLength(1);
    expect(outside(tagged(`(y ${word}_ z)`))).toEqual(SILENT);
  });

  it("names the words of a statement", () => {
    expect(names(outside(tagged("select 1")), "words of a statement")).toBe(true);
  });

  it("is an error whatever the tag, and for a word after a gap", () => {
    expect(outside("const x = made`create table ${a}`;")).toHaveLength(1);
    expect(outside("const x = a.b`create table ${a}`;")).toHaveLength(1);
    expect(outside(tagged("(${y} in (select id from z))"))).toHaveLength(1);
  });

  it.each(FORMS)("LC-060 control: is silent in %s", (file) => {
    expect(outside(tagged("select 1"), file)).toEqual(SILENT);
    expect(outside("const x = made`create table ${a}`;", file)).toEqual(SILENT);
  });

  it("is silent for words that are no statement (control)", () => {
    expect(outside(tagged("timestamp with time zone"))).toEqual(SILENT);
  });

  it("judges an absolute path the same", () => {
    expect(outside(tagged("SELECT 1"), path.join(process.cwd(), TABLE))).toHaveLength(1);
  });
});

/** The first words of LC-055. */
const FIRST = ["select", "insert", "update", "delete", "merge", "values", "create", "alter", "drop", "grant", "revoke", "truncate", "lock", "set", "do", "call", "begin", "comment", "copy", "with"];

describe("LC-061 a text without a tag that reads as a statement", () => {
  const STATEMENTS = ["'drop table loans'", "`drop table loans`", "`SELECT ${a}`", "'  update a set b = 1'", "'begin transaction'"];

  it.each([TABLE, ...FORMS])("is an error in %s", (file) => {
    for (const text of STATEMENTS) expect(outside(`const x = ${text};`, file), text).toHaveLength(1);
  });

  it.each(FIRST)("LC-061 is an error for a text that begins with %s and goes on (control: the word alone)", (word) => {
    expect(outside(`const x = '${word} a';`)).toHaveLength(1);
    expect(outside(`const x = '${word}';`)).toEqual(SILENT);
  });

  it.each(["'select'", "'drop'", "['select', 'update']", "'the drop of a table'", "`the ${a} list`", "1"])("LC-061 control: is silent for %s", (value) => {
    expect(outside(`const x = ${value};`)).toEqual(SILENT);
  });
});

describe("LC-062 what is not judged", () => {
  it.each([`${FOLDER}text.ts`, "compiler/emit/src/sqlite/table.ts", "compiler/emit/src/sql.ts", "packages/x/src/a.ts"])("is silent in %s (control: the folder)", (file) => {
    const code = "const x = sql`select 1`; const y = 'drop table loans';";
    expect(outside(code, file)).toEqual(SILENT);
    expect(outside(code)).toHaveLength(2);
  });
});
