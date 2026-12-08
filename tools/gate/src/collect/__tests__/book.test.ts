import { chmodSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { baseFiles, fake } from "../../__tests__/support.ts";
import { main } from "../../main.ts";
import { LINE_BOTH, MARKER, RECORD, attempt, commitLink, recording, recordFile, recordPr, repos, scopeOf } from "./repo.ts";

const make = repos();
const BOOK = "arch/v3/interfaces.md";
const PRE = "P\n\n";
const UNIT0 = "## 0. A\na\n\n";
const UNIT1 = "## 1. B\n```\nx\n```\n\n";
const UNIT2 = "## 2. C\nc\n";
const BOOK0 = `${PRE}${UNIT0}${UNIT1}${UNIT2}`;

/** The sections that a PR which changes the book from `BOOK0` to `head` reports. */
const sectionsOf = (head: string | Buffer): unknown => {
  const repo = make();
  const [b, h] = recordPr(repo, { [BOOK]: head }, { [BOOK]: BOOK0 });
  return scopeOf(attempt(repo, b, h)).bookSections;
};

describe("the sections of the book that a PR changes (brief S0-2b3b, 4.3)", () => {
  it.each([
    ["a line changed inside section 1", [1], `${PRE}${UNIT0}## 1. B\n\`\`\`\ny\n\`\`\`\n\n${UNIT2}`],
    ["lines changed inside sections 0 and 2", [0, 2], `${PRE}## 0. A\naa\n\n${UNIT1}## 2. C\ncc\n`],
    ["a unit inserted between sections 1 and 2", [-1, 9], `${PRE}${UNIT0}${UNIT1}## 9. D\nd\n\n${UNIT2}`],
    ["the unit of section 1 removed", [-1, 1], `${PRE}${UNIT0}${UNIT2}`],
    ["the units of sections 0 and 1 swapped", [-1], `${PRE}${UNIT1}${UNIT0}${UNIT2}`],
    ["swapped, and a line changed inside section 2", [-1, 2], `${PRE}${UNIT1}${UNIT0}## 2. C\ncc\n`],
    ["the heading of section 1 renumbered to 5", [-1, 1, 5], `${PRE}${UNIT0}${UNIT1.replace("## 1.", "## 5.")}${UNIT2}`],
    ["a second unit of number 1 right after section 1", [-1, 1], `${PRE}${UNIT0}${UNIT1}## 1. B2\nb2\n\n${UNIT2}`],
    ["the preamble line changed", [-1], `Q\n\n${UNIT0}${UNIT1}${UNIT2}`],
    ["a heading-like line inside the fence of section 1", [1], `${PRE}${UNIT0}## 1. B\n\`\`\`\nx\n## 7. X\n\`\`\`\n\n${UNIT2}`],
    ["a fence that is not closed at the head", [-1], `${PRE}${UNIT0}## 1. B\n\`\`\`\nx\n\`\`\`\n\`\`\`\n\n${UNIT2}`],
    ["a head book that is not valid UTF-8", [-1], Buffer.from([0xff, 0xfe, 0x0a])],
  ] as const)("%s gives %j", (_name, expected, head) => {
    expect(sectionsOf(head)).toEqual(expected);
  });

  it("gives -1 for a book that the PR deleted", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { [BOOK]: null }, { [BOOK]: BOOK0 });
    expect(scopeOf(attempt(repo, b, h)).bookSections).toEqual([-1]);
  });

  it("gives -1 for a book that the PR added (absent at the merge base and at the base)", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { [BOOK]: BOOK0 });
    expect(scopeOf(attempt(repo, b, h)).bookSections).toEqual([-1]);
  });

  it("gives -1 for a book that is a link at the head", () => {
    const repo = make();
    const [b] = recordPr(repo, {}, { [BOOK]: BOOK0 });
    repo.git("rm", "-q", BOOK);
    const h = commitLink(repo, BOOK, "elsewhere.md");
    expect(scopeOf(attempt(repo, b, h)).bookSections).toEqual([-1]);
  });

  it("gives the empty list when only the mode of the book changed", () => {
    const repo = make();
    const [b] = recordPr(repo, {}, { [BOOK]: BOOK0 });
    chmodSync(path.join(repo.dir, BOOK), 0o755);
    const h = repo.commit({ "src/x.ts": "x\n" });
    expect(repo.git("diff", "--name-only", b, h).split("\n")).toContain(BOOK);
    expect(scopeOf(attempt(repo, b, h)).bookSections).toEqual([]);
  });

  it("gives -1 when the book moved on the base branch after the fork and the PR changes it too", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n", [BOOK]: BOOK0 });
    const c1 = repo.commit({ [RECORD]: recordFile(), [BOOK]: `${PRE}${UNIT0}${UNIT1}## 2. C\ncc\n` });
    repo.git("checkout", "-q", "-b", "dev", b0);
    const d1 = repo.commit({ [BOOK]: `${PRE}## 0. A\naa\n\n${UNIT1}${UNIT2}` });
    expect(scopeOf(attempt(repo, d1, c1)).bookSections).toEqual([-1]);
  });

  it("gives the empty list when the book moved on the base branch only (the book is not among the paths)", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n", [BOOK]: BOOK0 });
    const c1 = repo.commit({ [RECORD]: recordFile(), "src/x.ts": "x\n" });
    repo.git("checkout", "-q", "-b", "dev", b0);
    const d1 = repo.commit({ [BOOK]: `${PRE}## 0. A\naa\n\n${UNIT1}${UNIT2}` });
    expect(scopeOf(attempt(repo, d1, c1)).bookSections).toEqual([]);
  });

  it("does not read a book that is not among the paths, even where it is unreadable everywhere", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { "src/x.ts": "x\n" }, { [BOOK]: "```\nnever closed\n" });
    const calls: string[][] = [];
    const a = attempt(repo, b, h, { sys: recording(calls) });
    expect(a.out).toEqual([LINE_BOTH]);
    expect(scopeOf(a).bookSections).toEqual([]);
    const oid = repo.git("rev-parse", `${h}:${BOOK}`);
    expect(calls.flat().filter((x) => x === BOOK || x === oid)).toEqual([]);
  });

  it("gives -1 when the book moved on the base branch, even where the book of the merge base cannot be read (rule 1 of 4.3 comes first)", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n", [BOOK]: "```\nnever closed\n" });
    const c1 = repo.commit({ [RECORD]: recordFile(), [BOOK]: BOOK0 });
    repo.git("checkout", "-q", "-b", "dev", b0);
    const d1 = repo.commit({ [BOOK]: `${BOOK0}more\n` });
    expect(scopeOf(attempt(repo, d1, c1)).bookSections).toEqual([-1]);
  });

  it("reads a book of exactly 8 MiB, and gives -1 for a head book above it", () => {
    const heading = "## 0. A\n";
    const exact = (letter: string): string => `${heading}${letter.repeat((8 << 20) - heading.length - 1)}\n`;
    const run = (head: string): unknown => {
      const repo = make();
      const [b, h] = recordPr(repo, { [BOOK]: head }, { [BOOK]: exact("a") });
      return scopeOf(attempt(repo, b, h)).bookSections;
    };
    expect(Buffer.byteLength(exact("a"))).toBe(8388608);
    expect(run(exact("b"))).toEqual([0]);
    expect(run(`${exact("b")}x`)).toEqual([-1]);
  });

  /** The output lines of `gate pr-scope` for a module PR whose last commit is `change`; the base holds the book and the record is in the PR. */
  const prScopeLines = (change: (repo: ReturnType<typeof make>) => string): string[] => {
    const repo = make();
    const [b] = recordPr(repo, {}, { [BOOK]: BOOK0 }, { kind: "module", place: "expr" });
    const f = fake({ ...baseFiles(), "scope.json": JSON.stringify(scopeOf(attempt(repo, b, change(repo)))) });
    expect(main(["pr-scope", "scope.json"], f.io)).toBe(1);
    return f.out;
  };

  it("is answered with a finding by `gate pr-scope` for -1 (a module PR)", () => {
    const lines = prScopeLines((repo) => repo.commit({ [BOOK]: `Q\n\n${UNIT0}${UNIT1}${UNIT2}` }));
    expect(lines.some((l) => l.startsWith(`book-section ${BOOK}#-1:`))).toBe(true);
  });

  it("is answered with `no section is declared` by `gate pr-scope` for the empty list (a module PR)", () => {
    const lines = prScopeLines((repo) => {
      chmodSync(path.join(repo.dir, BOOK), 0o755);
      return repo.commit({ "compiler/expr/src/x.ts": "x\n" });
    });
    expect(lines.some((l) => l.startsWith(`book-section ${BOOK}: the book changed but no section is declared`))).toBe(true);
  });

  it("prints nothing of the book or of a file name of the PR", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { [BOOK]: `${MARKER}\n${BOOK0}`, [`src/${MARKER}.ts`]: "x\n" }, { [BOOK]: BOOK0 });
    const a = attempt(repo, b, h);
    expect(a.out).toEqual([LINE_BOTH]);
    expect(a.out.join("\n")).not.toContain(MARKER);
    expect(scopeOf(a).bookSections).toEqual([-1]);
    expect(JSON.stringify(scopeOf(a).paths)).toContain(MARKER);
  });

  it("writes the same sections whatever the work tree holds in place of the book", () => {
    const repo = make();
    const [b, h] = recordPr(repo, { [BOOK]: `${PRE}${UNIT0}## 1. B\n\`\`\`\ny\n\`\`\`\n\n${UNIT2}` }, { [BOOK]: BOOK0 });
    writeFileSync(path.join(repo.dir, BOOK), "```\nnot the committed book\n");
    expect(scopeOf(attempt(repo, b, h)).bookSections).toEqual([1]);
  });
});
