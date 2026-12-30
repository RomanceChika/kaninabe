import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { basisA, briefA, entry, fullA, ready, rec } from "../../__tests__/support.ts";
import type { Raw } from "../../__tests__/support.ts";
import { gitIn } from "../../collect/__tests__/repo.ts";
import { BASE_FILES, BRIEF_ROUNDS, PAPERS, RECORD_FILE, recordText, repos } from "../../local-pass/__tests__/support.ts";
import type { Repo } from "../../local-pass/__tests__/support.ts";
import { realHook } from "../hook.ts";
import { preCommit } from "../run.ts";
import { blob, done, fakeHook, fakeIo, listing, MERGE_BASE, RECORDS, STAGED } from "./support.ts";

/** ST-260: the check before a commit refuses a round that comes before what its maker checked, in a real repository. The unit is ST-99, which the table asks. */
const DEV = "refs/remotes/origin/dev";
const GREEN = ["record: green", "gate pre-commit: green"];
const red = (at: string, item: string, file: string = RECORD_FILE): string[] => [`record-shape ${file}: ${at}: ${item} is not ready before the round: the record of an earlier commit needs an entry of \`ready\` on what the round reads, with nothing left if the round is clear`, "record: red", "gate pre-commit: red"];

const verdict = (dir: string): string[] => {
  const io = fakeIo();
  const code = preCommit(realHook(dir, { PATH: process.env.PATH }), io.io);
  return [...io.out, ...(code === (io.out.at(-1)?.endsWith("green") === true ? 0 : 1) ? [] : [`exit ${code}`])];
};
/** Stages the record and nothing else. */
const stage = (dir: string, rounds: readonly Raw[], entries: readonly Raw[] = []): string[] => {
  mkdirSync(path.dirname(path.join(dir, RECORD_FILE)), { recursive: true });
  writeFileSync(path.join(dir, RECORD_FILE), recordText(rounds, entries.length === 0 ? {} : { ready: entries }));
  gitIn(dir, ["add", "-A"]);
  return verdict(dir);
};
const TESTS = { "tools/gate/src/a.test.ts": "test\n", "tools/gate/src/__tests__/b.txt": "b\n", ...PAPERS };

