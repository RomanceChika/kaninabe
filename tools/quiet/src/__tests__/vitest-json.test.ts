import { describe, expect, it } from "vitest";
import { parseVitestJson } from "../parsers/vitest-json.ts";
import { fixture, lastLines, numbered, ROOT } from "./support.ts";
import type { Item, Parsed } from "./support.ts";

const parse = (capture: string, exitCode: number, sideText?: string): Parsed =>
  parseVitestJson(sideText === undefined ? { capture, exitCode, root: ROOT } : { capture, exitCode, sideText, root: ROOT });

const recorded = (name: string, exitCode: number): Parsed => parse(fixture(`vitest-${name}.txt`), exitCode, fixture(`vitest-${name}.json`));

interface Test {
  readonly fullName: string;
  readonly status: string;
  readonly failureMessages: readonly string[];
}

interface Spec {
  readonly name: string;
  readonly status: string;
  readonly message?: string;
  readonly tests?: readonly Test[];
}

const failedTest = (fullName: string, message: string): Test => ({ fullName, status: "failed", failureMessages: [message] });

/** A small report of the shape vitest writes; the recorded reports carry the real cases, this one the edges. */
const report = (passed: number, failed: number, specs: readonly Spec[]): string =>
  JSON.stringify({
    numPassedTests: passed,
    numFailedTests: failed,
    testResults: specs.map((s: Spec) => ({ name: s.name, status: s.status, message: s.message ?? "", assertionResults: s.tests ?? [] })),
  });

const allLines = (p: Parsed): string[] => p.items.flatMap((i: Item) => [i.head, ...i.lines]);

describe("the vitest-json parser: recorded runs", () => {
  it("gives the counts of a green report as summary fields", () => {
    expect(recorded("green", 0).summary).toEqual(["3 passed", "0 failed"]);
  });

  it("gives the counts of a red report", () => {
    expect(recorded("red", 1).summary).toEqual(["3 passed", "2 failed"]);
  });

  it("gives one item per failed test, and none for a file that failed only because its tests did", () => {
    const p = recorded("red", 1);
    expect(p.items.length).toBe(2);
    expect(p.items[0]?.head).toContain("reads a file inside the root");
    expect(p.items[1]?.head).toContain("writes a file outside the root");
  });

  it("heads an item with the test file relative to the root, then the full test name", () => {
    const head = recorded("red", 1).items[0]?.head ?? "";
    expect(head).toContain("src/green.test.ts");
    expect(head).not.toContain(ROOT);
    expect(head.indexOf("src/green.test.ts")).toBeLessThan(head.indexOf("reads a file inside the root"));
  });

  it("keeps at most 8 first lines of the failure message, and makes an absolute path inside the root relative", () => {
    const item = recorded("red", 1).items[0];
    expect(item?.lines[0]).toBe("Error: cannot read data/in.txt");
    expect(item?.lines.length).toBeGreaterThan(0);
    expect(item?.lines.length).toBeLessThanOrEqual(8);
    expect(item?.lines[1]).toContain("src/green.test.ts:6:50");
  });

  it("removes the root from every head and message line of the report", () => {
    expect(allLines(recorded("red", 1)).filter((l: string) => l.includes(`${ROOT}/`))).toEqual([]);
    expect(allLines(recorded("file", 1)).filter((l: string) => l.includes(`${ROOT}/`))).toEqual([]);
  });

  it("keeps a path outside the root as it is", () => {
    expect(recorded("red", 1).items[1]?.lines[0]).toBe("Error: cannot write /opt/elsewhere/out.txt");
  });

  it("gives, for a file that failed while it was collected, one item with the file and its own message", () => {
    const p = recorded("file", 1);
    expect(p.summary).toEqual(["3 passed", "0 failed"]);
    expect(p.items.length).toBe(1);
    expect(p.items[0]?.head).toContain("src/broken.test.ts");
    expect(p.items[0]?.head).not.toContain(ROOT);
    expect(p.items[0]?.lines[0]).toBe("Cannot find module './missing-module.ts' imported from src/broken.test.ts");
  });

  it("gives one item per coverage failure line of the capture, the line being the head, with no further line", () => {
    const p = recorded("coverage", 1);
    expect(p.summary).toEqual(["2 passed", "0 failed"]);
    expect(p.items).toEqual([
      { head: "ERROR: Coverage for functions (50%) does not meet global threshold (100%)", lines: [] },
      { head: "ERROR: Coverage for statements (75%) does not meet global threshold (100%)", lines: [] },
    ]);
  });
});

