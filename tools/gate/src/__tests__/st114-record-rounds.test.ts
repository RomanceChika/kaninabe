import { describe, expect, it, vi } from "vitest";
import { BASE_FILES, BRIEF_FILE, BRIEF_ROUNDS, PAPERS, LIST_PATH, LIST_TEXT, OK, RECORD_FILE, capture, localOf, reasonLine, recordText } from "../local-pass/__tests__/support.ts";
import { check } from "../local-pass/check.ts";
import { run } from "../local-pass/run.ts";
import { fakeHook, fakeIo, STAGED, RECORDS, blob, done, listing } from "../pre-commit/__tests__/support.ts";
import { preCommit } from "../pre-commit/run.ts";
import { pushRoundRules } from "../push-rounds.ts";
import { answersInOrder } from "../round-order.ts";
import { recordSchema } from "../record.ts";
import type { Round } from "../record.ts";
import { factsSchema } from "../facts.ts";
import { present } from "./present.ts";
import { basisA, briefB, diffA, facts as factsOf, fullA, fullB, intentB, FINDING, plain, green, rd } from "./support.ts";
import type { Files } from "../collect/__tests__/repo.ts";
import { make, plan } from "./st98-fixture.ts";
import type { Repo } from "./st98-fixture.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

/**
 * ST-114: the three mistakes that ST-94 made in the record of a PR — a round of reviewer-b that has no `config`, a round added later whose answer comment
 * is not after the one before, and a round that names a commit the gate does not count — are stopped by the check before a commit (`gate pre-commit`)
 * or by the check before a push (`gate local-pass check`), through the same entries the hooks call, whether or not a command added the round.
 * The red cases are the two shapes that happened; the silent cases are the records that must not turn red.
 */

// ---- the order of the answers (the function that the gate, the commit check and the push check share) ----
const link = (n: number, kind = "pull"): string => `https://github.com/owner/name/${kind}/1#issuecomment-${n}`;
const parsed = (rounds: readonly Record<string, unknown>[]): Round[] => recordSchema.shape.rounds.parse(rounds);
const raw = (fields: Record<string, unknown> = {}): Record<string, unknown> => ({ scope: "full", role: "reviewer-b", verdict: "clear", commit: "a".repeat(40), answer: link(1), ...fields });
const byA = { scope: "full", role: "reviewer-a", verdict: "clear", commit: "a".repeat(40) };

describe("answersInOrder", () => {
  it("rounds without an answer, and an answer after a smaller one, are in order", () => {
    expect(answersInOrder([])).toBe(true);
    expect(answersInOrder(parsed([byA, raw({ answer: link(5) }), raw({ scope: "intent", answer: link(9) })]))).toBe(true);
  });
  it("an answer equal to an earlier one, or smaller, is out of order (the ST-94 shape: a round added again with the same comment)", () => {
    expect(answersInOrder(parsed([raw({ answer: link(5) }), raw({ answer: link(5) })]))).toBe(false);
    expect(answersInOrder(parsed([raw({ answer: link(9) }), raw({ answer: link(5) })]))).toBe(false);
  });
  it("the answer of a brief round is not counted: it may be a comment of an issue", () => {
    const brief = { scope: "brief", role: "reviewer-b", verdict: "clear", brief: "e".repeat(64), answer: link(999, "issues") };
    expect(answersInOrder(parsed([brief, raw({ answer: link(5) })]))).toBe(true);
  });
});

// ---- before a commit: `gate pre-commit` over a staged record ----
const PATH = "records/ST-1.json";
const C1 = "1".repeat(40);
const C2 = "2".repeat(40);
const header = { record: 1, id: "ST-1", unit: "ST-1", kind: "stopper" };
const mine = (rounds: unknown[]): string => JSON.stringify({ ...header, rounds });
const full = (commit: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ scope: "full", role: "reviewer-a", verdict: "clear", commit, ...extra });
const answered = (commit: string, n: number, extra: Record<string, unknown> = {}): Record<string, unknown> =>
  ({ scope: "full", role: "reviewer-b", verdict: "clear", commit, answer: link(n), ...extra });
