import { describe, expect, it } from "vitest";
import { declaredNames, toMigrations } from "@kaninabe/emit/migrations";
import { byHand, FILES, LIBRARY, lend, made, names, OPEN, object, readRule, told, workingOf } from "./library.ts";

const kept = workingOf(made());
const againstKept = (objects: typeof LIBRARY, strategy = names(), working = kept): readonly string[] => told(toMigrations(objects, strategy, working).findings);
const changed = (...objects: typeof LIBRARY): typeof LIBRARY => LIBRARY.map((old) => objects.find(({ id }) => id === old.id) ?? old);

describe("the generated files of the working tree", () => {
  it("MI-013 the same specs make them again without a finding", () => { expect(againstKept(LIBRARY)).toEqual([]); });
  it("MI-013 control: where there is no generated file, any set is the first one", () => {
    expect(againstKept(changed(lend("true")), names(), { files: [byHand("20260101000000_hand.sql")] })).toEqual([]);
  });

  it("MI-014 a changed file is unsupported", () => {
    expect(againstKept(changed(lend("true")))).toEqual(["MG3 30_lend.sql unsupported"]);
    expect(againstKept(LIBRARY, names(), { files: kept.files.map((file) => (file.name === FILES["function:lend"] ? { ...file, sha256: "x" } : file)) })).toEqual(["MG3 30_lend.sql unsupported"]);
  });
  it("MI-014 a changed read rule is unsupported in the file of the table and in the file of the function that holds the rule", () => {
    expect(againstKept(changed(readRule("state <> 'closed'"), lend("state <> 'closed'")))).toEqual(["MG3 20_loans.sql unsupported", "MG3 30_lend.sql unsupported"]);
  });
  it("MI-014 control: the same text written again is not a change", () => { expect(againstKept(changed(readRule(OPEN), lend(OPEN)))).toEqual([]); });

  it("MI-015 an added file is unsupported", () => {
    const renew = object("function", "renew", "function:app.renew()", "create function app.renew() returns integer language sql as 'select 1';");
    expect(againstKept([...LIBRARY, renew], names({ "function:renew": "20270101000040_renew.sql" }))).toEqual(["MG9 40_renew.sql unsupported"]);
  });
  it("MI-015 a missing file is unsupported", () => {
    const { findings } = toMigrations(LIBRARY.filter(({ group }) => group !== "lend"), names({ "function:lend": undefined }), kept);
    expect(told(findings)).toEqual(["MG9 30_lend.sql unsupported", "MG9 30_lend.sql unsupported"]);
    expect(findings.map(({ message }) => message)).toEqual(["This generated migration is in the working tree, and nothing makes it any more.", "function:app.lend(integer) is in this file of the working tree, and nothing makes it any more."]);
    expect(told(toMigrations(LIBRARY, names(), { files: [...kept.files, { name: "20270101000040_empty.sql", generated: true, sha256: "x", objects: [] }] }).findings)).toEqual(["MG9 40_empty.sql unsupported"]);
  });
  it("MI-015 a renamed file is one that is added and one that is missing, both unsupported", () => {
    expect(againstKept(LIBRARY, names({ "function:lend": "20270101000040_lend.sql" }))).toEqual(["MG9 40_lend.sql unsupported", "MG9 30_lend.sql unsupported", "MG9 30_lend.sql unsupported"]);
  });
  it("MI-015 an object that moves to another file, or is gone from its file, is told by its id", () => {
    const moved = toMigrations(LIBRARY, names({ "policy_set:loans": FILES["function:lend"] }), kept).findings;
    expect(told(moved)).toEqual(["MG3 20_loans.sql unsupported", "MG3 30_lend.sql unsupported", "MG9 20_loans.sql unsupported"]);
    expect(moved.at(-1)?.message).toBe(`policy_set:app.loans is in this file of the working tree, and ${FILES["function:lend"]} makes it now.`);
    const gone = toMigrations(LIBRARY.filter(({ objectKind }) => objectKind !== "policy_set"), names({ "policy_set:loans": undefined }), kept).findings;
    expect(told(gone)).toEqual(["MG3 20_loans.sql unsupported", "MG9 20_loans.sql unsupported"]);
  });
  it("MI-015 control: a migration written by hand beside them is neither", () => {
    expect(againstKept(LIBRARY, names(), { files: [...kept.files, byHand("20270101000040_hand.sql")] })).toEqual([]);
  });
  it("MI-015 the finding stands where the spec declares the name", () => {
    const [finding] = toMigrations(changed(lend("true")), names(), kept).findings;
    expect(finding?.at).toEqual({ file: "product.md", pointer: "function:lend" });
  });

  it("MI-016 a later file of the working tree that makes the same object again is a finding of its own", () => {
    const again = { ...byHand("20270101000040_lend.sql"), generated: true, objects: ["function:app.lend(integer)"] };
    expect(againstKept(LIBRARY, names(), { files: [...kept.files, again] })).toEqual(["MG9 40_lend.sql unsupported", "MG9 40_lend.sql unsupported", "MG10 40_lend.sql"]);
  });
  it("MI-016 one object that is declared in two files is a finding at the later one", () => {
    const again = { ...lend("true"), group: "again" };
    expect(againstKept([...LIBRARY, again], names({ "function:again": "20270101000040_again.sql" }), { files: [] })).toEqual(["MG10 40_again.sql"]);
    const between = object("function", "between", "function:app.between()", "select 1;", [again.id]);
    expect(againstKept([...LIBRARY, again, between], names({ "function:again": "20270101000040_again.sql", "function:between": "20270101000035_between.sql" }), { files: [] })).toEqual(["MG10 40_again.sql"]);
  });
  it("MI-015 where nothing is made any more, every generated file is one less", () => {
    const { files, findings } = toMigrations([], declaredNames({ names: [] }), kept);
    expect(files).toEqual([]);
    expect(new Set(told(findings))).toEqual(new Set(kept.files.map(({ name }) => `MG9 ${name.slice(12)} unsupported`)));
  });
  it("MI-015 the place is the declaration of the file where there is one, and the file itself where there is none", () => {
    const more = object("function", "more", "function:app.more()", "select 1;");
    const at = (pointer: string) => ({ file: "product.md", pointer });
    const both = workingOf(made([...LIBRARY, more], names({ "function:lend": FILES["table:loans"], "function:more": FILES["function:lend"] })));
    const placesOf = (objects: typeof LIBRARY, strategy: ReturnType<typeof names>, working: typeof kept): readonly unknown[] => toMigrations(objects, strategy, working).findings.map((one) => [one.check, one.at]);
    expect(placesOf(LIBRARY, names({ "policy_set:loans": "20270101000025_rule.sql" }), kept)).toEqual([["MG3", at("table:loans")], ["MG9", at("policy_set:loans")], ["MG9", at("table:loans")]]);
    const twice = { files: both.files.map((one) => (one.name === FILES["function:lend"] ? { ...one, objects: [...one.objects, "function:app.lend(integer)"] } : one)) };
    expect(placesOf([...LIBRARY, more], names({ "function:lend": FILES["table:loans"], "function:more": FILES["function:lend"] }), twice)).toEqual([["MG9", at("function:more")], ["MG10", at("function:more")]]);
  });
  it("MI-016 control: an object that moved to an earlier file, which did not have it, is not made twice", () => {
    const later = workingOf(made(LIBRARY, names({ "function:lend": "20270101000040_lend.sql" })));
    expect(againstKept(LIBRARY, names({ "function:lend": FILES["table:loans"] }), later)).toEqual(["MG3 20_loans.sql unsupported", "MG9 40_lend.sql unsupported", "MG9 40_lend.sql unsupported"]);
  });
  it("MI-016 control: an object that moved to a later file is not made twice, and the earlier of two is not told", () => {
    expect(againstKept(LIBRARY, names({ "function:lend": "20270101000040_lend.sql" }), { files: [...kept.files, { ...byHand("20270101000040_lend.sql"), generated: true, objects: ["function:app.lend(integer)"] }] })).toEqual(["MG3 40_lend.sql unsupported", "MG9 30_lend.sql unsupported", "MG9 30_lend.sql unsupported"]);
  });
  it("MI-016 control: a later file of another object is only unsupported", () => {
    const other = { ...byHand("20270101000040_renew.sql"), generated: true, objects: ["function:app.renew()"] };
    expect(againstKept(LIBRARY, names(), { files: [...kept.files, other] })).toEqual(["MG9 40_renew.sql unsupported", "MG9 40_renew.sql unsupported"]);
  });
});
