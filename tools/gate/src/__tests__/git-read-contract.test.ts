import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { chmodSync, readFileSync, renameSync } from "node:fs";
import { ROWS } from "../local-pass/rows.ts";
import { OK, addInternalRound, capture, expectedKey, greenPr, localOf, reasonLine, repos } from "../local-pass/__tests__/support.ts";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, expect, it } from "vitest";
import { done, gitIn, IDENTITY } from "../collect/__tests__/repo.ts";
import { collect } from "../collect/collect.ts";
import { REASONS } from "../collect/reasons.ts";
import type { GitOutcome } from "../collect/sys.ts";
import { commitIdentity } from "../commit-identity.ts";
import { gitReader } from "../git-read/reader.ts";
import type { GitRead } from "../git-read/reader.ts";
import { check } from "../local-pass/check.ts";
import { isClean } from "../local-pass/clean.ts";
import { realLocal } from "../local-pass/local.ts";
import { LOCAL_REASONS } from "../local-pass/reasons.ts";
import { run } from "../local-pass/run.ts";
import { mockGit } from "./git-read-mock.ts";
import type { Answer, Input } from "./git-read-mock.ts";
import { architecture } from "./support.ts";

const bytes = (text: string) => Buffer.from(text);
const binary = Buffer.from([0, 255]);
const extraPaths = [bytes("本.txt"), Buffer.from([0xff])];
const addedPaths = [bytes("records/b"), ...extraPaths];
const hidden = ["one.tmp", "two.tmp"].map(bytes);
const zero = "0".repeat(40);
const root = realpathSync(mkdtempSync(path.join(tmpdir(), "git-read-")));
const local = realLocal(root, process.env);
const real = gitReader(local);
let base: string, side: string, mid: string, head: string, old: string, next: string, blob: string, rules: string;
let commit: Buffer;