const LS = `ls-tree -z HEAD -- ${PATH}`;
const HEAD_BLOB = `cat-file blob HEAD:${PATH}`;
const ancestor = (commit: string): string => `merge-base --is-ancestor ${commit} HEAD`;

const commitWith = (staged: string, git: Record<string, ReturnType<typeof done>>) => {
  const fake = fakeHook({ [STAGED]: done(listing(PATH)), [RECORDS]: done(listing(PATH)), [blob(PATH)]: done(staged), ...git });
  const io = fakeIo();
  return { code: preCommit(fake.hook, io.io), out: io.out, calls: fake.gitCalls };
};
const RED = (finding: string): string[] => [`record-shape ${PATH}: ${finding}`, "record: red", "gate pre-commit: red"];
const GREEN = ["record: green", "gate pre-commit: green"];
const OUT_OF_ORDER = "the comments of the answers are not in the order of the rounds";
const NAMES = (commit: string): string => `a round added here names ${commit.slice(0, 8)}, which is not HEAD or a commit before it`;

describe("gate pre-commit: the answers of a staged record are in order", () => {
  it("red: a round added again after the config was forgotten has the same comment as the round before (the ST-94 shape)", () => {
    const r = commitWith(mine([answered(C1, 100), answered(C1, 100, { config: ["AGENTS.md"] })]), {});
    expect(r.out).toEqual(RED(OUT_OF_ORDER));
    expect(r.code).toBe(1);
    expect(r.calls).toEqual([STAGED, RECORDS, blob(PATH)]);
  });
  it("red: a round added later whose comment is smaller than an earlier one", () => {
    expect(commitWith(mine([answered(C1, 100), answered(C1, 90)]), {}).out).toEqual(RED(OUT_OF_ORDER));
  });
  it("silent: comments that rise, and a brief round whose answer is a comment of an issue (a number that is no PR's)", () => {
    const brief = { scope: "brief", role: "reviewer-b", verdict: "clear", brief: "e".repeat(64), answer: link(900, "issues") };
    const r = commitWith(mine([brief, answered(C1, 100), answered(C1, 101, { scope: "intent" })]), { [LS]: done() });
    expect(r.out).toEqual(GREEN);
    expect(r.code).toBe(0);
  });
});

