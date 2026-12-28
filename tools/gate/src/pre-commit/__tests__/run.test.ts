import { describe, expect, it } from "vitest";
import { reasonOf } from "../../commands.ts";
import { recordSchema } from "../../record.ts";
import { preCommit } from "../run.ts";
import { BASIS, LOG, MERGE_BASE, RECORDS, STAGED, STATUS, blob, clean, done, fakeHook, fakeIo, listing, reasonLine } from "./support.ts";
import type { Ending } from "./support.ts";

const GIT_READ = reasonLine("git could not be read");
const RECORD = JSON.stringify({ record: 1, id: "ST-1", unit: "ST-1", kind: "stopper", rounds: [] });
const withBlobs = (staged: string[], blobs: Record<string, Buffer | string>): Record<string, ReturnType<typeof done>> => ({
  [STAGED]: done(listing(...staged)),
  [RECORDS]: done(listing(...staged.filter((p) => p.startsWith("records/")))),
  ...Object.fromEntries(Object.entries(blobs).map(([path, text]) => [blob(path), done(text)])),
});
const go = (git: Record<string, ReturnType<typeof done>>, endings: Record<string, Ending> = {}, files: Record<string, string> = {}) => {
  const fake = fakeHook(git, endings);
  const io = fakeIo(files);
  return { code: preCommit(fake.hook, io.io), out: io.out, fake, reads: io.reads };
};

describe("step 1: the staged paths", () => {
  it("nothing staged is green and runs nothing", () => {
    const r = go({ [STAGED]: done() });
    expect(r.out).toEqual(["gate pre-commit: green (nothing staged)"]);
    expect(r.code).toBe(0);
    expect(r.fake.gitCalls).toEqual([STAGED]);
    expect(r.fake.starts).toEqual([]);
  });
  it.each([
    ["a listing that does not end with a NUL", done(Buffer.from("a.ts"))],
    ["a path that is not UTF-8", done(Buffer.concat([Buffer.from([0xff, 0x61]), Buffer.from([0])]))],
    ["git that ends with 128", done("", 128)],
    ["git that was ended by a signal", done("", null)],
    ["git that could not be started", { kind: "not-started" as const }],
    ["git that printed more than the limit", { kind: "over-limit" as const }],
  ])("%s stops the command: exit 2", (_name, outcome) => {
    const r = go({ [STAGED]: outcome });
    expect(r.out).toEqual([GIT_READ]);
    expect(r.code).toBe(2);
  });
});

