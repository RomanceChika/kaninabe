import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import type { Io } from "../main.ts";
import { greenSnapshot } from "./fixtures.ts";

/**
 * ST-111, item 1: `arch frozen` reads the record of the PR. The caller passes each record that the PR added as `--record <path>`; the
 * frozen paths pass only when exactly one record is given and its `kind` is `frozen-security-fix` (ARCH-0003: the exception of the frozen paths
 * follows the judgement of `frozen-security-fix`). Every other call is red as it always was.
 */

const FROZEN = ["legacy/x", "framework/runtime/src/y.ts"];
const WITHOUT_RECORD = ["frozen legacy/x", "frozen framework/runtime/src/y.ts", "arch frozen: 2 frozen path(s)"];

const record = (kind: unknown, id: string = "ST-900"): string => JSON.stringify({ record: 1, id, unit: id, kind, rounds: [] });
// The id (and unit) that a record at `path` rightly carries: the name of the file, so that only the rule of the path can make it red.
const idOf = (path: string): string => path.split("/").pop()!.replace(/\.(json|txt)$/, "") || "empty";

const run = (args: string[], extra: Record<string, string> = {}): { code: number; out: string[]; reads: string[] } => {
  const files: Record<string, string> = { ...greenSnapshot(), ...extra };
  const out: string[] = [];
  const reads: string[] = [];
  const io: Io = {
    tracked: () => Object.keys(files),
    read: (path) => {
      reads.push(path);
      return files[path];
    },
    write: () => undefined,
    out: (line) => void out.push(line),
  };
  return { code: main(["frozen", ...args], io), out, reads };
};

