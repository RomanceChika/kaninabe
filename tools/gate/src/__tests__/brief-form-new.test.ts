import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { briefForm } from "../brief-form.ts";
import { briefScope } from "../brief-scope.ts";
import { BRIEF, briefText } from "./judge-repo.ts";
import { input } from "./support.ts";

// ST-108: the new form of a brief has nine required items and an optional Facts. The old form with twelve items is read as before.
const old = briefText();
const section = (value: string, title: string): string => {
  const part = value.split(/^(?=## )/m).find((s) => s.split("\n")[0]?.endsWith(". " + title));
  expect(part, title).toBeDefined();
  return part ?? "";
};
const without = (value: string, ...titles: string[]): string =>
  value.split(/^(?=## )/m).filter((s) => !titles.some((t) => s.split("\n")[0]?.endsWith(". " + t))).join("");

const scope = (value: string) => input({
  kind: "stopper", unit: "ST-99", paths: [BRIEF, "records/ST-99.json"],
  briefScope: { text: value, changes: [BRIEF, "records/ST-99.json"].map((path) => ({ path, status: "A" as const })) },
});
const rules = (value: string): string[] => briefForm(scope(value)).map((f) => `${f.rule} ${f.message}`);
const lineOf = (value: string, part: string): number => value.split("\n").findIndex((l) => l.includes(part)) + 1;

const required = ["Goal", "Base", "Read", "Scope", "Procedure", "Done when", "Left to the implementer", "Not in this unit", "Stops"];
const withFacts = without(old, "Commits", "Review points");
const noFacts = without(old, "Commits", "Facts", "Review points");

describe("the new form is read (ST-108)", () => {
  it.each([
    ["the old form of twelve items", old],
    ["without Commits and Review points", withFacts],
    ["without Commits, Facts and Review points", noFacts],
  ])("accepts %s", (_name, value) => expect(rules(value)).toEqual([]));

  it("keeps the numbers of the old headings, so a number may be missing", () => {
    expect(noFacts).toContain("## 6. Procedure");
    expect(noFacts).toContain("## 8. Done when");
    expect(noFacts).not.toContain("## 5.");
    expect(noFacts).not.toContain("## 7.");
    expect(noFacts).not.toContain("## 9.");
  });

  it.each([
    ["Commits only", without(old, "Commits")],
    ["Review points only", without(old, "Review points")],
    ["Facts only", without(old, "Facts")],
    ["Commits and Facts", without(old, "Commits", "Facts")],
    ["Review points and Facts", without(old, "Review points", "Facts")],
    ["Commits only, with Facts", without(withFacts, "Facts") + "## 5. Commits\n- x\n"],
  ])("rejects the old form without %s once", (_name, value) => {
    expect(rules(value)).toEqual([expect.stringMatching(/^brief-form-headings line \d+$/)]);
  });

  it.each(required)("rejects the new form without %s", (title) => {
    const value = without(withFacts, title);
    expect(rules(value)).toEqual(["brief-form-headings line 1"]);
    expect(rules(without(noFacts, title))).toEqual(["brief-form-headings line 1"]);
  });

  it("rejects Facts out of order and a second Facts", () => {
    const facts = section(withFacts, "Facts");
    const moved = without(withFacts, "Facts").replace(section(withFacts, "Done when"), section(withFacts, "Done when") + facts);
    expect(rules(moved)).toEqual([`brief-form-headings line ${lineOf(moved, "## 8. Done when")}`]);
    expect(rules(withFacts + facts)).toHaveLength(1);
    expect(rules(withFacts.replace("## 7. Facts", "## 5. Facts"))).toHaveLength(1);
  });

  it("rejects an extra heading and a heading with another number in the new form", () => {
    expect(rules(noFacts + "## 13. Extra\n- x\n")).toEqual([expect.stringMatching(/^brief-form-headings /)]);
    expect(rules(noFacts.replace("## 6. Procedure", "## 5. Procedure"))).toHaveLength(1);
  });

  it.each(["Goal", "Read", "Procedure", "Left to the implementer", "Not in this unit", "Stops"])("needs a first bullet in item %s of the new form", (title) => {
    const part = section(noFacts, title);
    const broken = noFacts.replace(part, part.split("\n")[0] + "\nsentence\n");
    expect(rules(broken)).toEqual([`brief-form-body line ${lineOf(broken, "sentence")}`]);
  });

  it("reads the conditions of Done when and the facts of the new form with the same rules", () => {
    const brokenCondition = noFacts.replace("   fails when: a test fails\n", "");
    expect(rules(brokenCondition)).toEqual([`brief-form-conditions line ${lineOf(brokenCondition, "## 8.")}`]);
    const brokenFact = withFacts.replace("  measured: clean\n", "");
    expect(rules(brokenFact)).toEqual([`brief-form-facts line ${lineOf(brokenFact, "## 7.")}`]);
  });

  it("reports the head of the new form as before", () => {
    expect(rules(noFacts.replace("Version 1.", "Version x"))).toEqual(["brief-form-head line 2"]);
  });

  it("is read by brief-scope as before", () => {
    const changes = [BRIEF, "records/ST-99.json", "tools/gate/src/a.ts"].map((path) => ({ path, status: "A" as const }));
    const run = (text: string) => briefScope(input({ kind: "stopper", unit: "ST-99", paths: [], briefScope: { text, changes } })).map((f) => f.rule);
    expect(run(old)).toEqual(run(noFacts));
    expect(run(noFacts.replace("## 4. Scope", "## 4. Scoped"))).toEqual(["brief-unreadable"]);
  });
});

describe("the skeletons of brief-writing.md are accepted (ST-108)", () => {
  const standard = readFileSync(new URL("../../../../docs/rules/process/common/standards/brief-writing.md", import.meta.url), "utf8");
  const blocks = [...standard.matchAll(/^```text\n([^]*?)^```$/gm)].map((m) => m[1] ?? "");
  const headingsOf = (block: string) => block.split("\n").filter((l) => l.startsWith("## "));
  const build = (block: string) => headingsOf(block).map((h) => {
    const title = h.replace(/^## [0-9]+\. /, "");
    return section(old, title);
  }).join("");
  const head = old.slice(0, old.indexOf("## 1."));

  it("has the skeleton of the new form first and the skeleton of the old form second", () => {
    expect(blocks).toHaveLength(2);
    expect(headingsOf(blocks[0] ?? "").map((h) => h.replace(/^## [0-9]+\. /, ""))).toEqual(required);
    expect(headingsOf(blocks[1] ?? "")).toHaveLength(12);
  });

  it.each([0, 1])("accepts a brief built from skeleton %i", (n) => {
    const block = blocks[n] ?? "";
    expect(block.startsWith("# Brief <unit>:")).toBe(true);
    expect(rules(head + build(block))).toEqual([]);
  });

  it("does not ask the new form for Commits or Review points", () => {
    const first = blocks[0] ?? "";
    expect(first).not.toContain("Commits");
    expect(first).not.toContain("Review points");
  });
});
