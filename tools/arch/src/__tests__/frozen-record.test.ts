import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import type { Io } from "../main.ts";
import { greenSnapshot } from "./fixtures.ts";

/**
 * ST-111, item 1: `arch frozen` reads the record of the PR. The arguments are read from the start: when one or more pairs `--record <value>` come first
 * and a lone `--` follows the last pair, and only then, the values are the records that the PR added and every word after the `--` is a path (a path named
 * `--record`, or `--`, included). Every other list of arguments has no option: every word is a path, as it was before records were passed (a call without
 * `--`, a list that does not start with `--record`, a `--record` with no value or with no `--` after the pairs). The frozen paths pass only when exactly one
 * record is given and its `kind` is `frozen-security-fix` (ARCH-0003: the exception of the frozen paths follows the judgement of `frozen-security-fix`).
 * Every other call is red as it always was; a word of a pair is not counted as a path.
 */

const FROZEN = ["legacy/x", "framework/runtime/src/y.ts"];
const WITHOUT_RECORD = ["frozen legacy/x", "frozen framework/runtime/src/y.ts", "arch frozen: 2 frozen path(s)"];

const record = (kind: unknown, id: string = "ST-900"): string => JSON.stringify({ record: 1, id, kind, rounds: [] });
// The ids that a record at a mutated `path` may carry, so that only the rule of the path can make it red whichever way an implementation reads the id:
// (1) the last name of the path without a trailing ".json", (2) the id of the path before the mutation, (3) the path without a leading "records/" and a trailing ".json".
const idsOf = (path: string, before: string): string[] => [
  ...new Set([(path.split("/").at(-1) ?? "").replace(/\.json$/, ""), before, path.replace(/^records\//, "").replace(/\.json$/, "")]),
];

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

/** The arguments of a call that gives the records (each as a pair), then `--`, then the paths. */
const via = (records: string[], paths: string[]): string[] => [...records.flatMap((r) => ["--record", r]), "--", ...paths];

describe("arch frozen --record: the record of the PR that opens the exception", () => {
  it("is green (exit 0) and names no frozen path when the one record is of kind frozen-security-fix", () => {
    const r = run(via(["records/ST-900.json"], FROZEN), { "records/ST-900.json": record("frozen-security-fix") });
    expect(r.code).toBe(0);
    expect(r.out.filter((line) => line.startsWith("frozen "))).toEqual([]);
    expect(r.reads).toContain("records/ST-900.json");
  });

  it("stays red, with the output of a call without a record, when the kind is not frozen-security-fix", () => {
    for (const kind of ["stopper", "module", "gate-hotfix", "frozen-security-fix ", "Frozen-Security-Fix", "frozen-security-fix-x", "", null, 1, ["frozen-security-fix"]]) {
      const r = run(via(["records/ST-900.json"], FROZEN), { "records/ST-900.json": record(kind) });
      expect([JSON.stringify(kind), r.code, r.out]).toEqual([JSON.stringify(kind), 1, WITHOUT_RECORD]);
    }
  });

  it("stays red when the record has no kind", () => {
    const r = run(via(["records/ST-900.json"], FROZEN), { "records/ST-900.json": JSON.stringify({ record: 1, id: "ST-900", rounds: [] }) });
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
    const r = run(via(["records/ST-900.json"], FROZEN), { "records/ST-900.json": text });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  /** The minimal shape of a record that opens the exception: the number `record` is 1, `id` is the text of the file name, `rounds` is an array, and `kind` is frozen-security-fix. */
  it.each([
    ["has no record number", { id: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has the record number 2", { record: 2, id: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has the record number as a text", { record: "1", id: "ST-900", kind: "frozen-security-fix", rounds: [] }],
    ["has no id", { record: 1, kind: "frozen-security-fix", rounds: [] }],
    ["has an id that is not a text", { record: 1, id: 900, kind: "frozen-security-fix", rounds: [] }],
    ["has an id that is not the name of the file (ST-901 in records/ST-900.json)", { record: 1, id: "ST-901", kind: "frozen-security-fix", rounds: [] }],
    ["has no rounds", { record: 1, id: "ST-900", kind: "frozen-security-fix" }],
    ["has rounds that are not an array", { record: 1, id: "ST-900", kind: "frozen-security-fix", rounds: "none" }],
    ["has rounds that are null", { record: 1, id: "ST-900", kind: "frozen-security-fix", rounds: null }],
  ])("stays red, with the output of a call without a record, when the record of the right kind %s", (_name, body) => {
    const r = run(via(["records/ST-900.json"], FROZEN), { "records/ST-900.json": JSON.stringify(body) });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when the named record is not in the work tree", () => {
    const r = run(via(["records/ST-900.json"], FROZEN));
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when two records are given, though both are of kind frozen-security-fix", () => {
    const r = run(via(["records/ST-900.json", "records/ST-901.json"], FROZEN), {
      "records/ST-900.json": record("frozen-security-fix"),
      "records/ST-901.json": record("frozen-security-fix", "ST-901"),
    });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when the same record is given twice (more than one is more than one)", () => {
    const r = run(via(["records/ST-900.json", "records/ST-900.json"], FROZEN), { "records/ST-900.json": record("frozen-security-fix") });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("stays red when one of two records is of another kind", () => {
    const r = run(via(["records/ST-900.json", "records/ST-901.json"], FROZEN), {
      "records/ST-900.json": record("frozen-security-fix"),
      "records/ST-901.json": record("stopper", "ST-901"),
    });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  /**
   * The closed property of the path: the paths that open the exception are exactly ^records/<id>.json$ where <id> starts with a letter or a digit and
   * goes on with letters, digits and "-" only. (a) Every allowed path is green. (b) Every one-step mutation of an allowed path is red, once for each id
   * that the record at the mutated path may carry (see idsOf), so that an implementation that takes the id from a capture is held as well as one that does not.
   */
  const ALLOWED_IDS = ["ST-900", "a1", "A-b-9", "9", "x", "a--b", "ST-1234"];
  it.each(ALLOWED_IDS)("is green for the allowed path records/%s.json with a record whose id is %s", (id) => {
    const path = `records/${id}.json`;
    const r = run(via([path], FROZEN), { [path]: record("frozen-security-fix", id) });
    expect([r.code, r.out.filter((line) => line.startsWith("frozen "))]).toEqual([0, []]);
  });

  const MUTATIONS: [string, (id: string) => string][] = [
    ["a letter after the extension", (id) => `records/${id}.jsonx`],
    ["a newline after the extension", (id) => `records/${id}.json\n`],
    ["a slash after the extension", (id) => `records/${id}.json/`],
    ["a second extension", (id) => `records/${id}.json.json`],
    ["the extension dropped", (id) => `records/${id}`],
    ["the extension cut (.js)", (id) => `records/${id}.js`],
    ["another extension (.txt)", (id) => `records/${id}.txt`],
    ["the extension in capitals", (id) => `records/${id}.JSON`],
    ["the folder in a capital", (id) => `Records/${id}.json`],
    ["the folder in capitals", (id) => `RECORDS/${id}.json`],
    ["another folder", (id) => `docs/${id}.json`],
    ["a folder before records", (id) => `docs/records/${id}.json`],
    ["a letter before records", (id) => `xrecords/${id}.json`],
    ["a letter after records", (id) => `recordsx/${id}.json`],
    ["a subfolder", (id) => `records/sub/${id}.json`],
    ["a doubled slash", (id) => `records//${id}.json`],
    ["a leading slash", (id) => `/records/${id}.json`],
    ["a leading ./", (id) => `./records/${id}.json`],
    ["a .. step", (id) => `records/../${id}.json`],
    ["a .. step inside", (id) => `records/${id}/../${id}.json`],
    ["a .. step to another folder", (id) => `records/../docs/${id}.json`],
    ["an empty id", () => "records/.json"],
    ["a leading _", (id) => `records/_${id}.json`],
    ["a _ inside", (id) => `records/${id}_x.json`],
    ["a leading .", (id) => `records/.${id}.json`],
    ["a . inside", (id) => `records/${id}.x.json`],
    ["a leading space", (id) => `records/ ${id}.json`],
    ["a space inside", (id) => `records/${id} x.json`],
    ["a trailing space before the extension", (id) => `records/${id} .json`],
    ["a leading -", (id) => `records/-${id}.json`],
    ["only a -", () => "records/-.json"],
    ["a non-ASCII letter", (id) => `records/${id}é.json`],
    ["a backslash", (id) => `records/${id}\\x.json`],
    ["a letter after .json without a dot (xjson)", (id) => `records/${id}xjson`],
    ["no records/ folder", (id) => `${id}.json`],
    ["records without the slash", (id) => `records${id}.json`],
    ["a : and a letter before the extension", (id) => `records/${id}:x.json`],
  ];
  // One printable ASCII character that is not allowed in an id (not a letter, a digit or "-"), put at the start of the id, inside it and at its end.
  const FORBIDDEN = Array.from({ length: 0x7e - 0x20 + 1 }, (_v, i) => String.fromCharCode(0x20 + i)).filter((c) => !/[A-Za-z0-9-]/.test(c));
  const insideOf = (id: string, c: string): string => (id.length > 1 ? `${id.slice(0, 1)}${c}${id.slice(1)}` : `${id}${c}x`);
  const CHARACTER_MUTATIONS: [string, (id: string, c: string) => string][] = [
    ["at the start of the id", (id, c) => `records/${c}${id}.json`],
    ["inside the id", (id, c) => `records/${insideOf(id, c)}.json`],
    ["at the end of the id", (id, c) => `records/${id}${c}.json`],
  ];
  const MUTANTS: [string, string, string][] = ALLOWED_IDS.flatMap((id) => [
    ...MUTATIONS.flatMap(([name, mutate]): [string, string, string][] => idsOf(mutate(id), id).map((carried) => [`${name} (${id}, id ${carried})`, mutate(id), carried])),
    ...CHARACTER_MUTATIONS.flatMap(([name, mutate]) =>
      FORBIDDEN.flatMap((c): [string, string, string][] => idsOf(mutate(id, c), id).map((carried) => [`${JSON.stringify(c)} ${name} (${id}, id ${carried})`, mutate(id, c), carried])),
    ),
  ]);
  it.each(MUTANTS)("stays red when the path is mutated: %s", (_name, path, carried) => {
    const r = run(via([path], FROZEN), { [path]: record("frozen-security-fix", carried) });
    expect([path, r.code, r.out]).toEqual([path, 1, WITHOUT_RECORD]);
  });

  it("stays red for a path that is not a record file at all (legacy/x), though its text says frozen-security-fix", () => {
    const r = run(via(["legacy/x"], FROZEN), { "legacy/x": record("frozen-security-fix", "x") });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("reads no file other than the record that it is given", () => {
    const r = run(via(["records/ST-900.json"], FROZEN), { "records/ST-900.json": record("frozen-security-fix"), "records/ST-1.json": record("frozen-security-fix", "ST-1") });
    expect(r.reads).not.toContain("records/ST-1.json");
  });

  it("is green with no frozen path, whatever the record says", () => {
    const r = run(via(["records/ST-900.json"], []), { "records/ST-900.json": record("stopper") });
    expect([r.code, r.out]).toEqual([0, ["arch frozen: 0 frozen path(s)"]]);
  });

  it("a call without a record is as it was: red on a frozen path, with the same lines", () => {
    const r = run(FROZEN);
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("is green with no frozen path, though the record cannot be read", () => {
    const r = run(via(["records/ST-900.json"], ["tools/arch/src/main.ts"]), { "records/ST-900.json": "not json" });
    expect([r.code, r.out]).toEqual([0, ["arch frozen: 0 frozen path(s)"]]);
  });

  const GOOD = "records/ST-900.json";
  const good = { [GOOD]: record("frozen-security-fix") };
  const red = (lines: string[]): [number, string[]] => [1, [...lines.map((l) => `frozen ${l}`), `arch frozen: ${lines.length} frozen path(s)`]];

  // Without the form `--record <value>... --` at the start there is no option: every word is a path, with the output and the exit of a call without records.
  it("takes every word as a path when there is no `--`, though a good record is named: no option", () => {
    for (const args of [["--record", "docs/package-lock.json"], ["--record", GOOD], ["--record", GOOD, ...FROZEN], [...FROZEN, "--record", GOOD], ["--record", GOOD, "--record", "docs/package-lock.json"]]) {
      const r = run(args, good);
      const frozen = args.filter((w) => w === "--record" || w === "docs/package-lock.json" || FROZEN.includes(w));
      expect([args, r.code, r.out]).toEqual([args, ...red(frozen)]);
    }
  });

  it("takes a word that starts with `-` as a path, as it was", () => {
    const r = run(["-x", "docs/package-lock.json"]);
    expect([r.code, r.out]).toEqual(red(["-x", "docs/package-lock.json"]));
  });

  it("takes `--record` alone, or `--` alone, as a path, as it was", () => {
    for (const args of [["--record"], ["--"], [...FROZEN, "--record"]]) {
      const r = run(args);
      expect([args, r.code, r.out]).toEqual([args, ...red(args)]);
    }
  });

  it("takes a `--` that no `--record` pair precedes as a path (no pair is no option), though a record is named after it", () => {
    const r = run(["--", "--record", GOOD, ...FROZEN], good);
    expect([r.code, r.out]).toEqual(red(["--", "--record", ...FROZEN]));
  });

  it("takes every word as a path when the pairs are not followed by a lone `--`", () => {
    for (const args of [["--record", "--"], ["--record", GOOD, "--record"], ["--record", GOOD, "--record", GOOD, "x"], ["--record", GOOD, "-- "], ["--record", GOOD, "--x", ...FROZEN]]) {
      const r = run(args, good);
      expect([args, r.code]).toEqual([args, 1]);
      expect(r.out.filter((line) => line.startsWith("frozen "))).toContain("frozen --record");
      expect(r.out.at(-1)).toBe(`arch frozen: ${r.out.length - 1} frozen path(s)`);
    }
  });

  it("opens the exception for `--record <good record> -- docs/package-lock.json`", () => {
    const r = run(["--record", GOOD, "--", "docs/package-lock.json"], good);
    expect([r.code, r.out]).toEqual([0, ["arch frozen: 0 frozen path(s)"]]);
  });

  it("stays red when two records are given and one of them is not a record file (records/notes.txt): the pair is not a path", () => {
    const r = run(via([GOOD, "records/notes.txt"], FROZEN), { ...good, "records/notes.txt": record("frozen-security-fix", "notes") });
    expect([r.code, r.out]).toEqual([1, WITHOUT_RECORD]);
  });

  it("takes a path named `--record` after the `--` as a path: it is red when the record does not open the exception", () => {
    const r = run(["--record", GOOD, "--", "--record", ...FROZEN], { [GOOD]: record("stopper") });
    expect([r.code, r.out]).toEqual(red(["--record", ...FROZEN]));
  });

  it("takes a second `--` after the first as a path", () => {
    const r = run(["--record", GOOD, "--", "--", ...FROZEN], { [GOOD]: record("stopper") });
    expect([r.code, r.out]).toEqual(red(["--", ...FROZEN]));
  });

  it("a path named `--record` or `--` is a path that the record opens (the exception sees a frozen path, and the output is the one line)", () => {
    for (const path of ["--record", "--"]) {
      const r = run(["--record", GOOD, "--", path], good);
      expect([path, r.code, r.out]).toEqual([path, 0, ["arch frozen: 0 frozen path(s)"]]);
    }
  });

  it("reads the record of a pair whose value is `--`, or `--record`, as a value that is no record (the exception stays closed)", () => {
    for (const value of ["--", "--record"]) {
      const r = run(["--record", value, "--", ...FROZEN], good);
      expect([value, r.code, r.out]).toEqual([value, 1, WITHOUT_RECORD]);
    }
  });

  it("still stops with exit 2 when a design file is not there, record or not", () => {
    const files = greenSnapshot();
    delete files["arch/v3/gate-data.json"];
    const out: string[] = [];
    const io: Io = { tracked: () => Object.keys(files), read: (p) => (p === "records/ST-900.json" ? record("frozen-security-fix") : files[p]), write: () => undefined, out: (l) => void out.push(l) };
    expect(main(["frozen", ...via(["records/ST-900.json"], FROZEN)], io)).toBe(2);
    expect(out).toEqual(["arch: could not run (arch/v3/gate-data.json is not there)"]);
  });
});
