import path from "node:path";
import { describe, expect, it } from "vitest";
import { REASONS } from "../collect/reasons.ts";
import { LINE_BOTH, LINE_NO_RECORD, MARKER, RECORD, repos } from "../collect/__tests__/repo.ts";
import { briefText, judged, pr, tables } from "./judge-repo.ts";

// `gate judge` on a pull request that is a draft (ST-116): a finding that comes only from a round of reviewer-b that is not there yet is a wait; every other finding is red.
const make = repos();
const DRAFT = { req: { draft: true } };
const WAIT_FULL = "waiting full-round reviewer-b: reviewer-b has no clear full round on the reviewed point";
const WAIT_INTENT = "waiting intent-round reviewer-b: reviewer-b has no clear intent round on the reviewed point";
const WAIT_BRIEF = "waiting brief-round reviewer-b: reviewer-b has no clear brief round on the brief";
const WAIT_LINES = "waiting reviewers (pr): stopper needs 2 reviewer lines";
const summary = (n: number): string => `gate judge: waiting for the reviewer-b rounds of a draft pull request (${n} finding(s) held back; this green is not a pass to merge)`;
const OTHER_GREEN = ["gate basis: green", "gate freeze: green"];
const SCOPE_GREEN = ["gate brief-scope: green", "gate brief-form: green", "gate carry: green"];

describe("gate judge with a draft pull request that has no round of reviewer-b yet (ST-116)", () => {
  it("is a wait that ends green, says what it waits for, and exits 0", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "reviewer-b" });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toEqual([
      LINE_BOTH, WAIT_FULL, WAIT_INTENT, "gate review-record: waiting (2 finding(s))", ...OTHER_GREEN, WAIT_LINES, "gate pr-scope: waiting (1 finding(s))", ...SCOPE_GREEN, summary(3), "gate judge: green",
    ]);
    expect(a.code).toBe(0);
  });

  it("is red for the same head when the request says it is not a draft, and with no state of draft; both outputs are the same", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "reviewer-b" });
    const plain = judged(repo, base, head);
    const notDraft = judged(repo, base, head, { req: { draft: false, out: path.join(repo.outs, "second") } });
    expect(plain.out).toEqual([
      LINE_BOTH,
      "full-round reviewer-b: reviewer-b has no clear full round on the reviewed point",
      "intent-round reviewer-b: reviewer-b has no clear intent round on the reviewed point",
      "gate review-record: 2 finding(s)", ...OTHER_GREEN, "reviewers (pr): stopper needs 2 reviewer lines", "gate pr-scope: 1 finding(s)", ...SCOPE_GREEN, "gate judge: red",
    ]);
    expect(plain.code).toBe(1);
    expect(notDraft).toEqual({ ...plain, dest: notDraft.dest });
  });

  it("is a wait for a module pull request too (no reviewer line is asked of it)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { module: true, without: "reviewer-b" });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toEqual([LINE_BOTH, WAIT_FULL, WAIT_INTENT, "gate review-record: waiting (2 finding(s))", ...OTHER_GREEN, "gate pr-scope: green", ...SCOPE_GREEN, summary(2), "gate judge: green"]);
    expect(a.code).toBe(0);
  });

  it.each([
    ["the full round only", { without: "full-b" }, [WAIT_FULL, "gate review-record: waiting (1 finding(s))", WAIT_LINES]],
    ["the intent round only", { without: "intent" }, [WAIT_INTENT, "gate review-record: waiting (1 finding(s))"]],
  ] as const)("waits for %s", (_name, variant, lines) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, variant);
    const a = judged(repo, base, head, DRAFT);
    expect(a.out.filter((l) => l.startsWith("waiting ") || l.startsWith("gate review-record"))).toEqual(lines);
    expect(a.out.at(-1)).toBe("gate judge: green");
    expect(a.code).toBe(0);
  });

  it("is a wait for the brief round of reviewer-b too, when it follows only from the missing intent round (the last brief round is clear, on an earlier version)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "reviewer-b", briefB: "earlier" });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out.filter((l) => l.startsWith("waiting "))).toEqual([WAIT_FULL, WAIT_INTENT, WAIT_BRIEF, WAIT_LINES]);
    expect(a.out.at(-2)).toBe(summary(4));
    expect(a.out.at(-1)).toBe("gate judge: green");
    expect(a.code).toBe(0);
    const notDraft = judged(repo, base, head, { req: { out: path.join(repo.outs, "second") } });
    expect(notDraft.out).toContain("brief-round reviewer-b: reviewer-b has no clear brief round on the brief");
    expect(notDraft.code).toBe(1);
  });

  it.each([
    ["a clear round of reviewer-b on an earlier point", "earlier"],
    ["a round of reviewer-b with findings on an earlier point", "earlier-findings"],
    ["rounds of reviewer-b that a re-stack made history", "unknown"],
  ] as const)("is a wait when the only rounds of reviewer-b are not on the reviewed point: %s", (_name, roundsB) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { roundsB });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out.filter((l) => l.startsWith("waiting "))).toEqual([WAIT_FULL, WAIT_INTENT, WAIT_LINES]);
    expect(a.out.at(-2)).toBe(summary(3));
    expect(a.out.at(-1)).toBe("gate judge: green");
    expect(a.code).toBe(0);
    const notDraft = judged(repo, base, head, { req: { out: path.join(repo.outs, "second") } });
    expect(notDraft.out.at(-1)).toBe("gate judge: red");
    expect(notDraft.code).toBe(1);
  });

  it("is green without a line of waiting when a draft pull request has every round", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo);
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toEqual([LINE_BOTH, "gate review-record: green", ...OTHER_GREEN, "gate pr-scope: green", ...SCOPE_GREEN, "gate judge: green"]);
    expect(a.code).toBe(0);
  });
});

