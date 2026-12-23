import { expectedKey, make, placeOf, plan, type Repo } from "../../__tests__/st98-fixture.ts";
import type { GitRead } from "../../git-read/reader.ts";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readBindings } from "../../../../shared/src/bindings.ts";
import { REPO, basisA, castsText, diffA, fullA, fullB, intentB, FINDING, rd } from "../../__tests__/support.ts";
import { chainFactsOf } from "../../collect/facts.ts";
import { history } from "../../collect/history.ts";
import { factsSchema } from "../../facts.ts";
import { reviewRecord } from "../../review-record.ts";
import { check, checkedChainFacts } from "../check.ts";
import type { Local } from "../local.ts";
import { LOCAL_REASONS } from "../reasons.ts";
import { run } from "../run.ts";
import type { Row } from "../rows.ts";
import {
  BASE_FILES, BRIEF_FILE, BRIEF_ROUNDS, BRIEF_TEXT, IDENTITY_TEXT, OK, RECORD_FILE, addExternalRounds, addInternalRound, capture, greenPr, localOf,
  reasonLine, recordText, row,
} from "./support.ts";
import { need, recordOf } from "../../collect/__tests__/repo.ts";
import type { Files, Who } from "../../collect/__tests__/repo.ts";
import type { Pr } from "./support.ts";

const MISSING = "local-pass-missing (push): no local pass is recorded for this tree";
const STALE = "local-pass-stale (push): the recorded local pass does not fit this head or the list of checks";
const LAST_GREEN = "gate local-pass check: green";
const finalLine = (n: number): string => `gate local-pass check: ${n} finding(s)`;

const checkIn = (
  repo: Repo, head: string, rows: readonly Row[] = OK, local: Local = localOf(repo),
  dirs: { gitDir?: string; workTree?: string } = {},
  reader: GitRead = plan(repo, undefined, repo.trees.has(head) ? head : undefined).reader,
): { code: number; out: string[] } => {
  const c = capture();
  return { code: check(head, dirs.gitDir ?? repo.gitDir, dirs.workTree ?? repo.dir, rows, local, c.io, reader), out: c.out };
};
const runIn = (repo: Repo, base: string, rows: readonly Row[] = OK): number => run(base, rows, localOf(repo), capture().io, plan(repo, base).reader);
const rulesOf = (out: readonly string[]): string[] => out.filter((line) => !line.startsWith("gate local-pass check")).map((line) => line.split(" ")[0] ?? "");
const only = (r: { code: number; out: string[] }, rule: string): void => {
  expect(rulesOf(r.out).length).toBeGreaterThan(0);
  expect(new Set(rulesOf(r.out))).toEqual(new Set([rule]));
  expect(r.code).toBe(1);
};

/** The history the flow makes: basis, implementation, then the run on the implementation, then the record-only commit of the internal full round. */
const flow = (): { repo: Repo; pr: Pr; head: string } => {
  const repo = make();
  const pr = greenPr(repo);
  expect(runIn(repo, pr.base)).toBe(0);
  return { repo, pr, head: addInternalRound(repo, pr) };
};
/** The same, with the final record text chosen by the case (the run is made before the record-only commit). */
const flowWith = (
  rounds: (pr: Pr) => Record<string, unknown>[],
  header: Record<string, unknown> = {},
  first: readonly Record<string, unknown>[] = BRIEF_ROUNDS,
): { repo: Repo; pr: Pr; head: string } => {
  const repo = make();
  const base = repo.commit(BASE_FILES, "base");
  const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", [BRIEF_FILE]: BRIEF_TEXT, [RECORD_FILE]: recordText(first, header) }, "basis");
  const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
  const pr = { base, c1, c2 };
  expect(runIn(repo, base)).toBe(0);
  return { repo, pr, head: repo.commit({ [RECORD_FILE]: recordText(rounds(pr), header) }, "record") };
};
const recordPath = (repo: Repo, head: string): string => path.join(placeOf(repo), `${expectedKey(repo, head)}.json`);
const edit = (repo: Repo, head: string, change: (value: Record<string, unknown>) => unknown): void => {
  const file = recordPath(repo, head);
  writeFileSync(file, `${JSON.stringify(change(recordOf(JSON.parse(readFileSync(file, "utf8")))), null, 2)}\n`);
};

