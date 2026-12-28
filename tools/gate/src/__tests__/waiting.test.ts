import { describe, expect, it } from "vitest";
import { readBindings } from "../../../shared/src/bindings.ts";
import { factsSchema } from "../facts.ts";
import { reviewRecord, waitingRules, waitsForLines } from "../review-record.ts";
import { FINDING, H, STANDARD_BINDINGS, basisA, brief, facts, fullA, fullB, green, intentB, papers, plain } from "./support.ts";
import type { Raw } from "./support.ts";

// The rules whose finding about reviewer-b comes only from a round of reviewer-b that is not there yet (ST-116).
const parsed = (given: Raw) => factsSchema.parse(given);
const g = green();
const basis = basisA(H(1));
const noRecord = (): Raw => facts([{ paths: ["tools/gate/src/c1.ts"], record: null }, { paths: ["tools/gate/src/c2.ts"], record: null }], { recordPath: undefined, records: [], brief: null, plan: null });

interface Case {
  readonly name: string;
  readonly given: Raw;
  readonly waiting: readonly string[];
}

const cases: readonly Case[] = [
  { name: "a record that is complete holds nothing back", given: plain(g), waiting: [] },
  { name: "no full round of reviewer-b", given: plain([...g.slice(0, 6), ...g.slice(7)]), waiting: ["full-round"] },
  { name: "no intent round of reviewer-b", given: plain(g.slice(0, 7)), waiting: ["intent-round"] },
  { name: "neither a full round nor an intent round of reviewer-b", given: plain(g.slice(0, 6)), waiting: ["full-round", "intent-round"] },
  { name: "a kind that asks for no intent round holds back the full round only", given: plain(g.slice(0, 6), { header: { kind: "docs" } }), waiting: ["full-round"] },
  { name: "a full round with findings on the reviewed point is not a round that is not there yet", given: plain([...g.slice(0, 6), fullB(H(2), 10, FINDING), ...g.slice(7)]), waiting: [] },
  { name: "an intent round with findings on the reviewed point is not a round that is not there yet", given: plain([...g.slice(0, 7), intentB(H(2), 11, FINDING)]), waiting: [] },
  { name: "a clear full round on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 6), fullB(H(1), 10), ...g.slice(7)]), waiting: ["full-round"] },
  { name: "a clear intent round on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 7), intentB(H(1), 11)]), waiting: ["intent-round"] },
  { name: "a full round with findings on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 6), fullB(H(1), 10, FINDING), ...g.slice(7)]), waiting: ["full-round"] },
  { name: "an intent round with findings on an earlier point is not a round on the reviewed point yet", given: plain([...g.slice(0, 7), intentB(H(1), 11, FINDING)]), waiting: ["intent-round"] },
  { name: "a round on an earlier point, then one on the reviewed point with findings: the last round is on the point", given: plain([...g.slice(0, 6), fullB(H(1), 10), fullB(H(2), 11, FINDING), intentB(H(2), 12)]), waiting: [] },
  { name: "a full round with findings on the reviewed point, then a clear one on an earlier point: a round on the point is there", given: plain([...g.slice(0, 6), fullB(H(2), 10, FINDING), fullB(H(1), 11), intentB(H(2), 12)]), waiting: [] },
  { name: "an intent round with findings on the reviewed point, then a clear one on an earlier point: a round on the point is there", given: plain([...g.slice(0, 6), fullB(H(2), 10), intentB(H(2), 11, FINDING), intentB(H(1), 12)]), waiting: [] },
  { name: "a clear full round on the reviewed point, then a clear one on an earlier point: a round on the point is there, nothing waits", given: plain([...g.slice(0, 6), fullB(H(2), 10), fullB(H(1), 11), intentB(H(2), 12)]), waiting: [] },
  { name: "a clear intent round on the reviewed point, then a clear one on an earlier point: a round on the point is there, nothing waits", given: plain([...g.slice(0, 6), fullB(H(2), 10), intentB(H(2), 11), intentB(H(1), 12)]), waiting: [] },
  { name: "rounds that a re-stack made history (they name no commit of the chain) are not rounds that are there", given: plain([...g.slice(0, 6), fullB(H(77), 10), intentB(H(77), 11)]), waiting: ["full-round", "intent-round"] },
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
    ["no full round of reviewer-b, a clear full round of reviewer-a", plain(g.slice(0, 6)), true],
    ["a full round of reviewer-b on an earlier point", plain([...g.slice(0, 6), fullB(H(1), 10)]), true],
    ["a full round of reviewer-b with findings on the reviewed point", plain([...g.slice(0, 6), fullB(H(2), 10, FINDING)]), false],
    ["a clear full round of reviewer-b on the reviewed point", plain(g), false],
    ["a full round of reviewer-b with findings on the reviewed point, then a clear one on an earlier point", plain([...g.slice(0, 6), fullB(H(2), 10, FINDING), fullB(H(1), 11)]), false],
    ["a clear full round of reviewer-b on the reviewed point, then a clear one on an earlier point", plain([...g.slice(0, 6), fullB(H(2), 10), fullB(H(1), 11)]), false],
    ["no full round of reviewer-a: the reviewer lines do not wait for reviewer-b only", plain([...papers(), basis]), false],
    ["a full round of reviewer-a with findings", plain([...papers(), basis, fullA(H(2), FINDING)]), false],
    ["a malformed record", plain("{"), false],
    ["no record", noRecord(), false],
  ])("the reviewer lines wait only for the full round of reviewer-b: %s", (_name, given, waits) => {
    expect(lines(given)).toBe(waits);
  });
});
