import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BRIEF_FILE } from "../../__tests__/judge-repo.ts";
import { baseFiles, fake, STANDARD_BINDINGS } from "../../__tests__/support.ts";
import { REASONS } from "../reasons.ts";
import { scopeInputSchema } from "../../input.ts";
import { main } from "../../main.ts";
import { LINE_BOTH, failingScopeWrite, LINE_NO_RECORD, MARKER, RECORD, args, attempt, line, recordFile, recordPr, reasonLine, recording, repos, scopeOf, written } from "./repo.ts";

const make = repos();
const LINK = "https://github.com/owner/name/pull/7#issuecomment-10";

describe("the two outputs (brief S0-2b3b, 4.1)", () => {
  it("writes facts.json and scope.json for a head with a well-formed record: the scope fits its schema, and nothing else is in the directory", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" });
    const a = attempt(repo, b, h);
    expect(a.out).toEqual([LINE_BOTH]);
    expect(a.code).toBe(0);
    expect(readdirSync(a.dest).sort()).toEqual(["facts.json", "scope.json"]);
    const text = readFileSync(path.join(a.dest, "scope.json"), "utf8");
    expect(text.endsWith("}\n")).toBe(true);
    expect(scopeInputSchema.safeParse(JSON.parse(text)).success).toBe(true);
    expect(scopeOf(a)).toMatchObject({ kind: "stopper", paths: [RECORD, "src/f.ts"], bookSections: [], changedLines: 1, reviewerLines: 0, sizeClass: "normal", released: [] });
  });

  const BOOK = "arch/v3/interfaces.md";
  it.each([
    ["no record", [BOOK, "src/f.ts"], (repo: ReturnType<typeof make>): [string, string] => {
      const b = repo.commit({ "base.txt": "b\n", [BOOK]: "base\n" });
      return [b, repo.commit({ [BOOK]: "changed\n", "src/f.ts": "x\n" })];
    }],
    ["a malformed record", [BOOK, RECORD], (repo: ReturnType<typeof make>): [string, string] => {
      const b = repo.commit({ "base.txt": "b\n", [BOOK]: "base\n" });
      return [b, repo.commit({ [RECORD]: "{", [BOOK]: "changed\n" })];
    }],
  ])("writes facts.json only for a head with %s, including the net diff without computing scope size; a head with a well-formed record then gets both", (_name, expected, build) => {
    const repo = make();
    const [b, h] = build(repo);
    const calls: string[][] = [];
    const a = attempt(repo, b, h, { sys: recording(calls) });
    expect(a.out).toEqual([LINE_NO_RECORD]);
    expect(a.code).toBe(0);
    expect(readdirSync(a.dest)).toEqual(["facts.json"]);
    expect(calls.filter(args("--numstat"))).toEqual([]);
    const paths = [...expected].sort();
    expect(written(a)).toMatchObject({ netDiff: paths.map((path) => ({ path, mode: "100644" })) });
    expect(calls.filter(args("--name-only")).length).toBe(2);
    expect(calls.filter(args("--raw")).length).toBe(2);
    expect(calls.flat().filter((x) => x === BOOK)).toEqual([]);
    const h2 = repo.commit({ [RECORD]: recordFile() });
    const again = attempt(repo, b, h2, { out: path.join(repo.outs, "again") });
    expect(again.out).toEqual([LINE_BOTH]);
    expect(readdirSync(again.dest).sort()).toEqual(["facts.json", "scope.json"]);
  });

  it("makes no output directory when scope.json cannot be written: the facts are not published alone", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" });
    const a = attempt(repo, b, h, { sys: failingScopeWrite });
    expect(a.code).toBe(2);
    expect(a.out).toEqual([reasonLine(REASONS.outWrite)]);
    expect(readdirSync(repo.outs)).toEqual([]);
  });

  it("makes the calls of the scope for a well-formed record: the paths of the whole PR and the numbers", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" });
    const calls: string[][] = [];
    attempt(repo, b, h, { sys: recording(calls) });
    expect(calls.filter(args("--name-only")).length).toBe(2);
    expect(calls.filter(args("--numstat")).length).toBe(1);
  });

  it("ends every diff call with the revisions and `--`", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" });
    const calls: string[][] = [];
    attempt(repo, b, h, { sys: recording(calls) });
    const diffs = calls.filter(args("--numstat")).concat(calls.filter(args("--name-only")));
    for (const call of diffs) expect(call.at(-1)).toBe("--");
    expect(calls.filter(args("--numstat"))[0]?.slice(-4)).toEqual(["--end-of-options", b, h, "--"]);
  });
});

