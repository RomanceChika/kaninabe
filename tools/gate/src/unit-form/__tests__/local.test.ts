import { createHash } from "node:crypto";
import { expect, it } from "vitest";
import { baseFiles, fake } from "../../__tests__/support.ts";
import { GIT_OUTPUT_LIMIT, pathOf, realSys } from "../../collect/sys.ts";
import { repos } from "../../collect/__tests__/repo.ts";
import { main } from "../../main.ts";
import { BRIEF, PLAN } from "./support.ts";

const make = repos();
/** A tree that has the folders of the brief, and is what the command asks git about. */
const tree = () => {
  const repo = make();
  repo.commit({ "arch/v3/interfaces.md": "", "compiler/emit/src/view/__tests__/view.test.ts": "" });
  repo.git("update-ref", "refs/remotes/origin/dev", "HEAD");
  repo.commit({ "compiler/emit/src/view/notes.md": "", "compiler/emit/src/view/a-name-of-more-than-30-letters.ts": "" });
  return realSys(repo.dir, GIT_OUTPUT_LIMIT, pathOf(process.env));
};
const own = "plan/briefs/C-16c.yaml";
const run = (files: Record<string, string>): { code: number; out: string[] } => {
  const f = fake({ ...baseFiles(), "plan/pbis.yaml": "pbis:\n  - issue: 398\n    title: 骨格\n", "arch/v3/interfaces.md": "## 7. View\n\n### 7.2 Columns\n", ...files });
  return { code: main(["unit", "C-16c"], f.io, tree()), out: f.out };
};

it("prints the digest of a brief that is of the form, before there is a plan", () => {
  expect(run({ [own]: BRIEF })).toEqual({ code: 0, out: [expect.stringMatching(/^plan\/briefs\/C-16c\.yaml sha256 [0-9a-f]{64}$/), "plan/plans/C-16c.yaml is not there", "gate unit: green"] });
});

it("judges the plan with the brief, and prints the digest of each", () => {
  const files = { [own]: BRIEF, "plan/plans/C-16c.yaml": PLAN };
  expect(run(files).out.filter((line) => line.includes(" sha256 "))).toEqual([own, "plan/plans/C-16c.yaml"].map((path, i) => `${path} sha256 ${createHash("sha256").update([BRIEF, PLAN][i] ?? "").digest("hex")}`));
  expect(run(files).code).toBe(0);
  expect(run({ ...files, "plan/plans/C-16c.yaml": `${PLAN}facts: []\n` })).toMatchObject({ code: 1, out: [expect.anything(), expect.anything(), expect.stringMatching(/^unit-form plan\/plans\/C-16c\.yaml/), "gate unit: 1 finding(s)"] });
});

it("stops at a plan that is not UTF-8, and at a word that is not the id of a unit", () => {
  const f = fake({ ...baseFiles(), [own]: BRIEF, "plan/plans/C-16c.yaml": "plan: 1\n" });
  const io = { ...f.io, read: (...[path, strict]: Parameters<typeof f.io.read>) => (path.includes("/plans/") && strict === true ? undefined : f.io.read(path)) };
  expect(main(["unit", "C-16c"], io, tree())).toBe(2);
  expect(f.out).toEqual(["gate: could not run (plan/plans/C-16c.yaml is not UTF-8)"]);
  for (const unit of ["C-16c.a", "../briefs/C-16c"]) expect(main(["unit", unit], f.io, tree())).toBe(2);
});

it("prints the tables of the keys, one line for each key of the two forms", () => {
  const f = fake(baseFiles());
  expect(main(["keys"], f.io)).toBe(0);
  for (const key of ["goal", "scope.touches", "stops", "design_changes", "done_when"]) expect(f.out.join("\n")).toContain(`\`${key}`);
  expect(f.out.join("\n").match(/[0-9]+〜[0-9]+ 個|[0-9]+ 字まで/g)).toEqual(["240 字まで", "60 字まで", "1〜3 個", "1〜20 個", "0〜12 個", "40 字まで", "0〜5 個", "0〜8 個", "40 字まで", "0〜30 個", "1〜12 個", "0〜5 個"]);
});

it("names what is wrong, and a brief that is not there", () => {
  expect(run({ [own]: `${BRIEF}facts: []\n` })).toMatchObject({ code: 1, out: [expect.anything(), expect.stringContaining("is not there"), expect.stringMatching(/^unit-form /), "gate unit: 1 finding(s)"] });
  expect(run({})).toMatchObject({ code: 1, out: [expect.stringContaining("there is no brief"), "gate unit: 1 finding(s)"] });
});

it("says open, and not green, while a question is left", () => {
  const plan = PLAN.replace("questions: []", "questions:\n  - at: goal[0]");
  expect(run({ [own]: BRIEF, "plan/plans/C-16c.yaml": plan })).toMatchObject({ code: 1, out: [expect.anything(), expect.anything(), "gate unit: open, 1 question(s)"] });
});

it("names a path that cannot be there, a new document in no place of documents, and asks for git", () => {
  const plan = PLAN.replace("content_at:\n", "content_at:\n  - compiler/emit/src/view/step-one/note.ts\n  - compiler/emit/src/view/a-name-of-more-than-30-letters.ts\n  - compiler/emit/src/view/notes.md\n");
  expect(run({ [own]: BRIEF, "plan/plans/C-16c.yaml": plan }).out.slice(2)).toEqual([expect.stringContaining("content_at[0]: names a place that is not there"), expect.stringContaining("content_at[1]: names a place that is not there"), expect.stringContaining("content_at[2]: not a place"), "gate unit: 3 finding(s)"]);
  expect(main(["unit", "C-16c"], fake(baseFiles()).io)).toBe(2);
});
