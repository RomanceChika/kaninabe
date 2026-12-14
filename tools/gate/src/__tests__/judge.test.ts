import { readFileSync, symlinkSync, unlinkSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GATE_USAGE } from "./usage.ts";
import { REASONS } from "../collect/reasons.ts";
import type { Sys } from "../collect/sys.ts";
import { LINE_BOTH, LINE_NO_RECORD, MARKER, RECORD, attempt, recordPr, recording, repos, scopeOf, run } from "../collect/__tests__/repo.ts";
import { verdictOf } from "../judge.ts";
import type { Collected, Outcomes, Step } from "../judge.ts";
import type { Io } from "../main.ts";
import { main } from "../main.ts";
import { BRIEF, briefText, judged, pr, tables, withScope } from "./judge-repo.ts";

const make = repos();

// ---- the exported function: one case per row of the table, and the precedence of the rows (brief S0-2b4a, 4.6) ----
const steps = (over: Partial<Outcomes["steps"]> = {}): Outcomes["steps"] => ({ "review-record": "green", basis: "green", freeze: "green", "pr-scope": "green", "brief-scope": "green", ...over });
const outcome = (collected: Collected, over: Partial<Outcomes["steps"]> = {}): Outcomes => ({ collect: collected, steps: steps(over) });
const NOT_RUN: Outcomes["steps"] = { "review-record": "not-run", basis: "not-run", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run" };
const COULD_NOT = { line: "gate judge: could not run", code: 2 };
const NO_SCOPE = { line: "gate judge: could not run (no scope although review-record is green)", code: 2 };
const RED = { line: "gate judge: red", code: 1 };
const GREEN = { line: "gate judge: green", code: 0 };

describe("the verdict of a run (brief S0-2b4a, 4.6)", () => {
  it("row 1: a failed collect is could not run, whatever the steps say", () => {
    expect(verdictOf({ collect: "failed", steps: NOT_RUN })).toEqual(COULD_NOT);
    expect(verdictOf({ collect: "failed", steps: steps({ basis: "red" }) })).toEqual(COULD_NOT);
  });

  it.each(["review-record", "basis", "freeze", "pr-scope", "brief-scope"] as const)("row 2: a gate that could not run (%s) is could not run, beside the other gates", (gate) => {
    const others: Step = gate === "basis" ? "red" : "green";
    expect(verdictOf(outcome("facts-and-scope", { [gate]: "could-not-run", ...(gate === "basis" ? {} : { basis: others }) }))).toEqual(COULD_NOT);
  });

  it("row 2 beats red and the third row", () => {
    expect(verdictOf(outcome("facts-and-scope", { basis: "red", freeze: "could-not-run" }))).toEqual(COULD_NOT);
    expect(verdictOf(outcome("facts", { basis: "could-not-run", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run" }))).toEqual(COULD_NOT);
  });

  it("row 3: no scope although review-record earned nothing is a fixed line and exit 2", () => {
    expect(verdictOf(outcome("facts", { freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run" }))).toEqual(NO_SCOPE);
  });

  it("row 3 beats the findings of basis", () => {
    expect(verdictOf(outcome("facts", { basis: "red", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run" }))).toEqual(NO_SCOPE);
  });

  it("row 4: a finding of any gate is red, also when no scope was written and review-record is red", () => {
    for (const gate of ["review-record", "basis", "freeze", "pr-scope", "brief-scope"] as const) expect(verdictOf(outcome("facts-and-scope", { [gate]: "red" }))).toEqual(RED);
    expect(verdictOf(outcome("facts", { "review-record": "red", freeze: "not-run", "pr-scope": "not-run", "brief-scope": "not-run" }))).toEqual(RED);
  });

  it("row 5: every gate ran and earned nothing is green", () => {
    expect(verdictOf(outcome("facts-and-scope"))).toEqual(GREEN);
  });
});

const EARLIER_GREEN = [LINE_BOTH, "gate review-record: green", "gate basis: green", "gate freeze: green", "gate pr-scope: green"];
const GREEN_LINES = [...EARLIER_GREEN, "gate brief-scope: green", "gate judge: green"];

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
    expect(a.out).toEqual([LINE_BOTH, expect.stringMatching(/^commit-identity [0-9a-f]{8}: the committer is not the identity of the bindings$/), "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: green", "gate pr-scope: green", "gate brief-scope: green", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("is red when the record gate finds something and the scope gates are green (the intent round is missing)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "intent" });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([LINE_BOTH, expect.stringMatching(/^intent-round reviewer-b: /), "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: green", "gate pr-scope: green", "gate brief-scope: green", "gate judge: red"]);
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
      "gate brief-scope: green",
      "gate judge: red",
    ]);
    expect(a.code).toBe(1);
  });

  it("is red in both families when a full round is missing: the record gate and pr-scope (the reviewer lines)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { without: "full-a" });
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => l.startsWith("gate "))).toEqual([LINE_BOTH, "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: green", "gate pr-scope: 1 finding(s)", "gate brief-scope: green", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("is red when the scope gates find something and the record gate is green (a frozen path in the PR)", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { basis: { "README.md": "changed\n" } });
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => l.startsWith("gate "))).toEqual([LINE_BOTH, "gate review-record: green", "gate basis: green", "gate freeze: 1 finding(s)", "gate pr-scope: 1 finding(s)", "gate brief-scope: green", "gate judge: red"]);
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
      "gate brief-scope: not run (no scope)",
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
    expect(a.out.filter((l) => l.startsWith("gate "))).toEqual([LINE_NO_RECORD, "gate review-record: 1 finding(s)", "gate basis: green", "gate freeze: not run (no scope)", "gate pr-scope: not run (no scope)", "gate brief-scope: not run (no scope)", "gate judge: red"]);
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
      "gate brief-scope: green",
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
    expect(run(["judge", "a.json", "b.json"], io, {} as Sys)).toBe(2);
    expect(main(["judge", "a.json"], io)).toBe(2);
    expect(lines).toEqual([...GATE_USAGE, ...GATE_USAGE]);
  });
});

describe("gate judge reads item 4 of the head (ST-54, item 9)", () => {
  it("exits 1 for a single path outside item 4 while all earlier gates stay green", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { basis: { "tools/gate/src/__tests__/outside.test.ts": "// test\n" } });
    const a = judged(repo, base, head);
    expect(a.code).toBe(1);
    expect(a.out).toEqual([
      ...EARLIER_GREEN,
      expect.stringMatching(/^brief-outside tools\/gate\/src\/__tests__\/outside\.test\.ts: /),
      "gate brief-scope: 1 finding(s)",
      "gate judge: red",
    ]);
    expect(a.out.join("\n")).not.toContain(MARKER);
  });

  it("prints the changed path but neither matching glob", () => {
    const file = `tools/gate/src/__tests__/outside-${MARKER}.test.ts`;
    const runWith = (may: string, must: string) => {
      const repo = make();
      tables(repo);
      const brief = briefText()
        .replace("tools/gate/src/**", may + "`, `tools/gate/src/**/a*.ts")
        .replace("tools/gate/src/__tests__/outside.test.ts", must);
      const [base, head] = pr(repo, { brief, basis: { [file]: "// test\n" } });
      return judged(repo, base, head).out;
    };
    const out = runWith(`tools/gate/src/**/*-${MARKER}.*`, `**/outside-${MARKER}.test.*`);
    const prefix = `brief-outside ${file}: `;
    expect(out).toEqual([...EARLIER_GREEN, expect.stringContaining(prefix), "gate brief-scope: 1 finding(s)", "gate judge: red"]);
    expect(out.join("\n").split(file).join("")).not.toContain(MARKER);
    expect(out).toEqual(runWith("tools/gate/src/__tests__/*", "**/outside-*.test.ts"));
  });

  it("uses the merge base even when the checkout at the base tip has another brief and an extra path", () => {
    const repo = make();
    tables(repo);
    const [fork, head] = pr(repo);
    repo.git("checkout", "-q", "-b", "dev", fork);
    const base = repo.commit({ [BRIEF]: "prose\n", "base-only.txt": "x\n" });
    const a = judged(repo, base, head);
    expect(a.code).toBe(0);
    expect(a.out).toEqual(GREEN_LINES);
  });

  it.each([
    ["no unit", {}, { [BRIEF]: MARKER }, /^unit-missing /],
    ["no brief", { unit: "ST-99" }, {}, /^brief-round /],
  ] as const)("leaves %s to review-record", (_name, header, files, rule) => {
    const repo = make();
    tables(repo);
    const [base, head] = recordPr(repo, files, {}, header);
    const a = judged(repo, base, head);
    expect(a.out).toContainEqual(expect.stringMatching(rule));
    expect(a.out).toContain("gate brief-scope: green");
    expect(a.code).toBe(1);
  });

  it.each([
    ["unterminated glob", briefText().replace("tools/gate/src/**`", `tools/gate/src/${MARKER}/**`), /^brief-unreadable docs\/handoffs\/ST-99\.md: /],
    ["unreadable", briefText().replace("| add |", `| ${MARKER} |`), /^brief-unreadable docs\/handoffs\/ST-99\.md: /],
    ["wrong change", briefText().replace("| add |", "| edit |"), /^brief-change docs\/handoffs\/ST-99\.md: /],
  ] as const)("reports only the path from the brief for %s", (_name, text, rule) => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { brief: text });
    const a = judged(repo, base, head);
    expect(a.out).toEqual([...EARLIER_GREEN, expect.stringMatching(rule), "gate brief-scope: 1 finding(s)", "gate judge: red"]);
    expect(a.out.join("\n")).not.toContain(MARKER);
    expect(a.code).toBe(1);
  });

  it("reports an existing brief with invalid UTF-8 even if item 4 alone would pass", () => {
    const repo = make();
    tables(repo);
    const bytes = Buffer.concat([Buffer.from(briefText()), Buffer.from([0xff])]);
    const [base, head] = recordPr(repo, { [BRIEF]: bytes }, {}, { unit: "ST-99" });
    const a = judged(repo, base, head);
    expect(a.out).toContainEqual(expect.stringMatching(/^brief-unreadable docs\/handoffs\/ST-99\.md: /));
    expect(a.out).toContain("gate brief-scope: 1 finding(s)");
    expect(a.out.join("\n")).not.toContain(MARKER);
    expect(a.code).toBe(1);
  });

  it("accepts the head brief at the 1 MiB limit", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { brief: briefText().padEnd(1024 * 1024, "x") });
    const a = judged(repo, base, head);
    expect(a.code).toBe(0);
    expect(a.out).toEqual(GREEN_LINES);
  });

  it("rejects a brief above 1 MiB without asking git for its contents", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { brief: briefText().padEnd(1024 * 1024 + 1, "x") });
    const blob = repo.git("rev-parse", `${head}:${BRIEF}`);
    const calls: string[][] = [];
    const a = judged(repo, base, head, { sys: recording(calls) });
    expect(calls.filter((args) => args.includes(blob) && args.includes("blob"))).toEqual([]);
    expect(a.out).toContainEqual(expect.stringMatching(/^brief-unreadable docs\/handoffs\/ST-99\.md: /));
    expect(a.out).toContain("gate brief-scope: 1 finding(s)");
    expect(a.code).toBe(1);
  });

  it("collects both sides of a rename and a type change from git", () => {
    const repo = make();
    tables(repo);
    const text = withScope([
      "## 4. Scope",
      "",
      "- may change: none",
      "- must not change: none",
      "- named:",
      "",
      "| path | change | why named |",
      "|---|---|---|",
      `| ${BRIEF} | add | the brief |`,
      `| ${RECORD} | add | the record |`,
      "| old.ts | delete | moved |",
      "| new.ts | add | moved |",
      "| link.ts | edit | type change |",
      "",
    ].join("\n"));
    const [base] = recordPr(repo, { [BRIEF]: text, "old.ts": null, "new.ts": "same\n" }, { "old.ts": "same\n", "link.ts": "a\n" }, { unit: "ST-99" });
    const link = path.join(repo.dir, "link.ts");
    unlinkSync(link);
    symlinkSync("new.ts", link);
    const head = repo.commit();
    const a = judged(repo, base, head);
    expect(a.out).toContain("gate brief-scope: green");
    expect(scopeOf(a).briefScope).toEqual({
      text,
      changes: [
        { path: BRIEF, status: "A" },
        { path: "link.ts", status: "T" },
        { path: "new.ts", status: "A" },
        { path: "old.ts", status: "D" },
        { path: RECORD, status: "A" },
      ],
    });
  });
});
