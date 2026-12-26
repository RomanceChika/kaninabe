import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { briefForm } from "../brief-form.ts";
import { light } from "./brief-light-fixture.ts";
import { BRIEF } from "./judge-repo.ts";
import { input } from "./support.ts";

// ST-160: what stands under the headings of the plan of an SBI (work-item-forms.md): tags, parent, questions left, cells of the test cases.
const head = light.slice(0, light.indexOf("## 1. Goal"));
const PLAN = "## plan\n\n親: 1  受け持つ所: a\n触る file: tools/gate/src/a.ts\n\n[決定] a  ← planner\n\n";
const EXAMPLE = "## 具体例\n\nfree text\n\n";
const CASES = "## テストの場合\n\n正常系 | a → b | c → d\n\n";
const DONE = "## 完了条件\n\n[決定] a  ← planner   赤: b\n";
const plan = head + PLAN + EXAMPLE + CASES + DONE;

const edit = (from: string, to: string, value = plan): string => {
  expect(value).toContain(from);
  return value.replace(from, to);
};
const lineOf = (text: string, needle: string): number => text.split("\n").findLastIndex((l) => l.includes(needle)) + 1;
const RECORD = "records/ST-99.md";
const OTHER = "tools/gate/src/a.ts";

/** The findings of `gate brief-form` for a pull request of the brief and the given other paths; `status` is the status of the brief (M: it is changed, otherwise it is carried). */
const form = (text: string, extra: readonly string[] = [], over: { kind?: "stopper" | "module" | "contract"; carried?: boolean } = {}): string[] => {
  const paths = over.carried ? [...extra] : [BRIEF, ...extra];
  const changes = paths.map((path) => ({ path, status: "M" as const }));
  const kind = over.kind ?? "stopper";
  return briefForm(input({ kind, unit: "ST-99", paths, briefScope: { text, changes }, ...(kind === "stopper" ? {} : { place: "base" }) })).map((f) => `${f.rule} ${f.message}`);
};

describe("the tags of a plan (ST-160)", () => {
  it.each(["事実", "決定", "裁量", "未確認", "質問"])("accepts a line that starts with the tag [%s]", (tag) => {
    expect(form(edit("[決定] a  ← planner\n\n##", `[${tag}] a  ← planner\n\n##`))).toEqual([]);
  });

  it.each([
    ["a line without a tag in the plan", edit("[決定] a  ← planner\n\n##", "a plain line\n\n##"), "a plain line"],
    ["a line without a tag in 完了条件", edit("[決定] a  ← planner   赤: b", "a plain line"), "a plain line"],
    ["a space before the tag", edit("[決定] a  ← planner\n\n##", " [決定] a  ← planner\n\n##"), " [決定] a"],
    ["a space inside the tag", edit("[決定] a  ← planner\n\n##", "[決定 ] a  ← planner\n\n##"), "[決定 ]"],
    ["a tag in English", edit("[決定] a  ← planner\n\n##", "[fact] a  ← planner\n\n##"), "[fact]"],
    ["a tag in the middle of the line", edit("[決定] a  ← planner\n\n##", "a [決定] a  ← planner\n\n##"), "a [決定]"],
    ["a line that continues a sentence", edit("[決定] a  ← planner\n\n##", "[決定] a  ← planner\nand more\n\n##"), "and more"],
    ["a file of a list on the line after 触る file", edit("触る file: tools/gate/src/a.ts\n", "触る file: tools/gate/src/a.ts\ntools/gate/src/b.ts\n"), "tools/gate/src/b.ts"],
    ["a field line in 完了条件", edit("[決定] a  ← planner   赤: b", "親: 1  受け持つ所: a"), "親: 1"],
  ])("rejects %s and names its line", (_name, value, needle) => {
    expect(form(value)).toEqual([`brief-form-plan-tag line ${lineOf(value, needle)}`]);
  });

  it("names the first line without a tag, once", () => {
    const value = edit("[決定] a  ← planner\n\n##", "first\nsecond\n\n##");
    expect(form(value)).toEqual([`brief-form-plan-tag line ${lineOf(value, "first")}`]);
  });

  it("does not ask for a tag on the field lines of the plan, a heading of level three, or the text of 具体例", () => {
    expect(form(edit("[決定] a  ← planner   赤: b", "### a note\n触る file: x\n[決定] a  ← planner   赤: b"))).toEqual([`brief-form-plan-tag line ${lineOf(edit("[決定] a  ← planner   赤: b", "### a note\n触る file: x\n[決定] a  ← planner   赤: b"), "触る file: x")}`]);
    expect(form(edit("[決定] a  ← planner\n\n##", "### a note\n[決定] a  ← planner\n\n##"))).toEqual([]);
    expect(form(edit("free text", "no tag here"))).toEqual([]);
  });
});

