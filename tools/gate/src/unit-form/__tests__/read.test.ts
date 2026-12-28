import { describe, expect, it } from "vitest";
import { holdsAt, readForm } from "../read.ts";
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
    ["a comment", "stops:", "# 背景の説明\nstops:"],
    ["a comment after a value", "parent: 398", "parent: 398 # 背景"],
    ["a text over several lines", `- ${GOAL}`, "- |\n    一行目\n    二行目"],
    ["a quoted value", `- ${GOAL}`, `- "${GOAL}"`],
    ["an anchor", `- ${GOAL}`, `- &a ${GOAL}`],
    ["a second document", BRIEF, `${BRIEF}---\nfacts: 1\n`],
    ["a stop of more than 40 characters", "隣の module の public API を変えないと進めない", "あ".repeat(41)],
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
    ["the decided text itself", "view の列の順", "あ".repeat(41)],
    ["a question in words", "questions: []", "questions:\n  - at: 列の順をだれが決めるか"],
    ["a question about a key that is not asked about", "questions: []", "questions:\n  - at: parent"],
    ["a section with a long number", "#7.2", "#7.12345"],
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

/** Sentences, code, tables, quotations, numbers, labels, commands, comments, marks that cannot be seen, letters of other scripts, words of YAML, and what is too long. */
it.each([
    "あ".repeat(61), "結果を作れる。例も書く", "表を作る！次に消す", "It is built. It is tested", "`toSql` を足す", "toSql(): string を足す", "列 | 型 | 例", "「作る」と\"書く\"", "test は 193 件ある", "test は １９３ 件ある", `作\u200bる`, `作る\u{e0041}`, "\u3164\u3164",
    "作\u2800る", "…", "true", "作る # 背景", "作る: 背景", "- 作る", "事実:古い 理由:遅い 手順:読む", "手順：読む", "表を作る۔次に消す", "check(a,b)を足す", "合計は 12,34,56 である", "npm run v3:test を回す", "v2.10 に上げる", "読む - 直す", "читать", "ﾃｽﾄを足す", "作\u0301る", "作\u00a0る",
    "㌔".repeat(61),
])("takes no goal %j", (text) => {
  expect(errorsOf("brief", swapped(BRIEF, GOAL, text))).not.toEqual([]);
});

it("reads a text of kana, kanji and letters, and a question about a key", () => {
  expect(errorsOf("brief", swapped(BRIEF, GOAL, "read-only の view、列の順、ヶ所と々が合う"))).toEqual([]);
  expect(errorsOf("plan", swapped(PLAN, "questions: []", "questions:\n  - at: scope.touches[1]\n  - at: done_when[0].check"))).toEqual([]);
});

it("takes so many characters of text in a brief and not one more", () => {
  const brief = swapped(swapped(BRIEF, GOAL, ["あ", "い", "う"].map((one) => one.repeat(60)).join("\n  - ")), "隣の module の public API を変えないと進めない", `${"え".repeat(40)}\n  - ${"お".repeat(20)}`);
  expect([brief, brief.replace("お", "おお")].map((text) => errorsOf("brief", text))).toEqual([[], ["(top): 241 characters of text, at most 240"]]);
});

it("tells whether a file holds something at a key", () => {
  for (const at of ["goal[0]", "scope.not_ours[0]", "stops[0]", "scope.touches"]) expect(holdsAt("brief", BRIEF, at)).toBe(true);
  for (const at of ["goal[2]", "scope.not_ours[11]", "stops[4]", "parent", "goal[0].x"]) expect(holdsAt("brief", BRIEF, at)).toBe(false);
  expect(holdsAt("plan", PLAN, "design_changes[0].decides")).toBe(true);
  for (const at of ["design_changes[7].decides", "done_when[11].check"]) expect(holdsAt("plan", PLAN, at)).toBe(false);
  expect(holdsAt("brief", "x", "goal[0]")).toBe(false);
});

it("takes no longer for a path that only just does not fit", () => {
  const started = performance.now();
  for (const path of [`a${"/**".repeat(50)}!`, `a${"/**".repeat(3)}/b`, `a/${"*a".repeat(25)}b`]) expect(errorsOf("brief", swapped(BRIEF, "compiler/emit/src/view/", path))).toHaveLength(1);
  expect(performance.now() - started).toBeLessThan(1000);
});

it("never repeats the text that it refuses", () => {
  expect(errorsOf("brief", swapped(BRIEF, GOAL, "MARKER 。")).join()).not.toContain("MARKER");
});