describe("gate pre-commit: the rounds a commit adds name a commit of the history", () => {
  const head = (rounds: unknown[]): Record<string, ReturnType<typeof done>> => ({ [LS]: done(listing(PATH)), [HEAD_BLOB]: done(mine(rounds)) });
  it("red: a new round names a commit that is not HEAD or before it (git answers 1)", () => {
    const r = commitWith(mine([full(C1), full(C2)]), { ...head([full(C1)]), [ancestor(C2)]: done("", 1) });
    expect(r.out).toEqual(RED(NAMES(C2)));
    expect(r.code).toBe(1);
    expect(r.calls).toEqual([STAGED, RECORDS, blob(PATH), LS, HEAD_BLOB, ancestor(C2)]);
  });
  it("red: a new round names a commit that is not there at all (git answers 128)", () => {
    expect(commitWith(mine([full(C1), full(C2)]), { ...head([full(C1)]), [ancestor(C2)]: done("", 128) }).out).toEqual(RED(NAMES(C2)));
  });
  const C3 = "3".repeat(40);
  it("silent: a wrong round that a later round of the same reviewer and scope in the same staged record takes again (the record-only commit made again after a refusal)", () => {
    const r = commitWith(mine([full(C1), full(C2), full(C3)]), { ...head([full(C1)]), [ancestor(C2)]: done("", 1), [ancestor(C3)]: done("", 0) });
    expect(r.out).toEqual(GREEN);
    expect(r.calls.slice(0, 6)).toEqual([STAGED, RECORDS, blob(PATH), LS, HEAD_BLOB, ancestor(C2)]);
    expect(r.calls).toContain(ancestor(C3));
  });
  it("silent: a wrong diff round that a later full round of reviewer-a in the same staged record takes again", () => {
    const diff = { scope: "diff", role: "reviewer-a", verdict: "clear", commit: C2, since: C1 };
    const r = commitWith(mine([full(C1), diff, full(C3)]), { ...head([full(C1)]), [ancestor(C2)]: done("", 1), [ancestor(C3)]: done("", 0) });
    expect(r.out).toEqual(GREEN);
  });
  it("red: a later round that is itself outside, one of another reviewer, and one of another scope do not take the wrong round again", () => {
    const other = { ...full(C3), role: "reviewer-b", answer: link(7) };
    const elsewhere = { ...full(C3), scope: "basis" };
    const git = { ...head([full(C1)]), [ancestor(C2)]: done("", 1), [ancestor(C3)]: done("", 1) };
    expect(commitWith(mine([full(C1), full(C2), full(C3)]), git).out).toEqual(RED(NAMES(C2)));
    expect(commitWith(mine([full(C1), full(C2), other]), { ...git, [ancestor(C3)]: done("", 0) }).out).toEqual(RED(NAMES(C2)));
    expect(commitWith(mine([full(C1), full(C2), elsewhere]), { ...git, [ancestor(C3)]: done("", 0) }).out).toEqual(RED(NAMES(C2)));
  });
  it("silent: a round that replaces the last round at HEAD (an amended commit) is not added by count, so it is left to the check before a push", () => {
    const r = commitWith(mine([full(C1), full(C2)]), head([full(C1), full(C3)]));
    expect(r.out).toEqual(GREEN);
    expect(r.calls).toEqual([STAGED, RECORDS, blob(PATH), LS, HEAD_BLOB]);
  });
  it("silent: a new round names HEAD or an ancestor (git answers 0); the round already at HEAD is history and is not asked", () => {
    const r = commitWith(mine([full(C1), full(C2)]), { ...head([full(C1)]), [ancestor(C2)]: done("", 0) });
    expect(r.out).toEqual(GREEN);
    expect(r.calls).not.toContain(ancestor(C1));
  });
  it("silent: after a restack the rounds that name old commits stay as history (nothing is added)", () => {
    const r = commitWith(mine([full(C1)]), head([full(C1)]));
    expect(r.out).toEqual(GREEN);
    expect(r.calls).toEqual([STAGED, RECORDS, blob(PATH), LS, HEAD_BLOB]);
  });
  it("silent: the first version of a record is not judged (it carries the rounds of an older chain), and git is not asked about a commit", () => {
    const r = commitWith(mine([full(C1)]), { [LS]: done() });
    expect(r.out).toEqual(GREEN);
    expect(r.calls).toEqual([STAGED, RECORDS, blob(PATH), LS]);
  });
  it("silent: a round that names no commit (a brief round) adds nothing to ask", () => {
    const brief = { scope: "brief", role: "reviewer-a", verdict: "clear", brief: "e".repeat(64) };
    const r = commitWith(mine([brief]), {});
    expect(r.out).toEqual(GREEN);
    expect(r.calls).toEqual([STAGED, RECORDS, blob(PATH)]);
  });
  it.each([
    ["not JSON", "{"],
    ["not UTF-8", Buffer.concat([Buffer.from('"'), Buffer.from([0xff]), Buffer.from('"')])],
    ["not a record of the schema", JSON.stringify({ record: 2 })],
  ])("silent: a record at HEAD that is %s has no rounds to compare, so the commit check leaves it to the check before the push", (_name, text) => {
    const r = commitWith(mine([full(C1)]), { [LS]: done(listing(PATH)), [HEAD_BLOB]: done(text) });
    expect(r.out).toEqual(GREEN);
  });
  it.each([
    ["git that cannot read the record at HEAD", { [LS]: done(listing(PATH)), [HEAD_BLOB]: done("", 128) }],
    ["git that cannot list HEAD", { [LS]: done("", 128) }],
    ["git that ends with a status that is no answer", { ...head([full(C1)]), [ancestor(C2)]: done("", 2) }],
    ["git that could not be started", { ...head([full(C1)]), [ancestor(C2)]: { kind: "not-started" as const } }],
  ])("%s stops the command: exit 2", (_name, git) => {
    const r = commitWith(mine([full(C1), full(C2)]), git);
    expect(r.out).toEqual([reasonLine("git could not be read")]);
    expect(r.code).toBe(2);
  });
});