describe("kind, place and unit (brief S0-2b3b, 4.2)", () => {
  it("copies them from the header of the record", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" }, {}, { kind: "module", cast: "astraimpl", place: "expr", unit: "ST-99" });
    expect(scopeOf(attempt(repo, b, h))).toMatchObject({ kind: "module", cast: "astraimpl", place: "expr", unit: "ST-99" });
  });

  it("gives a scope without place and unit when the header has none", () => {
    const repo = make();
    const [b, h] = recordPr(repo, {});
    expect(Object.keys(scopeOf(attempt(repo, b, h))).sort()).toEqual(["bookSections", "changedLines", "kind", "papers", "paths", "released", "reviewerLines", "sizeClass"]);
  });
});

it("gives the status of each path when the unit has a brief, though one that cannot be read, and no status when it has none", () => {
  const repo = make();
  const [b, h] = recordPr(repo, { "gone.txt": null, "kept.txt": "2\n", [BRIEF_FILE]: "a".repeat(64 * 1024 + 1) }, { "gone.txt": "1\n", "kept.txt": "1\n" }, { unit: "ST-99" });
  expect(scopeOf(attempt(repo, b, h)).briefScope).toEqual({ changes: [{ path: "gone.txt", status: "D" }, { path: "kept.txt", status: "M" }, { path: BRIEF_FILE, status: "A" }, { path: RECORD, status: "A" }] });
  const none = make();
  const [from, to] = recordPr(none, { "a.txt": "1\n" }, {}, { unit: "ST-99" });
  expect(scopeOf(attempt(none, from, to))).not.toHaveProperty("briefScope");
});

describe("the paths (brief S0-2b3b, 4.2)", () => {
  it("gives both paths of a rename and the record path, in the order of git", () => {
    const repo = make();
    const content = "a line long enough that git sees one file moved\n".repeat(20);
    const [b, h] = recordPr(repo, { "a.txt": null, "b.txt": content }, { "a.txt": content });
    expect(scopeOf(attempt(repo, b, h)).paths).toEqual(["a.txt", "b.txt", RECORD]);
  });

  it("gives the paths of all the commits of the PR, each once", () => {
    const repo = make();
    const b = repo.commit({ "base.txt": "b\n" });
    repo.commit({ "src/one.ts": "1\n", [RECORD]: recordFile() });
    const h = repo.commit({ "src/one.ts": "2\n", "src/two.ts": "2\n" });
    expect(scopeOf(attempt(repo, b, h)).paths).toEqual([RECORD, "src/one.ts", "src/two.ts"]);
  });

  it("adds the bytes of the paths of the whole PR to the total of the path lists", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" });
    const long = "x".repeat(40 << 20);
    const sha = "1".repeat(40);
    const a = attempt(repo, b, h, {
      sys: (real) => ({
        ...real,
        git: (given) => {
          if (args("--name-only")(given)) return { kind: "done", status: 0, stdout: Buffer.from(`${long}\0`) };
          return args("--raw")(given) ? { kind: "done", status: 0, stdout: Buffer.from(`:100644 100644 ${sha} ${sha} M\0${long}\0`) } : real.git(given);
        },
      }),
    });
    expect(a.code).toBe(2);
    expect(a.out).toEqual(["gate: could not run (the path lists are above 64 MiB together: a limit of this tool)"]);
  });
});