describe("the vitest-json parser: the report is not enough", () => {
  const forty = `${numbered("line", 40).join("\n")}\n`;
  const green = fixture("vitest-green.json");

  it("gives one item `output` with the last 30 lines of the capture when the exit code is not 0 and the report shows nothing failed", () => {
    const p = parse(forty, 1, green);
    expect(p.summary).toEqual(["3 passed", "0 failed"]);
    expect(p.items).toEqual([{ head: "output", lines: lastLines(forty, 30) }]);
  });

  it("gives no `output` item when something else was found", () => {
    expect(recorded("red", 1).items.some((i: Item) => i.head === "output")).toBe(false);
    expect(recorded("coverage", 1).items.some((i: Item) => i.head === "output")).toBe(false);
  });

  it("gives no item for a coverage line when the capture has none", () => {
    expect(parse("Coverage for lines is fine\n", 1, green).items.map((i: Item) => i.head)).toEqual(["output"]);
  });

  it("gives an empty summary and the item `report not readable` when the side text is missing", () => {
    const p = parse(forty, 1);
    expect(p.summary).toEqual([]);
    expect(p.items).toEqual([{ head: "report not readable", lines: lastLines(forty, 30) }]);
  });

  it.each([
    ["not json at all", "{this is not json"],
    ["an empty text", ""],
    ["json of another shape", '{"foo":1}'],
    ["a json array", "[]"],
    ["json null", "null"],
  ])("gives the same when the side text is %s", (_name: string, sideText: string) => {
    const p = parse(forty, 1, sideText);
    expect(p.summary).toEqual([]);
    expect(p.items).toEqual([{ head: "report not readable", lines: lastLines(forty, 30) }]);
  });
});

describe("the vitest-json parser: edges of the report", () => {
  it("orders the items: failed tests, then failed files, then coverage lines", () => {
    const side = report(1, 1, [
      { name: `${ROOT}/src/b.test.ts`, status: "failed", message: "collect failed", tests: [] },
      { name: `${ROOT}/src/a.test.ts`, status: "failed", tests: [failedTest("works", "boom")] },
    ]);
    const capture = "ERROR: Coverage for lines (1%) does not meet global threshold (100%)\n";
    const heads = parse(capture, 1, side).items.map((i: Item) => i.head);
    expect(heads.length).toBe(3);
    expect(heads[0]).toContain("src/a.test.ts");
    expect(heads[1]).toContain("src/b.test.ts");
    expect(heads[2]).toBe("ERROR: Coverage for lines (1%) does not meet global threshold (100%)");
  });

  it("gives an item for every failed test of every file, in the order of the report, and none for passed tests or passed files", () => {
    const side = report(2, 2, [
      { name: `${ROOT}/src/a.test.ts`, status: "failed", tests: [failedTest("one", "x"), { fullName: "ok", status: "passed", failureMessages: [] }, failedTest("two", "y")] },
      { name: `${ROOT}/src/c.test.ts`, status: "passed", tests: [{ fullName: "fine", status: "passed", failureMessages: [] }] },
    ]);
    expect(parse("", 1, side).items.map((i: Item) => i.head)).toEqual([expect.stringContaining("one"), expect.stringContaining("two")]);
  });

  it("keeps the whole nested name of a test", () => {
    const side = report(0, 1, [{ name: `${ROOT}/src/a.test.ts`, status: "failed", tests: [failedTest("group > inner > case", "x")] }]);
    expect(parse("", 1, side).items[0]?.head).toContain("group > inner > case");
  });

  it("removes the root only where it is followed by a slash", () => {
    const message = `at ${ROOT}/src/a.ts:1\nnear ${ROOT}ository/x.ts\nroot alone ${ROOT}`;
    const side = report(0, 1, [{ name: `${ROOT}/src/a.test.ts`, status: "failed", tests: [failedTest("t", message)] }]);
    expect(parse("", 1, side).items[0]?.lines).toEqual(["at src/a.ts:1", `near ${ROOT}ository/x.ts`, `root alone ${ROOT}`]);
  });

  it("removes every occurrence of the root in a line", () => {
    const side = report(0, 1, [{ name: `${ROOT}/src/a.test.ts`, status: "failed", tests: [failedTest("t", `${ROOT}/a.ts and ${ROOT}/b.ts`)] }]);
    expect(parse("", 1, side).items[0]?.lines).toEqual(["a.ts and b.ts"]);
  });

  it("keeps a test file outside the root as it is, in the head of a failed test and of a failed file", () => {
    const side = report(0, 1, [
      { name: "/elsewhere/x.test.ts", status: "failed", tests: [failedTest("t", "m")] },
      { name: "/elsewhere/y.test.ts", status: "failed", message: "m", tests: [] },
    ]);
    const heads = parse("", 1, side).items.map((i: Item) => i.head);
    expect(heads[0]).toContain("/elsewhere/x.test.ts");
    expect(heads[1]).toContain("/elsewhere/y.test.ts");
  });

  it("keeps at most 8 lines of a long failure message, from its start, and of a long message of a failed file", () => {
    const long = numbered("msg", 50).join("\n");
    const side = report(0, 1, [
      { name: `${ROOT}/src/a.test.ts`, status: "failed", tests: [failedTest("t", long)] },
      { name: `${ROOT}/src/b.test.ts`, status: "failed", message: long, tests: [] },
    ]);
    for (const item of parse("", 1, side).items) {
      expect(item.lines.length).toBeGreaterThan(0);
      expect(item.lines.length).toBeLessThanOrEqual(8);
      expect(item.lines).toEqual(numbered("msg", item.lines.length));
    }
  });

  it("reads the counts from the report, not from the capture", () => {
    expect(parse("Tests  9 passed (9)\n", 0, report(194, 0, [])).summary).toEqual(["194 passed", "0 failed"]);
  });
});
