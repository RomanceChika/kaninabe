import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { briefForm } from "../brief-form.ts";
import { briefScope } from "../brief-scope.ts";
import { light } from "./brief-light-fixture.ts";
import { tree } from "./brief-run-support.ts";
import { BRIEF } from "./judge-repo.ts";
import { input } from "./support.ts";

// ST-122: the light form of a brief has a head with the line Needs and four items. brief-form reads it, brief-run has nothing to run.
const edit = (from: string, to: string, value = light): string => {
  expect(value).toContain(from);
  return value.replace(from, to);
};
const changes = [{ path: BRIEF, status: "A" as const }];
const rules = (text: string, over: Partial<Parameters<typeof input>[0]> = {}): string[] =>
  briefForm(input({ kind: "stopper", unit: "ST-99", paths: [BRIEF], briefScope: { text, changes }, ...over }))
    .map((f) => `${f.rule} ${f.message.replace(/ [0-9]+$/, "")}`);
const found = (rule: string): string[] => [`brief-form-${rule} line`];

const table = "| state | expected |\n|---|---|\n| a | b |\n";

describe("brief-form reads the light form (ST-122)", () => {
  it.each([
    ["as it is", light],
    ["with a Cast line", edit("Started:", "Cast: default\n\nStarted:")],
    ["with one unit that it needs", edit("Needs: none", "Needs: S0-4a")],
    ["with two units that it needs", edit("Needs: none", "Needs: ST-1, S0-2b")],
    ["with Stops that lists an event", edit("- none\n", "- a test would have to change\n")],
    ["with spaces and colons in the separator row", edit("|---|---|\n| a |", "| :--- | ---: |\n| a |")],
    ["with two rows", edit("| a | b |\n", "| a | b |\n| c | d |\n")],
    ["with a table of three columns", edit(table, "| state | expected | note |\n|---|---|---|\n| a | b | c |\n")],
    ["with empty cells in a row", edit("| a | b |", "|  ||")],
    ["with an escaped bar in a cell", edit(table, "| state \\| input | expected |\n|---|---|\n| a \\| x | b |\n")],
    ["with colons on both sides and spaces in the separator row", edit("|---|---|\n| a |", "| :---: |  :-:  |\n| a |")],
    ["with tabs around the cells of the separator row", edit("|---|---|\n| a |", "|\t---\t|\t:-:\t|\n| a |")],
    ["with one hyphen in each cell of the separator row", edit("|---|---|\n| a |", "| - | - |\n| a |")],
    ["with a bar after two backslashes in a cell", edit(table, "| state | expected |\n|---|---|\n| a \\\\| x | b |\n")],
  ])("accepts a light brief %s", (_name, value) => expect(rules(value)).toEqual([]));

  it.each([
    ["no line Needs", edit("Needs: none\n\n", "")],
    ["two lines Needs", edit("Needs: none\n", "Needs: none\n\nNeeds: none\n")],
    ["an empty value of Needs", edit("Needs: none", "Needs:")],
    ["two ids with no comma", edit("Needs: none", "Needs: ST-1 ST-2")],
    ["two ids with no space", edit("Needs: none", "Needs: ST-1,ST-2")],
    ["a trailing comma", edit("Needs: none", "Needs: ST-1, ")],
    ["a value in prose", edit("Needs: none", "Needs: the gate unit.")],
    ["Needs before Kind", edit("Kind: stopper\n\nNeeds: none", "Needs: none\n\nKind: stopper")],
    ["another line in the head", edit("Needs: none\n", "Needs: none\n\nmore\n")],
  ])("rejects %s as a head finding", (_name, value) => expect(rules(value)).toEqual(found("head")));

  it("compares Kind and Cast with the record as for the other forms", () => {
    expect(rules(light, { kind: "gate-hotfix" })).toEqual(found("kind"));
    expect(rules(light, { cast: "astra" })).toEqual(found("cast"));
  });

  it.each([
    ["no Goal", edit("## 1. Goal\n\n- a\n\n", "")],
    ["no Stops", edit("## 12. Stops\n\n- none\n", "")],
    ["a heading of no form", light + "\n## 13. Extra\n\n- a\n"],
    ["a second Goal", light + "\n## 1. Goal\n\n- a\n"],
    ["the items out of order", edit("## 1. Goal\n\n- a\n\n", "") + "\n## 1. Goal\n\n- a\n"],
  ])("rejects %s as a headings finding", (_name, value) => expect(rules(value)).toEqual(found("headings")));

  // A heading that only the new form has makes the brief a new form one, so its line Needs is a second finding.
  it.each([
    ["2. Base", "## 4. Scope"],
    ["3. Read", "## 4. Scope"],
    ["6. Procedure", "## 8. Done when"],
    ["7. Facts", "## 8. Done when"],
    ["10. Left to the implementer", "## 12. Stops"],
    ["11. Not in this unit", "## 12. Stops"],
  ])("rejects the heading of item %s as a head and a headings finding", (heading, next) =>
    expect(rules(edit(next, `## ${heading}\n\n- none\n\n${next}`)).sort()).toEqual([...found("head"), ...found("headings")]));

  // With one broken place the finding names its line; a missing line of an item names the heading of the item,
  // and a missing line of the head or a missing heading names line 1 (brief-writing.md, "brief の形は").
  it.each([
    ["head", "a value in prose", edit("Needs: none", "Needs: the gate unit."), 9],
    ["head", "no line Needs", edit("Needs: none\n\n", ""), 1],
    ["headings", "a heading of no form", light + "\n## 13. Extra\n\n- a\n", 35],
    ["headings", "no Stops", edit("## 12. Stops\n\n- none\n", ""), 1],
    ["body", "Goal in prose", edit("## 1. Goal\n\n- a", "## 1. Goal\n\na"), 13],
    ["body", "an empty Goal", edit("## 1. Goal\n\n- a\n", "## 1. Goal\n"), 11],
    ["body", "Stops in prose", edit("- none\n", "none\n"), 33],
    ["conditions", "a sentence after the table", edit(table, table + "and more\n"), 30],
    ["conditions", "no line", edit(table, ""), 25],
    ["conditions", "no row", edit(table, "| state | expected |\n|---|---|\n"), 25],
  ])("names the line of a %s finding: %s", (rule, _name, value, line) => {
    const out = briefForm(input({ kind: "stopper", unit: "ST-99", paths: [BRIEF], briefScope: { text: value, changes } }));
    expect(out.map((f) => `${f.rule} ${f.message}`)).toEqual([`brief-form-${rule} line ${line}`]);
  });

  it.each([
    ["Goal in prose", edit("## 1. Goal\n\n- a", "## 1. Goal\n\na")],
    ["an empty Goal", edit("## 1. Goal\n\n- a\n", "## 1. Goal\n")],
    ["Stops in prose", edit("- none\n", "none\n")],
  ])("rejects %s as a body finding", (_name, value) => expect(rules(value)).toEqual(found("body")));

  it.each([
    ["prose", "a is b\n"],
    ["a condition of the new form", "1. command: `true`\n   expected: exit 0\n"],
    ["no line", ""],
    ["a header only", "| state | expected |\n"],
    ["no row", "| state | expected |\n|---|---|\n"],
    ["no separator row", "| state | expected |\n| a | b |\n| c | d |\n"],
    ["a sentence before the table", "see below\n" + table],
    ["a sentence after the table", table + "and more\n"],
    ["an indented row", table + "  | c | d |\n"],
  ])("rejects a Done when that has %s as a conditions finding", (_name, body) =>
    expect(rules(edit(table, body))).toEqual(found("conditions")));

  // A line number is given where one line alone breaks the table (the rows of the table are lines 27 to 29, and a second row of the body is line 30).
  it.each<[string, string, number?]>([
    ["a separator row of one column under a header of two", "| state | expected |\n|---|\n| a | b |\n", 28],
    ["a row of three columns under a header of two", "| state | expected |\n|---|---|\n| a | b | c |\n", 29],
    ["a row of one column under a header of two", "| state | expected |\n|---|---|\n| a |\n", 29],
    ["a header that does not end with a bar", "| state | expected\n|---|---|\n| a | b |\n", 27],
    ["a separator row that does not end with a bar", "| state | expected |\n|---|---\n| a | b |\n", 28],
    ["a row that does not end with a bar", "| state | expected |\n|---|---|\n| a | b\n", 29],
    ["one column only", "| state |\n|---|\n| a |\n"],
    ["a row that ends with an escaped bar", "| state | expected |\n|---|---|\n| a | b \\|\n", 29],
    ["a separator cell with two colons before its hyphens", "| state | expected |\n|::--|---|\n| a | b |\n", 28],
    ["a separator cell with U+00A0 outside its hyphens", "| state | expected |\n|---\u00a0|---|\n| a | b |\n", 28],
    ["a second row of one column", "| state | expected |\n|---|---|\n| a | b |\n| c |\n", 30],
    ["a second row that does not end with a bar", "| state | expected |\n|---|---|\n| a | b |\n| c | d\n", 30],
    // The row is `| a | b | c \|`: not closed, and it looks like two columns when `\|` is left out of the count.
    ["a row that ends with an escaped bar and counts as two columns", "| state | expected |\n|---|---|\n| a | b | c \\|\n", 29],
    // The row is `| a | b | c \\|`: a bar after two backslashes does not close the row either.
    ["a row that ends with a bar after two backslashes", "| state | expected |\n|---|---|\n| a | b | c \\\\|\n", 29],
    // The header is `| state | expected | x \|`.
    ["a header that ends with an escaped bar", "| state | expected | x \\|\n|---|---|\n| a | b |\n", 27],
    ["a middle row of one column among three rows", "| state | expected |\n|---|---|\n| a | b |\n| c |\n| e | f |\n", 30],
  ])("rejects a table with %s as a conditions finding", (_name, body, line) => {
    const value = edit(table, body);
    expect(rules(value)).toEqual(found("conditions"));
    if (line === undefined) return;
    const out = briefForm(input({ kind: "stopper", unit: "ST-99", paths: [BRIEF], briefScope: { text: value, changes } }));
    expect(out.map((f) => f.message)).toEqual([`line ${line}`]);
  });

  it("still rejects the line Needs in a brief of the new form", () => {
    const newForm = edit("## 4. Scope", "## 2. Base\n\n- dev: 0123456789abcdef0123456789abcdef01234567\n- needs: none\n\n## 4. Scope")
      .replace("## 4. Scope", "## 3. Read\n\n- none\n\n## 4. Scope")
      .replace(table, "1. command: `true`\n   expected: exit 0\n   fails when: a\n   when: planning\n")
      .replace("## 8. Done when", "## 6. Procedure\n\n- none\n\n## 8. Done when")
      .replace("## 12. Stops", "## 10. Left to the implementer\n\n- none\n\n## 11. Not in this unit\n\n- none\n\n## 12. Stops");
    expect(rules(newForm)).toEqual(found("head"));
    expect(rules(newForm.replace("Needs: none\n\n", ""))).toEqual([]);
  });

  it("is read by brief-scope as the other forms are", () => {
    const paths = [BRIEF, "tools/gate/src/a.ts"].map((path) => ({ path, status: "A" as const }));
    const out = briefScope(input({ kind: "stopper", unit: "ST-99", paths: [], briefScope: { text: light, changes: paths } }));
    expect(out.map((f) => f.path)).toEqual(["tools/gate/src/a.ts"]);
  });
});

