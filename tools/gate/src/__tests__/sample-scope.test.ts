import { describe, expect, it } from "vitest";
import type { ScopeInput } from "../input.ts";
import { brief, input, scope } from "./support.ts";

/** What git says of the paths of a PR: `A` unless a row names another status. */
type Row = string | readonly [string, "A" | "M" | "D" | "T"];
const changes = (rows: readonly Row[]) => ({ text: "", changes: rows.map((r) => (typeof r === "string" ? { path: r, status: "A" as const } : { path: r[0], status: r[1] })) });

const UNIT = "LAB-1";
const BRIEF = `docs/handoffs/${UNIT}.md`;
const RECORD = `records/${UNIT}.json`;

const judge = (place: string | undefined, rows: readonly Row[], over: Partial<ScopeInput> = {}): string[] =>
  brief(scope(input({ kind: "sample", ...(place === undefined ? {} : { place }), unit: UNIT, paths: rows.map((r) => (typeof r === "string" ? r : r[0])), briefScope: changes(rows), ...over })));

/** The shape of order 21 of skeleton 1: everything inside `labs/seed/`, beside the brief and the record of the unit. */
const seed = [
  "package.json", "tsconfig.json", "vitest.config.mts", "compile.ts", "profile.ts", "read-seed.ts", "database.ts", "print.ts", "variants.ts",
  "staffed/product.md", "staffed/docs/specs/domain/roles.md", "staffed/docs/specs/backend/data/tables/loans.md",
  "__tests__/install.test.ts", "__tests__/types.type-control.ts",
].map((f) => `labs/seed/${f}`);

/** Every file that the prototype of skeleton 1 (version 80ab378) holds under `labs/`: the whole shape of order 21, and of the later orders that stay in `labs/` until they move. */
const prototype = [
  "labs/seed/__tests__/actor.test.ts",
  "labs/seed/__tests__/actor.type-control.ts",
  "labs/seed/__tests__/ambiguity.test.ts",
  "labs/seed/__tests__/beyond-role-list.test.ts",
  "labs/seed/__tests__/beyond-role.test.ts",
  "labs/seed/__tests__/closed-spec.test.ts",
  "labs/seed/__tests__/closed-world.test.ts",
  "labs/seed/__tests__/closing.test.ts",
  "labs/seed/__tests__/every-function.test.ts",
  "labs/seed/__tests__/existing.test.ts",
  "labs/seed/__tests__/grants.test.ts",
  "labs/seed/__tests__/hidden.test.ts",
  "labs/seed/__tests__/injection.test.ts",
  "labs/seed/__tests__/install.test.ts",
  "labs/seed/__tests__/migrations.test.ts",
  "labs/seed/__tests__/open-loans.test.ts",
  "labs/seed/__tests__/print.test.ts",
  "labs/seed/__tests__/read.test.ts",
  "labs/seed/__tests__/refused.test.ts",
  "labs/seed/__tests__/return-item.test.ts",
  "labs/seed/__tests__/rights.test.ts",
  "labs/seed/__tests__/roles.test.ts",
  "labs/seed/__tests__/runtime-edges.test.ts",
  "labs/seed/__tests__/semantic.test.ts",
  "labs/seed/__tests__/sql-rules.test.ts",
  "labs/seed/__tests__/sql.type-control.ts",
  "labs/seed/__tests__/two-librarians.test.ts",
  "labs/seed/__tests__/types.type-control.ts",
  "labs/seed/adapters.ts",
  "labs/seed/barrier.ts",
  "labs/seed/cases.ts",
  "labs/seed/compile.ts",
  "labs/seed/database.ts",
  "labs/seed/desks.ts",
  "labs/seed/harness.ts",
  "labs/seed/judges.ts",
  "labs/seed/list.ts",
  "labs/seed/operation-text.ts",
  "labs/seed/package.json",
  "labs/seed/print.ts",
  "labs/seed/profile.ts",
  "labs/seed/read-seed.ts",
  "labs/seed/rights.ts",
  "labs/seed/shapes.ts",
  "labs/seed/sql-lint.ts",
  "labs/seed/staffed/docs/specs/backend/actions/loan/return_item.md",
  "labs/seed/staffed/docs/specs/backend/data/tables/domain_events.md",
  "labs/seed/staffed/docs/specs/backend/data/tables/loans.md",
  "labs/seed/staffed/docs/specs/backend/data/tables/staff.md",
  "labs/seed/staffed/docs/specs/backend/queries/loan/open_loans.md",
  "labs/seed/staffed/docs/specs/domain/loan/access.md",
  "labs/seed/staffed/docs/specs/domain/loan/entity.md",
  "labs/seed/staffed/docs/specs/domain/loan/states.md",
  "labs/seed/staffed/docs/specs/domain/roles.md",
  "labs/seed/staffed/docs/specs/domain/staff/access.md",
  "labs/seed/staffed/docs/specs/domain/staff/entity.md",
  "labs/seed/staffed/product.md",
  "labs/seed/tsconfig.json",
  "labs/seed/variants.ts",
  "labs/seed/vitest.config.mts",
  "labs/seed/world.ts",
];