describe("step 2 and step 4: a record-only commit and the shape of a record", () => {
  it("a deletion of a record alone is green without any finding and reads no blob", () => {
    const r = go({ [STAGED]: done(listing("records/ST-1.json")), [RECORDS]: done() });
    expect(r.out).toEqual(["record: green", "gate pre-commit: green"]);
    expect(r.code).toBe(0);
    expect(r.fake.gitCalls).toEqual([STAGED, RECORDS]);
    expect(r.fake.starts).toEqual([]);
  });
  it("a record that is accepted: the blob is read with `:<path>`, no row is started, the work tree is not asked", () => {
    const r = go(withBlobs(["records/ST-1.json"], { "records/ST-1.json": RECORD }));
    expect(r.out).toEqual(["record: green", "gate pre-commit: green"]);
    expect(r.code).toBe(0);
    expect(r.fake.gitCalls).toEqual([STAGED, RECORDS, blob("records/ST-1.json")]);
    expect(r.fake.starts).toEqual([]);
    expect(r.reads).toEqual([]);
  });
  const schemaMessage = reasonOf(recordSchema.safeParse({ record: 2 }).error);
  it.each([
    ["the path is not records/<id>.json", "records/sub/ST-1.json", RECORD, "the path is not records/<id>.json"],
    ["not JSON", "records/ST-1.json", "{", "not JSON"],
    ["not UTF-8 (valid JSON when decoded without a check)", "records/ST-1.json", Buffer.concat([Buffer.from('"'), Buffer.from([0xff]), Buffer.from('"')]), "not JSON"],
    ["a schema error", "records/ST-1.json", JSON.stringify({ record: 2 }), schemaMessage],
    ["an id that is not the file's", "records/ST-2.json", RECORD, "the id and the unit of the record are the id of its file"],
    ["a key that is there twice", "records/ST-1.json", RECORD.replace('"kind"', '"unit":"ST-1","kind"'), "not in the written form of a record (a key twice, the spaces)"],
    ["a unit that is not the id", "records/ST-1.json", JSON.stringify({ record: 1, id: "ST-1", unit: "ST-2", kind: "stopper", rounds: [] }), "the id and the unit of the record are the id of its file"],
  ])("finding: %s", (_name, path, text, message) => {
    const r = go(withBlobs([path], { [path]: text }));
    expect(r.out).toEqual([`record-shape ${path}: ${message}`, "record: red", "gate pre-commit: red"]);
    expect(r.code).toBe(1);
    // a path that is not records/<id>.json is not read at all
    expect(r.fake.gitCalls.includes(blob(path))).toBe(message !== "the path is not records/<id>.json");
  });
  it("two records staged, one red: both are read, one finding", () => {
    const r = go(withBlobs(["records/ST-1.json", "records/ST-2.json"], { "records/ST-1.json": RECORD, "records/ST-2.json": "{" }));
    expect(r.out).toEqual(["record-shape records/ST-2.json: not JSON", "record: red", "gate pre-commit: red"]);
    expect(r.code).toBe(1);
  });
  it("a blob that git cannot read stops the command", () => {
    const r = go({ ...withBlobs(["records/ST-1.json"], {}), [blob("records/ST-1.json")]: done("", 128) });
    expect(r.out).toEqual([GIT_READ]);
    expect(r.code).toBe(2);
  });
  it("a record path and another path is not a record-only commit: the work tree is asked and the rows run", () => {
    const r = go({ ...withBlobs(["records/ST-1.json", "docs/a.md"], { "records/ST-1.json": RECORD }), [STATUS]: done(), [MERGE_BASE]: done("", 1) });
    expect(r.fake.gitCalls).toContain(STATUS);
    expect(r.out).toEqual(["record: green", "frozen: green", "documents: green", "verify: green", "gate pre-commit: green"]);
  });
  it("a red record makes the last line red although every row is green", () => {
    const r = go({ ...withBlobs(["records/ST-1.json", "docs/a.md"], { "records/ST-1.json": "{" }), [STATUS]: done(), [MERGE_BASE]: done("", 1) });
    expect(r.out).toEqual(["record-shape records/ST-1.json: not JSON", "record: red", "frozen: green", "documents: green", "verify: green", "gate pre-commit: red"]);
    expect(r.code).toBe(1);
  });
});

describe("step 3: the work tree is what is staged", () => {
  it.each([" M a", "?? b", "MM c", "UU d"])("the field %j is offending", (field) => {
    const r = go({ ...clean("docs/a.md"), [STATUS]: done(listing(field)) });
    expect(r.out).toEqual([`not as staged: ${field.slice(3)}`, "gate pre-commit: red (the work tree is not what is staged: 1 path(s); stage or stash them, then commit again)"]);
    expect(r.code).toBe(1);
    expect(r.fake.starts).toEqual([]);
  });
  it("M-space, A-space and D-space fields are not offending", () => {
    const r = go({ ...clean("docs/a.md"), [STATUS]: done(listing("M  a", "A  b", "D  c")) });
    expect(r.code).toBe(0);
  });
  it("21 offending fields print 20 lines and the count 21; the asked arguments are exact", () => {
    const fields = Array.from({ length: 21 }, (_, i) => `?? f${i}`);
    const r = go({ ...clean("docs/a.md"), [STATUS]: done(listing(...fields)) });
    expect(r.out).toHaveLength(21);
    expect(r.out[19]).toBe("not as staged: f19");
    expect(r.out[20]).toBe("gate pre-commit: red (the work tree is not what is staged: 21 path(s); stage or stash them, then commit again)");
    expect(r.fake.gitCalls).toEqual([STAGED, STATUS]);
    expect(STATUS).toBe("--no-optional-locks status --porcelain=v1 -z --untracked-files=all --no-renames");
  });
});

