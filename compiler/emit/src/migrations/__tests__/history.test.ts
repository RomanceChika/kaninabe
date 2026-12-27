import type { BaseRevision, WorkingMigrations } from "@kaninabe/base/artifact";
import { describe, expect, it } from "vitest";
import { checkHistory } from "@kaninabe/emit/migrations";
import { byHand, FILES, made, told, workingOf } from "./library.ts";

const files = workingOf(made()).files;
const base: BaseRevision = { state: "available", ref: "applied", files };
const toldOf = (working: WorkingMigrations["files"], revision: BaseRevision = base): readonly string[] => told(checkHistory({ files: working }, revision));
const LEND = FILES["function:lend"];

describe("the base revision", () => {
  it("MI-017 a migration that it has and that was changed, deleted or renamed is a finding", () => {
    expect(toldOf(files.map((file) => (file.name === LEND ? { ...file, sha256: "x" } : file)))).toEqual(["MG4 30_lend.sql"]);
    expect(toldOf(files.filter(({ name }) => name !== LEND))).toEqual(["MG4 30_lend.sql"]);
    expect(toldOf(files.map((file) => (file.name === LEND ? { ...file, name: "20270101000099_lend.sql" } : file)))).toEqual(["MG4 30_lend.sql"]);
    expect(toldOf([])).toEqual(files.map(({ name }) => `MG4 ${name.slice(12)}`));
    expect(toldOf(files, { state: "available", ref: "applied", files: [...files, byHand("20260101000000_hand.sql")] })).toEqual(["MG4 00_hand.sql"]);
  });
  it("MI-017 control: the same migrations are none, in any order", () => { expect(toldOf([...files].reverse())).toEqual([]); });

  it("MI-018 a new migration before the last one that it has is a finding", () => {
    expect(toldOf([byHand("20270101000015_x.sql"), ...files], { state: "available", ref: "applied", files: [...files].reverse() })).toEqual(["MG2 15_x.sql"]);
    expect(toldOf([...files, byHand("20270101000090_zz.sql")]), "the number of the last one").toEqual(["MG2 90_zz.sql"]);
    for (const hand of ["-x.sql", ".sql"]) expect(toldOf([...files, byHand(`20270101000090${hand}`)])).toEqual([`MG2 90${hand}`]);
    const short = byHand("2027010100009_x.sql");
    expect(toldOf([...files, short, byHand("20270101000095_new.sql")], { state: "available", ref: "applied", files: [...files, short] }), "before it by name, after it by number").toEqual(["MG2 95_new.sql"]);
    const long = byHand("202701010000900_x.sql");
    expect(toldOf([...files, long, byHand("20270101000095_new.sql")], { state: "available", ref: "applied", files: [...files, long] }), "before it by number, after it by name").toEqual(["MG2 95_new.sql"]);
  });
  it("MI-018 control: a new one after the last is none, and against a revision without migrations everything is new", () => {
    expect(toldOf([...files, byHand("20270101000091_x.sql")])).toEqual([]);
    expect(toldOf([...files, byHand("README.md"), byHand("hand.sql")], { state: "available", ref: "empty", files: [] })).toEqual([]);
    const early = byHand("90071992547409929_x.sql");
    expect(toldOf([early, byHand("90071992547409930_x.sql")], { state: "available", ref: "applied", files: [early] }), "numbers of more digits than a double has").toEqual([]);
  });

  it("MI-019 a revision that cannot be read is an error, also where the working tree has no migration", () => {
    const [finding, ...more] = checkHistory({ files: [] }, { state: "unavailable", reason: "shallow clone" });
    expect(more).toEqual([]);
    expect([finding?.check, finding?.severity, finding?.message]).toEqual(["MG5", "error", "The base revision cannot be read: shallow clone"]);
  });
  it("MI-019 control: one that can be read and has nothing is none", () => { expect(toldOf([], { state: "available", ref: "empty", files: [] })).toEqual([]); });
});
