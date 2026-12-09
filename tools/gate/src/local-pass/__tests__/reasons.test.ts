import { describe, expect, it } from "vitest";
import { LOCAL_REASONS } from "../reasons.ts";

type Key = keyof typeof LOCAL_REASONS;

/** The texts that the brief quotes (ST-26, 4.7): the tests do not take them from the code. */
const EXACT: Record<Key, string> = {
  noHead: "the checkout has no commit",
  submodule: "the tree holds a submodule",
  unclean: "the work tree holds changes, files that are not committed, or files hidden by an ignore rule that is not committed",
  changed: "the run changed the work tree",
  gitDir: "the git directory cannot be read or written",
  otherGitDir: "the push names another git directory than this work tree's",
  otherWorkTree: "the push names another work tree than this one",
};

describe("the reasons of the local pass (ST-26, 4.7)", () => {
  it("has a text for exactly the keys of the brief, each as the brief quotes it, and all texts differ", () => {
    expect(Object.keys(LOCAL_REASONS).sort()).toEqual(Object.keys(EXACT).sort());
    for (const key of Object.keys(EXACT) as Key[]) expect(LOCAL_REASONS[key]).toBe(EXACT[key]);
    expect(new Set(Object.values(LOCAL_REASONS)).size).toBe(Object.keys(LOCAL_REASONS).length);
  });
});