describe("gate local-pass check: the walks of 4.7", () => {
  it("(p) local-pass check judges config of a listed change by the list of the merge base (ST-63 left it out, ST-114 asks for it)", () => {
    const repo = make();
    const pr = greenPr(repo);
    const c2 = repo.commit({ "AGENTS.md": "instructions\n" });
    expect(runIn(repo, pr.base)).toBe(0);
    const head = addInternalRound(repo, { ...pr, c2 });
    expect(checkIn(repo, head).out).toEqual(['config-round reviewer-a: config is missing ["AGENTS.md"] and has extra paths []', finalLine(1)]);
  });
  it("(p) and a listed change whose full round names it passes", () => {
    const repo = make();
    const pr = greenPr(repo);
    const c2 = repo.commit({ "AGENTS.md": "instructions\n" });
    expect(runIn(repo, pr.base)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(pr.c1), { ...fullA(c2), config: ["AGENTS.md"] }]) }, "record with config");
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  });

  it("the first push passes: the record-only commit that appends the internal full round keeps the key", () => {
    const { repo, head } = flow();
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  });
  it("a push that adds only the external reviewer's rounds passes", () => {
    const { repo, pr } = flow();
    expect(checkIn(repo, addExternalRounds(repo, pr))).toEqual({ code: 0, out: [LAST_GREEN] });
  });
  it("after a commit that changes a path outside records, the push is refused until a new run and a new internal full round", () => {
    const { repo, pr } = flow();
    const changed = repo.commit({ "tools/gate/src/b.ts": "export const b = 1;\n" }, "more");
    expect(checkIn(repo, changed)).toEqual({ code: 1, out: [MISSING, finalLine(1)] });
    expect(runIn(repo, pr.base)).toBe(0);
    const open = checkIn(repo, changed);
    expect(open.out).toEqual(["full-round reviewer-a: reviewer-a has no clear full round on the reviewed point", finalLine(1)]);
    const closed = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullA(changed)]) }, "record again");
    expect(checkIn(repo, closed)).toEqual({ code: 0, out: [LAST_GREEN] });
  });
  it("a head without a review record file is refused with record-count and record-malformed", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const head = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "impl");
    expect(runIn(repo, base)).toBe(0);
    const r = checkIn(repo, head);
    expect(rulesOf(r.out)).toEqual(["record-count", "record-malformed"]);
    expect(r.code).toBe(1);
  });
  it("a head with no commit beyond the base cannot be given a record and is refused with local-pass-missing", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    expect(runIn(repo, base)).toBe(2);
    expect(checkIn(repo, base)).toEqual({ code: 1, out: [MISSING, finalLine(1)] });
  });
});