describe("gate pre-commit: a staged round on a brief or a plan (ST-238)", () => {
  const onBrief = { scope: "brief", role: "reviewer-b", brief: "e".repeat(64) };
  it.each([
    ["findings without a place", { ...onBrief, verdict: "findings", causes: { "brief-gap": 1 }, answer: link(1) }, "a round of a brief or a plan names in `at` the key of each finding"],
    ["a round of reviewer-b without its answer", { ...onBrief, verdict: "clear" }, "a round of reviewer-b on a brief or a plan links its answer"],
  ])("red: %s", (_name, round, message) => {
    expect(commitWith(mine([round]), {}).out).toEqual(RED(`rounds[0]: ${message}`));
  });
});

// ---- before a push: `gate local-pass check` over the head of a PR ----
const RULE = (out: readonly string[]): string[] => out.filter((line) => !line.startsWith("gate local-pass check")).map((line) => present(line.split(":")[0]));
const NAMES_OF = (out: readonly string[]): string[] => RULE(out).map((line) => present(line.split(" ")[0]));
const GREEN_PUSH = { code: 0, out: ["gate local-pass check: green"] };

interface Built {
  readonly repo: Repo;
  readonly base: string;
  readonly c1: string;
  readonly c2: string;
}
const pushOf = (repo: Repo, head: string) => {
  const c = capture();
  const reader = plan(repo, undefined, head).reader;
  return { code: check(head, repo.gitDir, repo.dir, OK, localOf(repo), c.io, reader), out: c.out };
};
/** A PR of a basis commit and an implementation commit (that changes a file the list names, unless `listed` is false), with the local pass made on it. */
const built = (listed = true, baseFiles: Files = BASE_FILES, between?: (c1: string) => readonly Record<string, unknown>[]): Built => {
  const repo = make();
  const base = repo.commit(baseFiles, "base");
  const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
  if (between) repo.commit({ [RECORD_FILE]: recordText(between(c1)) }, "record");
  const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n", ...(listed ? { "AGENTS.md": "instructions\n" } : {}) }, "implementation");
  expect(run(base, OK, localOf(repo), capture().io, plan(repo, base).reader)).toBe(0);
  return { repo, base, c1, c2 };
};
const record = (b: Built, rounds: readonly Record<string, unknown>[]): string => b.repo.commit({ [RECORD_FILE]: recordText(rounds) }, "record");
const withConfig = (rounds: Record<string, unknown>, config: readonly string[] = ["AGENTS.md"]): Record<string, unknown> => ({ ...rounds, config });

describe("gate local-pass check: the `config` of a full round, reviewer-b's included", () => {
  it("red: reviewer-b's full round has no config though the PR changes a file the base's list names (the ST-94 shape)", () => {
    const b = built();
    const head = record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2)), fullB(b.c2, 10), intentB(b.c2, 11)]);
    const r = pushOf(b.repo, head);
    expect(r.out).toEqual([`config-round reviewer-b: config is missing ["AGENTS.md"] and has extra paths []`, "gate local-pass check: 1 finding(s)"]);
    expect(r.code).toBe(1);
  });
  it("red: reviewer-a's full round has a path that is not listed", () => {
    const b = built();
    const head = record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2), ["AGENTS.md", "x.ts"])]);
    expect(RULE(pushOf(b.repo, head).out)).toEqual(["config-round reviewer-a"]);
  });
  it("silent: both reviewers name the listed path", () => {
    const b = built();
    const head = record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2)), withConfig(fullB(b.c2, 10)), intentB(b.c2, 11)]);
    expect(pushOf(b.repo, head)).toEqual(GREEN_PUSH);
  });
  it("silent: the first push, where reviewer-b has no round yet", () => {
    const b = built();
    expect(pushOf(b.repo, record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2))]))).toEqual(GREEN_PUSH);
  });
  it("silent: a PR that changes nothing the list names needs no config", () => {
    const b = built(false);
    expect(pushOf(b.repo, record(b, [...BRIEF_ROUNDS, basisA(b.c1), fullA(b.c2), fullB(b.c2, 10)]))).toEqual(GREEN_PUSH);
  });
  it("silent: a full round of reviewer-b that has findings is not the round the gate judges config by", () => {
    const b = built();
    const head = record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2)), fullB(b.c2, 10, FINDING)]);
    expect(pushOf(b.repo, head)).toEqual(GREEN_PUSH);
  });
});

