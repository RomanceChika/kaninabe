import type { WorkingMigrations } from "@kaninabe/base/artifact";
import type { Finding } from "@kaninabe/base/findings";
import { describe, expect, it } from "vitest";
import { checkHistory, declaredNames, toMigrations } from "@kaninabe/emit/migrations";
import { byHand, lend, LIBRARY, LOANS, made, names, NOTHING, OPEN, workingOf } from "./library.ts";

const kept = workingOf(made());
const fixesOf = (findings: readonly Finding[]): readonly string[] => [...new Set(findings.map(({ check, fix }) => `${check}: ${fix}`))];
const fixes = (strategy = names(), objects = LIBRARY, working: WorkingMigrations = NOTHING): readonly string[] => fixesOf(toMigrations(objects, strategy, working).findings);
const against = (files: WorkingMigrations["files"]): readonly string[] => fixesOf(checkHistory({ files }, { state: "available", ref: "applied", files: kept.files }));

const ONCE_GENERATED = "Where a database made from these migrations is kept, this version cannot change it: put the specs, the migration directory and the version of the compiler back to the revision that it was made from. Where none is kept, delete all the generated migration files, generate again, make the database anew (the data in it is lost), and name a base revision that has no migration.";
const EVERY = (...checks: readonly string[]): readonly string[] => checks.map((check) => `${check}: ${ONCE_GENERATED}`);
const more = { ...lend(OPEN), id: LOANS.id, group: "more" };
const wrong = (working: WorkingMigrations): readonly (readonly string[])[] => {
  const put = (...hand: readonly string[]): WorkingMigrations => ({ files: [...working.files, ...hand.map(byHand)] });
  return [
    fixes(names({ "function:lend": "lend.sql" }), LIBRARY, working),
    fixes(declaredNames({ names: [...names().names, ...names().names.slice(0, 1)] }), LIBRARY, working),
    fixes(names({ "function:other": "20270101000040_other.sql" }), LIBRARY, working),
    fixes(names({ "table:loans": undefined }), LIBRARY.filter((one) => one !== LOANS), working),
    fixes(names({ "function:lend": "20270101000091_lend.sql" }), LIBRARY, working),
    fixes(names({ "function:lend": "20270101000020_lend.sql" }), LIBRARY, working),
    fixes(names({ "function:more": "20270101000040_more.sql" }), [...LIBRARY, more], working),
    fixes(names(), LIBRARY, put("20270101000091_hand.sql")),
    fixes(names(), LIBRARY, put("20270101000030_hand.sql")),
  ];
};

describe("what a finding tells to do", () => {
  it("MI-020 where a set was generated, every finding of the working tree tells the same two ways", () => {
    expect(wrong(kept)).toEqual([EVERY("MG1"), EVERY("MG6"), EVERY("MG8"), EVERY("MG7", "MG3", "MG9"), EVERY("MG2", "MG9"), EVERY("MG2", "MG9"), EVERY("MG10", "MG9"), EVERY("MG2"), EVERY("MG2")]);
    expect(fixes(names(), LIBRARY.map((one) => (one.group === "lend" ? lend("true") : one)), kept)).toEqual(EVERY("MG3"));
    expect(fixes(names({ "function:lend": "20270101000040_lend.sql" }), LIBRARY, kept)).toEqual(EVERY("MG9"));
    const copied = { ...byHand("20270101000040_lend.sql"), generated: true, objects: ["function:app.lend(integer)"] };
    expect(fixes(names(), LIBRARY, { files: [...kept.files, copied] })).toEqual(EVERY("MG9", "MG10"));
  });
  it("MI-020 so does every finding beside a base revision that has migrations", () => {
    expect(against(kept.files.slice(1))).toEqual(EVERY("MG4"));
    expect(against([...kept.files, { ...byHand("20270101000040_renew.sql"), generated: true }])).toEqual(EVERY("MG2"));
    expect(against([...kept.files, byHand("20270101000040_hand.sql")])).toEqual(EVERY("MG2"));
  });
  it("MI-020 control: where no set was generated, the finding tells what to declare", () => {
    expect(wrong(NOTHING)).toEqual([
      ["MG1: Declare 14 digits, `_`, a word of `a-z`, `0-9` and `_`, and `.sql`."],
      ["MG6: Declare one name for it."],
      ["MG8: Correct the name, or remove the declaration."],
      ["MG7: Declare what is missing."],
      ["MG2: Declare a later name for the closing migration."],
      ["MG2: Declare a later name for this file.", "MG2: Declare a name with another number."],
      ["MG10: Declare it once."],
      ["MG2: Declare a later name for the closing migration."],
      ["MG2: Take it away, or give the file written by hand another number."],
    ]);
    expect(fixes(names({ "function:lend": undefined }))).toEqual(["MG1: Declare the name of its migration file."]);
    expect(fixesOf(checkHistory(kept, { state: "unavailable", reason: "shallow clone" }))).toEqual(["MG5: Name a revision that can be read, and fetch it."]);
  });
});