describe("the parent of a plan (ST-160)", () => {
  it.each([
    ["no 親 line", edit("親: 1  受け持つ所: a\n", "")],
    ["an empty value of 親", edit("親: 1  受け持つ所: a", "親:  受け持つ所: a")],
    ["no 受け持つ所", edit("親: 1  受け持つ所: a", "親: 1")],
    ["an empty value of 受け持つ所", edit("親: 1  受け持つ所: a", "親: 1  受け持つ所:")],
    ["no space between the value and 受け持つ所", edit("親: 1  受け持つ所: a", "親: 1受け持つ所: a")],
  ])("rejects %s and names the heading of the plan", (_name, value) => {
    expect(form(value)).toEqual([`brief-form-plan-parent line ${lineOf(value, "## plan")}`]);
  });

  it("accepts a single space between the value and 受け持つ所", () => {
    expect(form(edit("親: 1  受け持つ所: a", "親: 1 受け持つ所: a"))).toEqual([]);
  });
});

describe("the questions left in a plan (ST-160)", () => {
  const asked = (tag: string, where: "plan" | "done" = "plan"): string =>
    where === "plan" ? edit("[決定] a  ← planner\n\n##", `[決定] a  ← planner\n[${tag}] b\n\n##`) : edit("[決定] a  ← planner   赤: b\n", `[決定] a  ← planner   赤: b\n[${tag}] b\n`);

  it.each([
    ["[質問]", "質問", "plan"],
    ["[未確認]", "未確認", "plan"],
    ["[質問] in 完了条件", "質問", "done"],
    ["[未確認] in 完了条件", "未確認", "done"],
  ] as const)("is red for %s when the pull request changes more than the brief and the records", (_name, tag, where) => {
    const value = asked(tag, where);
    expect(form(value, [OTHER])).toEqual([`brief-form-plan-open line ${lineOf(value, `[${tag}] b`)}`]);
    expect(form(value, [OTHER, RECORD])).toEqual([`brief-form-plan-open line ${lineOf(value, `[${tag}] b`)}`]);
  });

  it("is red for a pull request that changes only a document (the plan of a document SBI)", () => {
    expect(form(asked("質問"), ["docs/rules/process/common/standards/work-item-forms.md"])).toEqual([`brief-form-plan-open line ${lineOf(asked("質問"), "[質問] b")}`]);
  });

  it("excepts only the brief of its own unit and the folder records: another brief, and a folder that starts alike, count", () => {
    expect(form(asked("質問"), ["docs/handoffs/ST-98.md"])).toEqual([`brief-form-plan-open line ${lineOf(asked("質問"), "[質問] b")}`]);
    expect(form(asked("質問"), ["records-x/a.md"])).toHaveLength(1);
  });

  it("reads only `## plan` and `## 完了条件` for the parent and the questions", () => {
    const parentOnlyInExample = edit("親: 1  受け持つ所: a\n", "").replace("free text", "親: 1  受け持つ所: a");
    expect(form(parentOnlyInExample)).toEqual([`brief-form-plan-parent line ${lineOf(parentOnlyInExample, "## plan")}`]);
    const parentOnlyInDone = edit("親: 1  受け持つ所: a\n", "").replace("赤: b", "赤: b\n親: 1  受け持つ所: a");
    expect(form(parentOnlyInDone)).toContain(`brief-form-plan-parent line ${lineOf(parentOnlyInDone, "## plan")}`);
    expect(form(edit("free text", "[質問] in the free text"), [OTHER])).toEqual([]);
  });

  it("is not red for a plan alone, the brief and its record (a draft of the plan)", () => {
    expect(form(asked("質問"))).toEqual([]);
    expect(form(asked("未確認"), [RECORD])).toEqual([]);
  });

  it("is red for a plan that is carried from the base when the pull request changes other paths", () => {
    const value = asked("質問");
    expect(form(value, [OTHER], { carried: true })).toEqual([`brief-form-plan-open line ${lineOf(value, "[質問] b")}`]);
    const untagged = edit("[決定] a  ← planner\n\n##", "a plain line\n[質問] b\n\n##");
    expect(form(untagged, [OTHER], { carried: true })).toEqual([`brief-form-plan-open line ${lineOf(untagged, "[質問] b")}`]);
  });

  it("is not read for a carried brief of another form, or one whose headings are broken", () => {
    expect(form(edit("- a\n", "- [質問] a\n", light), [OTHER], { carried: true })).toEqual([]);
    expect(form(asked("質問").replace("## 完了条件", "## 完了"), [OTHER], { carried: true })).toEqual([]);
  });

  it("reads the other rules of a carried plan only for the kinds module and contract", () => {
    const untagged = edit("[決定] a  ← planner\n\n##", "a plain line\n\n##");
    expect(form(untagged, [OTHER], { carried: true })).toEqual([]);
    expect(form(untagged, [OTHER], { carried: true, kind: "contract" })).toContain(`brief-form-plan-tag line ${lineOf(untagged, "a plain line")}`);
    expect(form(untagged, [OTHER], { carried: true, kind: "module" })).toContain(`brief-form-plan-tag line ${lineOf(untagged, "a plain line")}`);
  });

  it("has no draft state: the four rules are red when the pull request changes more than the plan, and `open` is silent for a plan alone", () => {
    const value = asked("質問").replace("[決定] a  ← planner\n[質問]", "[決定] a  ← planner\nuntagged\n[質問]").replace("親: 1  受け持つ所: a", "親:  受け持つ所: a").replace("正常系 | a → b | c → d", "正常系 | a → b");
    expect(form(value, [OTHER]).map((f) => f.split(" ")[0])).toEqual(["brief-form-plan-tag", "brief-form-plan-parent", "brief-form-plan-open", "brief-form-plan-test"]);
    expect(form(value).map((f) => f.split(" ")[0])).toEqual(["brief-form-plan-tag", "brief-form-plan-parent", "brief-form-plan-test"]);
  });
});

