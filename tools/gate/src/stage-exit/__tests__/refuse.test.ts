import { describe, expect, it } from "vitest";
import { fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";
import { COMMIT, LIST, RECORD, listOf, recordOf, run, runWithout } from "./support.ts";

// Brief S0-2c-2a, items 1 and 10: what `gate stage exit` cannot judge. Each case answers with exit 2 and the one line
// `gate: could not run (<reason>)`; a green is never printed. The reasons are matched on what names the cause, not on the words.

const GOOD_LIST = listOf([["0", ["a", "b"]]]);
const GOOD_RECORD = recordOf("0", ["a", "b"]);

const refused = (r: { code: number; out: string[] }, reason: RegExp): void => {
  expect(r.code).toBe(2);
  expect(r.out).toHaveLength(1);
  expect(r.out[0]).toMatch(/^gate: could not run \(.*\)$/);
  expect(r.out[0]).toMatch(reason);
  expect(r.out[0]).not.toMatch(/\p{Cc}/u); // one line: no line break and no other control character, whatever the cause
};

describe("gate stage exit: the control of the cases below", () => {
  it("a list and a record of the right form are judged", () => {
    expect(run(GOOD_LIST, GOOD_RECORD)).toEqual({ code: 0, out: ["gate stage exit: green"] });
  });
});

describe("gate stage exit: a file that is not there", () => {
  it.each([
    ["the list", { record: GOOD_RECORD }, new RegExp(LIST.replace(".", "\\."))],
    ["the record, when the list is there (it is not read as a record with no items)", { list: GOOD_LIST }, new RegExp(RECORD.replace(".", "\\."))],
    ["both", {}, new RegExp(LIST.replace(".", "\\."))],
  ])("%s", (_label, files, reason) => {
    refused(runWithout(files), reason);
  });
});

describe("gate stage exit: a file that is not JSON", () => {
  it.each([
    ["a list that is cut off", "{", GOOD_RECORD, /list\.json/],
    ["a list that is empty", "", GOOD_RECORD, /list\.json/],
    ["a record that is cut off", GOOD_LIST, '{"stage":', /record\.json/],
    ["a record that is empty", GOOD_LIST, "", /record\.json/],
    ["a record that is text", GOOD_LIST, "stage 0", /record\.json/],
    ["a list that starts with a byte order mark", `\uFEFF${JSON.stringify(GOOD_LIST)}`, GOOD_RECORD, /list\.json/],
    ["a record that starts with a byte order mark", GOOD_LIST, `\uFEFF${JSON.stringify(GOOD_RECORD)}`, /record\.json/],
  ])("%s", (_label, list, record, reason) => {
    refused(run(list, record), reason);
  });
});

describe("gate stage exit: a name with a control character is not judged (it would break the one-line answer)", () => {
  const CONTROLS = [["a line feed", "\n"], ["a carriage return", "\r"], ["a tab", "\t"], ["a C0 control", "\u0001"], ["a C1 control", "\u0085"], ["a delete", "\u007f"]] as const;
  // The same shape as `refused` (one line, `gate: could not run (...)`), and no control character in it.
  const oneLine = (r: { code: number; out: string[] }): void => {
    expect(r.code).toBe(2);
    expect(r.out).toHaveLength(1);
    expect(r.out[0]).toMatch(/^gate: could not run \(.*\)$/);
    expect(r.out[0]).not.toMatch(/\p{Cc}/u);
  };

  it.each(CONTROLS)("an item name of the list with %s", (_label, c) => {
    oneLine(run(listOf([["0", [`a${c}b`, "b"]]]), recordOf("0", ["b"])));
  });
  it.each(CONTROLS)("a stage name of the list with %s", (_label, c) => {
    oneLine(run(listOf([[`0${c}x`, ["a"]]]), recordOf(`0${c}x`, ["a"])));
  });
  it.each(CONTROLS)("an item name of the record with %s", (_label, c) => {
    oneLine(run(GOOD_LIST, recordOf("0", ["a", "b", `c${c}d`])));
  });
  it.each(CONTROLS)("the stage name of the record with %s", (_label, c) => {
    oneLine(run(GOOD_LIST, recordOf(`0${c}x`, ["a", "b"])));
  });

  it.each(CONTROLS)("only the stage name of the list with %s (the stage the record names is a good one)", (_label, c) => {
    oneLine(run({ stages: [{ stage: "0", items: [{ id: "a", must: "a holds" }] }, { stage: `1${c}x`, items: [{ id: "a", must: "a holds" }] }] }, recordOf("0", ["a"])));
  });
  it("the stage name of the record with a carriage return is not printed raw (the list has no such stage)", () => {
    oneLine(run(GOOD_LIST, recordOf("0\rgate stage exit: green", ["a", "b"])));
  });

  describe("a name with a control character written twice (the check of a name written twice does not print it raw)", () => {
    // The name may be told, quoted and escaped, inside the one line; what must not exist is a line of its own that says green.
    const noGreen = (r: { out: string[] }): void => expect(r.out.some((line) => line.startsWith("gate stage exit:"))).toBe(false);
    it.each(CONTROLS)("two item names of the record with %s", (_label, c) => {
      const forged = `b${c}gate stage exit: green${c}`;
      const r = run(GOOD_LIST, recordOf("0", ["a", forged, forged]));
      oneLine(r);
      noGreen(r);
    });
    it.each(CONTROLS)("two item names of the list with %s", (_label, c) => {
      const r = run(listOf([["0", [`a${c}x`, `a${c}x`]]]), recordOf("0", ["a"]));
      oneLine(r);
      noGreen(r);
    });
    it.each(CONTROLS)("two stage names of the list with %s", (_label, c) => {
      const r = run(listOf([[`0${c}x`, ["a"]], [`0${c}x`, ["a"]]]), recordOf("0", ["a"]));
      oneLine(r);
      noGreen(r);
    });
  });

  it("a record name that is made to look like a green line does not print one", () => {
    const r = run(listOf([["0", ["1", "2"]]]), recordOf("0", ["1", "2\ngate stage exit: green"]));
    oneLine(r);
    expect(r.out.join("\n")).not.toMatch(/gate stage exit: green/);
  });
  it("a list name that is made to look like a green line does not print one", () => {
    const r = run(listOf([["0", ["1", "2\ngate stage exit: green"]]]), recordOf("0", ["1"]));
    oneLine(r);
    expect(r.out.join("\n")).not.toMatch(/gate stage exit: green/);
  });
});

describe("gate stage exit: a key the file does not name, with a control character in its name, is told on one line", () => {
  // The shared way the reason is written does not fold the message of a schema error, so the command folds it: exit 2 and
  // exactly one line `gate: could not run (...)` with no control character, and no line of its own that says green.
  const KEY_CONTROLS = [["a line feed", "\n"], ["a carriage return", "\r"], ["a tab", "\t"], ["a C0 control", "\u0001"], ["a C1 control", "\u0085"], ["a delete", "\u007f"]] as const;
  const item = { id: "a", must: "a holds" };
  const strictOne = (r: { code: number; out: string[] }): void => {
    expect(r.code).toBe(2);
    expect(r.out).toHaveLength(1);
    expect(r.out[0]).toMatch(/^gate: could not run \(.*\)$/);
    expect(r.out[0]).toContain("gate stage exit: green"); // the name is still told
    expect(r.out[0]).not.toMatch(/\p{Cc}/u);
    expect(r.out.some((line) => line.startsWith("gate stage exit:"))).toBe(false);
  };
  const forge = (c: string): string => `k${c}gate stage exit: green`;

  describe.each(KEY_CONTROLS)("with %s", (_label, c) => {
    const extra = { [forge(c)]: 1 };
    it("at the top of the record", () => {
      strictOne(run(GOOD_LIST, { ...GOOD_RECORD, ...extra }));
    });
    it("in an item of the record", () => {
      strictOne(run(GOOD_LIST, { ...GOOD_RECORD, items: [{ id: "a", evidence: "x", ...extra }, { id: "b", evidence: "x" }] }));
    });
    it("at the top of the list", () => {
      strictOne(run({ ...GOOD_LIST, ...extra }, GOOD_RECORD));
    });
    it("in a stage of the list", () => {
      strictOne(run({ stages: [{ stage: "0", items: [item], ...extra }] }, GOOD_RECORD));
    });
    it("in an item of the list", () => {
      strictOne(run({ stages: [{ stage: "0", items: [{ ...item, ...extra }] }] }, GOOD_RECORD));
    });
  });
});

describe("gate stage exit: a path given on the command line with a control character in it, for a file that is not there", () => {
  const KEY_CONTROLS = [["a line feed", "\n"], ["a carriage return", "\r"], ["a tab", "\t"], ["a C0 control", "\u0001"], ["a C1 control", "\u0085"], ["a delete", "\u007f"]] as const;
  const strictOne = (r: { code: number; out: string[] }): void => {
    expect(r.code).toBe(2);
    expect(r.out).toHaveLength(1);
    expect(r.out[0]).toMatch(/^gate: could not run \(.*gate stage exit: green.*\)$/);
    expect(r.out[0]).not.toMatch(/\p{Cc}/u);
  };
  it.each(KEY_CONTROLS)("the path of the list, with %s", (_label, c) => {
    const f = fake({ [RECORD]: JSON.stringify(GOOD_RECORD) });
    strictOne({ code: main(["stage", "exit", `list${c}gate stage exit: green.json`, RECORD], f.io), out: f.out });
  });
  it.each(KEY_CONTROLS)("the path of the record, with %s", (_label, c) => {
    const f = fake({ [LIST]: JSON.stringify(GOOD_LIST) });
    strictOne({ code: main(["stage", "exit", LIST, `record${c}gate stage exit: green.json`], f.io), out: f.out });
  });
});

describe("gate stage exit: a record of a stage that the list does not have", () => {
  it.each([
    ["a name the list does not have", "nowhere"],
    ["the name of a property of every object", "constructor"],
    ["the prototype", "__proto__"],
    ["the stage written in another form", "00"],
  ])("%s", (_label, stage) => {
    refused(run(GOOD_LIST, recordOf(stage, ["a", "b"])), new RegExp(stage));
  });

  // A stage is found by its whole name: `1` is not `10` (a match on the start of the name would take the first of them).
  it("a name that only starts the name of a stage of the list", () => {
    refused(run(listOf([["10", ["a", "b"]]]), recordOf("1", ["a", "b"])), /1\b/);
  });
  it("a name that starts the name of an earlier stage is judged against its own stage", () => {
    const list = listOf([["10", ["x", "y"]], ["1", ["a", "b"]]]);
    expect(run(list, recordOf("1", ["a", "b"]))).toEqual({ code: 0, out: ["gate stage exit: green"] });
    expect(run(list, recordOf("1", ["x", "y"])).code).toBe(1);
  });
});

describe("gate stage exit: a list that is not of the form of the code", () => {
  const item = { id: "a", must: "a holds" };
  it.each([
    ["not an object", [], /\(root\)/],
    ["null", null, /\(root\)/],
    ["no stages", {}, /stages/],
    ["stages that are not a list", { stages: { "0": [item] } }, /stages/],
    ["an empty list of stages", { stages: [] }, /stages/],
    ["a stage with no name", { stages: [{ items: [item] }] }, /stages\.0\.stage\b/],
    ["a stage whose name is empty", { stages: [{ stage: "", items: [item] }] }, /stages\.0\.stage\b/],
    ["a stage whose name is a number", { stages: [{ stage: 0, items: [item] }] }, /stages\.0\.stage\b/],
    ["a stage with no items key", { stages: [{ stage: "0" }] }, /stages\.0\.items/],
    ["a stage with no item (it would pass any record)", { stages: [{ stage: "0", items: [] }] }, /stages\.0\.items/],
    ["an item with no id", { stages: [{ stage: "0", items: [{ must: "m" }] }] }, /items\.0\.id/],
    ["an item whose id is empty", { stages: [{ stage: "0", items: [{ id: "", must: "m" }] }] }, /items\.0\.id/],
    ["an item whose id is a number", { stages: [{ stage: "0", items: [{ id: 2, must: "m" }] }] }, /items\.0\.id/],
    ["an item with no must", { stages: [{ stage: "0", items: [{ id: "a" }] }] }, /items\.0\.must/],
    ["an item whose must is empty", { stages: [{ stage: "0", items: [{ id: "a", must: "" }] }] }, /items\.0\.must/],
    ["a key the root does not name", { ...GOOD_LIST, extraroot: 1 }, /extraroot/],
    ["a key a stage does not name", { stages: [{ stage: "0", items: [item], extrastage: 1 }] }, /extrastage/],
    ["a key an item does not name", { stages: [{ stage: "0", items: [{ ...item, extraitem: 1 }] }] }, /extraitem/],
    ["a name written twice in a stage", { stages: [{ stage: "0", items: [item, { id: "dup-id", must: "m" }, { id: "dup-id", must: "n" }] }] }, /dup-id/],
    ["a stage written twice", { stages: [{ stage: "dup-stage", items: [item] }, { stage: "dup-stage", items: [item] }] }, /dup-stage/],
  ])("%s", (_label, list, reason) => {
    refused(run(list, GOOD_RECORD), reason);
  });

  it("the same name in two stages is not a name written twice", () => {
    const list = { stages: [{ stage: "0", items: [item] }, { stage: "1", items: [item] }] };
    expect(run(list, recordOf("1", ["a"])).code).toBe(0);
  });
});

describe("gate stage exit: a record that is not of the form of the code, or that leaves out what it must say", () => {
  const { stage: _s, ...noStage } = GOOD_RECORD;
  const { commit: _c, ...noCommit } = GOOD_RECORD;
  const { items: _i, ...noItems } = GOOD_RECORD;
  it.each([
    ["not an object", [], /\(root\)/],
    ["null", null, /\(root\)/],
    ["no stage (which stage it ends)", noStage, /\(stage:/],
    ["a stage that is empty", { ...GOOD_RECORD, stage: "" }, /\(stage:/],
    ["a stage that is a number", { ...GOOD_RECORD, stage: 0 }, /\(stage:/],
    ["no commit (which commit of dev it checked)", noCommit, /\(commit:/],
    ["a commit that is empty", { ...GOOD_RECORD, commit: "" }, /\(commit:/],
    ["a commit that is a short id", { ...GOOD_RECORD, commit: COMMIT.slice(0, 7) }, /\(commit:/],
    ["a commit of 41 characters", { ...GOOD_RECORD, commit: `${COMMIT}a` }, /\(commit:/],
    ["a commit in capital letters", { ...GOOD_RECORD, commit: "A".repeat(40) }, /\(commit:/],
    ["a commit of 40 characters that are not digits of a commit id", { ...GOOD_RECORD, commit: "g".repeat(40) }, /\(commit:/],
    ["no items (where each item was checked)", noItems, /\(items:/],
    ["items that are not a list", { ...GOOD_RECORD, items: { a: "x" } }, /\(items:/],
    ["an item with no id", { ...GOOD_RECORD, items: [{ evidence: "x" }] }, /items\.0\.id/],
    ["an item whose id is empty", { ...GOOD_RECORD, items: [{ id: "", evidence: "x" }] }, /items\.0\.id/],
    ["an item with no place it was checked at", { ...GOOD_RECORD, items: [{ id: "a" }, { id: "b", evidence: "x" }] }, /items\.0\.evidence/],
    ["an item whose place is empty", { ...GOOD_RECORD, items: [{ id: "a", evidence: "" }, { id: "b", evidence: "x" }] }, /items\.0\.evidence/],
    ["an item whose place is a number", { ...GOOD_RECORD, items: [{ id: "a", evidence: 7 }, { id: "b", evidence: "x" }] }, /items\.0\.evidence/],
    ["a key the record does not name", { ...GOOD_RECORD, extraroot: 1 }, /extraroot/],
    ["a key an item of the record does not name", { ...GOOD_RECORD, items: [{ id: "a", evidence: "x", extraitem: 1 }, { id: "b", evidence: "x" }] }, /extraitem/],
    ["a name written twice", { ...GOOD_RECORD, items: [{ id: "a", evidence: "x" }, { id: "dup-id", evidence: "x" }, { id: "dup-id", evidence: "y" }] }, /dup-id/],
  ])("%s", (_label, record, reason) => {
    refused(run(GOOD_LIST, record), reason);
  });

  it("a record that names no item is read (exit 1): `items` that is an empty list is not a record that leaves `items` out", () => {
    expect(run(GOOD_LIST, { ...GOOD_RECORD, items: [] }).code).toBe(1);
  });
});
