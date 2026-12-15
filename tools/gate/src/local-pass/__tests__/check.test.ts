import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, chmodSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readBindings } from "../../../../shared/src/bindings.ts";
import { REPO, basisA, castsText, diffA, fullA, fullB, FINDING, rd } from "../../__tests__/support.ts";
import { chainFactsOf } from "../../collect/facts.ts";
import { history } from "../../collect/history.ts";
import { factsSchema } from "../../facts.ts";
import { reviewRecord } from "../../review-record.ts";
import { check, checkedChainFacts } from "../check.ts";
import type { Local } from "../local.ts";
import { LOCAL_REASONS } from "../reasons.ts";
import { run } from "../run.ts";
import { ROWS } from "../rows.ts";
import type { Row } from "../rows.ts";
import {
  BASE_FILES, BRIEF_FILE, BRIEF_ROUNDS, BRIEF_TEXT, IDENTITY_TEXT, OK, RECORD_FILE, addExternalRounds, addInternalRound, capture, expectedKey, greenPr, localOf,
  placeOf, reasonLine, recordText, repos, row,
} from "./support.ts";
import type { Files, Who } from "../../collect/__tests__/repo.ts";
import type { Pr, Repo } from "./support.ts";

const make = repos();
const MISSING = "local-pass-missing (push): no local pass is recorded for this tree";
const STALE = "local-pass-stale (push): the recorded local pass does not fit this head or the list of checks";
const LAST_GREEN = "gate local-pass check: green";
const finalLine = (n: number): string => `gate local-pass check: ${n} finding(s)`;

const checkIn = (repo: Repo, head: string, rows: readonly Row[] = OK, local: Local = localOf(repo), dirs: { gitDir?: string; workTree?: string } = {}): { code: number; out: string[] } => {
  const c = capture();
  return { code: check(head, dirs.gitDir ?? repo.gitDir, dirs.workTree ?? repo.dir, rows, local, c.io), out: c.out };
};
const runIn = (repo: Repo, base: string, rows: readonly Row[] = OK): number => run(base, rows, localOf(repo), capture().io);
const rulesOf = (out: readonly string[]): string[] => out.filter((line) => !line.startsWith("gate local-pass check")).map((line) => line.split(" ")[0] as string);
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
  writeFileSync(file, `${JSON.stringify(change(JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>), null, 2)}\n`);
};

describe("gate local-pass check: the walks of 4.7", () => {
  it("(p) local-pass check accepts a listed change without config or a base list (ST-63)", () => {
    const repo = make();
    const pr = greenPr(repo);
    const c2 = repo.commit({ "AGENTS.md": "instructions\n" });
    expect(runIn(repo, pr.base)).toBe(0);
    const head = addInternalRound(repo, { ...pr, c2 });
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
  }, 30000);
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
  }, 30000);
  it("a mergeBase that is not a commit: stale, and nothing after is printed", () => {
    const { repo, head } = flow();
    edit(repo, head, (v) => ({ ...v, mergeBase: "2".repeat(40) }));
    expect(checkIn(repo, head)).toEqual({ code: 1, out: [STALE, finalLine(1)] });
  });
  it("a mergeBase that is not an ancestor of the head: stale, and nothing after is printed", () => {
    const { repo, pr, head } = flow();
    repo.git("checkout", "-q", "-b", "side", pr.base);
    const side = repo.commit({ "side.txt": "s\n" }, "side");
    repo.git("checkout", "-q", "main");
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
    const real = localOf(repo);
    const sys = { ...real.sys, git: (args: readonly string[]) => (args[0] === "merge-base" && args.includes("--is-ancestor") ? ({ kind: "done", status: 2, stdout: Buffer.alloc(0) } as const) : real.sys.git(args)) };
    expect(checkIn(repo, head, OK, { ...real, sys })).toEqual({ code: 2, out: [reasonLine("git could not be read")] });
  });
  it("a head that is not a commit stops with the reason for it", () => {
    const { repo } = flow();
    expect(checkIn(repo, "2".repeat(40))).toEqual({ code: 2, out: [reasonLine("the base or the head is not a commit of this repository")] });
  });
  it("a head whose tree holds a submodule stops", () => {
    const { repo } = flow();
    repo.git("update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},sub`);
    repo.git("commit", "-q", "-m", "sub");
    expect(checkIn(repo, repo.git("rev-parse", "HEAD"))).toEqual({ code: 2, out: [reasonLine(LOCAL_REASONS.submodule)] });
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
        return file.endsWith("/lock") ? undefined : (answers.shift() as string | undefined);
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
    const { repo, head } = withRounds((pr) => [BRIEF_ROUNDS[1] as never, BRIEF_ROUNDS[0] as never, basisA(pr.c1), fullA(pr.c2)]);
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
    const { repo, head } = withRounds((pr) => [BRIEF_ROUNDS[1] as never, basisA(pr.c1), fullA(pr.c2)], {}, [BRIEF_ROUNDS[1] as never]);
    only(checkIn(repo, head), "brief-round");
  });
});

