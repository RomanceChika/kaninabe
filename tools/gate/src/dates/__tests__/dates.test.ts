import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../../collect/sys.ts";
import type { TreeEntry } from "../../git-read/parse.ts";
import type { Result } from "../../git-read/reader.ts";
import { main } from "../../main.ts";
import { mockGit } from "../../__tests__/git-read-mock.ts";
import { fake } from "../../__tests__/support.ts";
import { datesFindings } from "../judge.ts";
import { datesRun } from "../run.ts";

// Brief S0-2c-1, items 1 and 9: a red input in each of the four places, and the nearest input that is not a finding.
// Expected lines are written out by hand: `<rule> <path>`.

const TABLE = readRoot("plan/dates.json");
const BASE: Record<string, string | undefined> = { "plan/dates.json": TABLE, "architecture.json": "{}", "bindings.yaml": "a: 1\n" };
const lines = (files: Record<string, string | undefined>) => datesFindings(new Map(Object.entries({ ...BASE, ...files }))).map((f) => `${f.rule} ${f.path}`);

describe("the judgement of gate dates", () => {
  it.each([
    ["nothing written", {}, []],
    ["the table is absent", { "plan/dates.json": undefined }, ["dates-table plan/dates.json"]],
    ["the table is not JSON", { "plan/dates.json": "{" }, ["dates-table plan/dates.json"]],
    ["the table is outside the schema", { "plan/dates.json": TABLE.replace("2026-12-25", "2026-02-30") }, ["dates-table plan/dates.json"]],
    ["a date under .github", { ".github/pull_request_template.md": "on: 2026-12-25" }, ["date-literal .github/pull_request_template.md"]],
    ["a date in architecture.json", { "architecture.json": '{"a":"2026-12-25"}' }, ["date-literal architecture.json"]],
    ["a date in bindings.yaml", { "bindings.yaml": "a: 2026-12-25\n" }, ["date-literal bindings.yaml"]],
    ["a date in a nested tool source, after a letter", { "tools/shared/src/a/b.ts": "// v2026-12-25" }, ["date-literal tools/shared/src/a/b.ts"]],
    ["a day the calendar has not", { "bindings.yaml": "2026-02-30" }, ["date-literal bindings.yaml"]],
    ["a date-time with an offset", { "bindings.yaml": "2026-12-25T00:00:00+09:00" }, ["date-literal bindings.yaml"]],
    ["a file that is not text", { "tools/gate/src/x.ts": undefined }, ["dates-unreadable tools/gate/src/x.ts"]],
    ["a date in a test", { "tools/gate/src/__tests__/x.test.ts": "2026-12-25" }, []],
    ["a date in a document, a record and a fixture", { "docs/a.md": "2026-12-25", "records/a.json": "2026-12-25", "tools/gate/fixtures/a/bindings.yaml": "2026-12-25" }, []],
    ["a file that is not text, in a test", { "tools/gate/src/__tests__/x.ts": undefined }, []],
    ["digits on one side of the shape, or on both", { "bindings.yaml": "12026-12-25 and 2026-12-251 and 2026-12-2x" }, []],
    ["the regular expression of a date", { "bindings.yaml": "\\d{4}-\\d{2}-\\d{2}" }, []],
  ])("%s", (_label, files, expected) => {
    expect(lines(files)).toEqual(expected);
  });
});

const HEAD = "b".repeat(40);
const oid = (n: number) => n.toString(16).padStart(40, "0");
const ok = <T>(value: T): Result<T> => ({ kind: "ok", value });

