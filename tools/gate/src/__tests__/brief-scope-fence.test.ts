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
  ])("uses only the real scope after a %s example in item 3", (_language, block) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + block + "\n## 4. Scope");
    expect(check(text)).toEqual(["brief-outside other.ts"]);
  });

  it.each([
    ["four backquotes around a scope example", example.replaceAll("```", "````")],
    ["four backquotes without a scope example", "````\nexample\n````"],
    ["a tilde fence", "~~~\nexample\n~~~"],
    ["a duplicate scope heading between indented backquotes", "  ```\n  ## 4. Scope\n  - may change: `other.ts`\n  ```"],
  ])("reports exactly one unreadable brief for %s in item 3", (_marker, block) => {
    const text = briefText().replace("## 4. Scope", "## 3. Example\n\n" + block + "\n\n## 4. Scope");
    expect(check(text)).toEqual([`brief-unreadable ${BRIEF}`]);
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
    ["with trailing whitespace on the closing line", briefText() + "\n```\nexample\n``` \n"],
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
