import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { briefForm } from "../brief-form.ts";
import { briefRun } from "../brief-run/run.ts";
import { briefScope } from "../brief-scope.ts";
import { realLocal } from "../local-pass/local.ts";
import { light } from "./brief-light-fixture.ts";
import { tree } from "./brief-run-support.ts";
import { BRIEF, briefText } from "./judge-repo.ts";
import { input } from "./support.ts";

// ST-158: the plan of an SBI (work-item-forms.md) has the head of the light form and the headings plan, 具体例, テストの場合 and 完了条件.
const head = light.slice(0, light.indexOf("## 1. Goal"));
const PLAN = "## plan\n\n親: 1  受け持つ所: a\n触る file: tools/gate/src/a.ts\n\n[決定] a  ← planner\n\n";
const EXAMPLE = "## 具体例\n\na\n\n";
const CASES = "## テストの場合\n\n正常系 | a → b | c → d\n\n";
const DONE = "## 完了条件\n\n[決定] a  ← planner   赤: b\n";
const plan = head + PLAN + EXAMPLE + CASES + DONE;

const edit = (from: string, to: string, value = plan): string => {
  expect(value).toContain(from);
  return value.replace(from, to);
};
const OUTSIDE = "zz/outside.ts";
const scopeInput = (text: string, over: Partial<Parameters<typeof input>[0]> = {}, extra: readonly string[] = []) =>
  input({ kind: "stopper", unit: "ST-99", paths: [BRIEF, ...extra], briefScope: { text, changes: [BRIEF, ...extra].map((p) => ({ path: p, status: "A" as const })) }, ...over });
const form = (text: string, over: Partial<Parameters<typeof input>[0]> = {}): string[] =>
  briefForm(scopeInput(text, over)).map((f) => `${f.rule} ${f.message}`);
const scoped = (text: string, ...extra: string[]): string[] => briefScope(scopeInput(text, {}, extra)).map((f) => `${f.rule} ${f.path}`);

