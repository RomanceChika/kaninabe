import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { judgeFiles, readReport } from "../report.ts";
import { reportOf } from "./support.ts";
import type { Mutant } from "./support.ts";

const engine = readFileSync(new URL("../../fixtures/engine-report.json", import.meta.url), "utf8");
const ENGINE = ["compare", "fire", "guard", "instant", "truth"].map((name) => `packages/runtime/src/engine/${name}.ts`);
const at = (name: string): string => `packages/runtime/src/engine/${name}.ts`;
const FALSE = { mutatorName: "ConditionalExpression", after: "false", status: "Survived", count: 1 };

/** Counted by hand in the report of a run on the engine: 13 changes, two of them alike. */
const ENGINE_ROWS = [
  { path: at("compare"), line: 26, mutatorName: "UnaryOperator", before: "-1", after: "+1", status: "Survived", count: 1 },
  { path: at("compare"), line: 33, mutatorName: "EqualityOperator", before: "a < b", after: "a <= b", status: "Survived", count: 1 },
  { path: at("guard"), line: 27, before: "left === undefined", ...FALSE },
  { path: at("guard"), line: 27, before: "left === undefined || right === undefined", ...FALSE },
  { path: at("guard"), line: 27, before: "right === undefined", ...FALSE },
  { path: at("guard"), line: 27, mutatorName: "LogicalOperator", before: "left === undefined || right === undefined", after: "left === undefined && right === undefined", status: "Survived", count: 1 },
  { path: at("guard"), line: 34, before: "value === undefined", ...FALSE },
  { path: at("guard"), line: 43, before: "node.as === undefined", ...FALSE },
  { path: at("guard"), line: 43, mutatorName: "LogicalOperator", before: '!("as" in node) || node.as === undefined', after: '!("as" in node) && node.as === undefined', status: "Survived", count: 1 },
  { path: at("guard"), line: 48, mutatorName: "StringLiteral", before: '"unknown"', after: '""', status: "Survived", count: 1 },
  { path: at("instant"), line: 14, mutatorName: "ArrayDeclaration", before: "[]", after: '["Stryker was here"]', status: "Survived", count: 1 },
  { path: at("instant"), line: 14, mutatorName: "StringLiteral", before: '"0"', after: '""', status: "Survived", count: 2 },
];

describe("the report of a real run", () => {
  it("gives the list that was counted by hand", () => {
    const { ran, notRun, rows, left, timedOut } = judgeFiles(readReport(engine), ENGINE);
    expect(rows).toEqual(ENGINE_ROWS);
    expect([ran.map((f) => f.path), notRun, left, timedOut]).toEqual([ENGINE, [], 13, 0]);
  });

  it("gives one more row when one more change is left", () => {
    const [head = "", ...tail] = engine.split('"status": "Killed"');
    const more = `${head}"status": "Survived"${tail.join('"status": "Killed"')}`;
    const { rows, left } = judgeFiles(readReport(more), ENGINE);
    expect([rows.length, left]).toEqual([13, 14]);
  });
});

const PATH = "packages/x/src/a.ts";
const SOURCE = "ab\ncd\nef\n";
const judge = (mutants: readonly Mutant[]) => judgeFiles(readReport(reportOf({ [PATH]: SOURCE }, { [PATH]: mutants })), [PATH]);
const KILLED: Mutant = { line: 1, status: "Killed" };