/** HEAD tracks `files`: a string is a regular file, a mode and bytes are given by an array. */
const attempt = (files: Record<string, string | [string, Buffer]>, over: { head?: Result<string | null>; listing?: boolean; blob?: boolean } = {}) => {
  const git = mockGit();
  const names = Object.keys({ ...BASE, ...files });
  const all: Record<string, string | [string, Buffer]> = { ...BASE, ...files } as never;
  git.given("headCommit", [], over.head ?? ok(HEAD));
  const entries: TreeEntry[] = names.map((path, i) => ({ path, mode: Array.isArray(all[path]) ? (all[path] as [string, Buffer])[0] : "100644", type: "blob", object: oid(i + 1) }));
  git.given("treeListing", [HEAD], over.listing === false ? { kind: "unexpected" } : ok(entries));
  names.forEach((path, i) => {
    const value = all[path] as string | [string, Buffer];
    git.given("blobBytes", [oid(i + 1)], over.blob === false ? { kind: "interrupted" } : ok(Array.isArray(value) ? value[1] : Buffer.from(value, "utf8")));
  });
  const f = fake({});
  return { code: datesRun(f.io, git.reader), out: f.out };
};

describe("gate dates over a tree that is made up", () => {
  it("is green with exit 0, and says a finding with exit 1", () => {
    expect(attempt({})).toEqual({ code: 0, out: ["gate dates: green"] });
    expect(attempt({ "tools/gate/src/x.ts": ["100755", Buffer.from("x")] })).toEqual({ code: 0, out: ["gate dates: green"] });
    expect(attempt({ "bindings.yaml": "2026-12-25" })).toEqual({ code: 1, out: ["date-literal bindings.yaml: holds a date", "gate dates: 1 finding(s)"] });
  });

  it.each([
    ["a link", ["120000", Buffer.from("x")]],
    ["a submodule", ["160000", Buffer.from("x")]],
    ["bytes that are not UTF-8", ["100644", Buffer.from([0xff, 0xfe])]],
    ["a NUL", ["100644", Buffer.from("a\0b")]],
  ] as const)("does not read %s as text", (_label, file) => {
    expect(attempt({ "tools/gate/src/x.ts": [file[0], file[1]] }).out[0]).toBe("dates-unreadable tools/gate/src/x.ts: is not text");
  });

  it("names a design file that HEAD does not track, and a table that HEAD does not track", () => {
    const f = fake({});
    const git = mockGit();
    git.given("headCommit", [], ok(HEAD));
    git.given("treeListing", [HEAD], ok([]));
    expect(datesRun(f.io, git.reader)).toBe(1);
    expect(f.out).toEqual(["dates-table plan/dates.json: the file is absent", "dates-unreadable architecture.json: is not text", "dates-unreadable bindings.yaml: is not text", "gate dates: 3 finding(s)"]);
  });

  it.each([
    ["no commit at HEAD", { head: ok(null) }],
    ["a HEAD that cannot be read", { head: { kind: "interrupted" } as const }],
    ["a listing that cannot be read", { listing: false }],
    ["a file that cannot be read", { blob: false }],
  ])("could not run: %s, exit 2", (_label, over) => {
    const run = attempt({}, over);
    expect([run.code, run.out[0]]).toEqual([2, expect.stringContaining("gate: could not run")]);
  });
});

describe("gate dates over the real tree", () => {
  const root = fileURLToPath(new URL("../../../../../", import.meta.url));
  const places = [":(glob).github/**", "architecture.json", "bindings.yaml", ":(glob)tools/*/src/**", ":(exclude,glob)tools/*/src/**/__tests__/**"];

  it("finds, with git grep, no date in the four places, and the command is green", () => {
    const grep = spawnSync("git", ["grep", "-nE", "(^|[^0-9])[0-9]{4}-[0-9]{2}-[0-9]{2}($|[^0-9])", "HEAD", "--", ...places], { cwd: root, encoding: "utf8" });
    expect([grep.status, grep.stdout]).toEqual([1, ""]);
    const f = fake({});
    expect([main(["dates"], f.io, realSys(root, GIT_OUTPUT_LIMIT, process.env.PATH ?? "")), f.out]).toEqual([0, ["gate dates: green"]]);
  });

  it("is a usage error where there is no git", () => {
    expect(main(["dates"], fake({}).io)).toBe(2);
  });
});