describe("gate local-pass check: the answers are in order", () => {
  const two = (b: Built, first: number, second: number): string =>
    record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2)), withConfig(fullB(b.c2, first)), intentB(b.c2, second)]);
  it("red: the round added after a fix has the same comment as the round before (the ST-94 shape)", () => {
    const b = built();
    const first = record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2)), fullB(b.c2, 100)]);
    expect(RULE(pushOf(b.repo, first).out)).toEqual(["config-round reviewer-b"]);
    const second = record(b, [...BRIEF_ROUNDS, basisA(b.c1), withConfig(fullA(b.c2)), fullB(b.c2, 100), withConfig(fullB(b.c2, 100))]);
    const r = pushOf(b.repo, second);
    expect(r.out).toEqual(["answer (pr): the comments of the answers are not in the order of the rounds", "gate local-pass check: 1 finding(s)"]);
    expect(r.code).toBe(1);
  });
  it("red: a smaller comment after a larger one", () => {
    const b = built();
    expect(RULE(pushOf(b.repo, two(b, 12, 11)).out)).toEqual(["answer (pr)"]);
  });
  it("silent: comments that rise; a brief round with the answer of an issue comes before and is not counted", () => {
    const b = built();
    const [, brief, planA, planB] = BRIEF_ROUNDS;
    const again = [{ ...brief, answer: link(900, "issues") }, { ...planA }, { ...planB, answer: link(901, "issues") }];
    const head = record(b, [...BRIEF_ROUNDS, ...again, basisA(b.c1), withConfig(fullA(b.c2)), withConfig(fullB(b.c2, 10)), intentB(b.c2, 11)]);
    expect(pushOf(b.repo, head)).toEqual(GREEN_PUSH);
  });
});

