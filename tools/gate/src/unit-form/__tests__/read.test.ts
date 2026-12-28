import { describe, expect, it } from "vitest";
import { readForm } from "../read.ts";
import type { FormName } from "../schema.ts";
import { BRIEF, PLAN } from "./support.ts";

const errorsOf = (form: FormName, text: string): readonly string[] => {
  const read = readForm(form, text);
  return "errors" in read ? read.errors : [];
};
const swapped = (text: string, from: string, to: string): string => {
  expect(text).toContain(from);
  return text.replace(from, () => to);
};
const GOAL = "検査の結果から view の SQL を作れる";

it("reads a brief and a plan of the form", () => {
  expect(errorsOf("brief", BRIEF)).toEqual([]);
  expect(errorsOf("plan", PLAN)).toEqual([]);
});

describe("a brief that holds more than the form has no way in", () => {
  it.each([
    ["a key for facts", "stops:", "facts:\n  - 193 files\nstops:"],
    ["a key for the plan", "stops:", "done_when:\n  - check: v3:test\nstops:"],
    ["a key inside the scope", "  not_ours:", "  why: 広い\n  not_ours:"],
    ["a fourth goal", `  - ${GOAL}\n`, ["一", "二", "三", "四"].map((n) => `  - ${n}つ目\n`).join("")],
    ["a goal of more than 120 characters", GOAL, "あ".repeat(121)],
    ["two sentences in one goal", GOAL, "結果を作れる。例も書く"],
    ["two sentences with wide marks", GOAL, "表を作る！次に消す"],
    ["the end of a sentence in Latin letters", GOAL, "It is built. It is tested"],
    ["a code span", GOAL, "`toSql` を足す"],
    ["a signature", GOAL, "toSql(): string を足す"],
    ["a row of a table", GOAL, "列 | 型 | 例"],
    ["a quotation", GOAL, "「作る」と\"書く\""],
    ["a measured number", GOAL, "test は 193 件ある"],
    ["a measured number in wide digits", GOAL, "test は １９３ 件ある"],
    ["a comment", "stops:", "# 背景の説明\nstops:"],
    ["a comment after a value", "parent: 398", "parent: 398 # 背景"],
    ["a text over several lines", `- ${GOAL}`, "- |\n    一行目\n    二行目"],
    ["a quoted value", `- ${GOAL}`, `- "${GOAL}"`],
    ["an anchor", `- ${GOAL}`, `- &a ${GOAL}`],
    ["a second document", BRIEF, `${BRIEF}---\nfacts: 1\n`],
    ["a character that cannot be seen", GOAL, `作\u200bる`],
    ["a tag character", GOAL, `作る\u{e0041}`],
    ["a filler that looks like nothing", GOAL, "\u3164\u3164"],
    ["a blank of Braille", GOAL, "作\u2800る"],
    ["a goal without a word", GOAL, "…"],
    ["a word that YAML reads as another value", GOAL, "true"],
    ["a comment inside a text", GOAL, "作る # 背景"],
    ["a key inside a text", GOAL, "作る: 背景"],
    ["a first character that YAML reads", GOAL, "- 作る"],
    ["a mark on top of a letter", GOAL, "作\u0301る"],
    ["a space of another width", GOAL, "作\u00a0る"],
    ["a goal that is longer once its letters are made the same", GOAL, "㌔".repeat(61)],
    ["a path that goes up", "compiler/emit/src/view/", "compiler/../docs/"],
    ["a path of more than 160 characters", "compiler/emit/src/view/", `${"abcdefgh/".repeat(17)}abcdefgh`],
    ["another version", "brief: 1", "brief: 2"],
    ["a list where a map stands", "  touches:\n    - compiler/emit/src/view/\n    - arch/v3/interfaces.md#7\n  not_ours:\n    - C-16d\n", "  - C-16d\n"],
    ["a value where a list stands", "  not_ours:\n    - C-16d\n", "  not_ours: C-16d\n"],
    ["a list where a value stands", "parent: 398", "parent:\n  - 398"],
    ["a key with nothing under it", "parent: 398", "parent:"],
    ["a line at no place of a key", "parent: 398", "parent: 398\n    why: x"],
    ["words after the number of an id", "C-16d", "DO-not-use"],
    ["another order of the keys", "id: C-16c\nparent: 398", "parent: 398\nid: C-16c"],
    ["an empty line", "stops:", "\nstops:"],
    ["a space at the end", "parent: 398", "parent: 398 "],
    ["a CRLF", "parent: 398\n", "parent: 398\r\n"],
    ["a key twice", "parent: 398", "parent: 398\nparent: 398"],
    ["a sentence as a path", "compiler/emit/src/view/", "compiler/emit/の実装は 2 段に分ける"],
    ["a sentence as the name of a file", "compiler/emit/src/view/", `compiler/${"word-".repeat(13)}.ts`],
    ["a sentence as an id", "C-16d", "SQL の unit"],
    ["words as an id", "C-16d", "ASK-the-owner-before"],
    ["a sentence after a star", "compiler/emit/src/view/", "compiler/*/read *first"],
    ["a path that starts with a star", "compiler/emit/src/view/", "*/src/view/"],
    ["the same entry twice", "    - C-16d\n", "    - C-16d\n    - C-16d\n"],
  ])("%s", (_name, from, to) => {
    expect(errorsOf("brief", swapped(BRIEF, from, to))).not.toEqual([]);
  });

  it.each(["brief: 1\n", "parent: 398\n", "kind: module\n"])("misses the key of %j", (line) => {
    expect(errorsOf("brief", swapped(BRIEF, line, ""))).toEqual([expect.stringContaining(": missing")]);
  });
});

describe("a plan that holds more than the form has no way in", () => {
  it.each([
    ["a table of the tests", "done_when:", "tests:\n  - 空の入力\ndone_when:"],
    ["an example beside a design change", "    decides: view の列の順", "    decides: view の列の順\n    example: a, b"],
    ["the decided text itself", "view の列の順", "あ".repeat(61)],
    ["a check that is not in the table", "check: v3:test", "check: 目で見て確かめる"],
    ["a sentence beside a check", "  - check: v3:test\n", "  - check: v3:test\n    why: 念のため\n"],
    ["a ninth design change", PLAN.slice(PLAN.indexOf("  - at"), PLAN.indexOf("content_at")), Array.from({ length: 9 }, (_v, i) => `  - at: docs/rules/a${i}.md\n    decides: 順\n`).join("")],
    ["no check at all", PLAN.slice(PLAN.indexOf("done_when"), PLAN.indexOf("questions")), "done_when: []\n"],
  ])("%s", (_name, from, to) => {
    expect(errorsOf("plan", swapped(PLAN, from, to))).not.toEqual([]);
  });
});

it.each(["C-16c", "ST-237", "S0-2b3a", "LAB-1", "UK-md", "CP-A", "SL-1t-domain", "SL-1p-pipeline"])("reads the id %s", (id) => {
  expect(errorsOf("brief", swapped(BRIEF, "C-16d", id))).toEqual([]);
});

it("takes no longer for a path that only just does not fit", () => {
  const started = performance.now();
  for (const path of [`a${"/**".repeat(50)}!`, `a${"/**".repeat(3)}/b`, `a/${"*a".repeat(25)}b`]) expect(errorsOf("brief", swapped(BRIEF, "compiler/emit/src/view/", path))).toHaveLength(1);
  expect(performance.now() - started).toBeLessThan(1000);
});

it("never repeats the text that it refuses", () => {
  expect(errorsOf("brief", swapped(BRIEF, GOAL, "MARKER 。")).join()).not.toContain("MARKER");
});