// One empty root, a separate root, then a merge whose first parent changes a text file.
beforeAll(() => {
  const git = (...args: string[]) => gitIn(root, args);
  git("init", "-q", "-b", "main");
  const put = (name: string, content: Buffer | string) => {
    writeFileSync(path.join(root, name), content);
    git("update-index", "--add", "--", name);
    return git("hash-object", name);
  };
  const empty = git("write-tree");
  base = git("commit-tree", empty, "-m", "base");
  side = git("commit-tree", empty, "-m", "side");
  rules = put(".gitignore", "*.tmp\n");
  old = put("a", "");
  mid = git("commit-tree", git("write-tree"), "-p", base, "-m", "middle");
  next = put("a", "one\ntwo\n");
  mkdirSync(path.join(root, "records"));
  blob = put("records/b", binary);
  // NUL-delimited stdin keeps even the invalid UTF-8 name out of argv.
  for (const name of extraPaths) writeFileSync(Buffer.concat([bytes(root + "/"), name]), binary);
  const names = Buffer.concat(extraPaths.flatMap((name) => [name, bytes("\0")]));
  expect(local.gitPlain(["update-index", "--add", "-z", "--stdin"], names)).toStrictEqual(done(""));
  const tree = git("write-tree");
  head = git("commit-tree", tree, "-p", mid, "-p", side, "-m", "merge");
  git("update-ref", "HEAD", head);
  const who = `${IDENTITY.name} <${IDENTITY.email}> 1577836800 +0000`;
  commit = bytes(`tree ${tree}\nparent ${mid}\nparent ${side}\nauthor ${who}\ncommitter ${who}\n\nmerge\n`);
  for (const file of hidden) writeFileSync(path.join(root, file.toString()), "");
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

const ok = <T,>(value: T) => ({ kind: "ok", value } as const);
const malformed = { kind: "malformed" } as const;
const unexpected = { kind: "unexpected" } as const;
const faults = [
  [{ kind: "not-started" }, { kind: "not-started" }],
  [done("", 129), { kind: "not-started" }],
  [{ kind: "over-limit" }, { kind: "interrupted" }],
  [{ kind: "done", status: null, stdout: bytes("") }, { kind: "interrupted" }],
  [done("", 3), unexpected],
] as const;

// Inject process outcomes without inspecting argv.
const broken = (key: keyof GitRead, outcome: GitOutcome, second?: GitOutcome) => {
  let calls = 0;
  const read = () => calls++ === 0 ? outcome : second ?? outcome;
  const wrong = (): never => { throw new Error("wrong git environment"); };
  const plain = ["repoTop", "worktreeStatus", "ignoredFiles", "ignoreSource"].includes(key);
  return gitReader({ ...local, gitPlain: plain ? read : wrong, sys: { ...local.sys, git: plain ? wrong : read } });
};

const compare = <K extends keyof GitRead>(key: K, input: Input<K>, expected: Answer<K>, adapter = real) => {
  const mock = mockGit();
  mock.given(key, input, expected);
  for (const reader of [adapter, mock.reader]) {
    const read = reader[key] as (...args: Input<K>) => Answer<K>;
    expect(read(...input), key).toStrictEqual(expected);
  }
  return mock.reader;
};

const contract = <K extends keyof GitRead>(key: K, input: Input<K>, expected: Answer<K>, bad?: string) => {
  compare(key, input, expected);
  for (const [outcome, failure] of faults) compare(key, input, failure as Answer<K>, broken(key, outcome));
  if (!["mergeBases", "isAncestor", "trackedCheck"].includes(key)) {
    compare(key, input, unexpected as Answer<K>, broken(key, done("", 1)));
  }
  if (!["repoLayout", "headCommit", "commitKind"].includes(key)) {
    compare(key, input, unexpected as Answer<K>, broken(key, done("", 128)));
  }
  if (bad !== undefined) compare(key, input, malformed as Answer<K>, broken(key, done(bad)));
};

const stops = [
  [{ kind: "not-started" }, REASONS.gitStart], [{ kind: "interrupted" }, REASONS.gitRead], [unexpected, REASONS.gitRead],
] as const;
const checkout = () => {
  const mock = mockGit();
  mock.given("repoLayout", [], ok({ top: root, gitDir: ".git", common: ".git", attributes: ".git/info/attributes" }));
  return mock;
};
const historyToMid = () => {
  const mock = checkout();
  mock.given("repoShallow", [], ok(false));
  mock.given("commitKind", [base], ok(true));
  mock.given("commitKind", [mid], ok(true));
  mock.given("mergeBases", [base, mid], ok([base]));
  mock.given("isAncestor", [base, base], ok(true));
  mock.given("isAncestor", [base, mid], ok(true));
  mock.given("revCount", [[base]], ok(1));
  mock.given("revCount", [[mid]], ok(2));
  mock.given("revCount", [[base, mid]], ok(2));
  mock.given("revCount", [{ base, head: mid }], ok(1));
  mock.given("firstParentRange", [base, mid, 1], ok([{ sha: mid, parents: [base] }]));
  return mock;
};
const collectStops = (reader: GitRead, reason: string, tip = head) => {
  const request = { base, head: tip, repository: "owner/name", pr: 1, out: root + "-out" };
  const io = { read: () => JSON.stringify(request), out: () => {} };
  expect(() => collect("request", io, local.sys, () => architecture, reader)).toThrow(reason);
};

const completed = (meta: object, title: string) => {
  const log = meta as { st98?: string[] };
  (log.st98 ??= []).push(title);
};

// A separate, fixed PR for the hook. Move it out of the per-test cleanup of repos().
const make = repos();
const fixtures = realpathSync(mkdtempSync(path.join(tmpdir(), "git-push-")));
const work = path.join(fixtures, "work");
const mainDir = path.join(work, ".git");
const linked = path.join(fixtures, "linked");
const linkedDir = path.join(mainDir, "worktrees/linked");
const dest = path.join(fixtures, "dest.git");
const refused = path.join(fixtures, "refused.git");
const elsewhere = path.join(fixtures, "elsewhere");
const otherDir = path.join(root, ".git");
let tip: string;
const HOOKS = fileURLToPath(new URL("../../../../.githooks", import.meta.url));
const HOOK_FILE = path.join(HOOKS, "pre-push");
const CLI = path.join(HOOKS, "../tools/gate/src/cli.ts");
/** The five lines of the real hook, so that what the hook holds is what is run. */
const fiveLines = (): string => {
  const lines = readFileSync(HOOK_FILE, "utf8").split("\n");
  const at = lines.indexOf('[ "$pushing" = 1 ] || exit 0');
  expect(at).toBeGreaterThanOrEqual(0);
  return lines.slice(at + 1, at + 6).join("\n");
};
const ENV = { PATH: process.env.PATH ?? "", HOME: "/nonexistent", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", LC_ALL: "C" };
beforeAll(() => {
  const repo = make();
  const pr = greenPr(repo);
  expect(run(pr.base, OK, localOf(repo), capture().io)).toBe(0);
  tip = addInternalRound(repo, pr);
  const key = expectedKey(repo, tip);
  renameSync(repo.dir, work);
  mkdirSync(elsewhere);
  for (const target of [dest, refused]) gitIn(fixtures, ["init", "-q", "--bare", target]);
  gitIn(work, ["worktree", "add", "-q", "-b", "wt", linked, tip]);
  expect(run(pr.base, OK, realLocal(linked, process.env), capture().io)).toBe(0);
  for (const dir of [mainDir, linkedDir]) {
    const file = path.join(dir, "kaninabe/local-pass", key + ".json");
    const record = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...record, checks: ROWS.map(row => row.id) }));
  }
  const hook = path.join(mainDir, "hooks/pre-push");
  writeFileSync(hook, `#!/bin/sh\nset -eu\nhere=${JSON.stringify(HOOKS)}\ncat >/dev/null\nhead=$(git rev-parse HEAD)\nrefuse() { echo "pre-push: $*" >&2; exit 1; }\n${fiveLines()}\n`);
  chmodSync(hook, 0o755);
});
afterAll(() => rmSync(fixtures, { recursive: true, force: true }));