describe("brief-form and brief-scope read the plan of an SBI (ST-158)", () => {
  it.each([
    ["with every heading", plan],
    ["without 具体例", head + PLAN + CASES + DONE],
    ["without テストの場合", head + PLAN + EXAMPLE + DONE],
    ["with the two required headings only", head + PLAN + DONE],
    ["with a Cast line", edit("Started:", "Cast: default\n\nStarted:")],
    ["with units that it needs", edit("Needs: none", "Needs: ST-1, S0-2b")],
    ["with a heading of level three, which is not counted", edit("正常系", "### 1. Goal\n正常系")],
  ])("accepts a plan %s", (_name, value) => {
    expect(form(value)).toEqual([]);
    expect(scoped(value)).toEqual([]);
  });

  it.each([
    ["no 完了条件", head + PLAN + EXAMPLE + CASES, 1],
    ["## plan alone", head + PLAN, 1],
    ["完了条件 before plan", head + DONE + "\n" + PLAN, 11],
    ["テストの場合 before 具体例", head + PLAN + CASES + EXAMPLE + DONE, 18],
    ["具体例 before plan", head + EXAMPLE + PLAN + CASES + DONE, 11],
    ["具体例 after 完了条件", head + PLAN + CASES + DONE + "\n" + EXAMPLE, 18],
    ["a second plan", head + PLAN + PLAN + DONE, 18],
    ["a second 具体例", head + PLAN + EXAMPLE + EXAMPLE + DONE, 22],
    ["a second テストの場合", head + PLAN + CASES + CASES + DONE, 22],
    ["a second 完了条件", head + PLAN + DONE + "\n" + DONE, 22],
    ["an unknown heading at the end", head + PLAN + DONE + "\n## メモ\n\na\n", 22],
    ["an unknown heading in the middle", head + PLAN + "## メモ\n\na\n\n" + DONE, 18],
    ["a heading with a number that no item has", head + PLAN + DONE + "\n## 13. Extra\n\n- a\n", 22],
    ["a heading with the number 0", head + PLAN + DONE + "\n## 0. Extra\n\n- a\n", 22],
    ["a heading with a number and no dot", head + PLAN + DONE + "\n## 1 Goal\n\n- a\n", 22],
    ["a bare ##", head + PLAN + DONE + "\n##\n", 22],
  ])("rejects %s and names the line", (_name, value, line) => {
    expect(form(value)).toEqual([`brief-form-headings line ${line}`]);
    expect(scoped(value, OUTSIDE)).toEqual([]);
  });

  it.each([
    ["no Version", edit("Version 1.\n\n", ""), 1],
    ["no Started", edit("Started: 2026-12-24T00:00Z\n\n", ""), 1],
    ["no Kind", edit("Kind: stopper\n\n", ""), 1],
    ["no Needs", edit("Needs: none\n\n", ""), 1],
    ["a second Needs", edit("Needs: none\n", "Needs: none\n\nNeeds: none\n"), 11],
    ["Needs in prose", edit("Needs: none", "Needs: the gate unit."), 9],
    ["another line in the head", edit("Needs: none\n", "Needs: none\n\nmore\n"), 11],
  ])("rejects a head with %s as in the light form", (_name, value, line) => {
    expect(form(value)).toEqual([`brief-form-head line ${line}`]);
    expect(form(value.slice(0, value.indexOf("## plan")) + light.slice(head.length))).toEqual([`brief-form-head line ${line}`]);
  });

  it("compares Kind and Cast with the record as for the other forms", () => {
    expect(form(plan, { kind: "gate-hotfix" })).toEqual(["brief-form-kind line 7"]);
    expect(form(plan, { cast: "astra" })).toEqual(["brief-form-cast line 1"]);
  });

  it.each([
    ["a fence in 具体例", edit("## 具体例\n\na\n", "## 具体例\n\n```text\na\n```\n"), 20],
    ["a carriage return", edit("親: 1", "親: 1\r"), 13],
    ["a line that ends with U+3000", edit("## 具体例\n\na\n", "## 具体例\n\na\u3000\n"), 20],
  ])("rejects %s by the rule of the whole file", (_name, value, line) => {
    expect(form(value)).toEqual([`brief-form-file line ${line}`]);
    expect(scoped(value, OUTSIDE)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it("removes the spaces and tabs at the end of a line first, as in the other forms", () => {
    expect(form(edit("## plan\n", "## plan \t\n"))).toEqual([]);
  });
});

describe("the form of a brief that is not only a plan is decided as before (ST-158)", () => {
  it.each([
    ["without plan", head + CASES + DONE],
    ["with 完了条件 only", head + DONE],
    ["with a heading that is close to plan", head + PLAN.replace("## plan", "## Plan") + DONE],
  ])("reads a text %s as the light form, and names its first heading", (_name, value) => {
    expect(form(value)).toEqual(["brief-form-headings line 11"]);
    expect(scoped(value)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it("reads a light brief with the heading plan as the light form", () => {
    const mixed = light + "\n" + PLAN + DONE;
    expect(form(mixed)).toEqual([`brief-form-headings line ${light.split("\n").length + 1}`]);
    expect(scoped(mixed, OUTSIDE)).toEqual([`brief-outside ${OUTSIDE}`]);
  });

  it("reads a brief of the items with the heading plan as the form of the items", () => {
    const old = briefText();
    const mixed = old.trimEnd() + "\n" + PLAN;
    expect(form(old)).toEqual([]);
    expect(form(mixed)).toEqual([`brief-form-headings line ${old.trimEnd().split("\n").length + 1}`]);
    expect(scoped(mixed, OUTSIDE)).toEqual(scoped(old, OUTSIDE));
    expect(scoped(mixed, OUTSIDE)).toContain(`brief-outside ${OUTSIDE}`);
  });

  // The number decides, whatever follows it, for each number of the items.
  it.each(Array.from({ length: 12 }, (_, i) => `## ${i + 1}.`))("takes %s beside plan as an item", (heading) => {
    expect(form(`${head}${heading} x\n\n- a\n\n${PLAN}${DONE}`)).toEqual(["brief-form-headings line 11"]);
    expect(scoped(`${head}${PLAN}${DONE}\n${heading} x\n`)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it("rejects the line Needs in a brief of the form of the items", () => {
    const old = briefText();
    expect(form(old.replace("Kind: stopper\n", "Kind: stopper\nNeeds: none\n"))).toEqual(["brief-form-head line 5"]);
  });
});

describe("what the gate does not look at in a plan (ST-158, docs/known-gaps/work-flow-checks-not-built.md)", () => {
  it("does not see a change outside the files of the plan, which it sees in the light form", () => {
    expect(scoped(plan, OUTSIDE)).toEqual([]);
    expect(scoped(light, OUTSIDE)).toEqual([`brief-outside ${OUTSIDE}`]);
  });

  it.each([
    ["a plan", plan],
    ["a plan with no 完了条件", head + PLAN],
  ])("brief-run stops on %s and runs nothing", async (_name, value) => {
    const t = tree(value.replace("[決定] a", "[決定] `touch ran`"));
    const lines: string[] = [];
    const code = await briefRun([t.file], realLocal(t.root, process.env), { read: () => undefined, out: (line) => lines.push(line) });
    expect(code).toBe(2);
    expect(lines.join("\n")).toContain("could not run");
    expect(existsSync(path.join(t.root, "ran"))).toBe(false);
  });
});

describe("the skeleton of the plan in work-item-forms.md (ST-158)", () => {
  const standard = readFileSync(new URL("../../../../docs/rules/process/common/standards/work-item-forms.md", import.meta.url), "utf8");
  const skeleton = [...standard.matchAll(/^```text\n([^]*?)^```$/gm)].map((m) => m[1] ?? "").find((s) => s.includes("\n## plan\n")) ?? "";
  const filled = skeleton
    .replace("<SBI>", "ST-99").replace("<変更がすることを 1 行で>", "a change").replace("<数>", "1")
    .replace("<cast の名前か、役ごとの名指し>", "default").replace("<YYYY-MM-DDThh:mmZ>", "2026-12-24T00:00Z")
    .replace("<kind>", "stopper").replace("<none か、先に merge が要る SBI の id>", "none");

  it("is a plan that the check accepts, with the line Needs in its head only", () => {
    expect(filled.split("\n").filter((l) => l.startsWith("## "))).toEqual(["## plan", "## 具体例", "## テストの場合", "## 完了条件"]);
    expect(form(filled)).toEqual([]);
    expect(skeleton.match(/Needs:/g)).toHaveLength(1);
  });
});
