import { describe, expect, it } from "vitest";
import { briefScope } from "../brief-scope.ts";
import { MARKER, RECORD, repos } from "../collect/__tests__/repo.ts";
import { BRIEF, briefText, judged, pr, tables } from "./judge-repo.ts";
import { brief, input, show } from "./support.ts";

const make = repos();
const mayChange = "- may change: `tools/gate/src/**`, `README.md`";
const dataRow = `| ${BRIEF} | add | ${MARKER} |`;
const example = [
  "```markdown",
  "## 4. Scope",
  "- may change: `other.ts`",
  "- may change: none",
  "| other.ts | add | example |",
  "```",
  "",
].join("\n");

const check = (text: string): string[] => {
  const paths = [BRIEF, RECORD, "tools/gate/src/a.ts", "other.ts"];
  const changes = paths.map((path) => ({ path, status: "A" as const }));
  return brief(briefScope(input({ kind: "stopper", unit: "ST-99", paths, briefScope: { text, changes } })));
};

describe("brief-scope: fences and whitespace (ST-54, brief-writing item 4)", () => {
  it.each([
    "x\u0085", "x\u0085 ", "x\u0085\t", "x\u0085 \t", "\u0085",
    "\u0085```", "\u0085~~~", "\ufeff```", "\ufeff~~~",
    "x\ufeff", "x\u2028", "\u00a0```", "\u3000~~~",
  ].map((line) => [show(line), line] as const))("reports exactly one unreadable brief for %s", (_name, line) => {
    expect(check(briefText() + line + "\n")).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["three backquotes", "```"],
    ["four backquotes", "````"],
    ["three tildes", "~~~"],
    ["four tildes with text", "~~~~text"],
    ["a closed example", example],
    ["a closed block with plain text", "```\nexample\n```"],
    ["space-indented backquotes", "  ```"],
    ["tab-indented backquotes", "\t```"],
    ["space-indented tildes", "  ~~~"],
    ["tab-indented tildes", "\t~~~"],
    ["indented backquotes inside an example", "```\n  ```\n```"],
    ["indented tildes inside an example", "```\n\t~~~\n```"],
  ])("reports exactly one unreadable brief for %s in item 3", (_name, lines) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + lines + "\n\n## 4. Scope");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each(["```", "````", "~~~"])("rejects %j inside and after item 4", (line) => {
    const text = briefText().replace("## 5. Commits", line + "\n## 5. Commits");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
    expect(check(briefText() + line + "\n")).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    "x\u0085y", "x\ufeffy", "\u0085x", "\ufeffx", " `", "\t``", "\u0085``", "\u0085~~",
    "~", "~~", "  ~", "\t~~", "~ example", "~~ example", "``x", "see a ``` b", "x ~~~ y",
  ].map((line) => [show(line), line] as const))("ignores %s in item 3", (_name, line) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + line + "\n\n## 4. Scope");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
  });

  it.each(["```", "~~~"])("allows %j at the end of may change prose in item 5", (marker) => {
    expect(check(briefText() + "- may change: see " + marker + "\n")).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["a lone CR in item 5", briefText() + "one\rtwo\n"],
    ["a CRLF line ending in item 5", briefText() + "example\r\n"],
    ["CRLF throughout", briefText().replaceAll("\n", "\r\n")],
  ])("reports exactly one unreadable brief for %s", (_name, text) => {
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  describe.each([
    ["named key", briefText(), "- named:"],
    ["item 5 prose", briefText() + "note\n", "note"],
    ["item 3 prose", briefText().replace("## 4. Scope", "## 3. Example\nx\n\n## 4. Scope"), "x"],
    ["table data row", briefText(), dataRow],
    ["may change line", briefText(), mayChange],
  ])("%s", (_name, text, line) => {
    it.each([
      ["full-width space", "\u3000"],
      ["non-breaking space", "\u00a0"],
      ["form feed", "\u000c"],
      ["vertical tab", "\u000b"],
      ["CR", "\r"],
    ])("rejects a trailing %s", (_character, suffix) => {
      const invalid = text.replace("\n" + line + "\n", "\n" + line + suffix + "\n");
      expect(check(invalid)).toEqual([`brief-unreadable ${BRIEF}`]);
    });
  });

  it.each(["  ", "\t", " \t"])("allows a line containing only %j in item 4", (whitespace) => {
    const text = briefText().replace("- named:\n\n", "- named:\n" + whitespace + "\n");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["scope heading", "## 4. Scope"],
    ["may change line", mayChange],
    ["must not change line", `- must not change: \`${MARKER}/**\`, \`tools/gate/src/__tests__/outside.test.ts\``],
    ["table data row", dataRow],
    ["named key", "- named:"],
    ["table header row", "| path | change | why named |"],
  ])("allows trailing spaces and tabs on the %s", (_name, line) => {
    const text = briefText();
    expect(check(text.replace(line + "\n", line + " \n"))).toEqual(["brief-outside other.ts"]);
    expect(check(text.replace(line + "\n", line + "\t\n"))).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["heading", /^## 4\./m],
    ["key lines", /^- (?:may change|must not change|named):/gm],
    ["table rows", /^\|/gm],
  ])("reports exactly one unreadable brief for indentation of the %s", (_name, pattern) => {
    expect(check(briefText().replace(pattern, "  $&"))).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["key line", "  - may change: `other.ts`"],
    ["plain line", "  note"],
    ["table row", "\t| other.ts | add | x |"],
  ])("reports exactly one unreadable brief for an extra indented %s in item 4", (_name, line) => {
    const text = briefText().replace("\n\n## 5. Commits", "\n" + line + "\n\n## 5. Commits");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["heading", "  ## 4. Scope"],
    ["key line", "  - may change: `other.ts`"],
    ["table row", "  | other.ts | add | x |"],
  ])("ignores an indented %s in item 5", (_name, line) => {
    expect(check(briefText() + line + "\n")).toEqual(["brief-outside other.ts"]);
  });

  it("allows a nested list line in item 5", () => {
    expect(check(briefText() + "  - nested item\n")).toEqual(["brief-outside other.ts"]);
  });

  it("gate judge rejects an in-scope diff with a fenced example in item 5", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { brief: briefText() + "\n" + example });
    const result = judged(repo, base, head);
    expect(result.code, result.out.join("\n")).toBe(1);
    expect(result.out.join("\n")).toContain("brief-unreadable");
  });
});
