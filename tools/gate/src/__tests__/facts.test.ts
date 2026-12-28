import { describe, expect, it } from "vitest";
import { factsSchema, isChain } from "../facts.ts";
import { H, MERGE_BASE, RECORD_PATH, clearSteps, facts, rec } from "./support.ts";
import type { Raw, Step } from "./support.ts";
import { listOf, present, rawOf } from "./present.ts";

const ok = (value: unknown): boolean => factsSchema.safeParse(value).success;
const clear = (over: Raw = {}): Raw => facts(clearSteps(), over);
const commitsOf = (value: Raw): Raw[] => listOf(value["commits"]).map((c) => ({ ...rawOf(c) }));
const chain = (value: Raw): boolean => isChain(factsSchema.parse(value));

describe("PR facts, the schema (brief S0-2b1, 4.2)", () => {
  it("accepts the facts of the clear chain, with and without a record path", () => {
    expect(ok(clear())).toBe(true);
    const bare: Step[] = [{ paths: ["a.ts"], record: null }];
    expect(ok(facts(bare, { recordPath: undefined, records: [], brief: null, plan: null }))).toBe(true);
  });

  it("refuses an unknown key, at the top and in a commit, a record and the brief", () => {
    const commits = commitsOf(clear());
    expect(ok(clear({ extra: 1 }))).toBe(false);
    expect(ok(clear({ commits: [{ ...commits[0], extra: 1 }, ...commits.slice(1)] }))).toBe(false);
    expect(ok(clear({ records: [{ path: RECORD_PATH, status: "added", extra: 1 }] }))).toBe(false);
    expect(ok(clear({ brief: { sha256: "e".repeat(64), extra: 1 }, plan: null }))).toBe(false);
  });

  it.each([
    ["a short head", { head: "abc" }],
    ["a merge base in upper case", { mergeBase: "A".repeat(40) }],
    ["a missing base", { base: undefined }],
    ["a repository with white space", { repository: "own er/name" }],
    ["a repository without a slash", { repository: "owner" }],
    ["a repository with two slashes", { repository: "o/n/x" }],
    ["a pull request number of zero", { pr: 0 }],
    ["a pull request number that is a fraction", { pr: 1.5 }],
    ["no commits", { commits: [] }],
    ["a brief that is not 64 hex", { brief: { sha256: "e".repeat(63) }, plan: null }],
    ["a brief that is missing", { brief: undefined }],
    ["a record path outside records/", { recordPath: "docs/ST-99.json" }],
    ["a record entry outside records/", { records: [{ path: "docs/x.json", status: "added" }] }],
    ["a record entry with an unknown status", { records: [{ path: RECORD_PATH, status: "renamed" }] }],
  ])("refuses %s", (_name, over) => {
    expect(ok(clear(over))).toBe(false);
  });

  it.each([
    ["a commit without parents", { parents: [] }],
    ["a parent that is not a sha", { parents: ["x"] }],
    ["an empty path", { paths: [""] }],
    ["a record that is a number", { record: 1 }],
    ["a missing record", { record: undefined }],
  ])("refuses a commit with %s", (_name, change) => {
    const commits = commitsOf(clear());
    expect(ok(clear({ commits: [{ ...commits[0], ...change }, ...commits.slice(1)] }))).toBe(false);
  });

  it("accepts a commit with no path and a record that is null", () => {
    const commits = commitsOf(clear());
    expect(ok(clear({ commits: [{ ...commits[0], paths: [], record: null }, ...commits.slice(1)] }))).toBe(true);
  });

  it("refuses a record text without a record path (the file is not there when there is no path)", () => {
    expect(ok(clear({ recordPath: undefined }))).toBe(false);
    expect(ok(facts([{ paths: ["a.ts"], record: rec([]) }], { recordPath: undefined, records: [], brief: null, plan: null }))).toBe(false);
  });
});