describe("the cells of the test cases of a plan (ST-160)", () => {
  it.each([
    ["two cells", "正常系 | a → b"],
    ["four cells", "正常系 | a → b | c → d | e"],
    ["an empty cell", "正常系 |  | c → d"],
    ["an empty last cell", "正常系 | a → b |"],
    ["an empty first cell", " | a → b | c → d"],
    ["a row without a bar", "正常系 a → b c → d"],
    ["a 不要 without a reason", "不要 | 理由 |"],
  ])("rejects %s and names the line", (_name, row) => {
    const value = edit("正常系 | a → b | c → d", row);
    expect(form(value)).toEqual([`brief-form-plan-test line ${lineOf(value, row)}`]);
  });

  it("accepts a 不要 with a reason, and a heading of level three between the rows", () => {
    expect(form(edit("正常系 | a → b | c → d", "不要 | 理由 | 試験の対象がない"))).toEqual([]);
    expect(form(edit("正常系 | a → b | c → d", "### 1. Goal\n正常系 | a → b | c → d"))).toEqual([]);
    expect(form(edit("正常系 | a → b | c → d", "#### x\n# y\n正常系 | a → b | c → d"))).toEqual([]);
  });

  it("does not ask for a テストの場合, or for rows in it", () => {
    expect(form(head + PLAN + EXAMPLE + DONE)).toEqual([]);
    expect(form(head + PLAN + EXAMPLE + "## テストの場合\n\n" + DONE)).toEqual([]);
  });
});

describe("the old forms and the plans in the repository (ST-160)", () => {
  it("does not change the judgement of the light form", () => {
    expect(form(light, [OTHER])).toEqual([]);
    expect(form(edit("- a\n", "- [質問] a\n", light), [OTHER])).toEqual([]);
  });

  it("finds nothing in the plan of the repository that was written before this check", () => {
    const text = readFileSync(new URL("../../../../docs/handoffs/ST-184.md", import.meta.url), "utf8");
    const found = briefForm(input({ kind: "stopper", unit: "ST-184", paths: ["docs/handoffs/ST-184.md", OTHER], briefScope: { text, changes: [{ path: "docs/handoffs/ST-184.md", status: "M" }] } }));
    expect(found.map((f) => f.rule)).toEqual([]);
  });
});
