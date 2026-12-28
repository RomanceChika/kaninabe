import { describe, expect, it } from "vitest";
import { chainOf, headPoint, isValid, pointOf, rangeLegal, stands } from "../chain.ts";
import { factsSchema } from "../facts.ts";
import { recordSchema } from "../record.ts";
import { BRIEF, H, MERGE_BASE, OLD_BRIEF, RECORD_PATH, basisA, briefA, clearSteps, diffA, facts, fullA, rec, rd } from "./support.ts";
import type { Raw, Step } from "./support.ts";

const chainFor = (steps: readonly Step[], over: Raw = {}) => chainOf(factsSchema.parse(facts(steps, over)));
const roundOf = (round: Raw) => {
  const [first] = recordSchema.parse(rec([round])).rounds;
  if (first === undefined) throw new Error("no round");
  return first;
};
const SRC = (n: number): string[] => [`tools/gate/src/s${n}.ts`];
const R = rec([briefA()]);

describe("the record over the commits (brief S0-2b1, 4.3)", () => {
  it("reads versions: the text of a commit is well-formed, malformed (not JSON, or not of the schema) or no version", () => {
    const chain = chainFor([
      { paths: [RECORD_PATH], record: R },
      { paths: [RECORD_PATH], record: "{" },
      { paths: [RECORD_PATH], record: JSON.stringify({ record: 2 }) },
      { paths: [RECORD_PATH], record: null },
    ]);
    expect(chain.versions.map((v: unknown) => (v === null ? "none" : v === "malformed" ? "malformed" : "ok"))).toEqual(["ok", "malformed", "malformed", "none"]);
  });

  it("gives the reviewed point of a record-only head and of two record-only commits that end the chain: the source commit", () => {
    const chain = chainOf(factsSchema.parse(facts(clearSteps())));
    expect([H(1), H(2), H(3), H(4), H(5)].map((sha) => pointOf(chain, sha))).toEqual([H(1), H(1), H(3), H(3), H(3)]);
    expect(headPoint(chain)).toBe(H(3));
  });

  it("has no reviewed point of a sha outside the PR, nor of the merge base", () => {
    const chain = chainOf(factsSchema.parse(facts(clearSteps())));
    expect(pointOf(chain, H(777))).toBeUndefined();
    expect(pointOf(chain, MERGE_BASE)).toBeUndefined();
  });

  it("has no reviewed point while every commit up to it is record-only (no version, or a malformed one)", () => {
    const chain = chainFor([
      { paths: [RECORD_PATH], record: null },
      { paths: [RECORD_PATH], record: "{" },
      { paths: [RECORD_PATH], record: R },
      { paths: [RECORD_PATH], record: R },
    ]);
    expect([H(1), H(2), H(3), H(4)].map((sha) => pointOf(chain, sha))).toEqual([undefined, undefined, H(3), H(3)]);
  });

  it("has no reviewed point of the PR when the head has none", () => {
    expect(headPoint(chainFor([{ paths: [RECORD_PATH], record: null }]))).toBeUndefined();
  });

  it("does not take a commit with no path for record-only", () => {
    const chain = chainFor([{ paths: SRC(1), record: R }, { paths: [], record: R }]);
    expect(pointOf(chain, H(2))).toBe(H(2));
  });

  it("does not take the commit that first holds a well-formed version for record-only, also when it changes only the record", () => {
    const chain = chainFor([{ paths: SRC(1), record: null }, { paths: [RECORD_PATH], record: R }, { paths: [RECORD_PATH], record: R }]);
    expect([H(1), H(2), H(3)].map((sha) => pointOf(chain, sha))).toEqual([H(1), H(2), H(2)]);
  });

  it("does not take a commit for record-only when a path other than the record path is changed with it", () => {
    const chain = chainFor([{ paths: SRC(1), record: R }, { paths: [RECORD_PATH, "docs/a.md"], record: R }]);
    expect(pointOf(chain, H(2))).toBe(H(2));
  });

  it.each([
    ["kind", { kind: "docs" }],
    ["unit, changed", { unit: "ST-98" }],
    ["unit, dropped", { unit: undefined }],
    ["id", { id: "ST-98" }],
  ])("does not take a commit that changes only the record and its header (%s) for record-only", (_name, header) => {
    const chain = chainFor([{ paths: SRC(1), record: R }, { paths: [RECORD_PATH], record: rec([briefA()], header) }]);
    expect(pointOf(chain, H(2))).toBe(H(2));
  });

  it("takes a commit that adds or drops place, or adds unit, for a header change; an absent key equals only an absent one", () => {
    const module = rec([briefA()], { kind: "module" });
    const withPlace = rec([briefA()], { kind: "module", place: "tools/gate" });
    expect(pointOf(chainFor([{ paths: SRC(1), record: module }, { paths: [RECORD_PATH], record: withPlace }]), H(2))).toBe(H(2));
    const dropped = chainFor([{ paths: SRC(1), record: withPlace }, { paths: [RECORD_PATH], record: module }]);
    expect(pointOf(dropped, H(2))).toBe(H(2));
    const added = chainFor([{ paths: SRC(1), record: rec([briefA()], { unit: undefined }) }, { paths: [RECORD_PATH], record: R }]);
    expect(pointOf(added, H(2))).toBe(H(2));
    const same = chainFor([{ paths: SRC(1), record: rec([briefA()], { unit: undefined }) }, { paths: [RECORD_PATH], record: rec([briefA(), briefA()], { unit: undefined }) }]);
    expect(pointOf(same, H(2))).toBe(H(1));
  });

  it.each([
    ["adds cast", { cast: undefined }, { cast: "second" }],
    ["removes cast", { cast: "second" }, { cast: undefined }],
    ["changes cast to another name", { cast: "second" }, { cast: "third" }],
    ["writes default where the first had none", { cast: undefined }, { cast: "default" }],
  ])("does not take a commit that changes only the record and %s for record-only (ST-32, 4.2)", (_name, first, second) => {
    const chain = chainFor([{ paths: SRC(1), record: rec([briefA()], first) }, { paths: [RECORD_PATH], record: rec([briefA()], second) }]);
    expect(pointOf(chain, H(2))).toBe(H(2));
  });

  it.each([
    ["both without cast", { cast: undefined }],
    ["both with the same cast", { cast: "second" }],
    ["both with default", { cast: "default" }],
  ])("takes a commit that keeps the same cast (%s) and appends a round for record-only (ST-32, 4.2)", (_name, header) => {
    const chain = chainFor([{ paths: SRC(1), record: rec([briefA()], header) }, { paths: [RECORD_PATH], record: rec([briefA(), briefA()], header) }]);
    expect(pointOf(chain, H(2))).toBe(H(1));
  });

  it("takes a commit with a malformed version for record-only, and compares the next well-formed version with the last one before it", () => {
    const rounds = (header: Raw) => rec([briefA()], header);
    const same = chainFor([{ paths: SRC(1), record: rounds({}) }, { paths: [RECORD_PATH], record: "{" }, { paths: [RECORD_PATH], record: rounds({}) }]);
    expect([H(2), H(3)].map((sha) => pointOf(same, sha))).toEqual([H(1), H(1)]);
    const changed = chainFor([{ paths: SRC(1), record: rounds({}) }, { paths: [RECORD_PATH], record: "{" }, { paths: [RECORD_PATH], record: rounds({ kind: "docs" }) }]);
    expect(pointOf(changed, H(3))).toBe(H(3));
  });

  it("takes a commit that deletes the record file for record-only", () => {
    const chain = chainFor([{ paths: SRC(1), record: R }, { paths: [RECORD_PATH], record: null }]);
    expect(pointOf(chain, H(2))).toBe(H(1));
  });

  it("is never record-only when there is no record path", () => {
    const chain = chainOf(factsSchema.parse(facts([{ paths: SRC(1), record: null }, { paths: ["records/x.json"], record: null }], { recordPath: undefined, records: [], brief: null })));
    expect(pointOf(chain, H(2))).toBe(H(2));
  });
});

