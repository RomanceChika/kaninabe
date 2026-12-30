import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { GATE_USAGE } from "./usage.ts";
import { REASONS } from "../collect/reasons.ts";
import type { Sys } from "../collect/sys.ts";
import { LINE_BOTH, LINE_NO_RECORD, MARKER, RECORD, attempt, repos, run } from "../collect/__tests__/repo.ts";
import { verdictOf } from "../judge.ts";
import type { Collected, Outcomes, Step } from "../judge.ts";
import type { Io } from "../main.ts";
import { sysWith } from "./support.ts";
import { main } from "../main.ts";
import { BRIEF_FILE, PLAN_FILE, judged, pr, tables, unitBrief, unitPlan } from "./judge-repo.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

const make = repos();

// ---- the exported function: one case per row of the table, and the precedence of the rows (brief S0-2b4a, 4.6) ----
const steps = (over: Partial<Outcomes["steps"]> = {}): Outcomes["steps"] => ({ "review-record": "green", basis: "green", freeze: "green", "pr-scope": "green", "brief-scope": "green", "unit-form": "green", carry: "green", ...over });
const outcome = (collected: Collected, over: Partial<Outcomes["steps"]> = {}): Outcomes => ({ collect: collected, steps: steps(over) });
const NOT_RUN: Outcomes["steps"] = { "review-record": "not-run", basis: "not-run", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run", "unit-form": "not-run", carry: "not-run" };
const COULD_NOT = { line: "gate judge: could not run", code: 2 };
const NO_SCOPE = { line: "gate judge: could not run (no scope although review-record is green)", code: 2 };
const RED = { line: "gate judge: red", code: 1 };
const GREEN = { line: "gate judge: green", code: 0 };

describe("the verdict of a run (brief S0-2b4a, 4.6)", () => {
  it("row 1: a failed collect is could not run, whatever the steps say", () => {
    expect(verdictOf({ collect: "failed", steps: NOT_RUN })).toEqual(COULD_NOT);
    expect(verdictOf({ collect: "failed", steps: steps({ basis: "red" }) })).toEqual(COULD_NOT);
  });

  it.each(["review-record", "basis", "freeze", "pr-scope", "brief-scope", "unit-form", "carry"] as const)("row 2: a gate that could not run (%s) is could not run, beside the other gates", (gate) => {
    const others: Step = gate === "basis" ? "red" : "green";
    expect(verdictOf(outcome("facts-and-scope", { [gate]: "could-not-run", ...(gate === "basis" ? {} : { basis: others }) }))).toEqual(COULD_NOT);
  });

  it("row 2 beats red and the third row", () => {
    expect(verdictOf(outcome("facts-and-scope", { basis: "red", freeze: "could-not-run" }))).toEqual(COULD_NOT);
    expect(verdictOf(outcome("facts", { basis: "could-not-run", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run", "unit-form": "not-run", carry: "not-run" }))).toEqual(COULD_NOT);
  });

  it("row 3: no scope although review-record earned nothing is a fixed line and exit 2", () => {
    expect(verdictOf(outcome("facts", { freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run", "unit-form": "not-run", carry: "not-run" }))).toEqual(NO_SCOPE);
  });

  it("row 3 beats the findings of basis", () => {
    expect(verdictOf(outcome("facts", { basis: "red", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run", "unit-form": "not-run", carry: "not-run" }))).toEqual(NO_SCOPE);
  });

  it("row 4: a finding of any gate is red, also when no scope was written and review-record is red", () => {
    for (const gate of ["review-record", "basis", "freeze", "pr-scope", "brief-scope", "unit-form", "carry"] as const) expect(verdictOf(outcome("facts-and-scope", { [gate]: "red" }))).toEqual(RED);
    expect(verdictOf(outcome("facts", { "review-record": "red", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run", "unit-form": "not-run", carry: "not-run" }))).toEqual(RED);
  });

  it("row 5: every gate ran and earned nothing is green", () => {
    expect(verdictOf(outcome("facts-and-scope"))).toEqual(GREEN);
  });
});

const EARLIER_GREEN = [LINE_BOTH, "gate review-record: green", "gate basis: green", "gate freeze: green", "gate pr-scope: green"];
const GREEN_LINES = [...EARLIER_GREEN, "gate brief-scope: green", "gate unit-form: green", "gate carry: green", "gate judge: green"];

describe("gate judge on a repository (brief S0-2b4a, 4.6)", () => {
  it("inside item 4, prints each step in order, then green, and exits 0; the files are those of gate collect", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo);
    const a = judged(repo, base, head);
    expect(a.out).toEqual(GREEN_LINES);
    expect(a.code).toBe(0);
    const again = attempt(repo, base, head, { out: path.join(repo.outs, "collected") });
    for (const name of ["facts.json", "scope.json"]) expect(readFileSync(path.join(a.dest, name), "utf8")).toBe(readFileSync(path.join(again.dest, name), "utf8"));
  });

  it("is red with one commit-identity finding when one commit is made under another committer, the author unchanged (ST-33)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { who: { committer: { name: "someone", email: "someone@example.com" } } });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([LINE_BOTH, expect.stringMatching(/^commit-identity [0-9a-f]{8}: the committer is not the identity of the bindings$/), "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: green", "gate pr-scope: green", "gate brief-scope: green", "gate unit-form: green", "gate carry: green", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("is red when the record gate finds something and the scope gates are green (the intent round is missing)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "intent" });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([LINE_BOTH, expect.stringMatching(/^intent-round reviewer-b: /), "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: green", "gate pr-scope: green", "gate brief-scope: green", "gate unit-form: green", "gate carry: green", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("is red with a full round missing and the scope gates green, for a module PR (no reviewer lines are asked)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { module: true, without: "full-a" });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([
      LINE_BOTH,
      expect.stringMatching(/^full-round reviewer-a: /),
      "gate review-record: 1 finding(s)",
      "gate basis: green",
      "gate freeze: green",
      "gate pr-scope: green",
      "gate brief-scope: green", "gate unit-form: green",
      "gate carry: green",
      "gate judge: red",
    ]);
    expect(a.code).toBe(1);
  });

  it("is red in both families when a full round is missing: the record gate and pr-scope (the reviewer lines)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "full-a" });
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => l.startsWith("gate "))).toEqual([LINE_BOTH, "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: green", "gate pr-scope: 1 finding(s)", "gate brief-scope: green", "gate unit-form: green", "gate carry: green", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("is red when the scope gates find something and the record gate is green (a frozen path in the PR)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { basis: { "README.md": "changed\n" } });
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => l.startsWith("gate "))).toEqual([LINE_BOTH, "gate review-record: green", "gate basis: green", "gate freeze: 1 finding(s)", "gate pr-scope: 1 finding(s)", "gate brief-scope: green", "gate unit-form: 1 finding(s)", "gate carry: green", "gate judge: red"]);
    expect(a.out).toContainEqual(expect.stringMatching(/^frozen-path README\.md: /));
    expect(a.code).toBe(1);
  });

  it("has no scope without a record file: the record gate prints its findings, basis runs, the scope gates are not run", () => {
    const repo = make();
    tables(repo);
    const base = repo.commit({ "base.txt": "b\n" });
    const head = repo.commit({ "tools/gate/src/a.ts": `export const a = 1;\n` });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([
      LINE_NO_RECORD,
      expect.stringMatching(/^record-count \(pr\): /),
      expect.stringMatching(/^record-malformed \(pr\): /),
      "gate review-record: 2 finding(s)",
      "gate basis: green",
      "gate freeze: not run (no scope)",
      "gate pr-scope: not run (no scope)",
      "gate brief-scope: not run (no scope)", "gate unit-form: not run (no scope)",
      "gate carry: not run (no scope)",
      "gate judge: red",
    ]);
    expect(a.code).toBe(1);
  });

  it("has no scope for a malformed record at the head: the same shape", () => {
    const repo = make();
    tables(repo);
    const base = repo.commit({ "base.txt": "b\n" });
    const head = repo.commit({ [RECORD]: `{ "${MARKER}"` });
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => l.startsWith("gate "))).toEqual([LINE_NO_RECORD, "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: not run (no scope)", "gate pr-scope: not run (no scope)", "gate brief-scope: not run (no scope)", "gate unit-form: not run (no scope)", "gate carry: not run (no scope)", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("is red when the commits are in the wrong order: basis prints its finding", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { early: true });
    const a = judged(repo, base, head);
    expect(a.out).toContainEqual(expect.stringMatching(/^implementation-before-basis /));
    expect(a.out.at(-1)).toBe("gate judge: red");
    expect(a.code).toBe(1);
  });

  it("is could not run when a gate cannot run beside a green and a red gate (the list of the base is unreadable)", () => {
    const repo = make();
    tables(repo, { "basis-paths.tsv": "x\n" });
    const [base, head] = pr(repo, { without: "intent" });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([
      LINE_BOTH,
      expect.stringMatching(/^intent-round reviewer-b: /),
      "gate review-record: 1 finding(s)",
      expect.stringMatching(/^gate basis: could not run \(basis-paths\.tsv: /),
      "gate freeze: green",
      "gate pr-scope: green",
      "gate brief-scope: green", "gate unit-form: green",
      "gate carry: green",
      "gate judge: could not run",
    ]);
    expect(a.code).toBe(2);
  });

  it.each([
    ["review-record", { "bindings.yaml": null }, "gate review-record: could not run (bindings.yaml is not there)"],
    ["pr-scope", { "arch/v3/rider-paths.json": null }, "gate pr-scope: could not run (arch/v3/rider-paths.json is not there)"],
  ] as const)("is could not run when %s cannot read a table of the base, and the other gates still run", (_gate, over, line) => {
    const repo = make();
    tables(repo, over);
    const [base, head] = pr(repo);
    const a = judged(repo, base, head);
    expect(a.out).toContain(line);
    expect(a.out).toContain("gate basis: green");
    expect(a.out.at(-1)).toBe("gate judge: could not run");
    expect(a.code).toBe(2);
  });

  it("is could not run when the scope that collect reports is not in the directory (freeze cannot read it)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo);
    const noScope = (real: Sys): Sys => ({ ...real, write: (target, text) => (target.endsWith("scope.json") ? undefined : real.write(target, text)) });
    const a = judged(repo, base, head, { sys: noScope });
    expect(a.out.at(-1)).toBe("gate judge: could not run");
    expect(a.code).toBe(2);
  });

  it.each([
    ["a request that does not fit", { req: { pr: 0 } }, REASONS.requestSchema],
    ["an output with an empty name", { req: { out: "." } }, REASONS.outName],
  ] as const)("prints the line of collect and the last line, and no gate line, when collect fails: %s", (_name, options, reason) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo);
    const a = judged(repo, base, head, options);
    expect(a.out).toEqual([`gate collect: could not run (${reason})`, "gate judge: could not run"]);
    expect(a.code).toBe(2);
  });

  it("prints the line of collect and the last line when the base branch was merged into the PR", () => {
    const repo = make();
    tables(repo);
    const first = repo.commit({ "base.txt": "b\n" });
    repo.commit({ "c.txt": "c\n" });
    repo.git("checkout", "-q", "-b", "dev", first);
    const base = repo.commit({ "d.txt": "d\n" });
    repo.git("checkout", "-q", "main");
    repo.git("merge", "--no-ff", "-q", base, "-m", "merge the base");
    const a = judged(repo, base, repo.git("rev-parse", "HEAD"));
    expect(a.out).toEqual([`gate collect: could not run (${REASONS.chain})`, "gate judge: could not run"]);
    expect(a.code).toBe(2);
  });

  it("never changes the exit code because a line cannot be written, and still tries the lines after it", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo);
    let tried = 0;
    const a = judged(repo, base, head, {
      out: () => {
        tried += 1;
        throw new Error("closed");
      },
    });
    expect(tried).toBe(GREEN_LINES.length);
    expect(a.code).toBe(0);
  });

  it("prints nothing of a PR's content beyond what the gates print: a marker in the messages, the files and the record text is not in the output", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "intent" });
    expect(repo.git("log", "--format=%B", `${base}..${head}`)).toContain(MARKER);
    expect(judged(repo, base, head).out.join("\n")).not.toContain(MARKER);
    const other = make();
    tables(other);
    const b2 = other.commit({ "base.txt": "b\n" });
    const h2 = other.commit({ [RECORD]: `{ "${MARKER}"`, "tools/gate/src/a.ts": `${MARKER}\n` });
    expect(judged(other, b2, h2).out.join("\n")).not.toContain(MARKER);
  });
});

describe("gate judge through main (brief S0-2b4a, 4.6)", () => {
  it("is the usage line for two arguments, and without the interface of git", () => {
    const lines: string[] = [];
    const io: Io = { read: () => undefined, out: (l) => lines.push(l) };
    expect(run(["judge", "a.json", "b.json"], io, sysWith({}))).toBe(2);
    expect(main(["judge", "a.json"], io)).toBe(2);
    expect(lines).toEqual([...GATE_USAGE, ...GATE_USAGE]);
  });
});

describe("gate judge has a green pull request of the kinds that hold no module", () => {
  it.each([
    ["gate-hotfix", {}, "tools/gate/src/"],
    ["sample", { sample: true, adds: [`labs/a/${"n".repeat(25)}.json`], basis: { [`labs/a/${"n".repeat(25)}.json`]: "{}\n" } }, "labs/"],
  ] as const)("%s", (kind, variant, touched) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { ...variant, kind, brief: unitBrief(kind, [touched]) });
    expect(judged(repo, base, head).out.at(-1)).toBe("gate judge: green");
  });
});

describe("gate judge reads the brief and the plan of the unit", () => {
  const asked = unitPlan().replace("questions: []", "questions:\n  - at: goal[0]");
  it.each([
    ["another kind than the record", { brief: unitBrief("docs") }, `unit-ref ${BRIEF_FILE}: kind: `], ["the section 10 in a scope of the section 1", { brief: unitBrief("stopper", ["tools/gate/src/", "arch/v3/interfaces.md#1"]), plan: unitPlan().replace("design_changes: []", "design_changes:\n  - at: arch/v3/interfaces.md#10\n    decides: order") }, `unit-ref ${PLAN_FILE}: design_changes[0].at: outside the scope`],
    ["a key that the form does not have", { plan: `${unitPlan()}facts: []\n` }, `unit-form ${PLAN_FILE}: (top): 1 unknown key(s)`], ...[["plan: 1", "plan: 1\nplan: 1", "line 2: a key that is there twice"], ["questions: []", "questions: []\n  why: x", "line 10: not at the place of a key"], ["v3:test", "&a v3:test", "line 8: not a plain value"]].map(([from = "", to = "", why = ""]) => [why, { plan: unitPlan().replace(from, to) }, `unit-form ${PLAN_FILE}: ${why}`] as const), ...["a".repeat(61), "-c/a.ts", "to*ls/a.ts"].map((entry) => [`no path: ${entry}`, { plan: unitPlan(undefined, [entry]) }, `unit-form ${PLAN_FILE}: content_at[2]: not a path`] as const),
    ["a question that is left", { plan: asked }, `unit-open ${PLAN_FILE}: `],
  ] as const)("%s", (_name, variant, finding) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, variant);
    const a = judged(repo, base, head);
    expect(a.out.slice(0, EARLIER_GREEN.length + 1)).toEqual([...EARLIER_GREEN, "gate brief-scope: green"]);
    expect(a.out).toContainEqual(expect.stringContaining(finding));
    expect(a.out.slice(-3)).toEqual([expect.stringMatching(/^gate unit-form: \d finding/), "gate carry: green", "gate judge: red"]);
    expect(a.code).toBe(1);
  });
});