describe("step 5: frozen is completed with the staged paths", () => {
  const frozen = (n: number): string[] => Array.from({ length: n }, (_, i) => `legacy/f${i}.ts`);
  it("one path: one call, the log created anew", () => {
    const r = go(clean("legacy/a.ts"));
    expect(r.fake.starts[0]).toEqual({ argv: ["node", "tools/arch/src/cli.ts", "frozen", "legacy/a.ts"], log: `${LOG}/frozen.log`, append: false });
  });
  it("1,001 paths make two calls and the second appends", () => {
    const r = go(clean(...frozen(1001)));
    const calls = r.fake.starts.filter((s) => s.log === `${LOG}/frozen.log`);
    expect(calls.map((s) => [s.argv.length - 3, s.append])).toEqual([[1000, false], [1, true]]);
  });
  it("one red call makes the row red", () => {
    let n = 0;
    const git = clean(...frozen(1001));
    const fake = fakeHook(git);
    const start = fake.hook.start;
    fake.hook.start = (argv, log, append) => (log.endsWith("frozen.log") && ++n === 2 ? { kind: "done", status: 1 } : start(argv, log, append));
    const io = fakeIo();
    expect(preCommit(fake.hook, io.io)).toBe(1);
    expect(io.out[0]).toBe(`frozen: red, log ${LOG}/frozen.log`);
  });
});

describe("step 6: which rows the staged paths select, and the test-first basis commit", () => {
  const ids = (...staged: string[]): string[] => go(clean(...staged), {}, { "basis-paths.tsv": BASIS }).fake.ids();
  it.each([
    [["docs/rules/x.md"], ["frozen", "documents", "verify"]],
    [["tests/x/y.mjs"], ["frozen", "documents", "fence"]],
    [["arch/v3/x.json"], ["frozen", "documents", "tree", "arch", "types"]],
    [["package.json"], ["frozen", "documents", "arch", "types", "verify", "fence", "framework-types", "framework-lint"]],
    [["legacy/x.ts", "framework/x.ts"], ["frozen", "documents"]],
    [[".githooks/pre-push"], ["frozen", "documents", "arch", "script-text"]],
    [[".github/workflows/ci.yml"], ["frozen", "documents", "workflows", "workflow-table"]],
  ])("%j selects %j", (staged, expected) => {
    expect(ids(...staged)).toEqual(expected);
  });
  it("test code alone skips arch and types with the line at their place", () => {
    const r = go(clean("tools/gate/src/pre-commit/__tests__/a.test.ts"), {}, { "basis-paths.tsv": BASIS });
    const skip = "skipped (test code is staged and no implementation: judged at the implementation commit and before the push)";
    expect(r.out).toEqual(["frozen: green", "documents: green", `arch: ${skip}`, `types: ${skip}`, "gate pre-commit: green"]);
    expect(r.fake.ids()).toEqual(["frozen", "documents"]);
  });
  const TABLE = "tools/gate/src/commands.table.ts";
  const OUTSIDE = "tools/outside.table.ts";
  const TEST = "tools/gate/src/__tests__/a.test.ts";
  const TABLE_SKIP = "skipped (a definition table of the tools is staged and no implementation: judged at the commit of the code and before the push)";
  const TEST_SKIP = "skipped (test code is staged and no implementation: judged at the implementation commit and before the push)";
  it.each([
    ["only commands.table.ts", [TABLE], TABLE_SKIP],
    ["commands.table.ts and a README of tools", [TABLE, "tools/README.md"], TABLE_SKIP],
    ["commands.table.ts and a test file", [TABLE, TEST], TEST_SKIP],
    ["commands.table.ts and the code of a program of tools", [TABLE, "tools/gate/src/main.ts"], undefined],
    ["commands.table.ts and tools/outside.table.ts", [TABLE, OUTSIDE], TABLE_SKIP],
    ["commands.table.ts and a script", [TABLE, "scripts/x.sh"], undefined],
    ["commands.table.ts and a data file under scripts", [TABLE, "scripts/x.tsv"], TABLE_SKIP],
    ["commands.table.ts and a hook", [TABLE, ".githooks/pre-commit"], undefined],
    ["commands.table.ts and bin", [TABLE, "bin/x"], undefined],
    ["commands.table.ts and the root package.json", [TABLE, "package.json"], undefined],
    ["tools/outside.table.ts alone", [OUTSIDE], TABLE_SKIP],
    ["tools/outside.table.ts and the root package.json", [OUTSIDE, "package.json"], undefined],
    ["commands.table.ts, the root package.json and a test file", [TABLE, "package.json", TEST], undefined],
    ["tools/outside.table.ts, the root package.json and a test file", [OUTSIDE, "package.json", TEST], undefined],
    ["the root package.json and a test file", ["package.json", TEST], TEST_SKIP],
    ["tools/outside.table.ts and a test file", [OUTSIDE, TEST], TEST_SKIP],
    ["test code alone (the test-first commit, unchanged)", [TEST], TEST_SKIP],
    ["test code and the code of a tool", [TEST, "tools/gate/src/main.ts"], undefined],
    ["a table that is not under src of a program", ["tools/commands.table.ts"], undefined],
    ["the root package.json alone", ["package.json"], undefined],
  ])("%s", (_name, staged, skip) => {
    const r = go(clean(...staged), {}, { "basis-paths.tsv": BASIS });
    if (skip === undefined) {
      expect(r.fake.ids()).toContain("arch");
      expect(r.fake.ids()).toContain("types");
      expect(r.out.filter((line) => line.includes("skipped"))).toEqual([]);
    }
    else {
      expect(r.out).toContain(`arch: ${skip}`);
      expect(r.out).toContain(`types: ${skip}`);
      expect(r.fake.ids()).not.toContain("arch");
      expect(r.fake.ids()).not.toContain("types");
    }
  });
  it("test code with an implementation path runs both", () => {
    expect(ids("tools/gate/src/pre-commit/__tests__/a.test.ts", "tools/gate/src/pre-commit/a.ts")).toEqual(["frozen", "documents", "arch", "types"]);
  });
  it("an arch path without a test path runs both", () => {
    expect(ids("arch/v3/x.json")).toEqual(["frozen", "documents", "tree", "arch", "types"]);
  });
  it.each([["is not there", {}], ["is refused by the reader", { "basis-paths.tsv": "implementation\tx\n" }]])("a basis-paths.tsv that %s stops the command before any line of a check", (_name, files) => {
    const r = go(clean("arch/v3/x.json"), {}, files);
    expect(r.out).toEqual([reasonLine("basis-paths.tsv could not be read")]);
    expect(r.code).toBe(2);
    expect(r.fake.starts).toEqual([]);
  });
  it("basis-paths.tsv is read once when a headOnly row is selected and not at all otherwise", () => {
    expect(go(clean("tools/gate/src/a.ts"), {}, { "basis-paths.tsv": BASIS }).reads).toEqual(["basis-paths.tsv"]);
    expect(go(clean("docs/a.md")).reads).toEqual([]);
  });
  it("every row that is selected runs even after one is red", () => {
    const r = go(clean("package.json"), { documents: { kind: "done", status: 1 } }, { "basis-paths.tsv": BASIS });
    expect(r.fake.ids()).toEqual(["frozen", "documents", "arch", "types", "verify", "fence", "framework-types", "framework-lint"]);
    expect(r.code).toBe(1);
  });
});