describe("gate local-pass check: a round that a commit adds names a commit of the PR", () => {
  const rounds = (b: Built, extra: Record<string, unknown>[]): Record<string, unknown>[] => [...BRIEF_ROUNDS, basisA(b.c1), fullA(b.c2), ...extra];
  it("red: the round names the merge base", () => {
    const b = built(false);
    const head = record(b, rounds(b, [fullB(b.base, 10)]));
    expect(pushOf(b.repo, head)).toEqual({
      code: 1,
      out: [`round-commit ${head.slice(0, 8)}: a round added here names ${b.base.slice(0, 8)}, which is not a commit of the PR up to this one`, "gate local-pass check: 1 finding(s)"],
    });
  });
  it("red: the round names a commit that is not there (a commit of an older chain)", () => {
    const b = built(false);
    const head = record(b, rounds(b, [fullB(b.c2, 10), intentB("3".repeat(40), 11)]));
    expect(pushOf(b.repo, head).out[0]).toBe(`round-commit ${head.slice(0, 8)}: a round added here names ${"3".repeat(8)}, which is not a commit of the PR up to this one`);
  });
  it("silent: a wrong round that a later round of the same reviewer has corrected is history; the gate does not count it, and the check is not red for ever", () => {
    const b = built(false);
    const wrong = record(b, rounds(b, [fullB(b.base, 10)]));
    expect(NAMES_OF(pushOf(b.repo, wrong).out)).toEqual(["round-commit"]);
    const fixed = record(b, rounds(b, [fullB(b.base, 10), fullB(b.c2, 11), intentB(b.c2, 12)]));
    expect(pushOf(b.repo, fixed)).toEqual(GREEN_PUSH);
  });
  it("silent: a round that names the commit of a record-only commit that was made again is corrected by the round taken again (the rebuilt record-only commit)", () => {
    const b = built(false);
    const old = record(b, rounds(b, [fullB("5".repeat(40), 10)]));
    expect(NAMES_OF(pushOf(b.repo, old).out)).toEqual(["round-commit"]);
    expect(pushOf(b.repo, record(b, rounds(b, [fullB("5".repeat(40), 10), fullB(b.c2, 11)])))).toEqual(GREEN_PUSH);
  });
  it("red: a later round of the other reviewer does not correct the wrong round of this one", () => {
    const b = built(false);
    record(b, rounds(b, [fullB(b.base, 10)]));
    const head = record(b, rounds(b, [fullB(b.base, 10), fullA(b.c2)]));
    expect(NAMES_OF(pushOf(b.repo, head).out)).toEqual(["round-commit"]);
  });
  it("red: a basis round of reviewer-a names the merge base, and a later full round of reviewer-a names the right commit (another scope does not take it again)", () => {
    const b = built(false);
    const head = record(b, [...BRIEF_ROUNDS, basisA(b.base), fullA(b.c2)]);
    expect(pushOf(b.repo, head).out[0]).toBe(`round-commit ${head.slice(0, 8)}: a round added here names ${b.base.slice(0, 8)}, which is not a commit of the PR up to this one`);
    expect(NAMES_OF(pushOf(b.repo, head).out)).toEqual(["round-commit"]);
  });
  it("silent: a basis round that is taken again by a later basis round, in a record-only commit before the implementation commit", () => {
    const b = built(false, BASE_FILES, (c1) => [...BRIEF_ROUNDS, basisA("4".repeat(40)), basisA(c1)]);
    expect(pushOf(b.repo, record(b, [...BRIEF_ROUNDS, basisA("4".repeat(40)), basisA(b.c1), fullA(b.c2)]))).toEqual(GREEN_PUSH);
  });
  it("red: an intent round of reviewer-b names the merge base, and a later full round of reviewer-b names the right commit", () => {
    const b = built(false);
    const head = record(b, rounds(b, [intentB(b.base, 10), fullB(b.c2, 11)]));
    expect(NAMES_OF(pushOf(b.repo, head).out)).toEqual(["round-commit"]);
  });
  it("silent: a diff round of reviewer-a that a later full round of reviewer-a takes again; a later round without a commit takes nothing", () => {
    const b = built(false);
    const diff = diffA(b.base, b.c1);
    expect(pushOf(b.repo, record(b, [...BRIEF_ROUNDS, basisA(b.c1), diff, fullA(b.c2)]))).toEqual(GREEN_PUSH);
    expect(NAMES_OF(pushOf(b.repo, record(b, [...BRIEF_ROUNDS, basisA(b.c1), diff, rd("brief", "reviewer-a", { brief: briefB().brief })])).out)).toContain("round-commit");
  });
  it("red: a later diff round does not take a wrong full round (only a diff round is taken again by a full round)", () => {
    const b = built(false);
    expect(NAMES_OF(pushOf(b.repo, record(b, [...BRIEF_ROUNDS, basisA(b.c1), fullA(b.base), diffA(b.c2, b.c1)])).out)).toContain("round-commit");
  });
  it("red: a later round of the same reviewer that is itself wrong does not correct it", () => {
    const b = built(false);
    record(b, rounds(b, [fullB(b.base, 10)]));
    const head = record(b, rounds(b, [fullB(b.base, 10), fullB("3".repeat(40), 11)]));
    expect(NAMES_OF(pushOf(b.repo, head).out)).toEqual(["round-commit", "round-commit"]);
  });
  it("silent: the rounds name the commits of the PR", () => {
    const b = built(false);
    expect(pushOf(b.repo, record(b, rounds(b, [fullB(b.c2, 10), intentB(b.c2, 11)])))).toEqual(GREEN_PUSH);
  });
  it("silent: the first version of the record carries a round of an older chain as history after a restack", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA("4".repeat(40))]) }, "basis");
    const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
    expect(run(base, OK, localOf(repo), capture().io, plan(repo, base).reader)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA("4".repeat(40)), basisA(c1), fullA(c2)]) }, "record");
    expect(pushOf(repo, head)).toEqual(GREEN_PUSH);
  });
  it("silent: a commit without a record, and a commit whose record is malformed, are skipped; the next version is compared with the last well formed one", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "tools/gate/src/b.ts": "export const b = 1;\n" }, "before the record");
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
    repo.commit({ [RECORD_FILE]: "not json\n" }, "malformed");
    const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
    expect(run(base, OK, localOf(repo), capture().io, plan(repo, base).reader)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(c1), fullA(c2)]) }, "record");
    // the malformed commit is a finding of its own (record-malformed is judged on the head only, record-rewritten by the versions); the new rule adds none
    expect(RULE(pushOf(repo, head).out)).not.toContain("round-commit");
  });
  it("red: the same order of commits, and the last version adds a round that names a commit that is not of the PR", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
    repo.commit({ [RECORD_FILE]: "not json\n" }, "malformed");
    const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
    expect(run(base, OK, localOf(repo), capture().io, plan(repo, base).reader)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(c1), fullA(c2), fullB(base, 10)]) }, "record");
    expect(NAMES_OF(pushOf(repo, head).out)).toContain("round-commit");
  });
});

