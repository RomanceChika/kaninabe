import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { BRIEF_FILE, PLAN_FILE, unitBrief, unitPlan } from "../../__tests__/judge-repo.ts";
import { gitReader } from "../../git-read/reader.ts";
import { recordSchema } from "../../record.ts";
import { digestsOf, papersOf, pointedAt } from "../papers.ts";
import { GIT_OUTPUT_LIMIT, pathOf, realSys } from "../sys.ts";
import { repos } from "./repo.ts";
import type { Files } from "./repo.ts";

const make = repos();
const BOOK = "arch/v3/interfaces.md";
const sha = (text: string): string => createHash("sha256").update(text).digest("hex");
/** Two commits, and what is read of the second. */
const at = (files: Files, before: Files = {}) => {
  const repo = make();
  const mergeBase = repo.commit({ "README.md": "r\n", "tools/gate/src/old.ts": "", ...before });
  return { git: gitReader(realSys(repo.dir, GIT_OUTPUT_LIMIT, pathOf(process.env))), shas: { mergeBase, head: repo.commit(files) } };
};

it("gives the digests of the brief and the plan as they are at the head, and none for what is not there or is empty", () => {
  const { git, shas } = at({ [BRIEF_FILE]: unitBrief(), [PLAN_FILE]: "" });
  expect(digestsOf(git, shas.head, "ST-99")).toEqual({ brief: { sha256: sha(unitBrief()), parent: "1" }, plan: null, briefText: unitBrief() });
  expect(digestsOf(git, shas.head, "ST-98")).toEqual({ brief: null, plan: null, briefText: undefined });
  expect(digestsOf(git, shas.head, undefined)).toEqual({ brief: null, plan: null, briefText: undefined });
});

it("gives an empty text for a paper that is too large", () => {
  const { git, shas } = at({ [BRIEF_FILE]: "a".repeat(64 * 1024 + 1) });
  expect(digestsOf(git, shas.head, "ST-99")).toEqual({ brief: null, plan: null, briefText: "" });
});

it("gives the text of each paper that changes and of those of the unit, the sections of a changed book, and the entries that name nothing", () => {
  const other = "plan/plans/ST-98.yaml";
  const { git, shas } = at({ [BRIEF_FILE]: unitBrief("stopper", ["tools/gate/src/", "tools/none/", "docs/new/"]), [PLAN_FILE]: unitPlan().replace("check: v3:test", "check: v3:test\n  - check: vitest\n    target: tools/gate/src/b.test.ts"), [other]: "x\n", "docs/new/a.md": "", [BOOK]: "## 1. Old\n## 7. View\n", "plan/pbis.yaml": "pbis: []\n" }, { [BOOK]: "## 1. Old\n" });
  const changes = [{ path: BRIEF_FILE, status: "A" as const }, { path: other, status: "A" as const }, { path: BOOK, status: "M" as const }, { path: "plan/pbis.yaml", status: "A" as const }, { path: "plan/briefs/ST-97.yaml", status: "D" as const }];
  const papers = papersOf(git, shas, "ST-99", changes);
  expect(papers.files.map((file) => file.path)).toEqual([BRIEF_FILE, PLAN_FILE, "plan/pbis.yaml"]);
  expect(papers).toMatchObject({ changes, sections: ["1", "7"], missing: ["tools/none/", "tools/gate/src/__tests__/a.test.ts", "tools/gate/src/a.ts", "tools/gate/src/b.test.ts"], changedSections: ["7"], misplaced: ["docs/new/", "tools/gate/src/__tests__/a.test.ts"] });
});

it("reads no more than what changes when there is no unit, or no paper of it", () => {
  const { git, shas } = at({ "a.ts": "" });
  expect(papersOf(git, shas, undefined, [{ path: "a.ts", status: "A" }])).toEqual({ changes: [{ path: "a.ts", status: "A" }], files: [], sections: [], missing: [], changedSections: [], misplaced: [] });
  const gone = [{ path: BOOK, status: "D" as const }];
  expect(papersOf(git, shas, "ST-99", gone)).toEqual({ changes: gone, files: [], sections: [], missing: [], changedSections: [], misplaced: [] });
});

it("gives, for each version of the brief and the plan that a commit has, the places of the record that hold something in it", () => {
  const { git, shas } = at({ [BRIEF_FILE]: unitBrief(), [PLAN_FILE]: unitPlan() }, { [BRIEF_FILE]: unitBrief("docs", ["README.md"]) });
  const commits = [shas.mergeBase, shas.head];
  const read = (rounds: object[], header: object = { unit: "ST-99" }) => recordSchema.parse({ record: 1, id: "ST-99", kind: "stopper", ...header, rounds });
  const round = { scope: "brief", role: "reviewer-a", verdict: "findings", causes: { "brief-gap": 2 }, brief: "1".repeat(64), at: ["goal[0]", "scope.touches[1]", "scope.not_ours", "stops"] };
  const plan = { ...round, scope: "plan", plan: "2".repeat(64), at: ["done_when[0].check", "done_when[1].check"] };
  expect(pointedAt(git, commits, read([round, round, plan]))).toEqual([
    { sha256: sha(unitBrief("docs", ["README.md"])), at: ["goal[0]"] },
    { sha256: sha(unitBrief()), at: ["goal[0]", "scope.touches[1]"] },
    { sha256: sha(unitPlan()), at: ["done_when[0].check"] },
  ]);
  expect([pointedAt(git, commits, undefined), pointedAt(git, commits, read([])), pointedAt(git, commits, read([round], {}))]).toEqual([[], [], []]);
});