describe("gate judge with a draft pull request stays red when anything else is a finding (ST-116)", () => {
  const RED = "gate judge: red";
  it.each([
    ["a full round of reviewer-a is missing", { without: "full-a" }, /^full-round reviewer-a: /],
    ["a brief round of reviewer-a is missing", { noBriefA: true }, /^brief-round reviewer-a: /],
    ["reviewer-b gave findings on the reviewed point (full round)", { findingsB: "full" }, /^full-round reviewer-b: /],
    ["reviewer-b gave findings on the reviewed point (intent round)", { findingsB: "intent" }, /^intent-round reviewer-b: /],
    ["reviewer-b gave clear rounds on the reviewed point and then clear rounds on an earlier point (a round on the point is there, so nothing waits, and the last round is not clear on the point)", { roundsB: "point-clear-then-earlier" }, /^full-round reviewer-b: /],
    ["reviewer-b gave findings on the reviewed point and then a clear round on an earlier point (the last round is not on the point)", { roundsB: "point-then-earlier" }, /^full-round reviewer-b: /],
    ["the commit is made under another committer", { who: { committer: { name: "someone", email: "someone@example.com" } } }, /^commit-identity [0-9a-f]{8}: /],
    ["the commits are in the wrong order, beside the rounds that are not there yet", { without: "reviewer-b", early: true }, /^implementation-before-basis /],
    ["the rounds before are not kept, beside the rounds that are not there yet", { without: "reviewer-b", rewrite: true }, /^record-rewritten [0-9a-f]{8}: /],
    ["a frozen path is in the pull request, beside the rounds that are not there yet", { without: "reviewer-b", basis: { "README.md": "changed\n" } }, /^frozen-path README\.md: /],
    ["a path is outside item 4 of the brief, beside the rounds that are not there yet", { without: "reviewer-b", basis: { "tools/gate/src/__tests__/outside.test.ts": "// test\n" } }, /^brief-outside /],
    ["a brief round of reviewer-a is missing, beside a brief round of reviewer-b that is not there yet", { without: "reviewer-b", briefB: "earlier", noBriefA: true }, /^brief-round reviewer-a: /],
    ["the last brief round of reviewer-b is findings and the intent round is not there", { without: "reviewer-b", briefB: "earlier-findings" }, /^brief-round reviewer-b: /],
    ["reviewer-b has no brief round and the intent round is not there", { without: "reviewer-b", briefB: "none" }, /^brief-round reviewer-b: /],
  ] as const)("%s", (_name, variant, finding) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, variant);
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toContainEqual(expect.stringMatching(finding));
    expect(a.out.at(-1)).toBe(RED);
    expect(a.code).toBe(1);
  });

  it("is red for a draft frozen-security-fix: the freeze gate and the brief gates are not a wait, whatever the reviewer lines say", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { kind: "frozen-security-fix", without: "reviewer-b", basis: { "legacy/spec-tools/lib/a.ts": "export {};\n" } });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toContain("reviewers (pr): a frozen-security-fix needs two reviewer lines");
    expect(a.out.filter((l) => l.startsWith("gate freeze"))).toEqual(["gate freeze: 1 finding(s)"]);
    expect(a.out.at(-1)).toBe(RED);
    expect(a.code).toBe(1);
  });

  it("does not hold back the reviewer lines of a pull request where reviewer-b gave findings: they stay a red finding", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { findingsB: "full" });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out.filter((l) => l.startsWith("waiting "))).toEqual([]);
    expect(a.out).toContain("reviewers (pr): stopper needs 2 reviewer lines");
    expect(a.out).toContain("gate pr-scope: 1 finding(s)");
  });

  it("keeps the rounds that are not there yet visible as waiting, beside a finding that is red", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "reviewer-b", basis: { "README.md": "changed\n" } });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out.slice(0, 4)).toEqual([LINE_BOTH, WAIT_FULL, WAIT_INTENT, "gate review-record: waiting (2 finding(s))"]);
    expect(a.out).toContain(WAIT_LINES);
    expect(a.out).toContain("gate pr-scope: 1 finding(s)");
    expect(a.out.filter((l) => l.startsWith("gate judge"))).toEqual([RED]);
  });

  it("is red when the brief has a form that is not the rule's, beside the rounds that are not there yet", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "reviewer-b", brief: briefText().replace("`git status`", "git status") });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toContain("gate brief-form: 1 finding(s)");
    expect(a.out.at(-1)).toBe(RED);
    expect(a.code).toBe(1);
  });

  it("is red when the head has no record, and when its record is malformed", () => {
    const repo = make();
    tables(repo);
    const base = repo.commit({ "base.txt": "b\n" });
    const none = repo.commit({ "tools/gate/src/a.ts": `export const a = 1;\n` });
    const a = judged(repo, base, none, DRAFT);
    expect(a.out).toEqual([
      LINE_NO_RECORD, expect.stringMatching(/^record-count \(pr\): /), expect.stringMatching(/^record-malformed \(pr\): /), "gate review-record: 2 finding(s)", "gate basis: green",
      "gate freeze: not run (no scope)", "gate pr-scope: not run (no scope)", "gate brief-scope: not run (no scope)", "gate brief-form: not run (no scope)", "gate carry: not run (no scope)", RED,
    ]);
    expect(a.code).toBe(1);
    const other = make();
    tables(other);
    const b2 = other.commit({ "base.txt": "b\n" });
    const h2 = other.commit({ [RECORD]: `{ "${MARKER}"` });
    const m = judged(other, b2, h2, DRAFT);
    expect(m.out.at(-1)).toBe(RED);
    expect(m.code).toBe(1);
  });
});