describe("gate local-pass check: the local record (steps 2 to 5)", () => {
  it("no record file: missing", () => {
    const { repo, head } = flow();
    rmSync(recordPath(repo, head));
    expect(checkIn(repo, head)).toEqual({ code: 1, out: [MISSING, finalLine(1)] });
  });
  it("a record that is not JSON: missing", () => {
    const { repo, head } = flow();
    writeFileSync(recordPath(repo, head), "not json\n");
    expect(checkIn(repo, head).out).toEqual([MISSING, finalLine(1)]);
  });
  it("a record with another key, a wrong type or a key of another tree: missing", () => {
    const { repo, pr, head } = flow();
    for (const change of [
      (v: Record<string, unknown>) => ({ ...v, extra: 1 }),
      (v: Record<string, unknown>) => ({ ...v, localPass: "1" }),
      (v: Record<string, unknown>) => ({ ...v, localPass: 2 }),
      (v: Record<string, unknown>) => ({ ...v, checks: "one" }),
      (v: Record<string, unknown>) => ({ ...v, mergeBase: "short" }),
      (v: Record<string, unknown>) => ({ ...v, key: "0".repeat(64) }),
      (v: Record<string, unknown>) => ({ ...v, key: 5 }),
    ]) {
      edit(repo, head, change);
      expect(checkIn(repo, head).out, JSON.stringify(change({}))).toEqual([MISSING, finalLine(1)]);
      expect(runIn(repo, pr.base)).toBe(0); // a fresh record for the next change
    }
  });
  it("a mergeBase that is not a commit: stale, and nothing after is printed", () => {
    const { repo, head } = flow();
    edit(repo, head, (v) => ({ ...v, mergeBase: "2".repeat(40) }));
    expect(checkIn(repo, head)).toEqual({ code: 1, out: [STALE, finalLine(1)] });
  });
  it("a mergeBase that is not an ancestor of the head: stale, and nothing after is printed", () => {
    const { repo, pr, head } = flow();
    const side = repo.commit({ "side.txt": "s\n" }, "side", {}, {}, [pr.base]);
    edit(repo, head, (v) => ({ ...v, mergeBase: side }));
    expect(checkIn(repo, head)).toEqual({ code: 1, out: [STALE, finalLine(1)] });
  });
  it("the checks in another order or with another id: stale, and the rules after it are still printed", () => {
    const repo = make();
    const pr = greenPr(repo);
    const two = [row("one"), row("two")];
    expect(runIn(repo, pr.base, two)).toBe(0);
    for (const rows of [[row("two"), row("one")], [row("one"), row("three")], [row("one")]]) {
      const r = checkIn(repo, pr.c2, rows);
      expect(rulesOf(r.out)).toEqual(["local-pass-stale", "full-round"]);
      expect(r.out.at(-1)).toBe(finalLine(2));
      expect(r.code).toBe(1);
    }
  });
  it("fake: a record file that cannot be read stops", () => {
    const { repo, head } = flow();
    const real = localOf(repo);
    const r = checkIn(repo, head, OK, { ...real, read: () => { throw new Error("denied"); } });
    expect(r).toEqual({ code: 2, out: [reasonLine(LOCAL_REASONS.gitDir)] });
  });
  it("fake: git cannot tell whether the merge base is an ancestor (a status that is not 0 or 1)", () => {
    const { repo, head } = flow();
    const { reader } = plan(repo);
    const ancestor = reader.isAncestor;
    reader.isAncestor = (base, tip) => {
      ancestor(base, tip);
      return { kind: "unexpected" };
    };
    expect(checkIn(repo, head, OK, localOf(repo), {}, reader)).toEqual({ code: 2, out: [reasonLine("git could not be read")] });
  });
  it("a head that is not a commit stops with the reason for it", () => {
    const { repo } = flow();
    expect(checkIn(repo, "2".repeat(40))).toEqual({ code: 2, out: [reasonLine("the base or the head is not a commit of this repository")] });
  });
  it("a head whose tree holds a submodule stops", () => {
    const { repo } = flow();
    const head = repo.commit({}, "sub", {}, { sub: { mode: "160000", type: "commit", object: "1".repeat(40) } });
    expect(checkIn(repo, head)).toEqual({ code: 2, out: [reasonLine(LOCAL_REASONS.submodule)] });
  });
});

