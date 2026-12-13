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

describe("brief-scope: code blocks (ST-54, brief-writing item 4)", () => {
  it.each([
    ["markdown", example],
    ["text", example.replace("```markdown", "```text")],
    ["space-terminated", example.replace("```\n", "``` \n")],
    ["tab-terminated", example.replace("```\n", "```\t\n")],
  ])("uses only the real scope after a %s example in item 3", (_case, block) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + block + "\n## 4. Scope");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
  });

  it.each(["~", "~~", "  ~", "\t~~"])("ignores a line starting with %j in item 3", (prefix) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + prefix + " example\n\n## 4. Scope");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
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
    ["opening fence", "```"],
  ])("allows trailing spaces and tabs on the %s", (_name, line) => {
    const text = briefText() + "\n```\nexample\n```\n";
    expect(check(text.replace(line + "\n", line + " \n"))).toEqual(["brief-outside other.ts"]);
    expect(check(text.replace(line + "\n", line + "\t\n"))).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["four backquotes around a scope example", example.replaceAll("```", "````")],
    ["four backquotes without a scope example", "````\nexample\n````"],
    ["a tilde fence", "~~~\nexample\n~~~"],
    ["an indented backquote fence", "  ```\nexample\n  ```"],
    ["a tab-indented backquote fence", "\t```\nexample\n\t```"],
    ["an indented four-backquote fence", "  ````\nexample\n  ````"],
    ["an indented tilde fence", "  ~~~"],
  ])("reports exactly one unreadable brief for %s in item 3", (_marker, block) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + block + "\n\n## 4. Scope");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["an indented backquote fence", "  ```"],
    ["an indented tilde fence", "  ~~~"],
    ["a tab-indented backquote fence", "\t```"],
  ])("reports exactly one unreadable brief for %s inside a code block", (_name, line) => {
    const text = briefText() + "\n```\nexample\n" + line + "\n```\n";
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["one space", " "],
    ["two spaces", "  "],
    ["a tab", "\t"],
  ])("rejects a scope found only between fences indented by %s", (_name, indent) => {
    const text = briefText()
      .replace("## 4. Scope", "## 3. Example\n\n" + indent + "```\n## 4. Scope")
      .replace("## 5. Commits", indent + "```\n\n## 5. Commits");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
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

  it("reports exactly one unreadable brief for a code block inside item 4", () => {
    const text = briefText().replace("## 5. Commits", "```\nexample\n```\n\n## 5. Commits");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it.each([
    ["before item 4", "```\n" + briefText()],
    ["inside item 4", briefText().replace("## 5. Commits", "```\n## 5. Commits")],
    ["after item 4", briefText() + "\n```\nexample\n"],
    ["with text on the closing line", briefText() + "\n```\nexample\n```text\n"],
    ["with four backquotes on the closing line", briefText() + "\n```\nexample\n````\n"],
  ])("reports exactly one unreadable brief for an unclosed code block %s", (_where, text) => {
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
  });

  it("gate judge accepts an in-scope diff with a fenced example in item 5", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo, { brief: briefText() + "\n" + example });
    const result = judged(repo, base, head);
    expect(result.code, result.out.join("\n")).toBe(0);
  });
});
