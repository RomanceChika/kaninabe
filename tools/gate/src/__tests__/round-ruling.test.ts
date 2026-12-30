import { describe, expect, it, vi } from "vitest";
import { readBindings } from "../../../shared/src/bindings.ts";
import { factsSchema } from "../facts.ts";
import { blob, done, fakeHook, fakeIo, listing, RECORDS, STAGED } from "../pre-commit/__tests__/support.ts";
import { preCommit } from "../pre-commit/run.ts";
import { recordSchema } from "../record.ts";
import { pushRules, reviewRecord, waitingRules } from "../review-record.ts";
import { BRIEF, FINDING, GAP, H, OLD_BRIEF, PLAN, RECORD_PATH, REPO, STANDARD_BINDINGS, answerLink, basisA, brief, briefA, briefB, diffA, facts, fullA, fullB, intentB, papers, plain, planA, planB, rec } from "./support.ts";
import type { Raw } from "./support.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

/** ST-253: after three rounds of one role in one stage with something left to fix, every later round of them links the ruling to go on. */
const RULED = "round-ruling";
const by = (round: Raw, id: number, link = answerLink(id)): Raw => ({ ...round, ruling: link });
const times = (n: number, round: (i: number) => Raw): Raw[] => Array.from({ length: n }, (_, i) => round(i));
/** A record that is complete but for `rounds`, which stand after the papers and before the last rounds; its places start at 5. */
const with3 = (rounds: readonly Raw[], last: readonly Raw[] = [fullA(H(2)), fullB(H(2), 90), intentB(H(2), 91)]): Raw => plain([...papers(), basisA(H(1)), ...rounds, ...last]);
const judge = (given: Raw): string[] => brief(reviewRecord(factsSchema.parse(given), readBindings(STANDARD_BINDINGS)));
const redA = times(3, () => fullA(H(1), FINDING));
const clearAfter = (ruling: number | string): Raw[] => [by(fullA(H(2)), 0, typeof ruling === "string" ? ruling : answerLink(ruling)), fullB(H(2), 90), intentB(H(2), 91)];

