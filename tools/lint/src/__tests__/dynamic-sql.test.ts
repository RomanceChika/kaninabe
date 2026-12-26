import { describe, expect, it } from "vitest";
import { SILENT, lint, names } from "./support.ts";

const FOLDER = "compiler/emit/src/sql/";
const TABLE = `${FOLDER}table.ts`;
const STATEMENT = `${FOLDER}statement.ts`;

const dynamic = (code: string, file = TABLE): string[] => lint("dynamic-sql", code, file);
const tagged = (text: string): string => `const x = sql\`${text}\`;`;
const sweep = (format: string, after = ";"): string => `execute pg_catalog.format('${format}', pg_catalog.current_database())${after}`;

describe("LC-080 execute in a text of the SQL folder", () => {
  it.each(["execute 'a' into b", "execute('a')", "execute'a'", "execute${y}", "execute to_char(1)", "EXECUTE 'a'", "execute functions", "begin execute 'execute'; end", "\\u execute 'a'"])("is an error for %s", (text) => {
    expect(dynamic(tagged(text))).toHaveLength(1);
  });

  it("is an error in a string and in a template without a tag, and names execute", () => {
    expect(dynamic("const x = 'execute v';")).toHaveLength(1);
    expect(names(dynamic("const x = `execute v`;"), "`execute`")).toBe(true);
  });

  it("LC-080 control: is silent for another word and outside the folder", () => {
    expect(dynamic(tagged("executed 'a'"))).toEqual(SILENT);
    expect(dynamic(tagged("execute 'a'"), "compiler/emit/src/sqlite/table.ts")).toEqual(SILENT);
    expect(dynamic("const x = 1;")).toEqual(SILENT);
  });
});

describe("LC-081 the words of a right and of a trigger", () => {
  it.each(["grant execute on f", "for each row execute function f()", "grant execute to r", "has_function_privilege(r, f, 'execute')"])("LC-081 control: is silent for %s", (text) => {
    expect(dynamic(`const x = sql\`${text}\`;`)).toEqual(SILENT);
    expect(dynamic(tagged(text.replace(/execute( on| function| to|')/, "execute v$1")))).toHaveLength(1);
  });

  it('LC-081 control: is silent for the string "execute" alone, and the other side is the same word in a tagged template', () => {
    expect(dynamic("const x = 'execute';")).toEqual(SILENT);
    expect(dynamic(tagged("execute"))).toHaveLength(1);
  });
});

describe("LC-082 the one sweep of statement.ts", () => {
  it.each(["a", "a %I b %L"])("LC-082 control: is silent once for the format %s", (format) => {
    expect(dynamic(tagged(sweep(format)), STATEMENT)).toEqual(SILENT);
  });

  it("does not see that the text stands in the body of a function (SPEC, Not promised)", () => {
    expect(dynamic(tagged(`create function f() returns void language plpgsql as $f$ begin ${sweep("%I")} end; $f$`), STATEMENT)).toEqual(SILENT);
  });

  it.each([
    ["a second one in one text", tagged(`${sweep("%I")} ${sweep("%I")}`), STATEMENT],
    ["a second one in another text", `${tagged(sweep("%I"))} const y = sql\`${sweep("%I")}\`;`, STATEMENT],
    ["%s", tagged(sweep("a %s")), STATEMENT],
    ["a gap in the format", tagged(sweep("a ${b} %I")), STATEMENT],
    ["another file", tagged(sweep("%I")), TABLE],
    ["catalog.ts", tagged(sweep("%I")), `${FOLDER}catalog.ts`],
    ["text put on after the call", tagged(sweep("%I", " || v;")), STATEMENT],
  ])("is an error for %s", (_, code, file) => {
    expect(dynamic(code, file)).toHaveLength(1);
  });
});
