import { describe, expect, it } from "vitest";
import { declaredNames, toMigrations } from "@kaninabe/emit/migrations";
import { byHand, CLOSING, FILES, idOf, LIBRARY, lend, LOANS, names, NOTHING, object, OPEN, told, workingOf, made } from "./library.ts";

const toldBy = (strategy = names(), objects = LIBRARY, working = NOTHING): readonly string[] => told(toMigrations(objects, strategy, working).findings);

describe("the declared names", () => {
  it.each(["lend.sql", "2027010100003_lend.sql", "202701010000300_lend.sql", "20270101000030_Lend.sql", "20270101000030_.sql", "20270101000030_lend", "20270101000030_lend.sql\n", "x/20270101000030_lend.sql", "20270101000030_lend.sql.sql", "20270101000030_lend-book.sql", "20270101000030_lend book.sql", ""])(
    "MI-001 a name of another shape is a finding: %j",
    (file) => { expect(toldBy(names({ "function:lend": file })).map((line) => line.slice(0, 4))).toEqual(["MG1 "]); },
  );
  it("MI-001 the place of every finding about a declared file is its declaration", () => {
    const at = (key: string, file: string, objects = LIBRARY, working = NOTHING): readonly unknown[] => toMigrations(objects, names({ [key]: file }), working).findings.map((one) => one.at);
    const lendAt = { file: "product.md", pointer: "function:lend" };
    const twice = declaredNames({ names: [...names().names, ...names().names.filter(({ key }) => key === "function:lend")] });
    expect(toMigrations(LIBRARY, twice, NOTHING).findings.map((one) => one.at)).toEqual([lendAt]);
    for (const file of ["lend.sql", "20270101000015_lend.sql", "20270101000091_lend.sql"]) expect(at("function:lend", file)).toEqual([lendAt]);
    expect(at("function:other", "20270101000040_other.sql")).toEqual([{ file: "product.md", pointer: "function:other" }]);
    expect(at("function:lend", FILES["function:lend"], [...LIBRARY.filter(({ group }) => group !== "lend"), { ...lend(OPEN), dependsOn: [idOf("table:app.none")] }])).toEqual([lendAt]);
    expect(at("function:lend", FILES["function:lend"], LIBRARY, { files: [byHand("20270101000030_hand.sql")] })).toEqual([lendAt]);
    expect(at("function:lend", "20270101000010_lend.sql", LIBRARY.map((one) => (one.group === "lend" ? { ...one, dependsOn: [] } : one)))).toEqual([{ file: "product.md", pointer: "schema:$system" }, lendAt]);
    expect(at("function:more", "20270101000040_more.sql", [...LIBRARY, { ...LOANS, objectKind: "function", group: "more" }])).toEqual([{ file: "product.md", pointer: "function:more" }]);
  });
  it("MI-001 an object without a declared name is a finding, at the place that the object comes from", () => {
    const { findings } = toMigrations(LIBRARY, names({ "function:lend": undefined }), NOTHING);
    expect(findings.map(({ check, at }) => [check, at])).toEqual([["MG1", { file: "lend.md" }]]);
  });
  it("MI-001 a key without a name is told once, for all its objects", () => {
    expect(toldBy(names({ "function:lend": undefined }), [...LIBRARY, { ...lend(OPEN), id: idOf("function:app.lend(text)") }])).toEqual(["MG1 lend.md"]);
  });
  it("MI-001 an object that comes from nowhere is told at the product", () => {
    const nowhere = { ...lend(OPEN), provenance: [] };
    expect(toMigrations([...LIBRARY.filter(({ id }) => id !== nowhere.id), nowhere], names({ "function:lend": undefined }), NOTHING).findings.map(({ at }) => at.file)).toEqual(["product.md"]);
  });
  it("MI-001 control: the shortest word is a name, and every object of the library has one", () => {
    expect(toldBy(names({ "function:lend": "20270101000030_0.sql" }))).toEqual([]);
    expect(toldBy()).toEqual([]);
  });

  it("MI-002 a second declaration of one key is a finding, with another name or with the same", () => {
    for (const file of ["20270101000031_lend.sql", FILES["function:lend"]]) {
      const twice = [...names().names, ...names({ "function:lend": file }).names.filter(({ key }) => key === "function:lend")];
      expect(toldBy(declaredNames({ names: twice }))).toEqual([`MG6 ${file.slice(12)}`]);
    }
  });
  it("MI-002 control: two keys with one name are one file", () => {
    expect(made().filter(({ key }) => key === FILES["table:loans"])).toHaveLength(1);
  });

  it("MI-003 a name that the spec declares for something that nothing makes is a finding", () => {
    expect(toldBy(names({ "function:other": "20270101000040_other.sql" }))).toEqual(["MG8 40_other.sql"]);
  });
  it("MI-003 control: a name that stands for a kind which this table does not have is none", () => {
    const more = [...names().names, { key: "index:loans", file: FILES["table:loans"], explicit: false, at: { file: "loans.md" } }];
    expect(toldBy(declaredNames({ names: more }))).toEqual([]);
  });
});