describe("the fourth round after three with something left to fix (ST-253)", () => {
  it.each([
    ["two rounds with findings, then a clear one", with3(times(2, () => fullA(H(1), FINDING))), []],
    ["three with findings, then a clear round without a ruling", with3(redA), [`${RULED} rounds[8]`]],
    ["three with findings, then a clear round with one", with3(redA, clearAfter(50)), []],
    ["clear rounds between the three do not start the count again", with3(times(3, () => fullA(H(1), FINDING)).flatMap((round) => [round, fullA(H(1))])), [`${RULED} rounds[10]`, `${RULED} rounds[11]`]],
    ["rounds on commits that are not in the pull request count", with3(times(3, () => fullA(H(777), FINDING))), [`${RULED} rounds[8]`]],
    ["a finding that was withdrawn counts", with3(times(3, () => fullA(H(1), { withdrawn: 1 }))), [`${RULED} rounds[8]`]],
    ["a fourth round with findings and without a ruling is red itself", with3([...redA, fullA(H(1), FINDING)], clearAfter(50)), [`${RULED} rounds[8]`]],
    ["every later round asks for one, not only the fourth", with3([...redA, by(fullA(H(1)), 50)]), [`${RULED} rounds[9]`]],
    ["a ruling serves every round until one has findings", with3([...redA, by(fullA(H(1)), 50)], clearAfter(50)), []],
    ["a ruling does not serve after a round with findings that it let go on", with3([...redA, by(fullA(H(1), FINDING), 50)], clearAfter(50)), [`${RULED} rounds[9]`]],
    ["the same comment under the other kind of link is the same ruling", with3([...redA, by(fullA(H(1), FINDING), 50)], clearAfter(answerLink(50, "issues", REPO, 1))), [`${RULED} rounds[9]`]],
    ["a new ruling after it does", with3([...redA, by(fullA(H(1), FINDING), 50)], clearAfter(51)), []],
    ["one that is older than the ruling before it does not", with3([...redA, by(fullA(H(1), FINDING), 50)], clearAfter(49)), [`${RULED} rounds[9]`]],
    ["a ruling on the issue of the parent", with3(redA, clearAfter(answerLink(50, "issues", REPO, 1))), []],
    ["a ruling on another number", with3(redA, clearAfter(answerLink(50, "issues", REPO, 8))), ["answer (pr)"]],
    ["a ruling in another repository", with3(redA, clearAfter(answerLink(50, "pull", "other/name"))), ["answer (pr)"]],
    ["a ruling that is the answer of an earlier round", with3(redA, clearAfter(answerLink(3, "issues", REPO, 1))), [`${RULED} rounds[8]`]],
    ["a ruling that is the answer of a later round", with3(redA, clearAfter(91)), [`${RULED} rounds[8]`]],
    ["a ruling that is the answer of a round between the last with findings and it", with3([...redA, fullB(H(1), 60)], clearAfter(60)), [`${RULED} rounds[9]`]],
    ["a ruling that is the answer of a round of the other role with findings", with3([...redA, fullB(H(1), 60, FINDING)], clearAfter(60)), [`${RULED} rounds[9]`]],
    ["a ruling that is the answer of the round itself", with3([...times(3, (i) => fullB(H(1), 20 + i, FINDING)), by(fullB(H(1), 40), 40)], [fullA(H(2)), by(fullB(H(2), 90), 50), intentB(H(2), 91)]), [`${RULED} rounds[8]`]],
    ["a ruling that no round needs yet is allowed", with3([], clearAfter(50)), []],
  ] as const)("%s", (_name, given, expected) => {
    expect(judge(given)).toEqual(expected);
  });

  it("counts for each role and stage alone", () => {
    const paper = (round: Raw, id: number, at: string): Raw => ({ ...round, answer: answerLink(id), at: [at] });
    const each = (n: number, causes?: Raw, gap?: Raw): Raw[] => [
      paper(briefA(BRIEF, gap), n, "goal[0]"), paper(briefB(BRIEF, gap), n + 1, "goal[0]"), paper(planA(PLAN, gap), n + 2, "done_when[0].check"), paper(planB(PLAN, gap), n + 3, "done_when[0].check"),
      basisA(H(1), causes), fullA(H(1), causes), fullB(H(1), n + 4, causes), intentB(H(1), n + 5, causes),
    ];
    const ruled = (given: Raw): string[] => judge(given).filter((line) => line.startsWith(RULED));
    expect(ruled(with3([...each(20, FINDING, GAP), ...each(30, FINDING, GAP), ...each(40).map(({ at: _at, ...round }) => round)]))).toEqual([]);
    expect(ruled(with3([...each(20, FINDING, GAP), ...each(30, FINDING, GAP), ...each(40, FINDING, GAP), ...each(50).map(({ at: _at, ...round }) => round)]))).toEqual([29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39].map((n) => `${RULED} rounds[${n}]`));
  });

  it.each([
    ["brief", "reviewer-a", (text?: string) => briefA(text ?? BRIEF, text === undefined ? undefined : GAP)],
    ["brief", "reviewer-b", (text?: string) => briefB(text ?? BRIEF, text === undefined ? undefined : GAP)],
    ["plan", "reviewer-a", (text?: string) => planA(text ?? PLAN, text === undefined ? undefined : GAP)],
    ["plan", "reviewer-b", (text?: string) => planB(text ?? PLAN, text === undefined ? undefined : GAP)],
  ] as const)("counts the rounds of the %s of %s that name the text of before", (scope, _role, round) => {
    const at = [scope === "brief" ? "goal[0]" : "done_when[0].check"];
    const three = times(3, (i) => ({ ...round(OLD_BRIEF), answer: answerLink(20 + i), at }));
    const ruled = (last: Raw): string[] => judge(with3([...three, { ...last, answer: answerLink(40) }])).filter((line) => line.startsWith(RULED));
    expect(ruled(round())).toEqual([`${RULED} rounds[8]`]);
    expect(ruled(by(round(), 50))).toEqual([]);
  });

  it.each([
    ["basis", times(3, () => basisA(H(1), FINDING)), basisA(H(1)), []],
    ["the other reviewer's full", times(3, (i) => fullB(H(1), 20 + i, FINDING)), fullB(H(2), 40), [10]],
    ["intent", times(3, (i) => intentB(H(1), 20 + i, FINDING)), intentB(H(2), 40), [11]],
    ["a diff round after full ones", redA, diffA(H(2), H(1)), [9]],
    ["a full round after diff ones", times(3, () => diffA(H(1), H(1), FINDING)), fullA(H(2)), [9]],
  ] as const)("asks it in the stage %s", (_name, three, next, more) => {
    expect(judge(with3([...three, next])).filter((line) => line.startsWith(RULED))).toEqual([8, ...more].map((n) => `${RULED} rounds[${n}]`));
  });

  it.each([
    ["brief", "reviewer-a", (id: number, causes?: Raw) => ({ ...briefA(BRIEF, causes), answer: answerLink(id) })],
    ["brief", "reviewer-b", (id: number, causes?: Raw) => ({ ...briefB(BRIEF, causes), answer: answerLink(id) })],
    ["plan", "reviewer-a", (id: number, causes?: Raw) => ({ ...planA(PLAN, causes), answer: answerLink(id) })],
    ["plan", "reviewer-b", (id: number, causes?: Raw) => ({ ...planB(PLAN, causes), answer: answerLink(id) })],
  ] as const)("asks it of a %s round of %s, and a ruling is newer than the answers it rules on", (scope, _role, round) => {
    const at = [scope === "brief" ? "goal[0]" : "done_when[0].check"];
    const found = (last: Raw): string[] => judge(with3([...times(3, (i) => ({ ...round(20 + i, GAP), at })), last])).filter((line) => line.startsWith(RULED));
    expect(found(round(40))).toEqual([`${RULED} rounds[8]`]);
    expect(found(by(round(40), 21))).toEqual([`${RULED} rounds[8]`]);
    expect(found(by(round(40), 23))).toEqual([]);
    expect(found(by(round(40), 19))).toEqual([`${RULED} rounds[8]`]);
  });

  it.each([
    ["the first of the three", [30, 21, 22]],
    ["the second", [20, 30, 22]],
    ["the last", [20, 21, 30]],
  ])("a ruling is newer than the newest answer, also when that is %s", (_name, ids) => {
    const found = (ruling: number): string[] => {
      const three = ids.map((id) => ({ ...briefB(BRIEF, GAP), at: ["goal[0]"], answer: answerLink(id) }));
      return judge(with3([...three, by({ ...briefB(), answer: answerLink(40) }, ruling)])).filter((line) => line.startsWith(RULED));
    };
    expect([found(25), found(31)]).toEqual([[`${RULED} rounds[8]`], []]);
  });

  it("does not take the ruling of another role or stage from before, and takes one ruling for two roles", () => {
    const threeB = times(3, (i) => fullB(H(1), 20 + i, FINDING));
    const last = (ruling: number): Raw[] => [by(fullA(H(2)), ruling), by(fullB(H(2), 90), 60), intentB(H(2), 91)];
    expect(judge(with3([...threeB, by(fullB(H(1), 40), 30), ...redA], last(30)))).toEqual([`${RULED} rounds[12]`]);
    expect(judge(with3([...threeB, by(fullB(H(1), 40), 30), ...redA], last(35)))).toEqual([`${RULED} rounds[12]`]);
    expect(judge(with3([...threeB, by(fullB(H(1), 40), 30), ...redA], last(60)))).toEqual([]);
    expect(judge(with3([...redA, ...threeB], last(60)))).toEqual([]);
  });

  it.each([
    ["the ruling of the basis stage of the same role, and no answer between", [...times(3, () => basisA(H(1), FINDING)), by(basisA(H(1)), 50), ...redA], clearAfter(50), ["rounds[12]"]],
    ["a newer one after it", [...times(3, () => basisA(H(1), FINDING)), by(basisA(H(1)), 50), ...redA], clearAfter(51), []],
    ["the ruling of a brief round of the same role", [by(briefA(), 50), ...redA], clearAfter(50), ["rounds[9]"]],
    ["the ruling of a brief round of the other role", [by(briefB(), 50), ...redA], clearAfter(50), ["rounds[9]"]],
    ["one that is older than an answer on the plan", [{ ...planB(), answer: answerLink(60) }, ...redA], clearAfter(50), ["rounds[9]"]],
    ["one that is older than the answer of a clear round between the three", [...times(2, () => fullA(H(1), FINDING)), fullB(H(1), 60), fullA(H(1), FINDING)], clearAfter(50), ["rounds[9]"]],
    ["an answer after the last round with findings does not end the ruling", [...redA, by(fullA(H(1)), 50), fullB(H(1), 60)], clearAfter(50), []],
    ["nor does an answer of the other role that has findings", [...redA, by(fullA(H(1)), 50), fullB(H(1), 60, FINDING)], clearAfter(50), []],
    ["nor does an answer before the first round that needs it", [...redA, fullB(H(1), 60)], clearAfter(50), []],
    ["nor does a ruling of the other role after it", [...redA, by(fullA(H(1)), 50), by(fullB(H(1), 60), 55)], clearAfter(50), []],
  ] as const)("compares with every link up to the last round with findings, and with none after it: %s", (_name, rounds, last, expected) => {
    expect(judge(with3(rounds, last)).filter((line) => line.startsWith(RULED))).toEqual(expected.map((at) => `${RULED} ${at}`));
  });

  const EACH = [
    ["brief of reviewer-a", (id: number) => ({ ...briefA(), answer: answerLink(id, "issues", REPO, 1) })],
    ["brief of reviewer-b", (id: number) => ({ ...briefB(), answer: answerLink(id, "issues", REPO, 1) })],
    ["plan of reviewer-a", (id: number) => ({ ...planA(), answer: answerLink(id, "issues", REPO, 1) })],
    ["plan of reviewer-b", (id: number) => ({ ...planB(), answer: answerLink(id, "issues", REPO, 1) })],
    ["full of reviewer-b", (id: number) => fullB(H(1), id)],
    ["intent of reviewer-b", (id: number) => intentB(H(1), id)],
  ] as const;
  it.each(EACH)("no answer is a ruling, and a ruling is newer than each link before it: %s", (_name, round) => {
    const found = (rounds: readonly Raw[], ruling: number): string[] => judge(with3(rounds, clearAfter(ruling))).filter((line) => line.startsWith(RULED));
    // the answer of that round, after the last round with findings
    expect(found([...redA, round(60)], 60)).toEqual([`${RULED} rounds[9]`]);
    expect(found([...redA, round(60)], 61)).toEqual([]);
    // an answer, and a ruling, that the round links before it
    expect(found([round(60), ...redA], 59)).toEqual([`${RULED} rounds[9]`]);
    expect(found([by(round(30), 60), ...redA], 59)).toEqual([`${RULED} rounds[9]`]);
    expect(found([by(round(30), 60), ...redA], 61)).toEqual([]);
  });
  it.each([["basis", () => basisA(H(1))], ["diff", () => diffA(H(1), H(1))], ["full", () => fullA(H(1))]] as const)("a ruling is newer than the ruling that a %s round of reviewer-a links before it", (_name, round) => {
    const found = (ruling: number): string[] => judge(with3([by(round(), 60), ...redA], clearAfter(ruling))).filter((line) => line.startsWith(RULED));
    expect([found(59), found(60), found(61)]).toEqual([[`${RULED} rounds[9]`], [`${RULED} rounds[9]`], []]);
  });

  it("says what is wrong, and names no value of the record", () => {
    const messages = (given: Raw): string[] => reviewRecord(factsSchema.parse(given), readBindings(STANDARD_BINDINGS)).map((f) => f.message);
    expect(messages(with3(redA))).toEqual(["three rounds of this role and stage had something left to fix: the round links the ruling to go on"]);
    expect(messages(with3(redA, clearAfter(3)))).toEqual(["the ruling is an answer of a reviewer, or is not newer than every comment that the record links up to the round with findings that it rules on"]);
    expect(messages(with3(redA, clearAfter(answerLink(50, "issues", REPO, 8))))).toEqual(["an answer or a ruling is not on this pull request (a ruling, and an answer on the brief or the plan, may be on the issue of `parent`), or the comments are not in order"]);
  });

  it.each([
    ["a ruling is added to a round of before", undefined, 50],
    ["the ruling of a round of before is changed", 50, 51],
  ])("keeps the rounds before as they were: %s", (_name, first, second) => {
    const record = (ruling: number | undefined): Raw => rec([...papers(), basisA(H(1)), ...redA, ruling === undefined ? fullA(H(2)) : by(fullA(H(2)), ruling), fullB(H(2), 90), intentB(H(2), 91)]);
    const step = (name: string, ruling: number | undefined) => ({ paths: [`tools/gate/src/${name}.ts`, RECORD_PATH], record: record(ruling) });
    expect(judge(facts([step("c1", first), step("c2", second)]))).toEqual(["record-rewritten 00000002"]);
  });

  it("tells two comments apart whose ids are over 2^53", () => {
    const link = (last: string): string => answerLink(0).replace(/0$/, `900719925474099${last}`);
    const three = ["0", "1", "2"].map((last) => ({ ...fullB(H(1), 1, FINDING), answer: link(last) }));
    const found = (ruling: string): string[] => judge(with3([...three, { ...fullB(H(1), 1), answer: link("9"), ruling: link(ruling) }], [])).filter((line) => line.startsWith(RULED));
    expect([found("1"), found("2"), found("3")]).toEqual([[`${RULED} rounds[8]`], [`${RULED} rounds[8]`], []]);
  });

  it("stops the push too", () => {
    const { repository: _repository, pr: _pr, ...chain } = factsSchema.parse(with3(redA));
    expect([_repository, _pr]).toEqual([REPO, 80]);
    expect(brief(pushRules(chain))).toEqual([`${RULED} rounds[8]`]);
  });

  it("does not wait for reviewer-b in a draft: the rule is none of those that wait", () => {
    const chain = factsSchema.parse(with3(redA, [fullA(H(2))]));
    expect(waitingRules(chain)).toEqual(["full-round", "intent-round"]);
    expect(brief(reviewRecord(chain, readBindings(STANDARD_BINDINGS)))).toEqual(["full-round reviewer-b", "intent-round reviewer-b", `${RULED} rounds[8]`]);
  });

  it("stops the commit too", () => {
    const path = "records/ST-99.json";
    const commit = (last: Raw): string[] => {
      const text = JSON.stringify(rec([...times(3, () => ({ ...briefA(BRIEF, GAP), at: ["goal[0]"] })), last]));
      const io = fakeIo({});
      preCommit(fakeHook({ [STAGED]: done(listing(path)), [RECORDS]: done(listing(path)), [blob(path)]: done(text) }, {}).hook, io.io);
      return io.out;
    };
    expect(commit(briefA())[0]).toMatch(/^record-shape records\/ST-99\.json: rounds\[3\]: three rounds /);
    expect(commit(by(briefA(), 50))).toEqual(["record: green", "gate pre-commit: green"]);
  });

  it.each([
    ["a link to a comment of a pull request or an issue", answerLink(50), true],
    ["a link to an issue", answerLink(50, "issues", REPO, 1), true],
    ["words", "the strategist said to go on", false],
    ["a link with words after it", `${answerLink(50)} go on`, false],
    ["a link that is no comment", `https://github.com/${REPO}/pull/80`, false],
    ["a number", 50, false],
    ["nothing between the quotes", "", false],
    ["a link with a line break after it", `${answerLink(50)}\n`, false],
    ["a comment with the number 0", answerLink(0), false],
    ["a comment with a 0 before its number", answerLink(50).replace("-50", "-050"), false],
    ["a link on another host", answerLink(50).replace("github.com", "github.com.example"), false],
    ["a link to a comment on a line of the diff", answerLink(50).replace("issuecomment-", "discussion_r"), false],
  ])("the field `ruling` of a round: %s", (_name, ruling, fits) => {
    for (const round of [briefA(), briefB(), planA(), planB(), basisA(H(1)), diffA(H(2), H(1)), fullA(H(1)), fullB(H(1), 10), intentB(H(1), 11)]) {
      expect(recordSchema.safeParse(rec([{ ...round, ruling }])).success).toBe(fits);
    }
  });
});
