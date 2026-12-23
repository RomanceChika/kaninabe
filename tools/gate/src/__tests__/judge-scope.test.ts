import { symlinkSync, unlinkSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LINE_BOTH, MARKER, RECORD, recordFile, recordPr, recording, repos, scopeOf } from "../collect/__tests__/repo.ts";
import { BRIEF, briefText, judged, pr, tables, withScope } from "./judge-repo.ts";

const make = repos();
const EARLIER_GREEN = [LINE_BOTH, "gate review-record: green", "gate basis: green", "gate freeze: green", "gate pr-scope: green"];
const GREEN_LINES = [...EARLIER_GREEN, "gate brief-scope: green", "gate brief-form: green", "gate carry: green", "gate judge: green"];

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
      "gate brief-scope: 1 finding(s)", "gate brief-form: green",
      "gate carry: green",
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
    expect(out).toEqual([...EARLIER_GREEN, expect.stringContaining(prefix), "gate brief-scope: 1 finding(s)", "gate brief-form: green", "gate carry: green", "gate judge: red"]);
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
    expect(a.out).toContain("gate brief-form: green");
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
    expect(a.out).toEqual([...EARLIER_GREEN, expect.stringMatching(rule), "gate brief-scope: 1 finding(s)", "gate brief-form: green", "gate carry: green", "gate judge: red"]);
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
    expect(scopeOf(a).briefScope).toMatchObject({ text: "" });
    expect(a.out).toContain(`brief-form-file ${BRIEF}: line 1`);
    expect(a.out).toContain("gate brief-form: 1 finding(s)");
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
    expect(scopeOf(a).briefScope).toMatchObject({ text: "" });
    expect(a.out).toContain(`brief-form-file ${BRIEF}: line 1`);
    expect(a.out).toContain("gate brief-form: 1 finding(s)");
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
    expect(a.out).toContain("gate brief-form: green");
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

describe("gate judge selects the unit brief from the merge-base diff (ST-55)", () => {
  const old = [
    "## 4. Scope", "- may change: `docs/handoffs/`", "- must not change: none", "- named:",
    "| path | change | why named |", "|---|---|---|", `| ${RECORD} | add | ${MARKER} |`, "",
  ].join("\n");

  const checkOldBrief = (out: readonly string[]) => {
    const findings = out.filter((line) => line.startsWith("brief-form-"));
    expect(findings).toHaveLength(2);
    for (const rule of ["head", "headings"]) {
      const prefix = `brief-form-${rule} ${BRIEF}: `;
      const finding = findings.find((line) => line.startsWith(prefix));
      expect(finding?.slice(prefix.length)).toMatch(/^line \d+$/);
    }
    expect(out.join("\n")).not.toContain(MARKER);
  };

  it.each([
    ["stopper", {}, false],
    ["module", { place: "base" }, true],
    ["contract", { place: "base/findings" }, true],
  ] as const)("carried unchanged, kind %s", (kind, place, checked) => {
    const repo = make();
    tables(repo);
    const [fork, head] = recordPr(repo, {}, { [BRIEF]: old }, { unit: "ST-99", kind, ...place });
    repo.git("checkout", "-q", "-b", "dev", fork);
    const base = repo.commit({ [BRIEF]: briefText() });
    const a = judged(repo, base, head);
    expect(scopeOf(a).briefScope).toEqual({ text: old, changes: [{ path: RECORD, status: "A" }] });
    expect(a.out).toContain("gate brief-scope: green");
    expect(a.out).toContain(checked ? "gate brief-form: 2 finding(s)" : "gate brief-form: green");
    if (checked) {
      checkOldBrief(a.out);
    }
  });

  it.each(["A", "M", "T"])("judges a stopper brief with status %s", (status) => {
    const repo = make();
    tables(repo);
    const base = repo.commit({ "base.txt": "b", ...(status === "A" ? {} : { [BRIEF]: old }) });
    const text = old + "\n";
    if (status === "T") {
      const file = path.join(repo.dir, BRIEF);
      unlinkSync(file);
      symlinkSync("elsewhere", file);
    }
    const head = repo.commit({ [RECORD]: recordFile({ unit: "ST-99" }), ...(status === "T" ? {} : { [BRIEF]: text }) });
    const a = judged(repo, base, head);
    expect(scopeOf(a).briefScope).toMatchObject({
      text: status === "T" ? "" : text, changes: expect.arrayContaining([{ path: BRIEF, status }]),
    });
    expect(a.code).toBe(1);
    if (status === "T") {
      expect(a.out).toContain(`brief-form-file ${BRIEF}: line 1`);
      expect(a.out).toContain("gate brief-form: 1 finding(s)");
    } else {
      checkOldBrief(a.out);
      expect(a.out).toContain("gate brief-form: 2 finding(s)");
    }
    expect(a.out.join("\n")).not.toContain(MARKER);
  });
});
