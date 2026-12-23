import { describe, expect, it } from "vitest";
import { carryListSchema } from "../../carry/list.ts";
import { mockGit } from "../../__tests__/git-read-mock.ts";
import { carryOf } from "../carry.ts";
import { REASONS } from "../reasons.ts";

// The facts of a carry PR that collect reads from git (brief GT-1): the diff of the head against the merge base, and the listed source trees at the base.
const MERGE_BASE = "a".repeat(40);
const HEAD = "b".repeat(40);
const BASE = "d".repeat(40);
const OBJECT = "c".repeat(40);
const LIST = carryListSchema.parse({ rule: "r", moves: [{ id: "M", parts: [{ from: "old", to: "new" }] }] });
const raw = (path: string, status: "A" | "M" = "A") => ({ path: Buffer.from(path), status, oldMode: "000000", mode: "100644", oldObject: "0".repeat(40), object: OBJECT });
const entry = (path: string) => ({ path, mode: "100644", type: "blob", object: OBJECT });

const git = (rows: ReturnType<typeof raw>[]) => {
  const mock = mockGit();
  mock.given("diffRaw", [MERGE_BASE, HEAD], { kind: "ok", value: rows });
  mock.given("treeListing", [BASE], { kind: "ok", value: [entry("old/a.ts"), entry("older/b.ts"), entry("other.ts"), entry("old/sub/c.ts"), entry("new/a.ts"), entry("newer/x.ts")] });
  return mock.reader;
};
const facts = { base: BASE, mergeBase: MERGE_BASE, head: HEAD };

describe("carryOf: the facts of a carry PR from git", () => {
  it("gives each path of the PR with the mode and object of the head, and the files of the source trees at the base only", () => {
    expect(carryOf(git([raw("new/a.ts")]), facts, ["new/a.ts"], LIST)).toEqual({
      changes: [{ path: "new/a.ts", status: "A", mode: "100644", object: OBJECT }],
      sources: [{ path: "old/a.ts", mode: "100644", object: OBJECT }, { path: "old/sub/c.ts", mode: "100644", object: OBJECT }],
      occupied: ["new/a.ts"],
    });
  });

  it("stops when the diff lists another number of paths than the PR has", () => {
    expect(() => carryOf(git([raw("new/a.ts"), raw("new/b.ts")]), facts, ["new/a.ts"], LIST)).toThrow(REASONS.gitRead);
  });

  it("stops when the diff lists another path than the PR has, byte for byte", () => {
    expect(() => carryOf(git([raw("new/a.ts")]), facts, ["new/b.ts"], LIST)).toThrow(REASONS.gitRead);
  });

  it("stops when the PR is a carry PR and the list of the base was not given", () => {
    expect(() => carryOf(git([raw("new/a.ts")]), facts, ["new/a.ts"], undefined)).toThrow(REASONS.gitRead);
  });

  it("stops when git cannot list the tree of the base", () => {
    const mock = mockGit();
    mock.given("diffRaw", [MERGE_BASE, HEAD], { kind: "ok", value: [raw("new/a.ts")] });
    mock.given("treeListing", [BASE], { kind: "interrupted" });
    expect(() => carryOf(mock.reader, facts, ["new/a.ts"], LIST)).toThrow(REASONS.gitRead);
  });
});
