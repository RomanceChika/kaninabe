import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import type { ChainFacts } from "../../facts.ts";
import { commitIdentityFindings } from "../../review-record.ts";
import { objectFactsOf } from "../commit-object.ts";
import type { ObjectFacts } from "../commit-object.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../sys.ts";
import type { Sys } from "../sys.ts";
import { IDENTITY, repos } from "./repo.ts";
import type { Repo } from "./repo.ts";

const make = repos();
const DATE = "1700000000 +0900";
const NOBODY = { name: "", email: "" };
const OTHER: ObjectFacts = { form: "other", author: NOBODY, committer: NOBODY, keys: [] };

interface Parts {
  /** The text of the header lines between the parents and the empty line; the default is the two lines of an ordinary commit. */
  readonly lines?: readonly string[];
  readonly tree?: string | null;
  readonly parents?: readonly string[];
  readonly message?: string | Buffer;
  /** The whole text, as it is. */
  readonly raw?: string | Buffer;
}

/** The text of a commit object made of `parts`, over the parent and the tree that `world` made. */
const commitInput = (parts: Parts, parent: string, tree: string): Buffer => {
  const lines = parts.lines ?? [`author A <a@example.com> ${DATE}`, `committer C <c@example.com> ${DATE}`];
  const head = [...(parts.tree === null ? [] : [`tree ${parts.tree ?? tree}`]), ...(parts.parents ?? [parent]).map((p) => `parent ${p}`), ...lines].join("\n");
  const message = Buffer.isBuffer(parts.message) ? parts.message : Buffer.from(parts.message ?? "message\n");
  return parts.raw === undefined ? Buffer.concat([Buffer.from(`${head}\n\n`), message]) : Buffer.from(parts.raw);
};

/** A repository with a base commit and the real interface of git over it. */
const world = (): { repo: Repo; sys: Sys; parent: string; tree: string; put: (parts?: Parts, literally?: boolean) => string; facts: (parts?: Parts, literally?: boolean) => ObjectFacts } => {
  const repo = make();
  const parent = repo.commit({ "base.txt": "b\n" });
  const tree = repo.git("rev-parse", `${parent}^{tree}`);
  const sys = realSys(repo.dir, GIT_OUTPUT_LIMIT, process.env.PATH ?? "");
  const put = (parts: Parts = {}, literally = false): string => {
    const input = commitInput(parts, parent, tree);
    return execFileSync("git", ["hash-object", "-t", "commit", "-w", ...(literally ? ["--literally"] : []), "--stdin"], { cwd: repo.dir, input, encoding: "utf8" }).trim();
  };
  const facts = (parts: Parts = {}, literally = false): ObjectFacts => objectFactsOf(sys, put(parts, literally), parts.parents ?? [parent]);
  return { repo, sys, parent, tree, put, facts };
};

const person = (name: string, email: string): { name: string; email: string } => ({ name, email });
const A = person("A", "a@example.com");
const C = person("C", "c@example.com");

