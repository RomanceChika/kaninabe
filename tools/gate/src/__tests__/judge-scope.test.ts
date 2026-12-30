import { describe, expect, it, vi } from "vitest";
import { LINE_BOTH, MARKER, RECORD, recordPr, repos, scopeOf } from "../collect/__tests__/repo.ts";
import { BRIEF_FILE, PLAN_FILE, judged, pr, tables, unitBrief, unitPlan } from "./judge-repo.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

const make = repos();
const ready = () => {
  const repo = make();
  tables(repo);
  return repo;
};
const EARLIER_GREEN = [LINE_BOTH, "gate review-record: green", "gate basis: green", "gate freeze: green", "gate pr-scope: green"];
const GREEN_LINES = [...EARLIER_GREEN, "gate brief-scope: green", "gate unit-form: green", "gate carry: green", "gate judge: green"];

describe("gate judge holds the paths of a pull request against the brief of the head", () => {
  it("is red for a single path outside the scope while all earlier gates stay green, and names no text of the brief", () => {
    const repo = ready();
    const a = judged(repo, ...pr(repo, { brief: unitBrief("stopper", ["README.md", "tools/gate/src/", "tools/metrics/src/__tests__/out", "tools/metrics/src/__test/"]), basis: { "tools/metrics/src/__tests__/outside.test.ts": "// test\n" } }));
    expect(a.out).toEqual([
      ...EARLIER_GREEN, "brief-outside tools/metrics/src/__tests__/outside.test.ts: outside the scope of the brief",
      "gate brief-scope: 1 finding(s)", expect.stringContaining("unit-place tools/metrics/src/__tests__/outside.test.ts: "), ...[2, 3].map((n) => expect.stringContaining(`scope.touches[${n}]: names a place`)), "gate unit-form: 3 finding(s)", "gate carry: green", "gate judge: red",
    ]);
    expect(a.code).toBe(1);
  });

  it("is red when brief-scope alone is red", () => {
    const repo = make();
    const file = "tools/other/src/__tests__/b.test.ts";
    repo.commit({ [file]: "// a\n" });
    tables(repo);
    const a = judged(repo, ...pr(repo, { basis: { [file]: "// b\n" }, brief: unitBrief("stopper", ["tools/gate/src/"]) }));
    expect(a.out.filter((line) => /^gate .*(?:finding|: red$)/.test(line))).toEqual(["gate brief-scope: 1 finding(s)", "gate judge: red"]);
    expect(a.code).toBe(1);
  });

  it("reads the head, not the checkout of the base with another brief and an extra path", () => {
    const repo = ready();
    const [fork, head] = pr(repo);
    repo.git("checkout", "-q", "-b", "dev", fork);
    const base = repo.commit({ [BRIEF_FILE]: "prose\n", "base-only.txt": "x\n" });
    const a = judged(repo, base, head);
    expect(a.out).toEqual(GREEN_LINES);
  });

  it.each([
    ["no unit", {}, /^unit-missing /],
    ["no brief", { unit: "ST-99" }, /^brief-round /],
    ["no plan", { unit: "ST-99" }, /^plan-round /],
  ] as const)("is red with %s", (_name, header, rule) => {
    const repo = ready();
    const a = judged(repo, ...recordPr(repo, { "tools/gate/src/a.ts": "x\n" }, {}, header));
    expect(a.out).toContainEqual(expect.stringMatching(rule));
    expect(a.out).toContain("gate brief-scope: 1 finding(s)");
    expect(a.code).toBe(1);
  });

  it.each([
    ["not UTF-8", Buffer.concat([Buffer.from(unitBrief()), Buffer.from([0xff])])],
    ["above 64 KiB", unitBrief().padEnd(64 * 1024 + 1, "x")],
  ])("cannot read a brief that is %s", (_name, bytes) => {
    const repo = ready();
    const a = judged(repo, ...recordPr(repo, { [BRIEF_FILE]: bytes, "tools/gate/src/a.ts": "x\n" }, {}, { unit: "ST-99" }));
    expect(a.out).toContainEqual(expect.stringMatching(/^brief-unreadable plan\/briefs\/ST-99\.yaml: /));
    expect(a.out).toContainEqual(expect.stringMatching(/^unit-form plan\/briefs\/ST-99\.yaml: /));
    expect(a.code).toBe(1);
  });

  it("asks of a pull request of the papers alone what it asks of any other: each accepted", () => {
    const repo = ready();
    const a = judged(repo, ...recordPr(repo, { [BRIEF_FILE]: unitBrief("stopper", ["records/"]), [PLAN_FILE]: unitPlan().replaceAll(/tools\/gate\/src\/.*/g, "records/ST-99.json").replace("  - records/ST-99.json\n", "") }, {}, { unit: "ST-99" }));
    expect(a.out.filter((l) => /^(?:unit|brief|plan)-/.test(l)).map((l) => l.split(" ")[0])).toEqual(["brief-round", "plan-round"]);
    expect(a.out).toContain("gate unit-form: green");
  });

  it("refuses a brief of the earlier form that is added or changed, and lets one go", () => {
    const repo = ready();
    const [base] = recordPr(repo, {}, { "docs/handoffs/ST-1.md": "a\n", "docs/handoffs/ST-2.md": "a\n", "docs/Handoffs/ST-4.md": "a\n", "docs/a.yaml": "a\n", "tools/a.txt": "a\n" }, { unit: "ST-99" });
    const head = repo.commit({ "docs/handoffs/ST-1.md": `${MARKER}\n`, "docs/handoffs/ST-2.md": null, "docs/handoffs/ST-3.md": "a\n", "docs/Handoffs/ST-4.md": "b\n", "docs/a.yaml": "b\n", "tools/a.txt": "b\n" });
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => l.startsWith("unit-place"))).toEqual([...["Handoffs/ST-4", "handoffs/ST-1", "handoffs/ST-3"].map((id) => `docs/${id}.md: the briefs of the earlier forms are closed`), "docs/a.yaml: ", "tools/a.txt: "].map((text) => expect.stringContaining(`unit-place ${text}`)));
    expect(a.out.join("\n")).not.toContain(MARKER);
  });

  it("collects the text of the papers and the status of every path", () => {
    const repo = ready();
    const a = judged(repo, ...recordPr(repo, { [BRIEF_FILE]: unitBrief("stopper", ["old/"]), "old/a.ts": null }, { "old/a.ts": "x\n" }, { unit: "ST-99" }));
    expect(scopeOf(a).papers).toEqual({
      changes: [{ path: "old/a.ts", status: "D" }, { path: BRIEF_FILE, status: "A" }, { path: RECORD, status: "A" }],
      files: [{ path: BRIEF_FILE, text: unitBrief("stopper", ["old/"]) }],
      sections: [], missing: [], misplaced: [], changedSections: [],
    });
  });
});
