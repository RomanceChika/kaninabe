import { chmodSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { baseFiles, fake, headings } from "../../__tests__/support.ts";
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

  const AA = "## 0. A\naa\n\n";
  const CC = "## 2. C\ncc\n";

  /** The commits of a PR and of the base branch that part at a base commit: `ours` changes the book in the PR, `move` changes it on the base branch. */
  const parted = (repo: ReturnType<typeof make>, ours: string, move: () => string): [string, string] => {
    const fork = repo.commit({ "base.txt": "b\n", [BOOK]: BOOK0 });
    const head = repo.commit({ [RECORD]: recordFile(), [BOOK]: ours });
    repo.git("checkout", "-q", "-b", "dev", fork);
    return [move(), head];
  };

  /** The sections that a PR which changes section 2 (unless `ours` says otherwise) reports after the book became `theirs` on the base branch. */
  const sectionsAfter = (theirs: string | null, ours = `${PRE}${UNIT0}${UNIT1}${CC}`): unknown => {
    const repo = make();
    return scopeOf(attempt(repo, ...parted(repo, ours, () => repo.commit({ [BOOK]: theirs })))).bookSections;
  };

  it("gives the sections that the PR changed when the book moved on the base branch only inside other sections (brief ST-198)", () => {
    expect(sectionsAfter(`${PRE}${AA}${UNIT1}${UNIT2}`)).toEqual([2]);
    expect(sectionsAfter(`${PRE}${AA}${UNIT1.replace("x", "y")}${UNIT2}`)).toEqual([2]);
    expect(sectionsAfter(`${PRE}${AA}${UNIT1}${UNIT2}`, `${PRE}${UNIT0}${UNIT1}## 2. Z\nc\n`)).toEqual([2]);
  });

  it("gives -1 when only some of the sections that the PR changed also moved on the base branch (brief ST-198)", () => {
    const ours = `${PRE}${AA}${UNIT1}${CC}`;
    expect(sectionsAfter(`${PRE}${UNIT0}${UNIT1.replace("x", "y")}${UNIT2}`, ours)).toEqual([0, 2]);
    expect(sectionsAfter(`${PRE}${UNIT0}${UNIT1}## 2. C\nother\n`, ours)).toEqual([-1]);
    expect(sectionsAfter(`${PRE}## 0. A\nother\n\n${UNIT1}${UNIT2}`, ours)).toEqual([-1]);
  });

  it("gives -1 for a book that the PR and the base branch both added after the fork (brief ST-198)", () => {
    const repo = make();
    const fork = repo.commit({ "base.txt": "b\n" });
    const head = repo.commit({ [RECORD]: recordFile(), [BOOK]: BOOK0 });
    repo.git("checkout", "-q", "-b", "dev", fork);
    expect(scopeOf(attempt(repo, repo.commit({ [BOOK]: `${PRE}${AA}${UNIT1}${UNIT2}` }), head)).bookSections).toEqual([-1]);
  });

  it.each([
    ["changed the section that the PR changed", `${PRE}${UNIT0}${UNIT1}## 2. C\nother\n`],
    ["changed that section to the same text", `${PRE}${UNIT0}${UNIT1}${CC}`],
    ["changed that section and another one", `${PRE}${AA}${UNIT1}## 2. C\nother\n`],
    ["added a section", `${PRE}${UNIT0}${UNIT1}${UNIT2}## 9. D\nd\n`],
    ["removed a section", `${PRE}${UNIT0}${UNIT2}`],
    ["swapped two sections", `${PRE}${UNIT1}${UNIT0}${UNIT2}`],
    ["renumbered a section", `${PRE}${UNIT0}${UNIT1.replace("## 1.", "## 5.")}${UNIT2}`],
    ["changed the text of a heading and not its number", `${PRE}## 0. Z\na\n\n${UNIT1}${UNIT2}`],
    ["changed the text before the first section", `Q\n\n${UNIT0}${UNIT1}${UNIT2}`],
    ["deleted the book", null],
    ["left a fence open in another section", `${PRE}## 0. A\na\n\`\`\`\n\`\`\`\n\`\`\`\n\n${UNIT1}${UNIT2}`],
  ] as const)("gives -1 when the PR changes section 2 and the base branch %s (brief ST-198)", (_name, theirs) => {
    expect(sectionsAfter(theirs)).toEqual([-1]);
  });

  it("gives -1 when the base branch turned the book into a link or changed its mode, also beside another section (brief ST-198)", () => {
    const after = (move: (repo: ReturnType<typeof make>) => string): unknown => {
      const repo = make();
      return scopeOf(attempt(repo, ...parted(repo, `${PRE}${UNIT0}${UNIT1}${CC}`, () => move(repo)))).bookSections;
    };
    const executable = (files: Record<string, string>) => (repo: ReturnType<typeof make>): string => {
      repo.commit(files);
      chmodSync(path.join(repo.dir, BOOK), 0o755);
      return repo.commit();
    };
    expect(after((repo) => {
      repo.git("rm", "-q", BOOK);
      return commitLink(repo, BOOK, "elsewhere.md");
    })).toEqual([-1]);
    expect(after(executable({}))).toEqual([-1]);
    expect(after(executable({ [BOOK]: `${PRE}${AA}${UNIT1}${UNIT2}` }))).toEqual([-1]);
  });

  it("keeps -1 for a head book that cannot be read or that has another structure, when the base branch moved another section (brief ST-198)", () => {
    const theirs = `${PRE}${AA}${UNIT1}${UNIT2}`;
    expect(sectionsAfter(theirs, "```\nnever closed\n")).toEqual([-1]);
    expect(sectionsAfter(theirs, `${PRE}${UNIT0}${UNIT1}## 9. D\nd\n\n${UNIT2}`)).toEqual([-1, 9]);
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

  it("is silent in `gate pr-scope` for a module PR whose own section changed while the base branch moved another one, and red when both changed it (brief ST-198)", () => {
    const own = headings.get(6);
    const book = (zero: string, six: string): string => `${PRE}## 0. A\n${zero}\n\n## 6. ${own}\n${six}\n`;
    const answered = (theirs: string): string[] => {
      const repo = make();
      const fork = repo.commit({ "base.txt": "b\n", [BOOK]: book("a", "s") });
      const head = repo.commit({ [RECORD]: recordFile({ kind: "module", place: "expr" }), [BOOK]: book("a", "ours") });
      repo.git("checkout", "-q", "-b", "dev", fork);
      const base = repo.commit({ [BOOK]: theirs });
      const f = fake({ ...baseFiles(), "scope.json": JSON.stringify(scopeOf(attempt(repo, base, head))) });
      main(["pr-scope", "scope.json"], f.io);
      return f.out.filter((l) => l.startsWith("book-section "));
    };
    expect(answered(book("aa", "s"))).toEqual([]);
    expect(answered(book("a", "theirs"))).toEqual([expect.stringMatching(`^book-section ${BOOK}#-1:`)]);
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