describe("the facts of one commit object (brief ST-33, 4.3)", () => {
  it("an ordinary commit: plain, its four strings, and its keys (a key is found on any line, in lower case, once)", () => {
    const { repo, sys, parent } = world();
    const lines = [
      "feat: x", "Co-Authored-By: A <a@b>", "Other-Key : q", "Tab-Key\t: v", " Indented: v", "two words: x", "9key: x",
      `${"k".repeat(64)}: v`, `${"m".repeat(65)}: v`, "Dup: a", "DUP: b",
    ];
    const sha = repo.commit({ "x.txt": "x\n" }, lines.join("\n"));
    expect(objectFactsOf(sys, sha, [parent])).toEqual({
      form: "plain",
      author: person(IDENTITY.name, IDENTITY.email),
      committer: person(IDENTITY.name, IDENTITY.email),
      keys: ["co-authored-by", "dup", "feat", "k".repeat(64), "other-key", "tab-key"],
    });
  });

  it("keeps a non-ASCII name", () => {
    const w = world();
    expect(w.facts({ lines: [`author 名前 <a@example.com> ${DATE}`, `committer C <c@example.com> ${DATE}`] })).toMatchObject({ form: "plain", author: person("名前", "a@example.com") });
  });

  describe("a name and an address of 256 bytes are plain, of 257 bytes are other, each of the four alone", () => {
    const at = (kind: "author" | "committer", name: string, email: string): string => `${kind} ${name} <${email}> ${DATE}`;
    const long = (n: number): string => "x".repeat(n);
    for (const [which, kind, part] of [["author name", "author", "name"], ["author address", "author", "address"], ["committer name", "committer", "name"], ["committer address", "committer", "address"]] as const) {
      it(which, () => {
        const build = (n: number): string[] => {
          const own = part === "name" ? at(kind, long(n), "e@example.com") : at(kind, "N", `${long(n - 12)}@example.com`);
          return kind === "author" ? [own, at("committer", "C", "c@example.com")] : [at("author", "A", "a@example.com"), own];
        };
        const w = world();
        expect(w.facts({ lines: build(256) }).form).toBe("plain");
        expect(w.facts({ lines: build(257) })).toEqual(OTHER);
      });
    }
  });

  it("a signature header is plain (its continuation lines start with one space)", () => {
    const w = world();
    const lines = [`author A <a@example.com> ${DATE}`, `committer C <c@example.com> ${DATE}`, "gpgsig -----BEGIN SIGNATURE-----", " ", " body", " -----END SIGNATURE-----"];
    expect(w.facts({ lines })).toMatchObject({ form: "plain", author: A, committer: C });
  });

  it("two parents (a merge of a side branch) are plain", () => {
    const w = world();
    const second = w.repo.commit({ "s.txt": "s\n" });
    expect(w.facts({ parents: [w.parent, second] })).toMatchObject({ form: "plain" });
  });

  describe("other, one case each", () => {
    const person2 = [`author A <a@example.com> ${DATE}`, `committer C <c@example.com> ${DATE}`] as const;
    it.each([
      ["an encoding header", [...person2, "encoding ISO-8859-1"]],
      ["a mergetag header", [...person2, "mergetag object 0000000000000000000000000000000000000000", " type commit"]],
      ["an unknown header", [...person2, "unknown value"]],
      ["a gpgsig-sha256 header", [...person2, "gpgsig-sha256 x", " y"]],
      ["a second gpgsig", [...person2, "gpgsig x", " y", "gpgsig z", " w"]],
      ["a header after the signature that is no continuation", [...person2, "gpgsig x", "stray"]],
    ])("%s", (_name, lines) => {
      expect(world().facts({ lines })).toEqual(OTHER);
    });

    it.each([
      ["committer before author", [`committer C <c@example.com> ${DATE}`, `author A <a@example.com> ${DATE}`], {}],
      ["no tree line", [...person2], { tree: null }],
      ["a date that is not digits", [`author A <a@example.com> x ${"+0900"}`, `committer C <c@example.com> ${DATE}`], {}],
      ["a < inside an address", [`author A <a<@example.com> ${DATE}`, `committer C <c@example.com> ${DATE}`], {}],
      ["a time zone that is not four digits", [`author A <a@example.com> 1700000000 +09`, `committer C <c@example.com> ${DATE}`], {}],
    ] as const)("%s (written with --literally)", (_name, lines, more) => {
      expect(world().facts({ lines: [...lines], ...more }, true)).toEqual(OTHER);
    });

    it("a parent line more, or less, than the parents of the facts, and the same number in another order", () => {
      const w = world();
      const second = w.repo.commit({ "s.txt": "s\n" });
      const sha = w.put({ parents: [w.parent, second] });
      expect(objectFactsOf(w.sys, sha, [w.parent])).toEqual(OTHER);
      expect(objectFactsOf(w.sys, w.put(), [w.parent, second])).toEqual(OTHER);
      expect(objectFactsOf(w.sys, sha, [second, w.parent])).toEqual(OTHER);
      expect(objectFactsOf(w.sys, sha, [w.parent, second]).form).toBe("plain");
    });

    it("no empty line, in three forms (written with --literally)", () => {
      const w = world();
      const head = `tree ${w.tree}\nparent ${w.parent}\nauthor A <a@example.com> ${DATE}\ncommitter C <c@example.com> ${DATE}`;
      expect(w.facts({ raw: `${head}\n` }, true)).toEqual(OTHER);
      expect(w.facts({ raw: `${head}\nmessage line\n` }, true)).toEqual(OTHER);
      expect(w.facts({ raw: head }, true)).toEqual(OTHER);
    });

    it("a NUL in the message (written with --literally)", () => {
      expect(world().facts({ message: Buffer.from("a\0b\n") }, true)).toEqual(OTHER);
    });

    it("bytes that are not UTF-8, in the message and in a name", () => {
      const w = world();
      expect(w.facts({ message: Buffer.from([0x61, 0xff, 0x0a]) })).toEqual(OTHER);
      const raw = Buffer.concat([Buffer.from(`tree ${w.tree}\nparent ${w.parent}\nauthor `), Buffer.from([0xff]), Buffer.from(` <a@example.com> ${DATE}\ncommitter C <c@example.com> ${DATE}\n\nm\n`)]);
      expect(w.facts({ raw })).toEqual(OTHER);
    });

    it("a message of 65,537 bytes (65,536 is plain)", () => {
      const w = world();
      expect(w.facts({ message: "x".repeat(65536) }).form).toBe("plain");
      expect(w.facts({ message: "x".repeat(65537) })).toEqual(OTHER);
    });

    it("201 different keys (200 is plain)", () => {
      const w = world();
      const keys = (n: number): string => Array.from({ length: n }, (_, i) => `k${i}: v`).join("\n");
      expect(w.facts({ message: keys(200) })).toMatchObject({ form: "plain" });
      expect(w.facts({ message: keys(200) }).keys).toHaveLength(200);
      expect(w.facts({ message: keys(201) })).toEqual(OTHER);
    });

    it("an object above 256 KiB: other, and the call for its bytes is not made", () => {
      const w = world();
      const sha = w.put({ message: "x".repeat(262144) });
      const calls: string[][] = [];
      const counting: Sys = { ...w.sys, git: (args) => (calls.push([...args]), w.sys.git(args)) };
      expect(objectFactsOf(counting, sha, [w.parent])).toEqual(OTHER);
      expect(calls.filter((a) => a[a.indexOf("cat-file") + 1] === "commit")).toEqual([]);
      expect(calls.filter((a) => a[a.indexOf("cat-file") + 1] === "-s")).toHaveLength(1);
    });

    it("for every other the four strings are empty and keys is empty, whatever the object said", () => {
      const w = world();
      const got = w.facts({ lines: [...person2, "encoding x"], message: "feat: x\n" });
      expect(got).toEqual({ form: "other", author: NOBODY, committer: NOBODY, keys: [] });
    });
  });

  it("a commit as the hosting service makes it on its pages: plain with that committer, and the rule's finding from the object to the finding", () => {
    const w = world();
    const lines = [`author A <a@example.com> ${DATE}`, `committer Other <other@example.com> ${DATE}`, "gpgsig x", " y"];
    const sha = w.put({ lines });
    const got = objectFactsOf(w.sys, sha, [w.parent]);
    expect(got).toMatchObject({ form: "plain", author: A, committer: person("Other", "other@example.com") });
    const chain: ChainFacts = {
      base: w.parent, head: sha, mergeBase: w.parent, records: [], netDiff: [], brief: null, plan: null, pointed: [],
      commits: [{ sha, parents: [w.parent], paths: [], record: null, form: got.form, author: { ...got.author }, committer: { ...got.committer }, keys: [...got.keys] }],
    };
    const found = commitIdentityFindings(chain, { author: A, committer: A, refusedKeys: ["co-authored-by"] });
    expect(found).toEqual([expect.objectContaining({ rule: "commit-identity", path: sha.slice(0, 8), message: "the committer is not the identity of the bindings" })]);
  });
});