describe("arch frozen --record: the record of the PR that opens the exception", () => {
  it("is green (exit 0) and names no frozen path when the one record is of kind frozen-security-fix", () => {
    const r = run(["--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": record("frozen-security-fix") });
    expect(r.code).toBe(0);
    expect(r.out.filter((line) => line.startsWith("frozen "))).toEqual([]);
    expect(r.reads).toContain("records/ST-900.json");
  });

  it("takes the option after the paths as well", () => {
    const r = run([...FROZEN, "--record", "records/ST-900.json"], { "records/ST-900.json": record("frozen-security-fix") });
    expect(r.code).toBe(0);
  });

  it("stays red, with the output of a call without a record, when the kind is not frozen-security-fix", () => {
    for (const kind of ["stopper", "module", "gate-hotfix", "frozen-security-fix ", "Frozen-Security-Fix", "frozen-security-fix-x", "", null, 1, ["frozen-security-fix"]]) {
      const r = run(["--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": record(kind) });
      expect([JSON.stringify(kind), r.code, r.out]).toEqual([JSON.stringify(kind), 1, WITHOUT_RECORD]);
    }
  });

  it("stays red when the record has no kind", () => {
    const r = run(["--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": JSON.stringify({ record: 1, id: "ST-900", rounds: [] }) });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it.each([
    ["is not JSON", "not json"],
    ["is empty", ""],
    ["is a JSON array", '["frozen-security-fix"]'],
    ["is a JSON string", '"frozen-security-fix"'],
    ["is null", "null"],
    ["is cut off", '{"kind":"frozen-security-fix"'],
  ])("stays red, with the output of a call without a record, when the record %s", (_name, text) => {
    const r = run(["--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": text });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  /** The minimal shape of a record that opens the exception: the number `record` is 1, `id` is the text of the file name, `rounds` is an array, and `kind` is frozen-security-fix. */
  it.each([
    ["has no record number", { id: "ST-900", unit: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has the record number 2", { record: 2, id: "ST-900", unit: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has the record number as a text", { record: "1", id: "ST-900", unit: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has no id", { record: 1, unit: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has an id that is not a text", { record: 1, id: 900, unit: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has an id that is not the name of the file (ST-901 in records/ST-900.json)", { record: 1, id: "ST-901", unit: "ST-901", kind: "frozen-security-fix", rounds: [] }],
    ["has no rounds", { record: 1, id: "ST-900", unit: "ST-900", kind: "frozen-security-fix" }],
    ["has rounds that are not an array", { record: 1, id: "ST-900", unit: "ST-900", kind: "frozen-security-fix", rounds: "none" }],
    ["has rounds that are null", { record: 1, id: "ST-900", unit: "ST-900", kind: "frozen-security-fix", rounds: null }],
  ])("stays red, with the output of a call without a record, when the record of the right kind %s", (_name, body) => {
    const r = run(["--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": JSON.stringify(body) });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when the named record is not in the work tree", () => {
    const r = run(["--record", "records/ST-900.json", ...FROZEN]);
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when two records are given, though both are of kind frozen-security-fix", () => {
    const r = run(["--record", "records/ST-900.json", "--record", "records/ST-901.json", ...FROZEN], {
      "records/ST-900.json": record("frozen-security-fix"),
      "records/ST-901.json": record("frozen-security-fix", "ST-901"),
    });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when the same record is given twice (more than one is more than one)", () => {
    const r = run(["--record", "records/ST-900.json", "--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": record("frozen-security-fix") });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when one of two records is of another kind", () => {
    const r = run(["--record", "records/ST-900.json", "--record", "records/ST-901.json", ...FROZEN], {
      "records/ST-900.json": record("frozen-security-fix"),
      "records/ST-901.json": record("stopper", "ST-901"),
    });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it.each(["docs/ST-900.json", "records/a/b.json", "records/sub/ST-900.json", "records/../docs/ST-900.json", "records/ST-900.txt", "records/.json", "records/-x.json", "records/ST 900.json", "/records/ST-900.json", "./records/ST-900.json", "legacy/x"])(
    "stays red when the path %s is not a record file records/<id>.json, though its text says frozen-security-fix",
    (path) => {
      const r = run(["--record", path, ...FROZEN], { [path]: record("frozen-security-fix", idOf(path)) });
      expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
    },
  );

  it("reads no file other than the record that it is given", () => {
    const r = run(["--record", "records/ST-900.json", ...FROZEN], { "records/ST-900.json": record("frozen-security-fix"), "records/ST-1.json": record("frozen-security-fix", "ST-1") });
    expect(r.reads).not.toContain("records/ST-1.json");
  });

  it("is green with no frozen path, whatever the record says", () => {
    const r = run(["--record", "records/ST-900.json"], { "records/ST-900.json": record("stopper") });
    expect([r.code, r.out]).toEqual([0, ["arch frozen: 0 frozen path(s)"]]);
  });

  it("a call without a record is as it was: red on a frozen path, with the same lines", () => {
    const r = run(FROZEN);
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("is green with no frozen path, though the record cannot be read", () => {
    const r = run(["--record", "records/ST-900.json", "tools/arch/src/main.ts"], { "records/ST-900.json": "not json" });
    expect([r.code, r.out]).toEqual([0, ["arch frozen: 0 frozen path(s)"]]);
  });

  it("stops with exit 2 and the usage when --record has no value", () => {
    const r = run([...FROZEN, "--record"]);
    expect(r.code).toBe(2);
    expect(r.out[0]).toMatch(/^usage: arch check/);
  });

  it("still stops with exit 2 when a design file is not there, record or not", () => {
    const files = greenSnapshot();
    delete files["arch/v3/gate-data.json"];
    const out: string[] = [];
    const io: Io = { tracked: () => Object.keys(files), read: (p) => (p === "records/ST-900.json" ? record("frozen-security-fix") : files[p]), write: () => undefined, out: (l) => void out.push(l) };
    expect(main(["frozen", "--record", "records/ST-900.json", ...FROZEN], io)).toBe(2);
    expect(out).toEqual(["arch: could not run (arch/v3/gate-data.json is not there)"]);
  });
});
