import { describe, expect, it } from "vitest";
import { briefScope } from "../brief-scope.ts";
import { RECORD, repos } from "../collect/__tests__/repo.ts";
import { BRIEF, briefText, judged, pr, tables } from "./judge-repo.ts";
import { brief, input } from "./support.ts";

const make = repos();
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

  it.each(["~", "~~", "  ~", "\t~~", "~ example", "~~ example"])("ignores %j in item 3", (line) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + line + "\n\n## 4. Scope");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["a lone CR in item 5", briefText() + "one\rtwo\n"],
    ["a CRLF line ending in item 5", briefText() + "example\r\n"],
    ["CRLF throughout", briefText().replaceAll("\n", "\r\n")],
  ])("reports exactly one unreadable brief for %s", (_name, text) => {
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["full-width space", "\u3000"],
    ["non-breaking space", "\u00a0"],
    ["form feed", "\f"],
  ])("rejects a trailing %s on the named key", (_name, suffix) => {
    const text = briefText().replace("- named:\n", "- named:" + suffix + "\n");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each(["  ", "\t"])("allows a line containing only %j in item 4", (whitespace) => {
    const text = briefText().replace("- named:\n\n", "- named:\n" + whitespace + "\n");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["scope heading", "## 4. Scope"],
    ["may change line", "- may change: `tools/gate/src/**`, `README.md`"],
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
