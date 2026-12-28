import { describe, expect, it } from "vitest";
import { input } from "../../__tests__/support.ts";
import type { ScopeInput } from "../../input.ts";
import { changedSections, doneWhenOf, unitForm, unitFormRuleIds } from "../check.ts";
import { unitScope } from "../scope.ts";
import { BRIEF, PLAN } from "./support.ts";

const B = "plan/briefs/C-16c.yaml";
const P = "plan/plans/C-16c.yaml";
const SOURCE = "compiler/emit/src/view/a.ts";
const base = { pbis: "pbis:\n  - issue: 398\n    title: 骨格\n", book: "# Book\n\n## 7. View\n\n### 7.2 Columns\n", units: '{"id": "C-16d"}' };
type Papers = NonNullable<ScopeInput["papers"]>;
interface Case { readonly brief?: string; readonly plan?: string; readonly paths?: readonly string[]; readonly papers?: Partial<Papers>; readonly over?: Partial<ScopeInput> }

const given = ({ brief = BRIEF, plan = PLAN, paths = [SOURCE], papers = {}, over = {} }: Case): ScopeInput =>
  input({
    kind: "module", unit: "C-16c", paths: [...paths],
    papers: { changes: paths.map((path) => ({ path, status: "M" })), files: [{ path: B, text: brief }, { path: P, text: plan }], sections: [], missing: [], changedSections: [], misplaced: [], ...papers },
    ...over,
  });
const found = (c: Case): string[] => unitForm(given(c), base).map((f) => `${f.rule} ${f.path} ${f.message}`);
const changed = (path: string, status: "A" | "M" | "D" = "A"): Case => ({ papers: { changes: [{ path, status }] } });

