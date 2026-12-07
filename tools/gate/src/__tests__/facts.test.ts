import { describe, expect, it } from "vitest";
import { factsSchema, isChain } from "../facts.ts";
import { H, MERGE_BASE, RECORD_PATH, clearSteps, facts, rec } from "./support.ts";
import type { Raw, Step } from "./support.ts";

const ok = (value: unknown): boolean => factsSchema.safeParse(value).success;
const clear = (over: Raw = {}): Raw => facts(clearSteps(), over);
const commitsOf = (value: Raw): Raw[] => (value["commits"] as Raw[]).map((c) => ({ ...c }));
const chain = (value: Raw): boolean => isChain(factsSchema.parse(value));

describe("PR facts, the schema (brief S0-2b1, 4.2)", () => {
  it("accepts the facts of the clear chain, with and without a record path", () => {
    expect(ok(clear())).toBe(true);
    const bare: Step[] = [{ paths: ["a.ts"], record: null }];
    expect(ok(facts(bare, { recordPath: undefined, records: [], brief: null }))).toBe(true);
  });

  it("refuses an unknown key, at the top and in a commit, a record and the brief", () => {
    const commits = commitsOf(clear());
    expect(ok(clear({ extra: 1 }))).toBe(false);
    expect(ok(clear({ commits: [{ ...commits[0], extra: 1 }, ...commits.slice(1)] }))).toBe(false);
    expect(ok(clear({ records: [{ path: RECORD_PATH, status: "added", extra: 1 }] }))).toBe(false);
    expect(ok(clear({ brief: { sha256: "e".repeat(64), extra: 1 } }))).toBe(false);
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
    ["a brief that is not 64 hex", { brief: { sha256: "e".repeat(63) } }],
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
    expect(ok(facts([{ paths: ["a.ts"], record: rec([]) }], { recordPath: undefined, records: [], brief: null }))).toBe(false);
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