describe("the order of the files", () => {
  it("MI-004 an object that depends on one that nothing makes is a finding", () => {
    expect(toldBy(names({ "table:loans": undefined }), LIBRARY.filter((one) => one !== LOANS))).toEqual(["MG7 20_loans.sql", "MG7 30_lend.sql", "MG7 90_closing.sql"]);
  });
  it("MI-004 control: with that object there is none", () => { expect(toldBy()).toEqual([]); });

  it("MI-005 an object that depends on one of a later file is a finding", () => {
    expect(toldBy(names({ "function:lend": "20270101000015_lend.sql" }))).toEqual(["MG2 15_lend.sql"]);
  });
  it("MI-005 control: the same function after its table, or in the file of its table, is none", () => {
    expect(toldBy(names({ "function:lend": "20270101000021_lend.sql" }))).toEqual([]);
    expect(toldBy(names({ "function:lend": FILES["table:loans"] }))).toEqual([]);
  });
  it("MI-005 two files that need each other are told so: no later name is right", () => {
    const [a, b, c] = ["a", "b", "c"].map((one) => (needs: readonly string[]) => object("table", one, `table:app.${one}`, `create table app.${one} ();`, needs));
    const more = object("index", "a", "index:app.a_more", "create index a_more on app.a (id);", ["table:app.c"]);
    if (a === undefined || b === undefined || c === undefined) throw new Error("three tables");
    const place = (indexFile: string): readonly string[] => toMigrations([...LIBRARY, a([]), b(["table:app.a"]), c(["table:app.b"]), more], names({ "table:a": "20270101000040_a.sql", "table:b": "20270101000041_b.sql", "table:c": "20270101000042_c.sql", "index:a": indexFile }), NOTHING).findings.map(({ check, fix }) => `${check} ${fix}`);
    expect(place("20270101000040_a.sql")).toEqual(["MG2 No order of the two files is right: declare one name for both."]);
    expect(place("20270101000039_more.sql")).toEqual(["MG2 Declare a later name for this file."]);
    expect(place("20270101000043_more.sql")).toEqual([]);
  });
  it("MI-005 a file that a third one needs is not in a circle for that", () => {
    const closing = { ...CLOSING, dependsOn: [...CLOSING.dependsOn, ...LIBRARY.filter(({ group }) => group === "lend").map(({ id }) => id)] };
    const { findings } = toMigrations([...LIBRARY.filter((one) => one !== CLOSING), closing], names({ "function:lend": "20270101000015_lend.sql" }), NOTHING);
    expect(findings.map(({ check, message, fix }) => [check, message, fix])).toEqual([["MG2", "function:app.lend(integer) needs table:app.loans, which the later 20270101000020_loans.sql makes.", "Declare a later name for this file."]]);
  });

  it("MI-006 a migration after the closing one is a finding, generated or written by hand", () => {
    expect(toldBy(names({ "function:lend": "20270101000091_lend.sql" }))).toEqual(["MG2 91_lend.sql"]);
    expect(toldBy(names(), LIBRARY, { files: [byHand("20270101000091_hand.sql")] })).toEqual(["MG2 91_hand.sql"]);
    expect(toldBy(names(), LIBRARY, { files: [byHand("202701010000900_hand.sql")] }), "before it by name, after it by number").toEqual(["MG2 900_hand.sql"]);
    expect(toldBy(names(), LIBRARY, { files: [byHand("2027010100009_hand.sql")] }), "before it by number, after it by name").toEqual(["MG2 9_hand.sql"]);
  });
  it("MI-006 control: one before it is none", () => {
    expect(toldBy(names(), LIBRARY, { files: [byHand("20270101000089_hand.sql")] })).toEqual([]);
  });

  it("MI-007 the name of a migration written by hand is a finding", () => {
    expect(toldBy(names(), LIBRARY, { files: [byHand(FILES["function:lend"])] })).toEqual(["MG2 30_lend.sql"]);
  });
  it("MI-007 two files with one number are a finding: a tool that applies migrations knows a file by its number", () => {
    expect(toldBy(names({ "function:lend": "20270101000020_lend.sql", "table:loans": "20270101000020_a.sql", "policy_set:loans": "20270101000020_a.sql" }))).toEqual(["MG2 20_a.sql", "MG2 20_lend.sql"]);
    for (const hand of ["_hand.sql", "-hand.sql", ".sql", "x_hand.sql", "\n_hand.sql", "_a\nb.sql"]) expect(toldBy(names(), LIBRARY, { files: [byHand(`20270101000030${hand}`)] })).toEqual(["MG2 30_lend.sql"]);
  });
  it("MI-007 the number is a number: a zero before it does not make another one", () => {
    expect(toldBy(names(), LIBRARY, { files: [byHand("020270101000030_hand.sql")] })).toEqual(["MG2 30_lend.sql"]);
  });
  it("MI-007 a file that is not generated is told as that", () => {
    expect(toMigrations(LIBRARY, names(), { files: [byHand(FILES["function:lend"])] }).findings.map(({ message }) => message)).toEqual(["20270101000030_lend.sql has this number, and is not a generated file: it was written by hand, or its first line or its line ends were changed."]);
  });
  it("MI-007 control: another number beside them is none", () => {
    expect(toldBy(names(), LIBRARY, { files: [byHand("20270101000031_lend.sql")] })).toEqual([]);
  });

  it("MI-008 with a finding there is no file", () => {
    expect(toMigrations(LIBRARY, names({ "function:lend": "lend.sql" }), NOTHING).files).toEqual([]);
    expect(toMigrations(LIBRARY, names({ "function:lend": "20270101000091_lend.sql" }), NOTHING).files).toEqual([]);
    expect(toMigrations(LIBRARY, names(), workingOf(made().slice(1))).files).toEqual([]);
  });
  it("MI-008 control: without one there is every file, in the order of the names", () => {
    expect(toMigrations([...LIBRARY].reverse(), names(), NOTHING).files.map(({ key }) => key)).toEqual([...new Set(Object.values(FILES))]);
  });
});