describe("step 7: the lines", () => {
  it("all green: one line per row in table order and the last line", () => {
    const r = go(clean("docs/a.md"));
    expect(r.out).toEqual(["frozen: green", "documents: green", "verify: green", "gate pre-commit: green"]);
    expect(r.code).toBe(0);
  });
  it("one red among several: the others still run, the last line is red, exit 1", () => {
    const r = go(clean("docs/a.md"), { documents: { kind: "done", status: 2 } });
    expect(r.out).toEqual(["frozen: green", `documents: red, log ${LOG}/documents.log`, "verify: green", "gate pre-commit: red"]);
    expect(r.code).toBe(1);
  });
  it("a row that could not be started and a row that a signal ended are red", () => {
    const r = go(clean("docs/a.md"), { frozen: { kind: "not-started" }, verify: { kind: "done", status: null } });
    expect(r.out).toEqual([`frozen: red, log ${LOG}/frozen.log`, "documents: green", `verify: red, log ${LOG}/verify.log`, "gate pre-commit: red"]);
  });
  it("the line of a row is printed when it has ended, before the next row is started", () => {
    const fake = fakeHook(clean("docs/a.md"));
    const seen: string[] = [];
    const io = fakeIo();
    const start = fake.hook.start;
    fake.hook.start = (argv, log, append) => {
      seen.push(`start ${log.slice(LOG.length + 1)}|printed ${io.out.length}`);
      return start(argv, log, append);
    };
    preCommit(fake.hook, io.io);
    expect(seen).toEqual(["start frozen.log|printed 0", "start documents.log|printed 1", "start verify.log|printed 2"]);
  });
  it("a start that throws is the one line of exit 2", () => {
    const fake = fakeHook(clean("docs/a.md"));
    fake.hook.start = () => {
      throw new Error("the log cannot be opened");
    };
    const io = fakeIo();
    expect(preCommit(fake.hook, io.io)).toBe(2);
    expect(io.out).toEqual([reasonLine("the log cannot be opened")]);
  });
});