describe("brief-run on the light form (ST-122)", () => {
  it.each<[string[]]>([[[]], [["--items", "8"]], [["--items", "7"]]])("stops with the reason and runs nothing, with %j", (args) => {
    const t = tree(edit("| a | b |", "| `touch ran` | b |"));
    const { code, lines, output } = t.run([t.file, ...args]);
    expect(code).toBe(2);
    expect(lines[0]).toBe(t.digest);
    expect(lines.filter((l) => l.includes("light form"))).toHaveLength(1);
    expect(output).not.toMatch(/^[78]\.[0-9]+ (green|red|unjudged) /m);
  });

  it.each([
    ["the head", edit("Needs: none\n\n", "")],
    ["the headings", edit("## 12. Stops\n\n- none\n", "")],
    ["the first line of Goal", edit("## 1. Goal\n\n- a", "## 1. Goal\n\na")],
    ["the first line of Stops", edit("- none\n", "none\n")],
    ["the table of Done when", edit(table, "a is b\n")],
  ])("stops on a light brief with a broken %s as on a brief it cannot read", (_name, value) => {
    const t = tree(value);
    const { code, output } = t.run([t.file]);
    expect(code).toBe(2);
    expect(output).toContain("could not run");
    expect(output).not.toContain("light form");
  });
});