describe("what only a defect of the compiler gives", () => {
  const run = (objects: typeof LIBRARY) => () => toMigrations(objects, names({ "table:books": FILES["table:loans"] }), NOTHING);
  const book = (id: string, needs: readonly string[]) => object("table", "books", id, "create table app.books ();", needs);
  it("MI-009 it throws", () => {
    expect(() => toMigrations([...LIBRARY, LOANS], names(), NOTHING)).toThrow("table:app.loans is made twice");
    expect(run([...LIBRARY, book("table:app.a", ["table:app.b"]), book("table:app.b", ["table:app.a"])])).toThrow("these objects wait for each other: acl_sweep:closing, table:app.a, table:app.b");
    expect(run([...LIBRARY, book("table:app.a\ndrop schema app cascade;", [])])).toThrow("an id of more than one line");
    expect(run([...LIBRARY, book("table:app.a\rdrop schema app cascade;", [])])).toThrow("an id of more than one line");
    expect(run(LIBRARY.filter(({ objectKind }) => objectKind !== "acl_sweep"))).toThrow("one object closes the privileges, and there are 0");
    expect(run([...LIBRARY, object("acl_sweep", "other", "acl_sweep:other", "select 1;")])).toThrow("one object closes the privileges, and there are 2");
  });
  it("MI-009 an object that waits for the closing privileges stops, also in a file of its own", () => {
    expect(() => toMigrations([...LIBRARY, object("table", "late", "table:app.late", "create table app.late ();", ["acl_sweep:closing"])], names({ "table:late": "20270101000095_late.sql" }), NOTHING)).toThrow("these objects wait for each other");
  });
  it("MI-009 control: the same objects without the defect give a set, and nothing gives nothing", () => {
    expect(toMigrations([...LIBRARY, book("table:app.b", ["table:app.a"]), book("table:app.a", [])], names({ "table:books": FILES["table:loans"] }), NOTHING).findings).toEqual([]);
    expect(toMigrations([...LIBRARY, book("table:app.a", ["table:app.a"])], names({ "table:books": FILES["table:loans"] }), NOTHING).findings).toEqual([]);
    expect(toMigrations([], names({}), NOTHING).findings.map(({ check }) => check)).toEqual(Object.keys(FILES).map(() => "MG8"));
    for (const working of [NOTHING, { files: [byHand("20270101000030_hand.sql")] }]) expect(toMigrations([], declaredNames({ names: [] }), working)).toEqual({ files: [], findings: [] });
  });
});