describe("gate unit-form", () => {
  it("says nothing of a brief and a plan that name what is there", () => {
    for (const misplaced of [[], ["C-16d"]]) expect(found({ papers: { misplaced } })).toEqual([]);
    expect(found({ brief: BRIEF.replace("#7", "#7.2"), papers: { changes: [{ path: "arch/v3/interfaces.md", status: "M" }], changedSections: ["7.2"] } })).toEqual([]);
  });

  it.each<[string, Case, string]>([
    ["another id than the name of the file", { brief: BRIEF.replace("id: C-16c", "id: C-16b") }, `unit-ref ${B} id: `],
    ["a parent that the base does not list", { brief: BRIEF.replace("398", "399") }, `unit-ref ${B} parent: `],
    ["another kind than the record", { over: { kind: "stopper" } }, `unit-ref ${B} kind: `],
    ["a unit that the base does not have", { brief: BRIEF.replace("C-16d", "C-16e"), papers: { misplaced: ["C-16e"] } }, `unit-ref ${B} scope.not_ours[0]: `],
    ["a scope that names nothing", { papers: { missing: ["compiler/emit/src/view/"] } }, `unit-ref ${B} scope.touches[0]: `],
    ["a check whose target is not there", { papers: { missing: ["compiler/emit/src/view/__tests__/view.test.ts"] } }, `unit-ref ${P} done_when[1].target: names a place`],
    ["content at a place that is not there", { papers: { missing: ["compiler/emit/src/view/__tests__/"] } }, `unit-ref ${P} content_at[0]: names a place`],
    ["a target with a section", { plan: PLAN.replace("view.test.ts", "view.test.ts#3") }, `unit-ref ${P} done_when[1].target: not a place`],
    ["a section that the book does not have", { brief: BRIEF.replace("interfaces.md#7", "interfaces.md#7\n    - arch/v3/interfaces.md#8") }, `unit-ref ${B} scope.touches[2]: `],
    ["a plan of another brief", { plan: PLAN.replace("brief: C-16c", "brief: C-16b") }, `unit-ref ${P} brief: `],
    ["a design change outside the scope", { plan: PLAN.replace("#7.2", "#9") }, `unit-ref ${P} design_changes[0].at: outside`],
    ["a design change in a file that holds no design", { plan: PLAN.replace("arch/v3/interfaces.md#7.2", "compiler/emit/src/view/notes.md") }, `unit-ref ${P} design_changes[0].at: not a place`],
    ["a design change in a file of the rules that is no document", { brief: BRIEF.replace("#7\n", "#7\n    - docs/rules/\n"), plan: PLAN.replace("arch/v3/interfaces.md#7.2", "docs/rules/a.json") }, `unit-ref ${P} design_changes[0].at: not a place`],
    ["content in the whole book", { plan: PLAN.replace("compiler/emit/src/view/__tests__/\n", "arch/v3/interfaces.md\n") }, `unit-ref ${P} content_at[0]: not a place`],
    ["content at a pattern", { plan: PLAN.replace("compiler/emit/src/view/__tests__/\n", "compiler/emit/src/view/*.md\n") }, `unit-ref ${P} content_at[0]: not a place`],
    ["content in a new document", { ...changed("compiler/emit/src/view/notes.md"), plan: PLAN.replace("compiler/emit/src/view/__tests__/\n", "compiler/emit/src/view/notes.md\n") }, `unit-ref ${P} content_at[0]: not a place`],
    ["content in a new document named as a test", { ...changed("compiler/emit/src/view/a.test.md"), plan: PLAN.replace("compiler/emit/src/view/__tests__/\n", "compiler/emit/src/view/a.test.md\n") }, `unit-ref ${P} content_at[0]: not a place`],
    ["content outside the scope", { plan: PLAN.replace("  - compiler/emit/src/view/__tests__/\n", "  - compiler/emit/src/other/__tests__/\n") }, `unit-ref ${P} content_at[0]: outside`],
    ["a check without the path it takes", { plan: PLAN.replace("    target: compiler/emit/src/view/__tests__/view.test.ts\n", "") }, `unit-ref ${P} done_when[1].target: missing`],
    ["a path for a check that takes none", { plan: PLAN.replace("check: v3:test\n", "check: v3:test\n    target: compiler/emit/src/view/a.ts\n") }, `unit-ref ${P} done_when[0].target: the check takes none`],
    ["a question that is left while the code changes", { plan: PLAN.replace("questions: []", "questions:\n  - at: design_changes[0].decides") }, `unit-open ${P} `],
    ["a section of the book that no design change names", { papers: { changedSections: ["7.2", "7.2.1", "7.20"] } }, "unit-place arch/v3/interfaces.md the section 7.20 "],
    ["a scope at a place that cannot be there", { paths: [B, P], papers: { misplaced: ["compiler/emit/src/view/"] } }, `unit-ref ${B} scope.touches[0]: `],
    ["a question about a goal that is not there", { paths: [B, P], plan: PLAN.replace("questions: []", "questions:\n  - at: goal[2]") }, `unit-ref ${P} questions[0].at: `],
    ["content in a folder that is not of tests", { plan: PLAN.replace("/__tests__/\n", "/\n") }, `unit-ref ${P} content_at[0]: not a place`],
  ])("names %s", (_name, c, expected) => {
    expect(found(c)).toEqual([expect.stringContaining(expected)]);
    expect(unitFormRuleIds).toContain(expected.split(" ")[0]);
  });

  /** An earlier brief, a note beside the papers, a paper of another unit, a document in any ending, and a new file, each of which the plan does not name. */
  it.each([
    ["A", "docs/handoffs/C-16c.md"], ["M", "docs/Handoffs/C-16c.md"], ["A", "plan/briefs/C-16c.md"], ["A", "plan/notes/C-16c.yaml"], ["A", "compiler/emit/src/view/BRIEF.md"],
    ["A", "compiler/emit/src/view/__tests__/brief.txt"], ["A", "docs/known-gaps/brief.md"], ["M", "compiler/emit/src/view/SPEC.md"], ["A", "plan/briefs/C-16d.yaml"], ["D", "plan/plans/C-16d.yaml"],
    ["A", "docs/rules/NOTE"], ["A", "tools/gate/x.org"], ["A", "docs/intake/x.yaml"], ["M", "plan/pbis.yaml"], ["A", "plan/forecasts/10.md", "not one of"], ["A", "plan/exit-records/10.json", "not one of"], ["A", "compiler/emit/src/view/note.ts"], ["A", "compiler/emit/src/view/handoff-notes.yaml"],
    ["A", "compiler/emit/src/view/__tests__/note.ts"], ["D", "plan/pbis.yaml"],
  ] as const)("does not let the change %s %s in", (status, path, why?: string) => {
    expect(found(changed(path, status))).toEqual([expect.stringContaining(`unit-place ${path} ${why ?? ""}`)]);
  });

  it("lets a question stand while only the papers of the unit change, and an earlier brief go", () => {
    expect(found({ plan: PLAN.replace("questions: []", "questions:\n  - at: goal[0]"), paths: [B, P] })).toEqual([]);
    for (const path of ["docs/.vitepress/config.ts", "docs/package.json", ".githooks/pre-commit", "tools/gate/security-paths.tsv", "docs/handoffs/C-1.md"]) expect(found(changed(path, path.endsWith("C-1.md") ? "D" : "M"))).toEqual([]);
  });

  it("admits a new document that the plan names, and a section that the change brings", () => {
    const own = "compiler/emit/src/view/SPEC.md";
    expect(found({ ...changed(own), plan: PLAN.replace("content_at:\n", `content_at:\n  - ${own}\n`) })).toEqual([]);
    const later = PLAN.replace("#7.2", "#7.9");
    expect(found({ plan: later })).toHaveLength(1);
    expect(found({ plan: later, paths: [B, P] })).toEqual([]);
    expect(found({ plan: PLAN.replace("#7.2", "#9.1"), brief: BRIEF.replace("#7", "#9"), paths: [B, P] })).toHaveLength(2);
    expect(found({ plan: later, papers: { sections: ["7.9"] } })).toEqual([]);
  });

  it("admits a new file and a new test that the plan names, and the new files of a carry", () => {
    const own = "compiler/emit/src/view/b.ts";
    expect(found({ ...changed(own), plan: PLAN.replace("content_at:\n", `content_at:\n  - ${own}\n`) })).toEqual([]);
    expect(found(changed("compiler/emit/src/view/__tests__/b.test.ts"))).toEqual([]);
    for (const path of [own, "compiler/emit/src/view/SPEC.md"]) expect(found({ ...changed(path), brief: BRIEF.replace("module", "carry"), over: { kind: "carry" } })).toEqual([]);
    expect(found({ ...changed("compiler/emit/src/view/a.lock"), plan: PLAN.replace("content_at:\n", "content_at:\n  - compiler/emit/src/view/a.lock\n") })).toEqual([]);
  });

  it("tells which sections differ between two versions of the book", () => {
    const book = "# Book\n\n## 7. View\na\n### 7.2 Columns\nb\n";
    expect(changedSections(book, book)).toEqual([]);
    expect(changedSections(book, `${book}c\n## 8. New\n`)).toEqual(["7.2", "8"]);
    expect(changedSections(book, book.replace("# Book", "# Notes").replace("\na\n", "\n"))).toEqual(["0", "7"]);
    expect(changedSections(book, "## 7. View\na\n")).toEqual(["0", "7.2"]);
  });

  it("names the paths that are not there only once more than the papers changes", () => {
    expect(found({ paths: [B, P], papers: { missing: ["compiler/emit/src/view/"] } })).toEqual([]);
  });

  it("refuses a list of the parents with one issue twice", () => {
    const text = "pbis:\n  - issue: 398\n    title: 一つめ\n  - issue: 398\n    title: 二つめ\n";
    expect(found({ papers: { files: [{ path: "plan/pbis.yaml", text }] } })).toContainEqual(expect.stringContaining("the same issue twice"));
  });

  it("keeps the rows of the list of the parents, and takes three more at most", () => {
    const rows = (n: number): string => Array.from({ length: n }, (_v, i) => `  - issue: ${i + 1}\n    title: 題${"あ".repeat(i)}\n`).join("");
    const list = (text: string): string[] => found({ papers: { files: [{ path: "plan/pbis.yaml", text }] } });
    expect(list(`${base.pbis}${rows(3)}`)).toEqual([]);
    expect(list(`${base.pbis}${rows(4)}`)).toEqual([expect.stringContaining("more than 3")]);
    expect(list(`${base.pbis}${rows(1).replace("題", "題".repeat(41))}`)).toEqual([expect.stringContaining("41 characters, at most 40")]);
    expect(list(base.pbis.replace("骨格", "別の題"))).toEqual([expect.stringContaining("changed or gone")]);
  });

  it("takes the parents of the head only when the base has no list, and stops at a list of the base that is not of the form", () => {
    const text = base.pbis;
    const at = (pbis: string | undefined, files: Papers["files"]): string[] => unitForm(given({ papers: { files } }), { ...base, pbis }).map((f) => `${f.path} ${f.message}`);
    expect(at(undefined, [{ path: B, text: BRIEF }, { path: "plan/pbis.yaml", text }])).toEqual([]);
    expect(at(undefined, [{ path: B, text: BRIEF }])).toEqual([expect.stringContaining("parent: ")]);
    expect(() => at("pbis: x\n", [])).toThrow("of the base is not of its form");
  });

  it("judges the brief and the plan of another unit without its kind, and nothing without the papers", () => {
    expect(found({ over: { unit: undefined, kind: "stopper" }, papers: { changes: [] } })).toEqual([]);
    expect(unitForm(input({ kind: "module", unit: "C-16c" }), base)).toEqual([]);
  });

  it("judges the list of the parents of the head, and takes the parents of the base", () => {
    const files = [{ path: B, text: BRIEF.replace("398", "7") }, { path: "plan/pbis.yaml", text: "pbis:\n  - issue: 7\n    title: 新しい\n    why: x\n" }];
    expect(found({ papers: { files } })).toEqual([expect.stringContaining("unit-form plan/pbis.yaml "), expect.stringContaining(`unit-ref ${B} parent: `)]);
  });

  it("gives the checks of a plan that has no finding, and stops at one that has", () => {
    const papers = given({}).papers ?? { changes: [], files: [], sections: [], missing: [], changedSections: [], misplaced: [] };
    expect(doneWhenOf("C-16c", papers, base, "module").map((row) => row.check)).toEqual(["v3:test", "vitest"]);
    expect(() => doneWhenOf("C-16c", { ...papers, files: papers.files.slice(1) }, base, "module")).toThrow("no brief of this unit");
    expect(() => doneWhenOf("C-16c", { ...papers, files: papers.files.slice(0, 1) }, base, "module")).toThrow("is not there");
  });
});