describe("gate judge with a draft pull request still could not run when it could not (ST-116)", () => {
  it("is could not run, not a wait, when the bindings of the base are not there", () => {
    const repo = make();
    tables(repo, { "bindings.yaml": null });
    const [base, head] = pr(repo, { without: "reviewer-b" });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toContain("gate review-record: could not run (bindings.yaml is not there)");
    expect(a.out.at(-1)).toBe("gate judge: could not run");
    expect(a.code).toBe(2);
  });

  it("is could not run, not a wait, when pr-scope cannot read a table of the base", () => {
    const repo = make();
    tables(repo, { "arch/v3/rider-paths.json": null });
    const [base, head] = pr(repo, { without: "reviewer-b" });
    const a = judged(repo, base, head, DRAFT);
    expect(a.out).toContain("gate pr-scope: could not run (arch/v3/rider-paths.json is not there)");
    expect(a.out.at(-1)).toBe("gate judge: could not run");
    expect(a.code).toBe(2);
  });

  it.each([["a string", "true"], ["a number", 1], ["null", null], ["a list", [true]]])("is could not run when the state of draft is %s, whatever the head is", (_name, draft) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "reviewer-b" });
    const a = judged(repo, base, head, { req: { draft } });
    expect(a.out).toEqual([`gate collect: could not run (${REASONS.requestSchema})`, "gate judge: could not run"]);
    expect(a.code).toBe(2);
  });
});
