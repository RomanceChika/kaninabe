import { writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LINE_BOTH, RECORD, attempt, recordFile, recordPr, repos, scopeOf } from "./repo.ts";
import type { Files } from "./repo.ts";

const make = repos();
const CODE = "compiler/expr/src/a.ts";
const SPEC = "compiler/expr/SPEC.md";
const DESIGN = "arch/v3/notes.md";
const DATA = "samples/d.json";
const NUL = Buffer.from([0, 1, 2, 10]);
const lines = (n: number, tag: string): string => Array.from({ length: n }, (_, i) => `${tag}${i}\n`).join("");

/** `changedLines` and `sizeClass` of a PR whose commit holds the record and `files` (the base holds `before`). */
const sizeOf = (files: Files, before: Files = {}, over: Record<string, unknown> = {}): { changedLines: unknown; sizeClass: unknown } => {
  const repo = make();
  const [b, h] = recordPr(repo, files, before, over);
  const a = attempt(repo, b, h);
  expect(a.out).toEqual([LINE_BOTH]);
  const { changedLines, sizeClass } = scopeOf(a);
  return { changedLines, sizeClass };
};

describe("the lines and the size class (brief S0-2b3b, 4.4)", () => {
  it("counts the added and the deleted lines of one file of a module's src, and the class is normal", () => {
    const before = { [CODE]: "k1\nk2\nk3\nk4\nk5\n" };
    expect(sizeOf({ [CODE]: `k1\nk2\nk3\n${lines(10, "n")}` }, before)).toEqual({ changedLines: 12, sizeClass: "normal" });
  });

  it("gives documents alone their lines and the class documents", () => {
    expect(sizeOf({ [DESIGN]: lines(3, "d"), [SPEC]: lines(4, "s") })).toEqual({ changedLines: 7, sizeClass: "documents" });
    const papers = { "plan/briefs/ST-1.yaml": lines(9, "b"), "plan/plans/ST-1.yaml": lines(9, "p") }; // the YAML brief and plan are not counted, and nothing else there is free
    expect(sizeOf({ ...papers, "plan/briefs/a.md": lines(2, "a"), "plan/plans/b.yml": lines(4, "b"), "plan/briefs/c/ST-1.yaml": lines(8, "c") })).toEqual({ changedLines: 14, sizeClass: "documents" });
  });

  it("gives data alone its lines and the class data", () => {
    expect(sizeOf({ [DATA]: lines(5, "j") })).toEqual({ changedLines: 5, sizeClass: "data" });
  });

  it("counts data and a document both, in the class normal", () => {
    expect(sizeOf({ [DATA]: lines(5, "j"), [DESIGN]: lines(3, "d") })).toEqual({ changedLines: 8, sizeClass: "normal" });
  });

  it("counts code and a document both", () => {
    expect(sizeOf({ [CODE]: lines(2, "c"), [DESIGN]: lines(3, "d") })).toEqual({ changedLines: 5, sizeClass: "normal" });
  });

  it("counts code and data both", () => {
    expect(sizeOf({ [CODE]: lines(2, "c"), [DATA]: lines(5, "j") })).toEqual({ changedLines: 7, sizeClass: "normal" });
  });

  it("does not count a brief, a generated file, the lock file, the architecture file or the record beside code", () => {
    const repo = make();
    const base = repo.commit({ "base.txt": "b\n" });
    writeFileSync(path.join(repo.dir, "architecture.json"), "{}\n");
    repo.git("add", "-f", "architecture.json");
    const head = repo.commit({
      [RECORD]: recordFile(), [CODE]: lines(2, "c"), "plan/briefs/ST-99.yaml": lines(3, "b"), "compiler/expr/tsconfig.json": lines(2, "g"), "package-lock.json": lines(4, "l"),
    });
    expect(repo.git("diff", "--name-only", base, head).split("\n")).toContain("architecture.json");
    const a = attempt(repo, base, head);
    expect(scopeOf(a)).toMatchObject({ changedLines: 2, sizeClass: "normal" });
  });

  it("gives a PR of never-counted paths alone 0 lines and the class documents", () => {
    expect(sizeOf({ "plan/briefs/ST-99.yaml": lines(3, "b"), "compiler/expr/tsconfig.json": lines(2, "g"), "package-lock.json": lines(4, "l") })).toEqual({
      changedLines: 0, sizeClass: "documents",
    });
  });

  it("counts a file with a NUL byte as 1,801 lines beside code", () => {
    expect(sizeOf({ [CODE]: lines(2, "c"), "compiler/expr/src/b.bin": NUL })).toEqual({ changedLines: 1803, sizeClass: "normal" });
  });

  it("counts the same file alone under samples/ as data", () => {
    expect(sizeOf({ "samples/b.bin": NUL })).toEqual({ changedLines: 1801, sizeClass: "data" });
  });

  it("gives kind carry the class carry with the lines of code, data and documents", () => {
    expect(sizeOf({ [CODE]: lines(2, "c"), [DATA]: lines(5, "j"), [DESIGN]: lines(3, "d"), "package-lock.json": lines(9, "l") }, {}, { kind: "carry" })).toEqual({
      changedLines: 10, sizeClass: "carry",
    });
  });

  it("gives the whole scope for a PR of code and a deleted file", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { [CODE]: lines(3, "c"), "old.txt": null }, { "old.txt": lines(4, "o") });
    expect(scopeOf(attempt(repo, b, h))).toMatchObject({
      kind: "stopper", paths: [CODE, "old.txt", RECORD], bookSections: [], changedLines: 7, reviewerLines: 0, sizeClass: "normal", released: [],
    });
  });
});