describe("a round is valid or history, stands, has a legal range (brief S0-2b1, 4.3)", () => {
  it("is valid when its commit is a commit of the PR, for basis, diff, full and intent rounds; `since` plays no part", () => {
    const chain = chainFor(clearSteps());
    expect([basisA(H(2)), diffA(H(2), H(777)), fullA(H(5))].map((r) => isValid(chain, roundOf(r)))).toEqual([true, true, true]);
    expect([basisA(H(777)), diffA(H(777), H(1)), fullA(MERGE_BASE), rd("intent", "reviewer-b", { commit: H(777), answer: "https://github.com/o/n/pull/1#issuecomment-1" })].map((r) => isValid(chain, roundOf(r)))).toEqual([false, false, false, false]);
  });

  it("is valid when the brief of a brief or question round is the facts' text", () => {
    const chain = chainFor(clearSteps());
    expect([briefA(), rd("question", "implementer", { brief: BRIEF })].map((r) => isValid(chain, roundOf(r)))).toEqual([true, true]);
    expect([briefA(OLD_BRIEF), rd("question", "implementer", { brief: OLD_BRIEF })].map((r) => isValid(chain, roundOf(r)))).toEqual([false, false]);
  });

  it("takes no brief round for valid when the facts have no brief", () => {
    const none = chainOf(factsSchema.parse(facts(clearSteps(), { brief: null })));
    expect(isValid(none, roundOf(briefA()))).toBe(false);
  });

  it("stands when the commit it names has the reviewed point of the PR: the source commit and the record-only commits after it", () => {
    const chain = chainFor(clearSteps());
    expect([fullA(H(3)), fullA(H(4)), fullA(H(5)), basisA(H(5))].map((r) => stands(chain, roundOf(r)))).toEqual([true, true, true, true]);
    expect([fullA(H(1)), fullA(H(2)), fullA(H(777))].map((r) => stands(chain, roundOf(r)))).toEqual([false, false, false]);
  });

  it("does not stand when the PR has no reviewed point", () => {
    const none = chainFor([{ paths: [RECORD_PATH], record: null }]);
    expect(stands(none, roundOf(fullA(H(1))))).toBe(false);
  });

  it("does not stand for a round that names a brief text", () => {
    expect(stands(chainFor(clearSteps()), roundOf(briefA()))).toBe(false);
  });

  it.each([
    ["the merge base", MERGE_BASE, true],
    ["an earlier commit of the PR", H(1), true],
    ["the commit before", H(2), true],
    ["the commit itself", H(3), false],
    ["a later commit", H(4), false],
    ["a sha outside the chain", H(777), false],
  ])("has a legal range when since is %s: %s", (_name, since, legal) => {
    expect(rangeLegal(chainFor(clearSteps()), roundOf(diffA(H(3), since)))).toBe(legal);
  });
});