describe("gate brief-scope", () => {
  const outside = (paths: readonly string[], bookSections: number[] = []): string[] => unitScope(given({ paths, over: { bookSections } })).map((f) => `${f.rule} ${f.path}`);
  it("admits what the scope names and the papers of the unit", () => {
    expect(outside([SOURCE, B, P, "records/C-16c.json", "arch/v3/interfaces.md"], [7])).toEqual([]);
  });
  it("admits every section when the scope names the whole book", () => {
    expect(unitScope(given({ brief: BRIEF.replace("interfaces.md#7", "interfaces.md"), paths: ["arch/v3/interfaces.md"], over: { bookSections: [8] } }))).toEqual([]);
  });
  it("names every other path and section", () => {
    expect(outside([SOURCE, "plan/briefs/C-16d.yaml", "docs/note.md", "arch/v3/interfaces.md"], [7, 8])).toEqual(["brief-outside plan/briefs/C-16d.yaml", "brief-outside docs/note.md", "brief-outside arch/v3/interfaces.md#8"]);
  });
  it("names a brief that cannot be read, once a path beyond the papers changes", () => {
    expect(unitScope(given({ brief: "x" })).map((f) => f.rule)).toEqual(["brief-unreadable"]);
    expect(unitScope(given({ brief: "x", paths: [B] }))).toEqual([]);
    expect(unitScope(given({ over: { unit: undefined } })).map((f) => f.path)).toEqual(["(pr)"]);
    expect(unitScope(input({ kind: "module", unit: "C-16c", paths: [SOURCE] }))).toEqual([]);
  });
});
