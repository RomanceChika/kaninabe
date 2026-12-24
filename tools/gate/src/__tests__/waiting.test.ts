import { describe, expect, it } from "vitest";
import { readBindings } from "../../../shared/src/bindings.ts";
import { factsSchema } from "../facts.ts";
import { reviewRecord, waitingRules, waitsForLines } from "../review-record.ts";
import { BRIEF, FINDING, H, OLD_BRIEF, STANDARD_BINDINGS, basisA, brief, briefA, briefB, facts, fullA, fullB, green, intentB, plain } from "./support.ts";
import type { Raw } from "./support.ts";

// The rules whose finding about reviewer-b comes only from a round of reviewer-b that is not there yet (ST-116).
const parsed = (given: Raw) => factsSchema.parse(given);
const g = green();
const basis = basisA(H(1));
/** The rounds of a head that has no intent round, whose brief round of reviewer-b is on the version `on` (clear unless `causes`). */
const noIntent = (on: string, causes?: Raw): Raw[] => [briefA(), briefB(on, causes), basis, fullA(H(2)), fullB(H(2), 10)];
const noRecord = (): Raw => facts([{ paths: ["tools/gate/src/c1.ts"], record: null }, { paths: ["tools/gate/src/c2.ts"], record: null }], { recordPath: undefined, records: [], brief: null });

interface Case {
  readonly name: string;
  readonly given: Raw;
  readonly waiting: readonly string[];
}

