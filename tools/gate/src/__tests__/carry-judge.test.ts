import { describe, expect, it, vi } from "vitest";
import { repos } from "../collect/__tests__/repo.ts";
import { judged, tables } from "./judge-repo.ts";
import { LOCAL, ONE, PG, carryPr, carryTables } from "./carry-repo.ts";
import type { Put } from "./carry-repo.ts";

vi.mock("../ready.table.ts", async (load) => (await import("./not-asked.ts")).withMadeUp(await load<object>()));

// `gate carry` on real git, through `gate judge` (collect, then every gate in one process): the verdict of a carry PR (brief GT-1, item 8.1).
const make = repos();
const TEXT = "export const closed = 1;\n";

/** The carry findings (rule and path) that `gate judge` prints, the exit code and all the lines. */
const carry = (base: Record<string, Put>, head: Record<string, Put | null>): { out: string[]; code: number; all: string[] } => {
  const repo = make();
  carryTables(repo);
  const [from, to] = carryPr(repo, base, head);
  const a = judged(repo, from, to);
  return { out: a.out.filter((l) => /^carry-/.test(l)).map((l) => l.slice(0, l.indexOf(":"))), code: a.code, all: a.out };
};
const gateLine = (all: readonly string[]): string | undefined => all.find((l) => l.startsWith("gate carry:"));