describe("what is left", () => {
  it.each(["Survived", "NoCoverage", "RuntimeError", "CompileError", "Ignored", "Pending", "X"])("counts a change that is %s", (status) => {
    const { rows, left, timedOut, count } = judge([KILLED, { line: 2, status }]);
    expect(rows).toEqual([{ path: PATH, line: 2, mutatorName: "StringLiteral", before: "c", after: '""', status, count: 1 }]);
    expect([count, left, timedOut]).toEqual([2, 1, 0]);
  });

  it("does not count one that ran out of time, but lists it", () => {
    const { rows, left, timedOut } = judge([KILLED, { line: 2, status: "Timeout" }]);
    expect([rows.map((r) => r.status), left, timedOut]).toEqual([["Timeout"], 0, 1]);
  });

  it("neither counts nor lists one that a test turned red", () => {
    const { rows, left } = judge([KILLED, { ...KILLED, line: 2 }]);
    expect([rows, left]).toEqual([[], 0]);
  });

  it("puts changes that are alike in all six fields into one row, and only those", () => {
    const twin: Mutant = { line: 2, status: "Survived" };
    const { rows, left } = judge([twin, { ...twin, replacement: "`x`" }, twin]);
    expect([rows.map((r) => [r.after, r.count]), left]).toEqual([[['""', 2], ["`x`", 1]], 3]);
    const apart = judge([twin, { ...twin, status: "NoCoverage" }, { ...twin, line: 1 }, { ...twin, mutatorName: "Z" }, { ...twin, columns: [2, 3] }]);
    expect(apart.rows.map((r) => r.count)).toEqual([1, 1, 1, 1, 1]);
  });

  it("orders the lines as numbers", () => {
    const many = Array.from({ length: 11 }, (_, i) => i + 1);
    const text = reportOf({ [PATH]: "a\n".repeat(11) }, { [PATH]: [...many].reverse().map((line) => ({ line, status: "Survived" })) });
    expect(judgeFiles(readReport(text), [PATH]).rows.map((r) => r.line)).toEqual(many);
  });

  it("reads the text before a change over more than one line", () => {
    const text = JSON.stringify({ files: { [PATH]: { source: SOURCE, mutants: [{ mutatorName: "BlockStatement", status: "Survived", location: { start: { line: 1, column: 2 }, end: { line: 3, column: 2 } } }] } } });
    expect(judgeFiles(readReport(text), [PATH]).rows[0]).toMatchObject({ before: "b\ncd\ne", after: "" });
  });
});

describe("a file without a verdict", () => {
  it.each<[string, readonly Mutant[], string]>([
    ["nothing that can be changed", [], "変えられる所が無いか、Stryker の報告に載っていない"],
    ["no test that reaches it", [{ line: 1, status: "NoCoverage" }, { line: 2, status: "NoCoverage" }], "判定の出た変更が無い(NoCoverage 2)"],
    ...["RuntimeError", "CompileError", "Ignored", "X"].map((status): [string, readonly Mutant[], string] => [`only changes that are ${status}`, [{ line: 1, status }], `判定の出た変更が無い(${status} 1)`]),
    ["only changes that ran out of time", [{ line: 1, status: "Timeout" }, { line: 2, status: "NoCoverage" }], "判定の出た変更が無い(NoCoverage 1、Timeout 1)"],
  ])("is not run when it has %s", (_name, mutants, reason) => {
    expect(judge(mutants)).toEqual({ ran: [], notRun: [{ path: PATH, reason }], rows: [], count: 0, left: 0, timedOut: 0 });
  });

  it("is not run when the report does not name it, and does not hide the file next to it", () => {
    const text = reportOf({ [PATH]: SOURCE }, { [PATH]: [KILLED, { line: 2, status: "NoCoverage" }, { line: 3, status: "Timeout" }] });
    const { ran, notRun } = judgeFiles(readReport(text), ["packages/x/src/types.ts", PATH]);
    expect(ran).toEqual([{ path: PATH, lines: [1, 2, 3] }]);
    expect(notRun).toEqual([{ path: "packages/x/src/types.ts", reason: "変えられる所が無いか、Stryker の報告に載っていない" }]);
  });
});

describe("a report that cannot be read", () => {
  it.each(["", "{", "{}", '{"files":[]}', '{"files":{"a.ts":{"source":"","mutants":[{"status":"Killed"}]}}}'])("stops at %j", (text) => {
    expect(() => readReport(text)).toThrow();
  });
});