describe("gate local-pass check: the lock of a run holds the record (step 2, three readings)", () => {
  const RUNNING = reasonLine(LOCAL_REASONS.running);
  const lockOf = (repo: Repo): string => path.join(placeOf(repo), "lock");
  it("the lock is there with no record: stops with running, no finding line and no final line", () => {
    const { repo, head } = flow();
    rmSync(recordPath(repo, head));
    writeFileSync(lockOf(repo), "");
    expect(checkIn(repo, head)).toEqual({ code: 2, out: [RUNNING] });
  });
  it("the lock is there with a green record of the head's key (a run took the lock, or could not remove the earlier record): stops with running", () => {
    const { repo, head } = flow();
    writeFileSync(lockOf(repo), "any text\n");
    expect(checkIn(repo, head)).toEqual({ code: 2, out: [RUNNING] });
  });
  it("the lock is gone again: the record is used", () => {
    const { repo, head } = flow();
    writeFileSync(lockOf(repo), "");
    rmSync(lockOf(repo));
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  });
  /** A `read` that answers the record file by a list, one answer per reading, and the lock file as not there; `seen` holds the order of the readings. */
  const readsOf = (repo: Repo, record: readonly (string | undefined)[], seen: string[] = []): Local => {
    const answers = [...record];
    return {
      ...localOf(repo),
      read: (file) => {
        seen.push(file.endsWith("/lock") ? "lock" : "record");
        return file.endsWith("/lock") ? undefined : (answers.shift());
      },
    };
  };
  it("the readings are the record, the lock, the record again, in this order", () => {
    const { repo, head } = flow();
    const text = readFileSync(recordPath(repo, head), "utf8");
    const seen: string[] = [];
    expect(checkIn(repo, head, OK, readsOf(repo, [text, text], seen))).toEqual({ code: 0, out: [LAST_GREEN] });
    expect(seen).toEqual(["record", "lock", "record"]);
  });
  it("fake: the record is there at the first reading and not at the second: stops with running", () => {
    const { repo, head } = flow();
    const text = readFileSync(recordPath(repo, head), "utf8");
    expect(checkIn(repo, head, OK, readsOf(repo, [text, undefined]))).toEqual({ code: 2, out: [RUNNING] });
  });
  it("fake: the record is not there at the first reading and is at the second: stops with running", () => {
    const { repo, head } = flow();
    const text = readFileSync(recordPath(repo, head), "utf8");
    expect(checkIn(repo, head, OK, readsOf(repo, [undefined, text]))).toEqual({ code: 2, out: [RUNNING] });
  });
  it("fake: one text at the first reading and another at the second: stops with running", () => {
    const { repo, head } = flow();
    const text = readFileSync(recordPath(repo, head), "utf8");
    expect(checkIn(repo, head, OK, readsOf(repo, [text, `${text} `]))).toEqual({ code: 2, out: [RUNNING] });
  });
  it("fake: the lock cannot be read: stops, the git directory cannot be read or written", () => {
    const { repo, head } = flow();
    const real = localOf(repo);
    const local: Local = { ...real, read: (file) => { if (file.endsWith("/lock")) throw new Error("denied"); return real.read(file); } };
    expect(checkIn(repo, head, OK, local)).toEqual({ code: 2, out: [reasonLine(LOCAL_REASONS.gitDir)] });
  });
});

describe("gate local-pass check: one case for each kept rule, in which it is the only finding", () => {
  const withRounds = (
    rounds: (pr: Pr) => Record<string, unknown>[],
    header: Record<string, unknown> = {},
    first: readonly Record<string, unknown>[] = BRIEF_ROUNDS,
  ): { repo: Repo; head: string } => flowWith(rounds, header, first);
  const ok = (pr: Pr): Record<string, unknown>[] => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2)];
  it("record-count", () => {
    // a commit that touches another file of records/ is a finding even when a later commit puts it back
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", [BRIEF_FILE]: BRIEF_TEXT, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
    repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n", "records/ST-98.json": "{}\n" }, "implementation and a foreign record");
    const c3 = repo.commit({ "records/ST-98.json": null }, "back");
    expect(runIn(repo, base)).toBe(0);
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(c1), fullA(c3)]) }, "record");
    only(checkIn(repo, head), "record-count");
  });
  it("record-name", () => {
    const { repo, head } = withRounds(ok, { id: "ST-98" });
    only(checkIn(repo, head), "record-name");
  });
  it("record-removed", () => {
    const repo = make();
    const pr = greenPr(repo);
    expect(runIn(repo, pr.base)).toBe(0);
    repo.commit({ [RECORD_FILE]: null }, "remove");
    const head = repo.commit({ [RECORD_FILE]: recordText([...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2)]) }, "add again");
    only(checkIn(repo, head), "record-removed");
  });
  it("record-malformed", () => {
    const repo = make();
    const pr = greenPr(repo);
    expect(runIn(repo, pr.base)).toBe(0);
    only(checkIn(repo, repo.commit({ [RECORD_FILE]: "not json\n" }, "bad")), "record-malformed");
  });
  it("record-rewritten", () => {
    const { repo, head } = withRounds((pr) => [need(BRIEF_ROUNDS[1]), need(BRIEF_ROUNDS[0]), basisA(pr.c1), fullA(pr.c2)]);
    only(checkIn(repo, head), "record-rewritten");
  });
  it("full-round", () => {
    const { repo, head } = withRounds((pr) => [...BRIEF_ROUNDS, basisA(pr.c1)]);
    only(checkIn(repo, head), "full-round");
  });
  it("diff-open", () => {
    const { repo, head } = withRounds((pr) => [...ok(pr), diffA(pr.c2, pr.c1, FINDING)]);
    only(checkIn(repo, head), "diff-open");
  });
  it("diff-range", () => {
    const { repo, head } = withRounds((pr) => [...ok(pr), diffA(pr.c1, pr.c2)]);
    only(checkIn(repo, head), "diff-range");
  });
  it("unit-missing", () => {
    const { repo, head } = withRounds((pr) => [basisA(pr.c1), fullA(pr.c2)], { unit: undefined }, []);
    only(checkIn(repo, head), "unit-missing");
  });
  it("brief-round", () => {
    const { repo, head } = withRounds((pr) => [need(BRIEF_ROUNDS[1]), basisA(pr.c1), fullA(pr.c2)], {}, [need(BRIEF_ROUNDS[1])]);
    only(checkIn(repo, head), "brief-round");
  });
});

