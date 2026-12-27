import { describe, expect, it } from "vitest";
import { changedLines, codeLines, untouchedLines } from "../changed-lines.ts";

describe("the lines that a diff adds or changes", () => {
  it("reads the new side of every hunk", () => {
    const text = "diff --git a/a b/a\n--- a/a\n+++ b/a\n@@ -1 +1 @@\n-x\n+y\n@@ -4,2 +4,0 @@ f\n-a\n-b\n@@ -9,0 +8,3 @@\n+a\n+@@ -1 +70 @@\n+c\n";
    expect([...changedLines(text)]).toEqual([1, 8, 9, 10]);
    expect([...changedLines("")]).toEqual([]);
    expect([...changedLines("@@ -10,12 +12,10 @@\n")]).toEqual([12, 13, 14, 15, 16, 17, 18, 19, 20, 21]);
  });
});

describe("the lines that hold code", () => {
  it.each([
    ["an empty line", "a;\n\nb;\n", [1, 3]],
    ["a comment on its own", "// x\na; // y\n/* a\n * b\n */\n/** c */\nb;\n", [2, 7]],
    ["a line that only looks like a comment", "const a = 2\n  * 3;\nconst b = `\n// x\n`;\n", [1, 2, 3, 4, 5]],
    ["the last line without an end", "a;\n// x", [1]],
  ])("reads %s", (_name, source, lines) => {
    expect([...codeLines(source)]).toEqual(lines);
  });
});

describe("the changed lines that no change starts on", () => {
  const source = "const f = () => {\n  // a comment\n  g();\n  h(1 > 2);\n};\nexport { f };\n";
  const all = "@@ -0,0 +1,6 @@\n";

  it("lists the lines of code with no change that starts on them", () => {
    expect(untouchedLines(source, all, [1, 4])).toEqual([3, 5, 6]);
    expect(untouchedLines(source, all, [1, 3, 4, 5, 6])).toEqual([]);
  });

  it("lists only changed lines", () => {
    expect(untouchedLines(source, "@@ -3 +3 @@\n", [1])).toEqual([3]);
    expect(untouchedLines(source, "@@ -4 +4 @@\n", [1, 4])).toEqual([]);
  });
});
