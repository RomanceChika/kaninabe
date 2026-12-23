import { describe, expect, it } from "vitest";
import { LOCAL_REASONS } from "../reasons.ts";
import { check } from "../check.ts";
import { run } from "../run.ts";
import { BASE_FILES, OK, capture, localOf, placeOf, reasonLine, repos } from "./support.ts";
import { writeFileSync } from "node:fs";
import path from "node:path";

type Key = keyof typeof LOCAL_REASONS;
const isKey = (name: string): name is Key => Object.hasOwn(LOCAL_REASONS, name);

/** The texts that the brief quotes (ST-26a, 4.7): the tests do not take them from the code. */
const EXACT: Record<Key, string> = {
  noHead: "the checkout has no commit",
  submodule: "the tree holds a submodule",
  unclean: "the work tree holds changes, files that are not committed, or files hidden by an ignore rule that is not committed",
  changed: "the run changed the work tree",
  gitDir: "the git directory cannot be read or written",
  running: "another run holds the lock of this work tree",
  otherGitDir: "the push names another git directory than this work tree's",
  otherWorkTree: "the push names another work tree than this one",
  logWrite: "the log of a row cannot be written",
};

const make = repos();
const H = "2".repeat(40);
/** A scenario for each key that ends with exit 2 and exactly the line of the reason. */
const CASES: Record<Key, () => { code: number; out: string[] }> = {
  noHead: () => {
    const repo = make();
    const c = capture();
    return { code: run(H, OK, localOf(repo), c.io), out: c.out };
  },
  submodule: () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.git("update-index", "--add", "--cacheinfo", `160000,${"1".repeat(40)},sub`);
    repo.git("commit", "-q", "-m", "sub");
    const c = capture();
    return { code: run(base, OK, localOf(repo), c.io), out: c.out };
  },
  unclean: () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "a.txt": "a\n" }, "pr");
    writeFileSync(path.join(repo.dir, "loose.txt"), "x\n");
    const c = capture();
    return { code: run(base, OK, localOf(repo), c.io), out: c.out };
  },
  changed: () => {
    const repo = make();
    const base = repo.commit({ "base.txt": "b\n" }, "base");
    repo.commit({ "a.txt": "a\n" }, "pr");
    const c = capture();
    return { code: run(base, OK, localOf(repo), c.io), out: c.out };
  },
  gitDir: () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "a.txt": "a\n" }, "pr");
    const c = capture();
    return { code: run(base, OK, { ...localOf(repo), remove: () => { throw new Error("denied"); } }, c.io), out: c.out };
  },
  logWrite: () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ ".build": "a file where the folder of the logs should be\n" }, "pr");
    const c = capture();
    return { code: run(base, OK, localOf(repo), c.io), out: c.out };
  },
  running: () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "a.txt": "a\n" }, "pr");
    const local = localOf(repo);
    local.lock(path.join(placeOf(repo), "lock"));
    const c = capture();
    return { code: run(base, OK, local, c.io), out: c.out };
  },
  otherGitDir: () => {
    const repo = make();
    const head = repo.commit(BASE_FILES, "base");
    const c = capture();
    return { code: check(head, "/nonexistent/git", repo.dir, OK, localOf(repo), c.io), out: c.out };
  },
  otherWorkTree: () => {
    const repo = make();
    const head = repo.commit(BASE_FILES, "base");
    const c = capture();
    return { code: check(head, repo.gitDir, "/nonexistent/tree", OK, localOf(repo), c.io), out: c.out };
  },
};

describe("the reasons of the local pass (ST-26a, 4.7)", () => {
  it("has a case for exactly the keys of the reasons", () => {
    expect(Object.keys(CASES).sort()).toEqual(Object.keys(LOCAL_REASONS).sort());
  });
  it.each(Object.keys(CASES).filter(isKey))("the case %s ends with exit 2 and the line of its reason", (key) => {
    const r = CASES[key]();
    // the case `changed` runs one row first: its row line comes before the reason
    expect(r.out).toEqual(key === "changed" ? ["one: green", reasonLine(LOCAL_REASONS[key])] : [reasonLine(LOCAL_REASONS[key])]);
    expect(r.code).toBe(2);
  });

  it("has a text for exactly the keys of the brief, each as the brief quotes it, and all texts differ", () => {
    expect(Object.keys(LOCAL_REASONS).sort()).toEqual(Object.keys(EXACT).sort());
    for (const key of Object.keys(EXACT).filter(isKey)) expect(LOCAL_REASONS[key]).toBe(EXACT[key]);
    expect(new Set(Object.values(LOCAL_REASONS)).size).toBe(Object.keys(LOCAL_REASONS).length);
  });
});
