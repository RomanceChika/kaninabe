import { describe, expect, it } from "vitest";
import { readChanges, sortPaths } from "../targets.ts";

const listed = (path: string): boolean => path.startsWith("packages/") || path.startsWith("tools/gate/") || path.startsWith("framework/");
const sorted = (text: string) => sortPaths(readChanges(text), listed);

describe("the paths of the diff", () => {
  it("reads one status and one path at a time, whatever the path holds", () => {
    expect(readChanges("A\0a b.ts\0D\0c\td\ne.ts\0")).toEqual([{ path: "a b.ts", isDeleted: false }, { path: "c\td\ne.ts", isDeleted: true }]);
    expect(readChanges("")).toEqual([]);
  });

  it("stops at a list that is cut short", () => {
    expect(() => readChanges("A\0a.ts\0M\0")).toThrow("差分");
    expect(() => readChanges("A\0a.ts")).toThrow("差分");
  });
});

describe("which path is run", () => {
  it("runs a listed TypeScript file and leaves out a path that is not listed", () => {
    expect(sorted("M\0packages/x/src/a.ts\0M\0docs/a.md\0M\0compiler/a.ts\0")).toEqual({ run: ["packages/x/src/a.ts"], notRun: [] });
  });

  it.each([
    ["D\0packages/x/src/a.ts\0", "消した"],
    ["D\0packages/x/src/__tests__/a.test.ts\0", "消した"],
    ["M\0packages/x/src/__tests__/support.ts\0", "test の file"],
    ["M\0packages/x/src/a.test.ts\0", "test の file"],
    ["M\0packages/x/src/a.sql\0", "`.ts` でない"],
    ["M\0packages/x/src/a.tsx\0", "`.ts` でない"],
    ["M\0tools/gate/src/a.ts\0", "流す木の外"],
    ["M\0framework/runtime/src/a.ts\0", "流す木の外"],
  ])("says why %j is not run", (text, reason) => {
    expect(sorted(text)).toEqual({ run: [], notRun: [{ path: text.split("\0")[1], reason }] });
  });

  it("runs the two other trees too, and no folder whose name only starts like one", () => {
    const text = "A\0compiler/a.ts\0A\0conformance/a.ts\0A\0packages.ts\0A\0packagesx/a.ts\0";
    expect(sortPaths(readChanges(text), () => true)).toEqual({
      run: ["compiler/a.ts", "conformance/a.ts"],
      notRun: [{ path: "packages.ts", reason: "流す木の外" }, { path: "packagesx/a.ts", reason: "流す木の外" }],
    });
  });

  it("shows the old path of a file that moved out of the table, and runs the new path of one that moved inside it", () => {
    expect(sorted("D\0packages/x/src/a.ts\0A\0docs/a.ts\0")).toEqual({ run: [], notRun: [{ path: "packages/x/src/a.ts", reason: "消した" }] });
    expect(sorted("D\0packages/x/src/a.ts\0A\0packages/y/src/a.ts\0")).toEqual({ run: ["packages/y/src/a.ts"], notRun: [{ path: "packages/x/src/a.ts", reason: "消した" }] });
  });
});