describe("gate pr-scope: a sample PR changes the files of its own place and the brief of its own unit (ST-171)", () => {
  it("takes the files of the place labs, and of the place samples", () => {
    expect(judge("labs", ["labs/a.ts", "labs/seed/b/c.md"])).toEqual([]);
    expect(judge("samples", ["samples/a/x.md"])).toEqual([]);
  });

  it("takes the shape of order 21 of skeleton 1 with its brief and its record: nothing outside labs/seed", () => {
    expect(judge("labs", [...seed, BRIEF, RECORD])).toEqual([]);
  });

  it("takes every file of the prototype under labs/ with its brief and its record: the whole planned diff of order 21, not a sample of it", () => {
    expect(prototype.length).toBeGreaterThan(60);
    expect(judge("labs", [...prototype, BRIEF, RECORD])).toEqual([]);
  });

  it("takes the YAML brief and the plan of its own unit, added or edited, and no other", () => {
    expect(judge("labs", [`plan/briefs/${UNIT}.yaml`, [`plan/plans/${UNIT}.yaml`, "M"]])).toEqual([]);
    for (const status of ["A", "M"] as const) expect(judge("labs", [["plan/briefs/LAB-2.yaml", status]])).toEqual(["outside-scope plan/briefs/LAB-2.yaml"]);
  });

  it("takes the brief of its own unit when it is added, and no other brief", () => {
    expect(judge("labs", [BRIEF])).toEqual([]);
    expect(judge("labs", [[BRIEF, "M"]])).toEqual([`outside-scope ${BRIEF}`]);
    expect(judge("labs", [["docs/handoffs/LAB-2.md", "A"]])).toEqual(["outside-scope docs/handoffs/LAB-2.md"]);
    expect(judge("labs", [BRIEF], { unit: undefined })).toEqual([`outside-scope ${BRIEF}`]);
  });

  it("does not take a known gap, which a module PR may add", () => {
    expect(judge("labs", ["docs/known-gaps/x.md"])).toEqual(["stopper-path docs/known-gaps/x.md"]);
  });

  it.each([
    ["a source of a module", "compiler/base/src/a.ts", "outside-scope"],
    ["a test of a module", "compiler/base/src/__tests__/a.test.ts", "outside-scope"],
    ["a SPEC.md", "compiler/base/SPEC.md", "outside-scope"],
    ["a package of the runtime", "packages/runtime/src/index.ts", "outside-scope"],
    ["the conformance tree", "conformance/src/a.ts", "outside-scope"],
    ["the design book", "arch/v3/interfaces.md", "outside-scope"],
    ["a plan file", "plan/a.json", "outside-scope"],
    ["a rule document", "docs/rules/x.md", "outside-scope"],
    ["a root file of the allow list", "tsconfig.base.json", "stopper-path"],
    ["a root file that no list names", "README.md", "outside-scope"],
    ["a tool", "tools/gate/src/a.ts", "stopper-path"],
    ["a workflow", ".github/workflows/ci.yml", "stopper-path"],
    ["architecture.json", "architecture.json", "stopper-path"],
  ])("names %s", (_name, path, rule) => {
    expect(judge("labs", ["labs/a.ts", path])).toEqual([`${rule} ${path}`]);
  });

  it("names the other tree of samples", () => {
    expect(judge("labs", ["samples/a.ts"])).toEqual(["outside-scope samples/a.ts"]);
    expect(judge("samples", ["labs/a.ts"])).toEqual(["outside-scope labs/a.ts"]);
  });

  it.each(["labsx/a.ts", "labs", "xlabs/a.ts", "a/labs/b.ts", "LABS/a.ts", "labs.md"])("names %s: only a path under labs/ is inside the place", (path) => {
    expect(judge("labs", [path])).toEqual([`outside-scope ${path}`]);
  });

  it("leaves a record file to gate review-record: it earns nothing, whatever the place", () => {
    expect(judge("labs", [RECORD, "records/OTHER.json"])).toEqual([]);
  });

  it.each(["docs", "root demo", "labs/seed", "Labs", "constructor", "__proto__", ""])("stops on the place %s, which is no place of a sample PR", (place) => {
    expect(() => judge(place, ["labs/a.ts"])).toThrow(/is not a place of a sample PR/);
  });

  it("stops on a sample PR that names no place", () => {
    expect(() => judge(undefined, ["labs/a.ts"])).toThrow(/place \(missing\) is not a place of a sample PR/);
  });

  it("asks nothing of the reviewers, whatever the lines, and keeps the size rule", () => {
    expect(judge("labs", ["labs/a.ts"], { reviewerLines: 0 })).toEqual([]);
    expect(judge("labs", ["labs/a.ts"], { changedLines: 2000 })).toEqual(["size (pr)"]);
    expect(judge("labs", ["labs/a.ts"], { changedLines: 2000, sizeClass: "data" })).toEqual([]);
  });

  it("does not let a path of a module through when the PR has no file changes", () => {
    expect(brief(scope(input({ kind: "sample", place: "labs", unit: UNIT, paths: ["compiler/base/src/a.ts"] })))).toEqual(["outside-scope compiler/base/src/a.ts"]);
  });

  it("does not change the answer for the kinds that stay without a rule", () => {
    expect(brief(scope(input({ kind: "docs", paths: ["labs/a.ts"] })))).toEqual(["kind-not-built (pr)"]);
    expect(brief(scope(input({ kind: "legacy-removal", paths: ["labs/a.ts"] })))).toEqual(["kind-not-built (pr)"]);
  });
});