describe("gate local-pass check: what is not kept is green although review-record would be red", () => {
  const SAME = {
    planner: { service: "s", model: "m" },
    implementer: { service: "s", model: "m" },
    "reviewer-a": { service: "s", model: "m" },
    "reviewer-b": { service: "s", model: "m" },
  };
  /** The rule ids of `gate review-record` on the facts of this PR (the identity of the PR that the answer links of the fixtures name, and the same service and model for all four roles added). */
  const reviewRed = (repo: Repo, base: string, head: string): string[] => {
    const sys = localOf(repo).sys;
    const made = chainFactsOf(sys, { base, head }, history(sys, base, head));
    const facts = factsSchema.parse({ ...made.facts, repository: REPO, pr: 80 });
    return reviewRecord(facts, readBindings(castsText([{ name: "default", state: "active", roles: SAME }]))).map((f) => f.rule);
  };
  /** The case: `check` is green and `gate review-record` has this rule among its findings. */
  const greenButRed = (rule: string, rounds: (pr: Pr) => Record<string, unknown>[], first?: readonly Record<string, unknown>[]): void => {
    const { repo, pr, head } = flowWith(rounds, {}, first);
    expect(reviewRed(repo, pr.base, head)).toContain(rule);
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  };
  it("intent-round: no intent round of the external reviewer", () => greenButRed("intent-round", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullB(pr.c2, 10)]));
  it("full-round: no full round of the external reviewer", () => greenButRed("full-round", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2)]));
  it("brief-round: no brief round of the external reviewer", () =>
    greenButRed("brief-round", (pr) => [BRIEF_ROUNDS[0] as never, basisA(pr.c1), fullA(pr.c2)], [BRIEF_ROUNDS[0] as never]));
  it("full-round: a finding of the external reviewer's full round", () =>
    greenButRed("full-round", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), fullB(pr.c2, 10, FINDING)]));
  it("answer: an answer of another repository", () =>
    greenButRed("answer", (pr) => [...BRIEF_ROUNDS, basisA(pr.c1), fullA(pr.c2), rd("full", "reviewer-b", { commit: pr.c2, answer: "https://github.com/other/name/pull/80#issuecomment-10" })]));
  it("binding-model: the four roles on one model (the casts are not read by check)", () => {
    const { repo, pr, head } = flow();
    expect(reviewRed(repo, pr.base, head)).toContain("binding-model");
    expect(repo.git("show", `${head}:bindings.yaml`)).not.toContain("cast-");
    expect(checkIn(repo, head)).toEqual({ code: 0, out: [LAST_GREEN] });
  });
  it("binding-service: reviewer-b on the service of the implementer (the casts are not read by check)", () => {
    const { repo, pr, head } = flow();
    expect(reviewRed(repo, pr.base, head)).toContain("binding-service");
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
    const real = localOf(repo);
    const blob = repo.git("rev-parse", `${head}:bindings.yaml`).trim();
    const sys = { ...real.sys, git: (args: readonly string[]) => (args[0] === "cat-file" && args[1] === "blob" && args.includes(blob) ? ({ kind: "done", status: 128, stdout: Buffer.alloc(0) } as const) : real.sys.git(args)) };
    expect(checkIn(repo, head, OK, { ...real, sys })).toEqual({ code: 2, out: [reasonLine("git could not be read")] });
  });
  it("stops with the first reason for a bindings.yaml that is a link", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "bindings.yaml": null }, "no file");
    symlinkSync("elsewhere.yaml", path.join(repo.dir, "bindings.yaml"));
    repo.commit({ "tools/gate/src/a.test.ts": "test\n", [BRIEF_FILE]: BRIEF_TEXT, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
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

describe("gate local-pass check: one checkout (step 0), with real git", () => {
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
    const linked = path.join(repo.root, "linked");
    repo.git("worktree", "add", "-q", "--detach", linked, head);
    const local = localOf({ ...repo, dir: linked });
    expect(run(pr.base, OK, local, capture().io)).toBe(0);
    const linkedGit = spawnSync("git", ["rev-parse", "--absolute-git-dir"], { cwd: linked, encoding: "utf8", env: { PATH: process.env.PATH ?? "", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" } }).stdout.trim();
    expect(linkedGit).not.toBe(repo.gitDir);
    const c = capture();
    expect(check(head, linkedGit, linked, OK, local, c.io)).toBe(0);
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

describe("gate local-pass check: the real command line started by a real git push (4.10)", () => {
  const HOOKS = fileURLToPath(new URL("../../../../../.githooks", import.meta.url));
  const HOOK_FILE = path.join(HOOKS, "pre-push");
  const CLI = path.join(HOOKS, "../tools/gate/src/cli.ts");
  /** The five lines of the real hook, so that what the hook holds is what is run. */
  const fiveLines = (): string => {
    const lines = readFileSync(HOOK_FILE, "utf8").split("\n");
    const at = lines.indexOf('[ "$pushing" = 1 ] || exit 0');
    return lines.slice(at + 1, at + 6).join("\n");
  };
  const ENV = { PATH: process.env.PATH ?? "", HOME: "/nonexistent", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", LC_ALL: "C" };
  const setup = (): { repo: Repo; dest: string; head: string } => {
    const { repo, head } = flow();
    edit(repo, head, (v) => ({ ...v, checks: ROWS.map((r) => r.id) })); // the real command line holds the real list; running it here would run the whole suite
    const dest = path.join(repo.root, "dest.git");
    spawnSync("git", ["init", "-q", "--bare", dest], { env: ENV });
    const hook = path.join(repo.gitDir, "hooks", "pre-push");
    mkdirSync(path.dirname(hook), { recursive: true });
    writeFileSync(hook, `#!/bin/sh\nset -eu\nhere=${JSON.stringify(HOOKS)}\ncat >/dev/null\nhead=$(git rev-parse HEAD)\nrefuse() { echo "pre-push: $*" >&2; exit 1; }\n${fiveLines()}\n`);
    chmodSync(hook, 0o755);
    return { repo, dest, head };
  };
  const push = (cwd: string, flags: string[], dest: string): { status: number | null; out: string } => {
    const r = spawnSync("git", [...flags, "push", dest, "main"], { cwd, env: ENV, encoding: "utf8" });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  };
  const refs = (dest: string): string => spawnSync("git", ["for-each-ref"], { cwd: dest, env: ENV, encoding: "utf8" }).stdout;

  it("an ordinary push passes the hook's lines and the head reaches the destination", () => {
    const { repo, dest } = setup();
    const r = push(repo.dir, [], dest);
    expect(r.status, r.out).toBe(0);
    expect(r.out).toContain("gate local-pass check: green");
    expect(refs(dest)).toContain("refs/heads/main");
  });
  it("a push from a linked work tree, where run was made in that work tree: passes (git gives the hook that work tree's own git directory)", () => {
    const repo = make();
    const pr = greenPr(repo);
    const head = addInternalRound(repo, pr);
    const dest = path.join(repo.root, "dest.git");
    spawnSync("git", ["init", "-q", "--bare", dest], { env: ENV });
    repo.git("worktree", "add", "-q", "-b", "wt", path.join(repo.root, "linked"), head);
    const linked = path.join(repo.root, "linked");
    expect(run(pr.base, OK, localOf({ ...repo, dir: linked }), capture().io)).toBe(0);
    const linkedKey = expectedKey(repo, head);
    const gitDir = spawnSync("git", ["rev-parse", "--absolute-git-dir"], { cwd: linked, env: ENV, encoding: "utf8" }).stdout.trim();
    const linkedFile = path.join(gitDir, "kaninabe", "local-pass", `${linkedKey}.json`);
    writeFileSync(linkedFile, readFileSync(linkedFile, "utf8").replace(/"checks": \[[^\]]*\]/, `"checks": ${JSON.stringify(ROWS.map((r) => r.id))}`));
    const hook = path.join(repo.gitDir, "hooks", "pre-push");
    mkdirSync(path.dirname(hook), { recursive: true });
    writeFileSync(hook, `#!/bin/sh\nset -eu\nhere=${JSON.stringify(HOOKS)}\ncat >/dev/null\nhead=$(git rev-parse HEAD)\nrefuse() { echo "pre-push: $*" >&2; exit 1; }\n${fiveLines()}\n`);
    chmodSync(hook, 0o755);
    expect(gitDir).not.toBe(repo.gitDir);
    const r = spawnSync("git", ["push", dest, "wt"], { cwd: linked, env: ENV, encoding: "utf8" });
    expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
    expect(`${r.stdout}${r.stderr}`).toContain("gate local-pass check: green");
    expect(refs(dest)).toContain("refs/heads/wt");
  });
  it("--git-dir and --work-tree from a directory that is no work tree: refused, the command does not run at the top level of a checkout", () => {
    const { repo, dest } = setup();
    const elsewhere = path.join(repo.root, "elsewhere");
    mkdirSync(elsewhere);
    const r = push(elsewhere, [`--git-dir=${repo.gitDir}`, `--work-tree=${repo.dir}`], dest);
    expect(r.status).not.toBe(0);
    expect(r.out).toContain(reasonLine("the command does not run at the top level of a checkout"));
    expect(r.out).not.toContain("gate local-pass check:");
    expect(refs(dest)).toBe("");
  });
  it("the git directory of another repository with the right work tree, given to the real command line at the top level: refused, another git directory", () => {
    const { repo, head } = setup();
    const r = spawnSync("node", [CLI, "local-pass", "check", head, other().gitDir, repo.dir], { cwd: repo.dir, env: ENV, encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(`${r.stdout}${r.stderr}`).toBe(`${reasonLine(LOCAL_REASONS.otherGitDir)}\n`);
  });
  it("a git directory and a work tree of another repository given to the real command line at the top level: refused, another git directory first", () => {
    const { repo, head } = setup();
    const o = other();
    const r = spawnSync("node", [CLI, "local-pass", "check", head, o.gitDir, o.dir], { cwd: repo.dir, env: ENV, encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(`${r.stdout}${r.stderr}`).toBe(`${reasonLine(LOCAL_REASONS.otherGitDir)}\n`);
  });
  it("--git-dir and --work-tree from the top level of another repository: refused, another git directory", () => {
    const { repo, dest } = setup();
    const o = other();
    const r = push(o.dir, [`--git-dir=${repo.gitDir}`, `--work-tree=${repo.dir}`], dest);
    expect(r.status).not.toBe(0);
    expect(r.out).toContain(reasonLine(LOCAL_REASONS.otherGitDir));
    expect(r.out).not.toContain("gate local-pass check:");
    expect(refs(dest)).toBe("");
  });
  it("the repository's own git directory and --work-tree naming another directory, from the top level: refused, another work tree", () => {
    const { repo, dest } = setup();
    const elsewhere = path.join(repo.root, "elsewhere");
    mkdirSync(elsewhere);
    const r = push(repo.dir, [`--git-dir=${repo.gitDir}`, `--work-tree=${elsewhere}`], dest);
    expect(r.status).not.toBe(0);
    expect(r.out).toContain(reasonLine(LOCAL_REASONS.otherWorkTree));
    expect(r.out).not.toContain("gate local-pass check:");
    expect(refs(dest)).toBe("");
  });
  const other = (): Repo => {
    const repo = make();
    repo.commit({ "x.txt": "x\n" }, "x");
    return repo;
  };
});