describe("PR facts, the form and the identity of a commit (brief ST-33, 4.4)", () => {
  const withCommit = (change: Raw): Raw => {
    const commits = commitsOf(clear());
    return clear({ commits: [{ ...commits[0], ...change }, ...commits.slice(1)] });
  };
  const blank = { name: "", email: "" };

  it.each(["form", "author", "committer", "keys"])("requires the key %s of a commit", (key) => {
    expect(ok(withCommit({ [key]: undefined }))).toBe(false);
  });

  it.each([
    ["a form of another word", { form: "odd" }],
    ["a name of 257 bytes", { author: { name: "x".repeat(257), email: "a@example.com" } }],
    ["an address of 257 bytes", { committer: { name: "c", email: "x".repeat(257) } }],
    ["a person with an unknown key", { author: { name: "a", email: "a@example.com", extra: 1 } }],
    ["keys that are not sorted", { keys: ["b", "a"] }],
    ["keys with a duplicate", { keys: ["a", "a"] }],
    ["a key with an upper-case letter", { keys: ["Upper"] }],
    ["201 keys", { keys: Array.from({ length: 201 }, (_, i) => `k${String(i).padStart(3, "0")}`) }],
    ["an other commit with a name that is not empty", { form: "other", author: { name: "a", email: "" }, committer: blank, keys: [] }],
    ["an other commit with an address that is not empty", { form: "other", author: blank, committer: { name: "", email: "c@example.com" }, keys: [] }],
    ["an other commit with a key", { form: "other", author: blank, committer: blank, keys: ["a"] }],
  ])("refuses %s", (_name, change) => {
    expect(ok(withCommit(change))).toBe(false);
  });

  it("accepts 256 bytes, 200 keys, and an other commit with four empty strings and no key", () => {
    expect(ok(withCommit({ author: { name: "x".repeat(256), email: "\u00e9".repeat(128) } }))).toBe(true);
    expect(ok(withCommit({ keys: Array.from({ length: 200 }, (_, i) => `k${String(i).padStart(3, "0")}`) }))).toBe(true);
    expect(ok(withCommit({ form: "other", author: blank, committer: blank, keys: [] }))).toBe(true);
  });

  it("holds the keys of a commit in the order of brief 4.3 in what the schema gives back", () => {
    expect(Object.keys(present(factsSchema.parse(clear()).commits[0]))).toEqual(["sha", "parents", "paths", "record", "form", "author", "committer", "keys"]);
  });
});

describe("PR facts, not a chain is could-not-run (brief S0-2b1, 4.2)", () => {
  const wrong = (index: number, parents: string[]): Raw => {
    const commits = commitsOf(clear());
    commits[index] = { ...commits[index], parents };
    return clear({ commits });
  };

  it("is a chain: the clear steps; a merge commit whose first parent is the commit before", () => {
    expect(chain(clear())).toBe(true);
    expect(chain(wrong(2, [H(2), H(777)]))).toBe(true);
  });

  it.each([
    ["the first commit with a first parent that is not the merge base", wrong(0, [H(901)])],
    ["a commit in the middle with a wrong first parent", wrong(2, [H(1)])],
    ["a commit in the middle whose first parent is its second parent only", wrong(2, [H(777), H(2)])],
    ["a head that is not the last commit", clear({ head: H(4) })],
    ["a sha twice", (() => {
      const commits = commitsOf(clear());
      commits[3] = { ...commits[3], sha: H(2) };
      commits[4] = { ...commits[4], parents: [H(2)] };
      return clear({ commits });
    })()],
    ["a commit with the sha of the merge base", (() => {
      const commits = commitsOf(clear());
      commits[0] = { ...commits[0], sha: MERGE_BASE };
      commits[1] = { ...commits[1], parents: [MERGE_BASE] };
      return clear({ commits });
    })()],
  ])("is not a chain with %s", (_name, value) => {
    expect(chain(value)).toBe(false);
  });
});