describe("the numbers do not depend on the repository's configuration (brief S0-2b3b, 4.4)", () => {
  const prOf = (repo: ReturnType<typeof make>): [string, string] => recordPr(repo, { [CODE]: `k1\nk2\n${lines(3, "n")}`, "compiler/expr/src/b.bin": NUL }, { [CODE]: "k1\nk2\nk3\n", ".gitattributes": "# none\n" });
  const EXPECTED = { changedLines: 1801 + 3 + 1, sizeClass: "normal" };

  it.each([
    ["core.bigFileThreshold", "1"],
    ["diff.default.binary", "true"],
    ["diff.default.binary", "false"],
    ["diff.algorithm", "patience"],
    ["diff.renames", "true"],
  ])("gives the same scope with %s=%s", (key, value) => {
    const repo = make();
    const [b, h] = prOf(repo);
    const plain = scopeOf(attempt(repo, b, h));
    expect(plain).toMatchObject(EXPECTED);
    repo.git("config", key, value);
    expect(scopeOf(attempt(repo, b, h, { out: path.join(repo.outs, "configured") }))).toEqual(plain);
  });

  it("gives the same scope with an attributes file `* -diff` in the work tree and in the configuration", () => {
    const repo = make();
    const [b, h] = prOf(repo);
    const plain = scopeOf(attempt(repo, b, h));
    writeFileSync(path.join(repo.dir, ".gitattributes"), "* -diff\n");
    writeFileSync(path.join(repo.outs, "attrs"), "* -diff\n");
    repo.git("config", "core.attributesFile", path.join(repo.outs, "attrs"));
    expect(scopeOf(attempt(repo, b, h, { out: path.join(repo.outs, "attributed") }))).toEqual(plain);
  });

  it("counts with the Myers algorithm: a pair of texts on which the patience algorithm gives other numbers", () => {
    const text = (letters: string): string => [...letters].map((c) => `${c}\n`).join("");
    const repo = make();
    const [b, h] = recordPr(repo, { [CODE]: text("badaddadcb") }, { [CODE]: text("acaddd") });
    const plain = scopeOf(attempt(repo, b, h));
    expect(plain.changedLines).toBe(6);
    repo.git("config", "diff.algorithm", "patience");
    expect(scopeOf(attempt(repo, b, h, { out: path.join(repo.outs, "patience") })).changedLines).toBe(6);
  });
});