const push = (cwd: string, flags: string[], target: string, branch = "main") => {
  const r = spawnSync("git", [...flags, "push", target, branch], { cwd, env: ENV, encoding: "utf8" });
  return { status: r.status, out: `${r.stdout}${r.stderr}` };
};
const refs = (target: string) => {
  const result = spawnSync("git", ["for-each-ref"], { cwd: target, env: ENV, encoding: "utf8" });
  expect(result.status).toBe(0);
  return result.stdout;
};
const cli = (tree: string) => spawnSync("node", [CLI, "local-pass", "check", tip, otherDir, tree], { cwd: work, env: ENV, encoding: "utf8" });

it("repo-layout: four paths or outside a checkout", ({ task }) => {
  const layout = { top: root, gitDir: path.join(root, ".git"), common: ".git", attributes: ".git/info/attributes" };
  contract("repoLayout", [], ok(layout), "one\n");
  compare("repoLayout", [], ok(layout), gitReader(local.sys));
  compare("repoLayout", [], ok(null), gitReader(realLocal(elsewhere, process.env).sys));
  compare("repoLayout", [], ok(null), gitReader(realLocal(refused, process.env).sys));
  compare("repoLayout", [], ok(null), broken("repoLayout", done("", 128)));
  for (const [answer, reason] of [[ok(null), REASONS.notTopLevel], [malformed, REASONS.gitRead], ...stops] as const) {
    const mock = mockGit();
    mock.given("repoLayout", [], answer);
    collectStops(mock.reader, reason);
  }
  compare("repoLayout", [], ok({
    top: linked, gitDir: linkedDir, common: mainDir, attributes: path.join(mainDir, "info/attributes"),
  }), gitReader(realLocal(linked, process.env)));
  const flags = [`--git-dir=${mainDir}`, `--work-tree=${work}`];
  const outside = push(elsewhere, flags, refused);
  expect(outside.status).not.toBe(0);
  expect(outside.out).toContain(reasonLine(REASONS.notTopLevel));
  expect(outside.out).not.toContain("gate local-pass check:");
  expect(refs(refused)).toBe("");
  completed(task.meta, "--git-dir and --work-tree from a directory that is no work tree: refused, the command does not run at the top level of a checkout");

  const wrongDir = cli(work);
  expect(wrongDir.status).toBe(2);
  expect(`${wrongDir.stdout}${wrongDir.stderr}`).toBe(reasonLine(LOCAL_REASONS.otherGitDir) + "\n");
  completed(task.meta, "the git directory of another repository with the right work tree, given to the real command line at the top level: refused, another git directory");

  const both = cli(root);
  expect(both.status).toBe(2);
  expect(`${both.stdout}${both.stderr}`).toBe(reasonLine(LOCAL_REASONS.otherGitDir) + "\n");
  completed(task.meta, "a git directory and a work tree of another repository given to the real command line at the top level: refused, another git directory first");

  const other = push(root, flags, refused);
  expect(other.status).not.toBe(0);
  expect(other.out).toContain(reasonLine(LOCAL_REASONS.otherGitDir));
  expect(other.out).not.toContain("gate local-pass check:");
  expect(refs(refused)).toBe("");
  completed(task.meta, "--git-dir and --work-tree from the top level of another repository: refused, another git directory");

  const tree = push(work, [`--git-dir=${mainDir}`, `--work-tree=${elsewhere}`], refused);
  expect(tree.status).not.toBe(0);
  expect(tree.out).toContain(reasonLine(LOCAL_REASONS.otherWorkTree));
  expect(tree.out).not.toContain("gate local-pass check:");
  expect(refs(refused)).toBe("");
  completed(task.meta, "the repository's own git directory and --work-tree naming another directory, from the top level: refused, another work tree");
});
it("repo-top: plain work tree path", () => {
  contract("repoTop", [], ok(root));
  compare("repoTop", [], { kind: "not-started" }, gitReader(local.sys));
});
it("git-path: path relative to this checkout", ({ task }) => {
  for (const [answer, reason] of stops) {
    const mock = checkout();
    mock.given("commitKind", [head], ok(true));
    mock.given("treeListing", [head], ok([]));
    mock.given("gitPath", ["kaninabe/local-pass"], answer);
    const out: string[] = [];
    expect(check(head, path.join(root, ".git"), root, [], local, { read: () => undefined, out: (s) => out.push(s) }, mock.reader)).toBe(2);
    expect(out).toEqual([`gate: could not run (${reason})`]);
  }
  contract("gitPath", ["kaninabe/local-pass"], ok(".git/kaninabe/local-pass"), "missing LF");
  const ordinary = push(work, [], dest);
  expect(ordinary.status, ordinary.out).toBe(0);
  expect(ordinary.out).toContain("gate local-pass check: green");
  expect(refs(dest)).toContain("refs/heads/main");
  completed(task.meta, "an ordinary push passes the hook's lines and the head reaches the destination");

  const own = gitIn(linked, ["rev-parse", "--absolute-git-dir"]);
  expect(own).toBe(linkedDir);
  expect(own).not.toBe(mainDir);
  compare("gitPath", ["kaninabe/local-pass"], ok(path.join(own, "kaninabe/local-pass")), gitReader(realLocal(linked, process.env)));
  // Only the linked work tree may supply the record for this key.
  const mainRecords = path.join(mainDir, "kaninabe/local-pass");
  const saved = path.join(fixtures, "main-records");
  renameSync(mainRecords, saved);
  let wt;
  try {
    wt = push(linked, [], dest, "wt");
  } finally {
    renameSync(saved, mainRecords);
  }
  expect(wt.status, wt.out).toBe(0);
  expect(wt.out).toContain("gate local-pass check: green");
  expect(refs(dest)).toContain("refs/heads/wt");
  completed(task.meta, "a push from a linked work tree, where run was made in that work tree: passes (git gives the hook that work tree's own git directory)");
});
it("repo-shallow: full history", () => {
  for (const [answer, reason] of [[ok(true), REASONS.shallow], [malformed, REASONS.shallow], ...stops] as const) {
    const mock = checkout();
    mock.given("repoShallow", [], answer);
    collectStops(mock.reader, reason);
  }
  const clone = path.join(fixtures, "shallow");
  gitIn(fixtures, ["clone", "-q", "--depth", "1", `file://${work}`, clone]);
  compare("repoShallow", [], ok(true), gitReader(realLocal(clone, process.env)));
  contract("repoShallow", [], ok(false), "other\n");
  compare("repoShallow", [], ok(true), broken("repoShallow", done("true\n")));
});
it("head-commit: malformed and absent both stop run with noHead", () => {
  contract("headCommit", [], ok(head), "short\n");
  compare("headCommit", [], ok(null), broken("headCommit", done("", 128)));
  for (const [answer, reason] of [[ok(null), LOCAL_REASONS.noHead], [malformed, LOCAL_REASONS.noHead], ...stops] as const) {
    const mock = checkout();
    mock.given("headCommit", [], answer);
    const out: string[] = [];
    expect(run(base, [], local, { read: () => undefined, out: (s) => out.push(s) }, mock.reader)).toBe(2);
    expect(out).toEqual([`gate: could not run (${reason})`]);
  }
});
it("commit-kind: only the full id of a commit passes", () => {
  contract("commitKind", [head], ok(true));
  // Even a missing revision must not mask a failure of the object type read.
  for (const first of [done(head + "\n"), done("", 128)]) {
    for (const [second, failure] of [...faults, [done("", 1), unexpected], [done("", 128), ok(false)]] as const) {
      compare("commitKind", [head], failure, broken("commitKind", first, second));
    }
  }
  for (const [answer, reason] of stops) {
    const mock = checkout();
    mock.given("repoShallow", [], ok(false));
    mock.given("commitKind", [base], answer);
    collectStops(mock.reader, reason);
  }
  for (const name of [blob, zero, "HEAD"]) compare("commitKind", [name], ok(false));
});
it("merge-bases: unrelated roots give an empty list only on status 1", ({ task }) => {
  contract("mergeBases", [base, head], ok([base]), "");
  compare("mergeBases", [base, side], ok([]));
  compare("mergeBases", [base, side], malformed, broken("mergeBases", done(base + "\n", 1)));
  // The existing merge and one with the parent order reversed share both tips.
  const cross = gitIn(root, ["commit-tree", head + "^{tree}", "-p", side, "-p", mid, "-m", "cross"]);
  const mock = mockGit();
  mock.given("mergeBases", [head, cross], ok([mid, side]));
  for (const reader of [real, mock.reader]) {
    const result = reader.mergeBases(head, cross);
    expect(result.kind).toBe("ok");
    if (result.kind === "ok") expect(result.value.slice().sort()).toStrictEqual([mid, side].sort());
  }
  completed(task.meta, "cross");
});
it("is-ancestor: reverse direction is false", () => {
  contract("isAncestor", [base, head], ok(true));
  const mock = mockGit();
  mock.given("isAncestor", [base, head], ok(true));
  mock.given("isAncestor", [head, base], ok(false));
  for (const reader of [real, mock.reader]) {
    expect(reader.isAncestor(base, head)).toStrictEqual(ok(true));
    expect(reader.isAncestor(head, base)).toStrictEqual(ok(false));
  }
  expect(() => mock.reader.isAncestor(base, base)).toThrow("unexpected read");
  compare("isAncestor", [zero, head], unexpected);
});
it("rev-count: union and first-parent difference", () => {
  contract("revCount", [[mid, side]], ok(3), "01\n");
  compare("revCount", [[head]], ok(4));
  compare("revCount", [{ base, head }], ok(2));
  compare("revCount", [{ base: head, head }], ok(0));
});
it("first-parent-range: oldest first, both parents, exact row count", () => {
  contract("firstParentRange", [base, head, 2], ok([{ sha: mid, parents: [base] }, { sha: head, parents: [mid, side] }]), "bad\nbad\n");
  compare("firstParentRange", [head, head, 0], ok([]));
  compare("firstParentRange", [base, head, 1], malformed);
});
it("commit-parents: merge order and parentless root", () => {
  contract("commitParents", [head], ok([mid, side]), base + "\n");
  compare("commitParents", [base], ok([]));
  compare("commitParents", [zero], unexpected);
  const mock = mockGit();
  mock.given("commitParents", [head], malformed);
  const out: string[] = [];
  expect(commitIdentity(head, local.sys, { read: () => undefined, out: (s) => out.push(s) }, mock.reader)).toBe(2);
  expect(out).toEqual([`gate: could not run (${REASONS.gitRead})`]);
});
it("commit-object-size: bytes including message terminator", () => {
  contract("commitObjectSize", [head], ok(commit.length), "-1\n");
});
it("commit-object-bytes: exact header and message, empty output fails", () => {
  contract("commitObjectBytes", [head], ok(commit), "");
});
it("blob-size: zero is a size", () => {
  contract("blobSize", [blob], ok(2), "two\n");
  compare("blobSize", [old], ok(0));
});
it("blob-bytes: binary and empty content", () => {
  contract("blobBytes", [blob], ok(binary));
  compare("blobBytes", [old], ok(bytes("")));
});
it("diff-names: ordered path bytes", () => {
  contract("diffNames", [mid, head], ok([bytes("a"), ...addedPaths]), "a");
  compare("diffNames", [head, head], ok([]));
});
it("diff-raw: full ids, modes and change letters", ({ task }) => {
  const expected = ok([
    { path: bytes("a"), status: "M" as const, oldMode: "100644", mode: "100644", oldObject: old, object: next },
    ...addedPaths.map((path) => ({ path, status: "A" as const, oldMode: "000000", mode: "100644", oldObject: zero, object: blob })),
  ]);
  contract("diffRaw", [mid, head], expected, "bad\0a\0");
  compare("diffRaw", [head, head], ok([]));
  const first = bytes("records/\n");
  const second = bytes("records/b");
  const raw = done(`:000000 100644 ${zero} ${blob} A\0records/\n\0bad\0records/b\0`);
  const mock = compare("diffRaw", [base, mid, "rows"], { ...malformed, rows: [
    { path: first, status: "A", oldMode: "000000", mode: "100644", oldObject: zero, object: blob },
    { path: second },
  ] }, broken("diffRaw", raw));
  const history = historyToMid();
  history.given("diffNames", [base, mid], ok([first, second]));
  collectStops({ ...history.reader, diffRaw: mock.diffRaw }, REASONS.badPath, mid);
  expect(old).not.toBe(next);
  compare("diffRaw", [mid, head, "rows"], expected);
  completed(task.meta, "rows");
});
it("diff-name-status: all paths and a directory restriction", () => {
  const added = addedPaths.map((path) => ({ path, status: "A" as const }));
  contract("diffNameStatus", [mid, head], ok([{ path: bytes("a"), status: "M" as const }, ...added]), "A\0");
  compare("diffNameStatus", [mid, head, "records/", "rows"], malformed, broken("diffNameStatus", done("A\0")));
  compare("diffNameStatus", [mid, head, "records/"], ok(added.slice(0, 1)));
  compare("diffNameStatus", [head, head], ok([]));
  const output = done("A\0records/\n\0X\0records/b\0");
  const mock = compare("diffNameStatus", [base, mid, "records/", "rows"], {
    ...malformed, rows: [{ path: bytes("records/\n"), status: "A" }, { path: bytes("records/b") }],
  }, broken("diffNameStatus", output));
  const history = historyToMid();
  history.given("diffNames", [base, mid], ok([]));
  history.given("diffRaw", [base, mid, "rows"], ok([]));
  collectStops({ ...history.reader, diffNameStatus: mock.diffNameStatus }, REASONS.badPath, mid);
});
it("diff-numstat: additions, deletions and uncounted binary", () => {
  // -z leaves names unquoted. size.ts uses non-fatal UTF-8 decoding.
  const uncounted = ["records/b", "本.txt", "\uFFFD"].map((path) => ({ path, added: null, deleted: null }));
  contract("diffNumstat", [mid, head], ok([{ path: "a", added: 2, deleted: 0 }, ...uncounted]), "-\t2\ta\0");
  compare("diffNumstat", [head, mid], ok([{ path: "a", added: 0, deleted: 2 }, ...uncounted]));
  compare("diffNumstat", [head, head], ok([]));
});
const entry = (object: string) => ({ mode: "100644", type: "blob", object });
it("tree-entry: single nested file or absent", () => {
  contract("treeEntry", [head, "records/b"], ok(entry(blob)), "bad\0");
  compare("treeEntry", [mid, "records/b"], ok(null));
});
it("tree-listing: recursive order and empty tree", () => {
  contract("treeListing", [head], ok([
    { ...entry(rules), path: ".gitignore" }, { ...entry(next), path: "a" },
    ...addedPaths.map((name) => ({ ...entry(blob), path: name.toString("latin1") })),
  ]), "bad\0");
  compare("treeListing", [base], ok([]));
});