describe("the skeleton of the light form in brief-writing.md (ST-122)", () => {
  const standard = readFileSync(new URL("../../../../docs/rules/process/common/standards/brief-writing.md", import.meta.url), "utf8");
  const skeleton = [...standard.matchAll(/^```text\n([^]*?)^```$/gm)].map((m) => m[1] ?? "")[2] ?? "";
  const bodies: Readonly<Record<string, string>> = Object.fromEntries(
    light.split(/^(?=## )/m).slice(1).map((s) => [s.split("\n")[0] ?? "", s]));
  const head = skeleton.slice(0, skeleton.indexOf("## "))
    .replace("<unit>", "ST-99").replace("<変更がすることを 1 行で>", "a change").replace("<数>", "1")
    .replace("Cast: <cast の名前か、役ごとの名指し>\n\n", "").replace("<YYYY-MM-DDThh:mmZ>", "2026-12-24T00:00Z")
    .replace("<kind>", "stopper").replace("<none か unit の id>", "none");
  const headings = skeleton.split("\n").filter((l) => l.startsWith("## "));

  it("gives a brief that the check accepts", () => {
    expect(headings).toEqual(Object.keys(bodies));
    expect(rules(head + headings.map((h) => bodies[h]).join(""))).toEqual([]);
  });

  it("asks each of its headings", () => {
    expect(headings).toHaveLength(4);
    for (const left of headings) {
      expect(rules(head + headings.filter((h) => h !== left).map((h) => bodies[h]).join("")), left).not.toEqual([]);
    }
  });
});