describe("a staged round and what its maker checked (ST-260)", () => {
  const make = repos();
  /** `dev`, and one commit of a pull request with the record. */
  const opened = (): { readonly repo: Repo; readonly base: string; readonly c1: string } => {
    const repo = make();
    repo.commit({ "first.txt": "f\n" }, "first");
    const base = repo.commit(BASE_FILES, "base");
    repo.git("update-ref", DEV, base);
    return { repo, base, c1: repo.commit({ ...TESTS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis") };
  };

  it("red without evidence, and with evidence in the same commit; green with evidence in an earlier one", () => {
    const { repo, c1 } = opened();
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)])).toEqual(red("rounds[4]", "inputs"));
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)], ready(c1))).toEqual(red("rounds[4]", "inputs"));
    const part = [entry("inputs", c1)];
    expect(stage(repo.dir, BRIEF_ROUNDS, part)).toEqual(GREEN);
    repo.git("commit", "-q", "-m", "record");
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)], part)).toEqual(red("rounds[4]", "mutants"));
    const both = [...part, entry("mutants", c1)];
    repo.commit({ [RECORD_FILE]: recordText(BRIEF_ROUNDS, { ready: both }) }, "record");
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)], both)).toEqual(GREEN);
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1), fullA(c1)], both)).toEqual(red("rounds[5]", "same-words"));
  });

  it("judges the rounds that are added and not those at HEAD, and lets an entry with something left through", () => {
    const { repo, c1 } = opened();
    const early = [...BRIEF_ROUNDS, basisA(c1)];
    repo.commit({ [RECORD_FILE]: recordText(early) }, "record");
    expect(stage(repo.dir, early, [entry("mutants", c1, { left: 1 })])).toEqual(GREEN);
  });

  it("an older chain that a restack left is history, and the new commit needs its own", () => {
    const { repo, base, c1 } = opened();
    repo.git("checkout", "-q", "-b", "again", base);
    const old = [...BRIEF_ROUNDS, basisA(c1)];
    const c2 = repo.commit({ ...TESTS, "more.txt": "m\n", [RECORD_FILE]: recordText(old, { ready: ready(c1) }) }, "basis again");
    expect(stage(repo.dir, [...old, basisA(c2)], ready(c1))).toEqual(red("rounds[5]", "inputs"));
    repo.commit({ [RECORD_FILE]: recordText(old, { ready: [...ready(c1), ...ready(c2)] }) }, "record");
    expect(stage(repo.dir, [...old, basisA(c2)], [...ready(c1), ...ready(c2)])).toEqual(GREEN);
  });

  it("the first version of the record cannot hold a round of a commit before it", () => {
    const repo = make();
    repo.git("update-ref", DEV, repo.commit(BASE_FILES, "base"));
    const c1 = repo.commit(TESTS, "basis");
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)], ready(c1))).toEqual(red("rounds[4]", "inputs"));
  });

  it("says nothing where the commits of the pull request are not known: no ref of dev, a pull request without a commit, a shallow clone", () => {
    const { repo, base, c1 } = opened();
    const rounds = [...BRIEF_ROUNDS, basisA(c1)];
    repo.git("update-ref", DEV, c1);
    expect(stage(repo.dir, rounds)).toEqual(GREEN);
    repo.git("update-ref", "-d", DEV);
    expect(stage(repo.dir, rounds)).toEqual(GREEN);
    repo.git("reset", "-q", "--hard", c1);
    repo.git("update-ref", DEV, base);
    expect(stage(repo.dir, rounds)).toEqual(red("rounds[4]", "inputs"));
    repo.git("reset", "-q", "--hard", c1);
    repo.git("branch", "dev", base);
    const clone = path.join(repo.root, "shallow");
    gitIn(repo.root, ["clone", "-q", "--depth", "2", "--no-single-branch", `file://${repo.dir}`, clone]);
    expect(gitIn(clone, ["rev-parse", "--is-shallow-repository", DEV])).toBe(`true\n${base}`);
    expect(stage(clone, rounds)).toEqual(GREEN);
  });

  it("says nothing where the ref of dev is older than the branch, so that a record of another pull request is among its commits", () => {
    const repo = make();
    const old = repo.commit(BASE_FILES, "base");
    const merged = repo.commit({ "records/ST-50.json": recordText(BRIEF_ROUNDS, { id: "ST-50", unit: "ST-50" }) }, "another pull request");
    repo.git("update-ref", DEV, old);
    const c1 = repo.commit({ ...TESTS, [RECORD_FILE]: recordText(BRIEF_ROUNDS) }, "basis");
    repo.commit({ [RECORD_FILE]: recordText(BRIEF_ROUNDS, { ready: ready(c1) }) }, "record");
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)], ready(c1))).toEqual(GREEN);
    repo.git("reset", "-q", "--hard", c1);
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)])).toEqual(GREEN);
    repo.git("update-ref", DEV, merged);
    expect(stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)])).toEqual(red("rounds[4]", "inputs"));
  });

  it.each(["--is-shallow-repository", "--first-parent", "--raw"])("stops the command when git cannot be read: %s", (word) => {
    const { repo, c1 } = opened();
    stage(repo.dir, [...BRIEF_ROUNDS, basisA(c1)]);
    const real = realHook(repo.dir, { PATH: process.env.PATH });
    const io = fakeIo();
    expect(preCommit({ ...real, git: (args) => (args.includes(word) ? done("", 1) : real.git(args)) }, io.io)).toBe(2);
    expect(io.out).toEqual(["gate: could not run (git could not be read)"]);
  });

  it("judges every round of a staged record of another file than the one at HEAD", () => {
    const { repo, c1 } = opened();
    const rounds = [...BRIEF_ROUNDS, basisA(c1)];
    repo.commit({ [RECORD_FILE]: recordText(rounds) }, "the first record");
    writeFileSync(path.join(repo.dir, "records/ST-98.json"), recordText(rounds, { id: "ST-98", unit: "ST-98" }));
    repo.git("add", "-A");
    expect(verdict(repo.dir)).toEqual(red("rounds[4]", "inputs", "records/ST-98.json"));
  });

  it("asks git nothing more when no round reads a commit, or when the unit is not asked", () => {
    const run = (record: Raw, file: string): { readonly out: string[]; readonly calls: readonly string[] } => {
      const io = fakeIo();
      const hook = fakeHook({ [STAGED]: done(listing(file)), [RECORDS]: done(listing(file)), [blob(file)]: done(JSON.stringify(record)), [`ls-tree -z HEAD -- ${file}`]: done() }, {});
      preCommit(hook.hook, io.io);
      return { out: io.out, calls: hook.gitCalls };
    };
    const quiet = [run(rec([briefA()]), RECORD_FILE), run(rec([basisA("a".repeat(40))], { id: "ST-69", unit: "ST-69" }), "records/ST-69.json")];
    for (const { out, calls } of quiet) {
      expect(out).toEqual(GREEN);
      expect(calls).not.toContain(MERGE_BASE);
    }
    expect(run(rec([basisA("a".repeat(40))]), RECORD_FILE).calls).toContain(MERGE_BASE);
  });
});