describe("gate judge reads the carry gate of a carry PR (brief GT-1)", () => {
  it("passes a move whose destination is byte-equal to its source: the gate carry line is green, and no carry finding is named", () => {
    const { out, all } = carry({ [ONE.from]: TEXT }, { [ONE.to]: TEXT });
    expect(out).toEqual([]);
    expect(gateLine(all)).toBe("gate carry: green");
  });

  it("is red on a move of the list when the destination has none of the forms of the v3 tree, and on nothing else (ST-221)", () => {
    const { code, all } = carry({ [ONE.from]: TEXT }, { [ONE.to]: TEXT });
    expect(all.filter((l) => !l.endsWith(": green")).map((l) => l.replace(/: tools.*/, ""))).toEqual(["gate collect: wrote facts.json and scope.json", `tree-file ${ONE.to}`, "gate freeze: 1 finding(s)", "gate judge: red"]);
    expect(code).toBe(1);
  });

  it("is red when one line of the destination is edited", () => {
    const { out, code, all } = carry({ [ONE.from]: TEXT }, { [ONE.to]: `${TEXT}// one line more\n` });
    expect(out).toEqual([`carry-differs ${ONE.to}`]);
    expect(gateLine(all)).toBe("gate carry: 1 finding(s)");
    expect([code, all.at(-1)]).toEqual([1, "gate judge: red"]);
  });

  it("is red when only the mode differs (the destination is executable, the source is not)", () => {
    const { out, code } = carry({ [ONE.from]: TEXT }, { [ONE.to]: { text: TEXT, exec: true } });
    expect(out).toEqual([`carry-differs ${ONE.to}`]);
    expect(code).toBe(1);
  });

  it("is red when the source is executable and the destination is not", () => {
    const { out } = carry({ [ONE.from]: { text: TEXT, exec: true } }, { [ONE.to]: TEXT });
    expect(out).toEqual([`carry-differs ${ONE.to}`]);
  });

  it("passes an executable source carried as an executable file", () => {
    const { out, all } = carry({ [ONE.from]: { text: TEXT, exec: true } }, { [ONE.to]: { text: TEXT, exec: true } });
    expect(out).toEqual([]);
    expect(gateLine(all)).toBe("gate carry: green");
  });

  it("is red when the source is changed in the PR: the source stays", () => {
    const { out, code } = carry({ [ONE.from]: TEXT }, { [ONE.to]: TEXT, [ONE.from]: `${TEXT}// changed\n` });
    expect(out).toEqual([`carry-source-changed ${ONE.from}`]);
    expect(code).toBe(1);
  });

  it("is red when the source is deleted (a move is not a removal): the source is named, and the destination is judged against the base", () => {
    const { out, code } = carry({ [ONE.from]: TEXT }, { [ONE.to]: TEXT, [ONE.from]: null });
    expect(out).toEqual([`carry-source-changed ${ONE.from}`]);
    expect(code).toBe(1);
  });

  it("reads the source from the base commit, not from the merge base: the base fixed its source after the PR branched, so the old copy is red", () => {
    const repo = make();
    carryTables(repo);
    const [mergeBase, head] = carryPr(repo, { [ONE.from]: TEXT }, { [ONE.to]: TEXT });
    repo.git("checkout", "-q", "-b", "later", mergeBase);
    repo.commit({ [ONE.from]: `${TEXT}// fixed at the base\n` });
    const base = repo.git("rev-parse", "HEAD");
    const a = judged(repo, base, head);
    expect(a.out.filter((l) => /^carry-/.test(l)).map((l) => l.slice(0, l.indexOf(":")))).toEqual([`carry-differs ${ONE.to}`]);
    expect(a.code).toBe(1);
  });

  it("is red when the destination already existed at the base and the PR updates it", () => {
    const { out, code } = carry({ [ONE.from]: TEXT, [ONE.to]: "old\n" }, { [ONE.to]: TEXT });
    expect(out).toEqual([`carry-edit ${ONE.to}`]);
    expect(code).toBe(1);
  });

  it("is red when the base added the destination after the PR branched: the diff shows an addition, the merge would update the file of the base", () => {
    const repo = make();
    carryTables(repo);
    const [mergeBase, head] = carryPr(repo, { [ONE.from]: TEXT }, { [ONE.to]: TEXT });
    repo.git("checkout", "-q", "-b", "later", mergeBase);
    repo.commit({ [ONE.to]: "added at the base\n" });
    const a = judged(repo, repo.git("rev-parse", "HEAD"), head);
    expect(a.out.filter((l) => /^carry-/.test(l)).map((l) => l.slice(0, l.indexOf(":")))).toEqual([`carry-edit ${ONE.to}`]);
    expect(a.code).toBe(1);
  });

  it("is red when a registered destination is updated and the update would make it equal: it is still an edit", () => {
    const { out } = carry({ [ONE.from]: TEXT, [ONE.to]: `${TEXT}x` }, { [ONE.to]: TEXT });
    expect(out).toEqual([`carry-edit ${ONE.to}`]);
  });

  it("is red when only some of the files of a tree are added", () => {
    const base = { [`${LOCAL.from}/a.mts`]: "a\n", [`${LOCAL.from}/b.mts`]: "b\n", [`${PG.from}/p.mts`]: "p\n" };
    const { out, code } = carry(base, { [`${LOCAL.to}/a.mts`]: "a\n" });
    expect(out).toEqual([`carry-incomplete ${LOCAL.to}/b.mts`, `carry-incomplete ${PG.to}/p.mts`]);
    expect(code).toBe(1);
  });

  it("is red when a file of the tree has another name at the destination (a rename)", () => {
    const { out } = carry(
      { [`${LOCAL.from}/a.mts`]: "a\n", [`${PG.from}/p.mts`]: "p\n" },
      { [`${LOCAL.to}/renamed.mts`]: "a\n", [`${PG.to}/p.mts`]: "p\n" },
    );
    expect(out).toEqual([`carry-incomplete ${LOCAL.to}/a.mts`, `carry-extra ${LOCAL.to}/renamed.mts`]);
  });

  it("passes a tree of two parts that is carried whole, with an empty file among the files", () => {
    const { out, all } = carry(
      { [`${LOCAL.from}/a.mts`]: "a\n", [`${LOCAL.from}/empty.mts`]: "", [`${PG.from}/p.mts`]: "p\n" },
      { [`${LOCAL.to}/a.mts`]: "a\n", [`${LOCAL.to}/empty.mts`]: "", [`${PG.to}/p.mts`]: "p\n" },
    );
    expect(out).toEqual([]);
    expect(gateLine(all)).toBe("gate carry: green");
  });

  it("is red when an empty file stands for a file with content", () => {
    const { out } = carry({ [ONE.from]: TEXT }, { [ONE.to]: "" });
    expect(out).toEqual([`carry-differs ${ONE.to}`]);
  });

  it("is red when a path that the list does not hold is in the PR", () => {
    const { out, code } = carry({ [ONE.from]: TEXT }, { [ONE.to]: TEXT, "tools/closed-surface/extra.mts": "x\n", "unlisted.txt": "u\n" });
    expect(out).toEqual(["carry-path tools/closed-surface/extra.mts", "carry-path unlisted.txt"]);
    expect(code).toBe(1);
  });

  it("is red when the source cannot be read at the base", () => {
    const { out, code } = carry({ "other.txt": "o\n" }, { [ONE.to]: TEXT });
    expect(out).toEqual([`carry-source-unreadable ${ONE.from}`]);
    expect(code).toBe(1);
  });

  it("is red, with one finding on the PR, when destinations of two moves are in it", () => {
    const { out } = carry({ [ONE.from]: TEXT, [`${LOCAL.from}/a.mts`]: "a\n" }, { [ONE.to]: TEXT, [`${LOCAL.to}/a.mts`]: "a\n" });
    expect(out).toEqual(["carry-mixed (pr)"]);
  });

  it("could not run when the base has no list of carry moves: collect says so and nothing is judged", () => {
    const repo = make();
    tables(repo);
    const [from, to] = carryPr(repo, { [ONE.from]: TEXT }, { [ONE.to]: TEXT });
    const a = judged(repo, from, to);
    expect(a.out).toEqual([expect.stringMatching(/^gate collect: could not run \(tools\/gate\/fixtures\/carry-moves\.json is not there\)$/), "gate judge: could not run"]);
    expect(a.code).toBe(2);
  });
});