describe("gate local-pass check: review findings and shared roles", () => {
  const SAME = {
    planner: { service: "s", model: "m" },
    implementer: { service: "s", model: "m" },
    "reviewer-a": { service: "s", model: "m" },
    "reviewer-b": { service: "s", model: "m" },
  };
  /** The rule ids of `gate review-record` on the facts of this PR (the identity of the PR that the answer links of the fixtures name, and the same service and model for all four roles added). */
  const reviewFindings = (repo: Repo, base: string, head: string): string[] => {
    const sys = localOf(repo).sys;
    const { reader } = plan(repo, base, head);
    const made = chainFactsOf(sys, { base, head }, history(sys, base, head, reader), reader);
    const facts = factsSchema.parse({ ...made.facts, repository: REPO, pr: 80 });
    return reviewRecord(facts, readBindings(castsText([{ name: "default", state: "active", roles: SAME }]))).map((f) => f.rule);
  };
  /** The case: `check` is green and `gate review-record` has this rule among its findings. */
  const greenButRed = (rule: string, rounds: (pr: Pr) => Record<string, unknown>[], first?: readonly Record<string, unknown>[]): void => {
    const { repo, pr, head } = flowWith(rounds, {}, first);
    expect(reviewFindings(repo, pr.base, head)).toContain(rule);
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  };
  it("intent-round: no intent round of the external reviewer", () => greenButRed("intent-round", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullB(pr.c2, 10)]));
  it("full-round: no full round of the external reviewer", () => greenButRed("full-round", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2)]));
  it("brief-round: no brief round of the external reviewer", () =>
    greenButRed("brief-round", (pr) => [need(BRIEF_ROUNDS[0]), basisA(pr.c1), fullA(pr.c2)], [need(BRIEF_ROUNDS[0])]));
  it("full-round: a finding of the external reviewer's full round", () =>
    greenButRed("full-round", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullB(pr.c2, 10, FINDING)]));
  it("answer: an answer of another repository", () =>
    greenButRed("answer", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), rd("full", "reviewer-b", { commit: pr.c2, answer: "https://github.com/other/name/pull/80#issuecomment-10" })]));
  it("review-record accepts a shared model and service and check needs no cast at the head", () => {
    const { repo, pr, head } = flowWith((pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullB(pr.c2, 10), intentB(pr.c2, 11)]);
    expect(reviewFindings(repo, pr.base, head)).toEqual([]);
    expect(need(repo.blobs.get(repo.entry(head, "bindings.yaml").object)).toString()).not.toContain("cast-");
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  });
});