describe("reviewerLines (brief S0-2b3b, 4.2)", () => {
  const round = (role: string, commit: string, causes?: Record<string, number>): Record<string, unknown> => ({
    scope: "full", role, commit, ...(role === "reviewer-b" ? { answer: LINK } : {}), ...(causes === undefined ? { verdict: "clear" } : { verdict: "findings", causes }),
  });
  const roundA = (commit: string, causes?: Record<string, number>): Record<string, unknown> => round("reviewer-a", commit, causes);
  const roundB = (commit: string, causes?: Record<string, number>): Record<string, unknown> => round("reviewer-b", commit, causes);
  const FINDING = { "test-gap": 1 };

  /** A PR of three commits: code, the record and code, and a commit that only adds rounds to the record. The reviewed point is the second. */
  const reviewed = (rounds: (c1: string, c2: string) => unknown[]): { a: ReturnType<typeof attempt>; lines: number } => {
    const repo = make();
    const b = repo.commit({ "base.txt": "b\n" });
    const c1 = repo.commit({ "src/a.ts": "a\n" });
    const c2 = repo.commit({ [RECORD]: recordFile(), "src/b.ts": "b\n" });
    const c3 = repo.commit({ [RECORD]: recordFile({ rounds: rounds(c1, c2) }) });
    const a = attempt(repo, b, c3);
    const f = fake({ ...baseFiles(), "facts.json": readFileSync(path.join(a.dest, "facts.json"), "utf8"), "bindings.yaml": STANDARD_BINDINGS });
    main(["review-record", "facts.json"], f.io);
    return { a, lines: f.out.filter((l) => l.startsWith("full-round ")).length };
  };

  it.each([
    ["no round", () => [], 0],
    ["a clear full round of each reviewer on the reviewed point", (_c1: string, c2: string) => [roundA(c2), roundB(c2)], 2],
    ["the first reviewer only", (_c1: string, c2: string) => [roundA(c2)], 1],
    ["the second reviewer only", (_c1: string, c2: string) => [roundB(c2)], 1],
    ["full rounds that name an older commit", (c1: string) => [roundA(c1), roundB(c1)], 0],
    ["one round on the reviewed point and one on an older commit", (c1: string, c2: string) => [roundA(c2), roundB(c1)], 1],
    ["a round with findings after a clear one", (_c1: string, c2: string) => [roundA(c2), roundB(c2), roundA(c2, FINDING)], 1],
  ])("is the number of reviewers with no full-round finding: %s", (_name, rounds, expected) => {
    const { a, lines } = reviewed(rounds);
    expect(scopeOf(a).reviewerLines).toBe(expected);
    expect(2 - lines).toBe(expected);
  });
});

describe("released and the gates that read the scope (brief S0-2b3b, 4.2)", () => {
  it("is always the empty list", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "compiler/expr/src/a.ts": "a\n" });
    expect(scopeOf(attempt(repo, b, h)).released).toEqual([]);
  });

  it.each(["pr-scope", "freeze"] as const)("is read by `gate %s` as its input, which ends with 0 or 1", (command) => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/f.ts": "x\n" });
    const a = attempt(repo, b, h);
    const f = fake({ ...baseFiles(), "scope.json": readFileSync(path.join(a.dest, "scope.json"), "utf8") });
    expect(main([command, "scope.json"], f.io)).toBeLessThan(2);
  });

  it("prints nothing of the PR: a marker in a file name and in the record is in the files only", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { [`src/${MARKER}.ts`]: "x\n" }, {}, { kind: "module", place: MARKER });
    const a = attempt(repo, b, h);
    expect(a.out).toEqual([LINE_BOTH]);
    expect(JSON.stringify(scopeOf(a))).toContain(MARKER);
    expect(JSON.stringify(written(a))).toContain(MARKER);
  });
});