const cases: readonly Case[] = [
  { name: "a record that is complete holds nothing back", given: plain(g), waiting: [] },
  { name: "no full round of reviewer-b", given: plain([...g.slice(0, 4), ...g.slice(5)]), waiting: ["full-round"] },
  { name: "no intent round of reviewer-b", given: plain(g.slice(0, 5)), waiting: ["intent-round"] },
  { name: "neither a full round nor an intent round of reviewer-b", given: plain(g.slice(0, 4)), waiting: ["full-round", "intent-round"] },
  { name: "a kind that asks for no intent round holds back the full round only", given: plain(g.slice(0, 4), { header: { kind: "docs" } }), waiting: ["full-round"] },
  { name: "the brief round of reviewer-b is on an earlier version and the intent round is the missing part", given: plain(noIntent(OLD_BRIEF)), waiting: ["intent-round", "brief-round"] },
  { name: "the last brief round of reviewer-b is findings: the brief round is not held back", given: plain(noIntent(OLD_BRIEF, FINDING)), waiting: ["intent-round"] },
  { name: "an intent round with findings is a round that is there: the brief round is not held back", given: plain([...noIntent(OLD_BRIEF), intentB(H(2), 11, FINDING)]), waiting: [] },
  { name: "reviewer-b has no brief round at all: the brief round is not held back", given: plain([briefA(), basis, fullA(H(2)), fullB(H(2), 10)]), waiting: ["intent-round"] },
  { name: "reviewer-b has findings on the version of the brief: the brief round is not held back", given: plain(noIntent(BRIEF, FINDING)), waiting: ["intent-round"] },
  { name: "a full round with findings on the reviewed point is not a round that is not there yet", given: plain([...g.slice(0, 4), fullB(H(2), 10, FINDING), ...g.slice(5)]), waiting: [] },
  { name: "an intent round with findings on the reviewed point is not a round that is not there yet", given: plain([...g.slice(0, 5), intentB(H(2), 11, FINDING)]), waiting: [] },
  { name: "a clear full round on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 4), fullB(H(1), 10), ...g.slice(5)]), waiting: ["full-round"] },
  { name: "a clear intent round on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 5), intentB(H(1), 11)]), waiting: ["intent-round"] },
  { name: "a full round with findings on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 4), fullB(H(1), 10, FINDING), ...g.slice(5)]), waiting: ["full-round"] },
  { name: "an intent round with findings on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 5), intentB(H(1), 11, FINDING)]), waiting: ["intent-round"] },
  { name: "a round on an earlier point, then one on the reviewed point with findings: the last round is on the point", given: plain([...g.slice(0, 4), fullB(H(1), 10), fullB(H(2), 11, FINDING), intentB(H(2), 12)]), waiting: [] },
  { name: "a full round with findings on the reviewed point, then a clear one on an earlier point: a round on the point is there", given: plain([...g.slice(0, 4), fullB(H(2), 10, FINDING), fullB(H(1), 11), intentB(H(2), 12)]), waiting: [] },
  { name: "an intent round with findings on the reviewed point, then a clear one on an earlier point: a round on the point is there", given: plain([...g.slice(0, 4), fullB(H(2), 10), intentB(H(2), 11, FINDING), intentB(H(1), 12)]), waiting: [] },
  { name: "a clear full round on the reviewed point, then a clear one on an earlier point: a round on the point is there, nothing waits", given: plain([...g.slice(0, 4), fullB(H(2), 10), fullB(H(1), 11), intentB(H(2), 12)]), waiting: [] },
  { name: "a clear intent round on the reviewed point, then a clear one on an earlier point: a round on the point is there, nothing waits", given: plain([...g.slice(0, 4), fullB(H(2), 10), intentB(H(2), 11), intentB(H(1), 12)]), waiting: [] },
  { name: "the brief round is held back, and the intent round is only on an earlier point", given: plain([...noIntent(OLD_BRIEF), intentB(H(1), 11)]), waiting: ["intent-round", "brief-round"] },
  { name: "rounds that a re-stack made history (they name no commit of the chain) are not rounds that are there", given: plain([...g.slice(0, 4), fullB(H(77), 10), intentB(H(77), 11)]), waiting: ["full-round", "intent-round"] },
  { name: "a kind that asks for no intent round: a round on an earlier point holds back the full round only", given: plain([briefA(), briefB(OLD_BRIEF), basis, fullA(H(2))], { header: { kind: "docs" } }), waiting: ["full-round"] },
  { name: "a record without a unit does not hold the brief round back", given: plain(noIntent(OLD_BRIEF), { header: { unit: undefined } }), waiting: ["intent-round"] },
  { name: "a unit without a brief file does not hold the brief round back", given: plain(noIntent(OLD_BRIEF), { over: { brief: null } }), waiting: ["intent-round"] },
  { name: "a malformed record at the head holds nothing back", given: plain("{"), waiting: [] },
  { name: "no record at the head holds nothing back", given: noRecord(), waiting: [] },
];

const lines = (given: Raw): boolean => waitsForLines(parsed(given));

describe("the rules that wait for a round of reviewer-b that is not there yet (ST-116)", () => {
  it.each(cases)("$name", ({ given, waiting }) => {
    expect(waitingRules(parsed(given))).toEqual(waiting);
  });

  it.each(cases.filter((c) => c.waiting.length > 0))("every rule held back is a finding of reviewer-b in the record gate: $name", ({ given, waiting }) => {
    const found = brief(reviewRecord(parsed(given), readBindings(STANDARD_BINDINGS)));
    for (const rule of waiting) expect(found).toContain(`${rule} reviewer-b`);
  });

  it.each([
    ["no full round of reviewer-b, a clear full round of reviewer-a", plain(g.slice(0, 4)), true],
    ["a full round of reviewer-b on an earlier point", plain([...g.slice(0, 4), fullB(H(1), 10)]), true],
    ["a full round of reviewer-b with findings on the reviewed point", plain([...g.slice(0, 4), fullB(H(2), 10, FINDING)]), false],
    ["a clear full round of reviewer-b on the reviewed point", plain(g), false],
    ["a full round of reviewer-b with findings on the reviewed point, then a clear one on an earlier point", plain([...g.slice(0, 4), fullB(H(2), 10, FINDING), fullB(H(1), 11)]), false],
    ["a clear full round of reviewer-b on the reviewed point, then a clear one on an earlier point", plain([...g.slice(0, 4), fullB(H(2), 10), fullB(H(1), 11)]), false],
    ["no full round of reviewer-a: the reviewer lines do not wait for reviewer-b only", plain([briefA(), briefB(), basis]), false],
    ["a full round of reviewer-a with findings", plain([briefA(), briefB(), basis, fullA(H(2), FINDING)]), false],
    ["a malformed record", plain("{"), false],
    ["no record", noRecord(), false],
  ])("the reviewer lines wait only for the full round of reviewer-b: %s", (_name, given, waits) => {
    expect(lines(given)).toBe(waits);
  });
});