describe("gate local-pass check: the identity of the commits, judged by the head's own bindings.yaml (ST-33, 4.6)", () => {
  const STOP = (reason: string): { code: number; out: string[] } => ({ code: 2, out: [reasonLine(reason)] });
  /** The flow of 4.7 with `changes` in the basis commit; the implementation commit is made by `who` with `message`; `rounds` replaces the internal full round. */
  const flowOf = (
    changes: Files = {},
    options: { who?: Who; message?: string; rounds?: (pr: Pr) => Record<string, unknown>[] } = {},
  ): { repo: Repo; pr: Pr; head: string } => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const c1 = repo.commit({ "tools/gate/src/a.test.ts": "test\n", [BRIEF_FILE]: BRIEF_TEXT, [RECORD_FILE]: recordText(BRIEF_ROUNDS), ...changes }, "basis");
    const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, options.message ?? "implementation", options.who ?? {});
    const pr = { base, c1, c2 };
    expect(runIn(repo, base)).toBe(0);
    return { repo, pr, head: options.rounds === undefined ? addInternalRound(repo, pr) : repo.commit({ [RECORD_FILE]: recordText(options.rounds(pr)) }, "record") };
  };
  const OTHER_ONE = { name: "someone", email: "someone@example.com" };

  it("a head whose commits all carry the identity of its block is green (the commits of the other cases are made as this one)", () => {
    const { repo, head } = flowOf();
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  });
  it("one commit under another author's name: exit 1 with commit-identity, and the message of the rule", () => {
    const { repo, pr, head } = flowOf({}, { who: { author: OTHER_ONE } });
    const r = checkIn(repo, head);
    only(r, "commit-identity");
    expect(r.out).toEqual([`commit-identity ${pr.c2.slice(0, 8)}: the author is not the identity of the bindings`, finalLine(1)]);
  });
  it("one commit under another committer, and one with a refused key in its message: one finding each", () => {
    const { repo, head } = flowOf({}, { who: { committer: OTHER_ONE } });
    expect(checkIn(repo, head).out[0]).toMatch(/^commit-identity [0-9a-f]{8}: the committer is not the identity of the bindings$/);
    const second = flowOf({}, { message: "implementation\n\nco-authored-by: someone" });
    expect(checkIn(second.repo, second.head).out[0]).toMatch(/^commit-identity [0-9a-f]{8}: a line of the message opens with a refused key$/);
  });
  it("the findings come after those of today (a finding of the record, then commit-identity)", () => {
    const { repo, head } = flowOf({}, { who: { author: OTHER_ONE }, rounds: (pr) => [...BRIEF_ROUNDS, basisA(pr.c1)] });
    expect(rulesOf(checkIn(repo, head).out)).toEqual(["full-round", "commit-identity"]);
  });
  it("the head's block is the one that judges: a block that names the other identity makes the same head red", () => {
    const { repo, head } = flowOf({ "bindings.yaml": IDENTITY_TEXT.replace('author_name: "t"', 'author_name: "someone"') });
    only(checkIn(repo, head), "commit-identity");
  });

  const stops: [string, Files, string][] = [
    ["no bindings.yaml in the head", { "bindings.yaml": null }, "bindings.yaml is not there"],
    ["a text that the reader refuses", { "bindings.yaml": "a: true\nB: 1" }, "bindings.yaml: line 2: unsupported line"],
    ["no identity block", { "bindings.yaml": "a: true\n" }, "bindings.yaml: the identity block is not well formed"],
    ["an identity block with a key missing", { "bindings.yaml": IDENTITY_TEXT.replace('  author_name: "t"\n', "") }, "bindings.yaml: the identity block is not well formed"],
    ["a bindings.yaml above the limit", { "bindings.yaml": `${IDENTITY_TEXT}# ${"x".repeat(262144)}\n` }, "bindings.yaml is not there"],
    ["a bindings.yaml that is not UTF-8", { "bindings.yaml": Buffer.from([0xff, 0xfe, 0x0a]) }, "bindings.yaml is not there"],
  ];
  it.each(stops)("stops with the reason of the record gate: %s", (_name, changes, reason) => {
    const { repo, head } = flowOf(changes);
    expect(checkIn(repo, head)).toEqual(STOP(reason));
  });
  it("fake: a git call that cannot read the blob of the head's bindings.yaml stops with git could not be read, not with the file missing", () => {
    const { repo, head } = flow();
    const { reader } = plan(repo);
    const blob = repo.entry(head, "bindings.yaml").object;
    const read = reader.blobBytes;
    reader.blobBytes = object => object === blob ? { kind: "unexpected" } : read(object);
    expect(checkIn(repo, head, OK, localOf(repo), {}, reader)).toEqual({ code: 2, out: [reasonLine("git could not be read")] });
  });
  it("stops with the first reason for a bindings.yaml that is a link", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "bindings.yaml": null }, "no file");
    repo.commit({ "tools/gate/src/a.test.ts": "test\n", [BRIEF_FILE]: BRIEF_TEXT, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis", {}, { "bindings.yaml": repo.file("elsewhere.yaml", "120000") });
    const c2 = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
    expect(runIn(repo, base)).toBe(0);
    const head = addInternalRound(repo, { base, c1: c2, c2 });
    expect(checkIn(repo, head)).toEqual(STOP("bindings.yaml is not there"));
  });
  it("a head with no local record still ends with today's finding and reads no bindings", () => {
    const repo = make();
    const base = repo.commit({ ...BASE_FILES, "bindings.yaml": null });
    const head = repo.commit({ "tools/gate/src/a.ts": "export const a = 1;\n" }, "implementation");
    expect(base).not.toBe(head);
    expect(checkIn(repo, head)).toEqual({ code: 1, out: [MISSING, finalLine(1)] });
  });
});

