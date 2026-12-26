import { describe, expect, it } from "vitest";
import { gitBoundaryRows as rows } from "../../../git-boundaries.table.ts";
import { check } from "../check.ts";
import { checkAll, greenSnapshot, withFile, withoutFile } from "./fixtures.ts";

const run = "tools/arch/src/run.ts";
const declared = ["tools/arch/src/node-io.ts", "tools/metrics/src/history.ts"];
const snapshot = greenSnapshot();
const find = (path: string, source: string) =>
  checkAll(withFile(snapshot, path, source)).map((f) => [f.check, f.path]);

describe.each(["child_process", "node:child_process"])("direct references to %s", (name) => {
  const q = JSON.stringify(name);
  const sources = [`import ${q}`, `import type {ChildProcess} from ${q}`, `export {spawn} from ${q}`, `void import(${q})`, `type A = typeof import(${q})`];

  describe.each(sources)("%s", (source) => {
    it.each([run, "tools/gate/src/node-io.ts", "tools/arch/src/node-io.tsx"])("flags the undeclared path %s once", (path) => {
      expect(find(path, source)).toEqual([["tools-git-boundary", path]]);
    });

    it.each(declared)("allows the exact declared path %s", (path) => {
      expect(find(path, source)).toEqual([]);
    });
  });

  describe.each([`require(${q})`, `import cp = require(${q})`])("%s", (source) => {
    it.each([run, ...declared])("reports only require-used on %s", (path) => {
      expect(find(path, source)).toEqual([["require-used", path]]);
    });
  });
});

it("allows node:path outside a boundary", () => {
  expect(find(run, 'import "node:path"')).toEqual([]);
});

it("ignores child_process imports under __tests__", () => {
  expect(find("tools/arch/src/__tests__/helper.ts", 'import "child_process"')).toEqual([]);
});

describe("git boundary declarations", () => {
  const path = rows[0].path;
  const paths = Object.keys(snapshot);
  const others = paths.filter((p) => p !== path);
  const missing = withoutFile(snapshot, path);

  it("accepts tracked files with bodies, including an empty body", () => {
    expect(check(snapshot, paths)).toEqual([]);
    expect(check(withFile(snapshot, path, ""), paths)).toEqual([]);
  });

  it.each(["boundary", "migrating"] as const)("flags a boundary path repeated as %s", (kind) => {
    const row = rows.find((r) => r.kind === "boundary");
    if (!row) throw new Error("expected a boundary declaration");
    expect(checkAll(snapshot)).toEqual([]);
    // Temporarily inject an invalid row into the readonly table seen by check.
    Array.prototype.push.call(rows, { ...row, kind });
    try {
      expect(checkAll(snapshot)).toContainEqual(expect.objectContaining({ check: "tools-git-boundary", path: row.path }));
    } finally {
      Array.prototype.pop.call(rows);
    }
  });

  it.each([
    { absent: "tracking list", files: snapshot, tracked: others },
    { absent: "snapshot", files: missing, tracked: paths },
    { absent: "tracking list and snapshot", files: missing, tracked: others },
  ])("flags a path absent from the $absent", ({ files, tracked }) => {
    expect(check(files, tracked)).toContainEqual(expect.objectContaining({ check: "tools-git-boundary", path }));
  });
});