// Each clean-work-tree read must distinguish a failed check from a run that cannot proceed.
const cleanFailures = (key: "worktreeStatus" | "indexFlags" | "ignoredFiles" | "ignoreSource" | "trackedCheck") => {
  for (const answer of [{ kind: "not-started" }, { kind: "interrupted" }, unexpected, malformed] as const) {
    const mock = mockGit();
    mock.given("worktreeStatus", [], key === "worktreeStatus" ? answer : ok(false));
    mock.given("indexFlags", [], key === "indexFlags" ? answer : ok([]));
    mock.given("ignoredFiles", [], key === "ignoredFiles" ? answer : ok(hidden));
    mock.given("ignoreSource", [hidden], key === "ignoreSource" ? answer : ok(hidden.map((file) => ({ source: ".gitignore", hidden: file }))));
    mock.given("trackedCheck", [".gitignore"], key === "trackedCheck" ? answer : ok(true));
    const clean = () => isClean(local, mock.reader);
    if (answer.kind === "not-started") expect(clean).toThrow(REASONS.gitStart);
    else if (answer.kind === "interrupted") expect(clean).toThrow(REASONS.gitRead);
    else expect(clean()).toBe(false);
  }
};
it("worktree-status: ignored files leave no changes", () => {
  contract("worktreeStatus", [], ok(false));
  compare("worktreeStatus", [], ok(true), broken("worktreeStatus", done("?? extra\0")));
  cleanFailures("worktreeStatus");
});
it("index-flags: one letter per tracked file", () => {
  contract("indexFlags", [], ok(["H", "H", "H", "H", "H"]), "H \0");
  compare("indexFlags", [], ok(["S", "h"]), broken("indexFlags", done("S a\0h b\0")));
  compare("indexFlags", [], ok([]), broken("indexFlags", done("")));
  cleanFailures("indexFlags");
});
it("ignored-files: ordered file names as bytes", () => {
  contract("ignoredFiles", [], ok(hidden), "unterminated");
  compare("ignoredFiles", [], ok([]), broken("ignoredFiles", done("")));
  cleanFailures("ignoredFiles");
});
it("ignore-source: pairs follow input order", () => {
  const files = [...hidden].reverse();
  contract("ignoreSource", [files], ok(files.map((file) => ({ source: ".gitignore", hidden: file }))), "one\0");
  compare("ignoreSource", [[bytes("a")]], unexpected);
  cleanFailures("ignoreSource");
});
it("tracked-check: an unmatched literal is false", () => {
  contract("trackedCheck", [".gitignore"], ok(true));
  compare("trackedCheck", ["one.tmp"], ok(false));
  compare("trackedCheck", ["*"], ok(false));
  cleanFailures("trackedCheck");
});