describe("gate local-pass check: facts that do not fit their schema", () => {
  it("are a defect of collect: stops with the reason for an invalid output", () => {
    expect(() => checkedChainFacts({ head: 1 })).toThrow("collect produced an invalid output");
  });
});

describe("gate local-pass check: one checkout (step 0)", () => {
  const other = (): Repo => {
    const repo = make();
    repo.commit({ "x.txt": "x\n" }, "x");
    return repo;
  };
  it("an ordinary clone passes", () => {
    const { repo, head } = flow();
    expect(checkIn(repo, head).code).toBe(0);
  });
  it("a linked work tree, where run was made in that work tree, passes and the record is found", () => {
    const repo = make();
    const pr = greenPr(repo);
    const head = addInternalRound(repo, pr);
    const layout = repo.linked();
    const { top: linked, gitDir: linkedGit } = layout;
    const local = localOf({ ...repo, dir: linked });
    const { reader } = plan(repo, pr.base, head, layout);
    expect(run(pr.base, OK, local, capture().io, reader)).toBe(0);
    expect(linkedGit).not.toBe(repo.gitDir);
    expect(readFileSync(path.join(linkedGit, "kaninabe/local-pass", expectedKey(repo, head) + ".json"), "utf8")).toContain(pr.base);
    const c = capture();
    expect(check(head, linkedGit, linked, OK, local, c.io, reader)).toBe(0);
    expect(c.out).toEqual([LAST_GREEN]);
  });
  it("the git directory of another repository: stops, otherGitDir", () => {
    const { repo, head } = flow();
    expect(checkIn(repo, head, OK, localOf(repo), { gitDir: other().gitDir })).toEqual({ code: 2, out: [reasonLine(LOCAL_REASONS.otherGitDir)] });
  });
  it("the right git directory with another directory as the work tree: stops, otherWorkTree", () => {
    const { repo, head } = flow();
    expect(checkIn(repo, head, OK, localOf(repo), { workTree: other().dir })).toEqual({ code: 2, out: [reasonLine(LOCAL_REASONS.otherWorkTree)] });
  });
  it("both wrong: the git directory is compared first, otherGitDir", () => {
    const { repo, head } = flow();
    const o = other();
    expect(checkIn(repo, head, OK, localOf(repo), { gitDir: o.gitDir, workTree: o.dir }).out).toEqual([reasonLine(LOCAL_REASONS.otherGitDir)]);
  });
  it("a git directory or a work tree whose real path cannot be read: the same stops", () => {
    const { repo, head } = flow();
    expect(checkIn(repo, head, OK, localOf(repo), { gitDir: "/nonexistent/git" }).out).toEqual([reasonLine(LOCAL_REASONS.otherGitDir)]);
    expect(checkIn(repo, head, OK, localOf(repo), { workTree: "/nonexistent/tree" }).out).toEqual([reasonLine(LOCAL_REASONS.otherWorkTree)]);
  });
  it("a root that is not the top level of a work tree stops before the comparison, with the existing reason", () => {
    const { repo, head } = flow();
    const inside = localOf({ ...repo, dir: path.join(repo.dir, "tools") });
    expect(checkIn(repo, head, OK, inside).out).toEqual([reasonLine("the command does not run at the top level of a checkout")]);
  });
});
