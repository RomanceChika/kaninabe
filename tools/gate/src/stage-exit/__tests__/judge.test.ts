import { describe, expect, it } from "vitest";
import { listOf, named, recordOf, run } from "./support.ts";

// Brief S0-2c-2a, items 1 and 10: what `gate stage exit` names for a record that can be read.
// Expected lines are written out by hand: `<rule> <stage>/<item>`.

describe("gate stage exit: a record that names every item of its stage", () => {
  it("is green, and exits 0", () => {
    const r = run(listOf([["0", ["a", "b", "c"]]]), recordOf("0", ["a", "b", "c"]));
    expect(r.code).toBe(0);
    expect(r.out).toEqual(["gate stage exit: green"]);
  });

  it("is green whatever the order of the items of the record", () => {
    const r = run(listOf([["0", ["a", "b", "c"]]]), recordOf("0", ["c", "a", "b"]));
    expect([r.code, r.out]).toEqual([0, ["gate stage exit: green"]]);
  });

  it("does not read what an item says it checked, nor the commit: two items may name the same place", () => {
    const record = { stage: "0", commit: "0".repeat(40), items: [{ id: "a", evidence: "x" }, { id: "b", evidence: "x" }] };
    expect(run(listOf([["0", ["a", "b"]]]), record).code).toBe(0);
  });
});

describe("gate stage exit: the items with no record are named, every one of them", () => {
  it("names one missing item, the one in the middle", () => {
    const r = run(listOf([["0", ["a", "b", "c"]]]), recordOf("0", ["a", "c"]));
    expect(r.code).toBe(1);
    expect(named(r.out)).toEqual({ findings: ["exit-missing 0/b"], last: "gate stage exit: 1 finding(s)" });
  });

  it("names the first, the last and the one between when three of four are missing, in the order of the list", () => {
    const r = run(listOf([["0", ["a", "b", "c", "d"]]]), recordOf("0", ["c"]));
    expect(r.code).toBe(1);
    expect(named(r.out)).toEqual({ findings: ["exit-missing 0/a", "exit-missing 0/b", "exit-missing 0/d"], last: "gate stage exit: 3 finding(s)" });
  });

  it("names every item of the list when the record names none (an empty record that can be read is not a green)", () => {
    const r = run(listOf([["0", ["a", "b"]]]), recordOf("0", []));
    expect(r.code).toBe(1);
    expect(named(r.out)).toEqual({ findings: ["exit-missing 0/a", "exit-missing 0/b"], last: "gate stage exit: 2 finding(s)" });
  });
});

describe("gate stage exit: the recorded items the list does not have are named, every one of them", () => {
  it("names one", () => {
    const r = run(listOf([["0", ["a", "b"]]]), recordOf("0", ["a", "b", "z"]));
    expect(r.code).toBe(1);
    expect(named(r.out)).toEqual({ findings: ["exit-unlisted 0/z"], last: "gate stage exit: 1 finding(s)" });
  });

  it("names two or more, in the order of the record", () => {
    const r = run(listOf([["0", ["a"]]]), recordOf("0", ["z2", "a", "z1", "z3"]));
    expect(r.code).toBe(1);
    expect(named(r.out)).toEqual({ findings: ["exit-unlisted 0/z2", "exit-unlisted 0/z1", "exit-unlisted 0/z3"], last: "gate stage exit: 3 finding(s)" });
  });

  it("names the missing items first and the unlisted items after them, each in its own order", () => {
    const r = run(listOf([["0", ["a", "b", "c"]]]), recordOf("0", ["z2", "b", "z1"]));
    expect(named(r.out)).toEqual({
      findings: ["exit-missing 0/a", "exit-missing 0/c", "exit-unlisted 0/z2", "exit-unlisted 0/z1"],
      last: "gate stage exit: 4 finding(s)",
    });
    expect(r.code).toBe(1);
  });
});

describe("gate stage exit: the comparison is of the stage the record names", () => {
  const stages = listOf([
    ["0", ["a", "b"]],
    ["1", ["x", "y"]],
    ["2", ["p"]],
  ]);

  it.each([
    ["the first stage", "0", ["a", "b"]],
    ["a stage in the middle", "1", ["x", "y"]],
    ["the last stage", "2", ["p"]],
  ])("a record that names every item of %s is green, and the items of the others are not asked for", (_label, stage, ids) => {
    expect(run(stages, recordOf(stage, ids))).toEqual({ code: 0, out: ["gate stage exit: green"] });
  });

  it("names an item that only another stage has, as unlisted, and the items of its own stage as missing", () => {
    const r = run(stages, recordOf("1", ["a", "b"]));
    expect(r.code).toBe(1);
    expect(named(r.out).findings).toEqual(["exit-missing 1/x", "exit-missing 1/y", "exit-unlisted 1/a", "exit-unlisted 1/b"]);
  });

  it("names one item of another stage even when the stage's own items are all there", () => {
    const r = run(stages, recordOf("0", ["a", "b", "x"]));
    expect(r.code).toBe(1);
    expect(named(r.out).findings).toEqual(["exit-unlisted 0/x"]);
  });

  it("takes the same name in two stages for two items: a stage's own record is enough", () => {
    const same = listOf([
      ["0", ["a"]],
      ["1", ["a", "b"]],
    ]);
    expect(run(same, recordOf("0", ["a"])).code).toBe(0);
    expect(run(same, recordOf("1", ["a", "b"])).code).toBe(0);
    expect(named(run(same, recordOf("0", ["a", "b"])).out).findings).toEqual(["exit-unlisted 0/b"]);
    expect(named(run(same, recordOf("1", ["a"])).out).findings).toEqual(["exit-missing 1/b"]);
  });
});

describe("gate stage exit: a name is the same only when all of it is the same", () => {
  it.each([
    ["the name of the list is the start of the name of the record", ["ab"], ["abc"], ["exit-missing 0/ab", "exit-unlisted 0/abc"]],
    ["the name of the record is the start of the name of the list", ["abc"], ["ab"], ["exit-missing 0/abc", "exit-unlisted 0/ab"]],
    ["a number is the start of another number", ["1", "10"], ["10"], ["exit-missing 0/1"]],
    ["a number is the start of another number, the other way", ["10"], ["1", "10"], ["exit-unlisted 0/1"]],
    ["the end of the name is not the name", ["bc"], ["abc"], ["exit-missing 0/bc", "exit-unlisted 0/abc"]],
    ["a capital letter is another letter", ["a"], ["A"], ["exit-missing 0/a", "exit-unlisted 0/A"]],
    ["a space at the end is part of the name", ["a"], ["a "], ["exit-missing 0/a", "exit-unlisted 0/a "]],
  ])("%s", (_label, listed, recorded, findings) => {
    const r = run(listOf([["0", listed]]), recordOf("0", recorded));
    expect(r.code).toBe(1);
    expect(named(r.out).findings).toEqual(findings);
  });
});