describe("gate local-pass check: the list of the merge base", () => {
  const STOPPED = (reason: string) => ({ code: 2, out: [reasonLine(reason)] });
  const headOf = (b: Built): string => record(b, [...BRIEF_ROUNDS, basisA(b.c1), fullA(b.c2)]);
  it("a list that is not at the merge base stops the check with the reason the gate gives", () => {
    const b = built(false, { ...BASE_FILES, [LIST_PATH]: null });
    expect(pushOf(b.repo, headOf(b))).toEqual(STOPPED("tools/gate/ai-tool-config.tsv is missing or unreadable"));
  });
  it("a list that is a link at the merge base is not readable", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base", {}, { [LIST_PATH]: repo.file("elsewhere.tsv", "120000") });
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
    const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
    expect(run(base, OK, localOf(repo), capture().io, plan(repo, base).reader)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(c1), fullA(c2)]) }, "record");
    expect(pushOf(repo, head)).toEqual(STOPPED("tools/gate/ai-tool-config.tsv is missing or unreadable"));
  });
  it("a list that is not UTF-8 is not readable", () => {
    const b = built(false, { ...BASE_FILES, [LIST_PATH]: Buffer.from([0xff, 0xfe, 0x0a]) });
    expect(pushOf(b.repo, headOf(b))).toEqual(STOPPED("tools/gate/ai-tool-config.tsv is missing or unreadable"));
  });
  it("a list that is not well formed stops with the reason of the gate", () => {
    const b = built(false, { ...BASE_FILES, [LIST_PATH]: LIST_TEXT.trimEnd() });
    expect(pushOf(b.repo, headOf(b))).toEqual(STOPPED("tools/gate/ai-tool-config.tsv: expected LF-terminated rows without CR or NUL"));
  });
  it("the list of the merge base is the one that counts, not the list of the head", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", ...PAPERS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
    repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n", "AGENTS.md": "instructions\n" }, "implementation");
    // the head's own list does not name AGENTS.md; the merge base's list still does, so reviewer-a's round without config is still refused
    const c3 = repo.commit({ [LIST_PATH]: "**/CLAUDE.md\tinstructions\n" }, "the list changes");
    expect(run(base, OK, localOf(repo), capture().io, plan(repo, base).reader)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(c1), fullA(c3)]) }, "record");
    expect(RULE(pushOf(repo, head).out)).toEqual(["config-round reviewer-a"]);
  });
});

// ---- the rules over facts, where a head has no record to read ----
describe("pushRoundRules", () => {
  const chainOf = (given: unknown) => {
    const { repository: _r, pr: _p, ...chain } = factsSchema.parse(given);
    void _r;
    void _p;
    return chain;
  };
  const LISTED = new Set(["AGENTS.md"]);
  it("has no finding for a head whose record is not readable, or that has none (`pushRules` says so)", () => {
    expect(pushRoundRules(chainOf(plain("not json")), LISTED)).toEqual([]);
    const none = factsOf([{ paths: ["src/a.ts"], record: null }, { paths: ["src/b.ts"], record: null }], { recordPath: undefined, records: [], brief: null, plan: null });
    expect(pushRoundRules(chainOf(none), LISTED)).toEqual([]);
  });
  it("has no finding for chain facts with no commit", () => {
    expect(pushRoundRules({ ...chainOf(plain(green())), commits: [] }, LISTED)).toEqual([]);
  });
});
