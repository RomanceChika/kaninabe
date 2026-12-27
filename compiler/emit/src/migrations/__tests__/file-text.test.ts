import { describe, expect, it } from "vitest";
import { objectsOf, toMigrations } from "@kaninabe/emit/migrations";
import { CLOSING, FILES, idOf, LIBRARY, LOANS, made, names, NOTHING, object, OPEN, readRule, SCHEMA, workingOf } from "./library.ts";

const ONE = "20270101000010_all.sql";
const inOneFile = (objects: typeof LIBRARY): string => {
  const [file] = toMigrations(objects, names(Object.fromEntries(Object.keys(FILES).map((key) => [key, key === "function:lend" ? undefined : ONE]))), NOTHING).files;
  if (file === undefined) throw new Error("no file");
  return file.text;
};

describe("the text of a file", () => {
  it("MI-010 is the mark, the objects, three settings, and the statements, and nothing of the time or the machine", () => {
    expect(made().find(({ key }) => key === FILES["table:loans"])).toEqual({
      kind: "file",
      role: "migration",
      key: FILES["table:loans"],
      emitter: "emit/migrations",
      text: [
        "-- Generated from the specs. Do not edit: change the spec and generate again.",
        "-- object table:app.loans",
        "-- object policy_set:app.loans",
        "",
        "set check_function_bodies = on;",
        "set standard_conforming_strings = on;",
        "set search_path = '';",
        "",
        LOANS.sql,
        "",
        readRule(OPEN).sql,
        "",
      ].join("\n"),
    });
  });
  it("MI-010 control: every file begins with the same settings", () => {
    const settings = made().map(({ text }) => text.split("\n").filter((line) => line.startsWith("set ")).join());
    expect(settings).toHaveLength(4);
    expect(new Set(settings).size).toBe(1);
  });

  it("MI-011 an object stands after what it depends on, and the closing privileges stand last, whatever the given order is", () => {
    const given = [CLOSING, readRule(OPEN), LOANS, SCHEMA];
    const text = inOneFile(given);
    expect(objectsOf(text)).toEqual(["schema:app", "table:app.loans", "policy_set:app.loans", "acl_sweep:closing"]);
    expect(text.slice(text.indexOf(SCHEMA.sql))).toBe(`${[SCHEMA, LOANS, readRule(OPEN), CLOSING].map(({ sql }) => sql).join("\n\n")}\n`);
  });
  it("MI-011 control: between objects that do not depend on each other the given order stays", () => {
    const [a, b] = ["a", "b"].map((name) => object("table", "loans", `table:app.${name}`, `create table app.${name} ();`));
    if (a === undefined || b === undefined) throw new Error("two tables");
    expect(objectsOf(inOneFile([b, a, SCHEMA, LOANS, readRule(OPEN), CLOSING])).slice(0, 2)).toEqual(["table:app.b", "table:app.a"]);
    expect(objectsOf(inOneFile([a, b, SCHEMA, LOANS, readRule(OPEN), CLOSING])).slice(0, 2)).toEqual(["table:app.a", "table:app.b"]);
  });

  it("MI-012 the objects are read back from the head alone: a line of a body or a literal adds none", () => {
    const hidden = readRule("state <> '\n-- object table:app.other\n'");
    expect(objectsOf(inOneFile([SCHEMA, LOANS, hidden, CLOSING]))).toEqual(["schema:app", "table:app.loans", "policy_set:app.loans", "acl_sweep:closing"]);
    for (const { objects } of workingOf(made()).files) expect(objects).not.toEqual([]);
    expect(objectsOf(inOneFile([SCHEMA, LOANS, readRule(OPEN), { ...LOANS, id: idOf("table:app.loans ") }, CLOSING]))).toContain("table:app.loans ");
    expect(objectsOf(`-- by hand\n-- object table:app.loans\n${inOneFile([SCHEMA, LOANS, hidden, CLOSING])}`)).toEqual([]);
    expect(objectsOf("-- by hand\n-- object table:app.loans\ncreate table app.loans ();\n")).toEqual([]);
    expect(objectsOf("-- object table:app.loans\ncreate table app.loans ();\n")).toEqual([]);
  });
  it("MI-012 control: an id with a space is read whole, also at the end of a file that was cut", () => {
    const clock = object("function", "loans", "function:app.due(timestamp with time zone)", "select 1;");
    const text = inOneFile([SCHEMA, LOANS, readRule(OPEN), CLOSING, { ...clock, objectKind: "table" }]);
    expect(objectsOf(text)).toContain("function:app.due(timestamp with time zone)");
    expect(objectsOf(text.split("\n").slice(0, 3).join("\n"))).toEqual(["schema:app", "table:app.loans"]);
  });
});
