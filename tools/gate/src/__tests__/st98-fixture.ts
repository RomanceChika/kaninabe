import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { IDENTITY, MARKER, RECORD, type Files, type Repo as RealRepo, type Who } from "../collect/__tests__/repo.ts";
import type { Entry, Raw } from "../git-read/parse.ts";
import { mockGit } from "./git-read-mock.ts";
import { present } from "./present.ts";

export const ok = <T>(value: T) => ({ kind: "ok", value } as const);
const id = (value: string | Buffer) => createHash("sha256").update(value).digest("hex").slice(0, 40);
const person = ({ name, email }: NonNullable<Who["author"]> = IDENTITY) => `${name} <${email}> 1577836800 +0000`;
type Tree = Map<string, Entry>;
const absent = { mode: "000000", object: "0".repeat(40) };
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

// Keep the filesystem for checkout, lock and output checks. Only commit snapshots live in memory.
export const make = ({ separate = false } = {}) => {
  const root = realpathSync(mkdtempSync(path.join(tmpdir(), "st98-")));
  roots.push(root);
  const dir = path.join(root, "work");
  const outs = path.join(root, "outs");
  const gitDir = separate ? path.join(root, "gitdir") : path.join(dir, ".git");
  for (const folder of [outs, path.join(dir, "tools"), path.join(gitDir, "info")]) mkdirSync(folder, { recursive: true });
  const blobs = new Map<string, Buffer>();
  const trees = new Map<string, Tree>();
  const chain: { sha: string; parents: string[]; bytes: Buffer }[] = [];
  const entry = (sha: string, name: string) => present(present(trees.get(sha)).get(name));
  const file = (text: string | Buffer, mode = "100644"): Entry => {
    const object = id(text);
    blobs.set(object, Buffer.from(text));
    return { object, mode, type: "blob" };
  };
  const commit = (files: Files = {}, message = `commit ${MARKER}`, who: Who = {}, index: Record<string, Entry> = {}, parents = chain.slice(-1).map(c => c.sha)) => {
    const tree = new Map(parents.length ? trees.get(present(parents[0])) : undefined);
    for (const [name, text] of Object.entries(files)) {
      if (text === null) tree.delete(name);
      else tree.set(name, file(text));
    }
    for (const [name, item] of Object.entries(index)) tree.set(name, item);
    const bytes = Buffer.from([
      "tree " + id(JSON.stringify([...tree])), ...parents.map(p => "parent " + p),
      "author " + person(who.author), "committer " + person(who.committer), "", message, "",
    ].join("\n"));
    const sha = id(bytes);
    trees.set(sha, tree);
    chain.push({ sha, parents, bytes });
    return sha;
  };
  const linked = () => {
    const top = path.join(root, "linked");
    const own = path.join(gitDir, "worktrees", "linked");
    mkdirSync(top);
    mkdirSync(own, { recursive: true });
    return { top, gitDir: own, common: gitDir, attributes: path.join(gitDir, "info/attributes") };
  };
  const repo = {
    root, dir, outs, gitDir, commit, chain, trees, blobs, entry, file, linked,
    git(): never { throw new Error("fixture only supports GitRead"); },
  } satisfies RealRepo & Record<string, unknown>;
  return repo;
};
export type Repo = ReturnType<typeof make>;
export const placeOf = (repo: Repo) => path.join(repo.gitDir, "kaninabe/local-pass");
export const expectedKey = (repo: Repo, head: string) => {
  const tree = present(repo.trees.get(head));
  const listing = [...tree.keys()].sort().map(name => {
    const { mode, type, object } = present(tree.get(name));
    return `${mode} ${type} ${name.startsWith("records/") ? absent.object : object}\t${name}\0`;
  });
  return createHash("sha256").update(listing.join("")).digest("hex");
};

const differences = (before: Tree, after: Tree): Raw[] => {
  const rows: Raw[] = [];
  for (const name of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const a = before.get(name) ?? absent;
    const b = after.get(name) ?? absent;
    if (a.mode === b.mode && a.object === b.object) continue;
    const status = a === absent ? "A" : b === absent ? "D" : a.mode.slice(0, 2) !== b.mode.slice(0, 2) ? "T" : "M";
    rows.push({ path: Buffer.from(name), status, oldMode: a.mode, mode: b.mode, oldObject: a.object, object: b.object });
  }
  return rows;
};

type Given = ReturnType<typeof mockGit>["given"];
type Layout = { top: string; gitDir: string; common: string; attributes: string };

/** The answers about the checkout: its layout, its head, and its index and worktree state. */
const givenCheckout = (given: Given, repo: Repo, head: string, checkout: Layout | undefined): Layout => {
  const { dir, gitDir, trees } = repo;
  const common = gitDir === path.join(dir, ".git") ? ".git" : gitDir;
  const layout = checkout ?? { top: dir, gitDir, common, attributes: path.join(common, "info/attributes") };
  given("repoLayout", [], ok(layout));
  given("gitPath", ["kaninabe/local-pass"], ok(path.join(checkout?.gitDir ?? common, "kaninabe/local-pass")));
  given("repoShallow", [], ok(false));
  given("headCommit", [], ok(head));
  given("worktreeStatus", [], ok(false));
  given("ignoredFiles", [], ok([]));
  given("indexFlags", [], ok([...present(trees.get(head)).keys()].map(() => "H")));
  return layout;
};

/** The answers about the objects: the commits, their trees and entries, and the blobs. */
const givenObjects = (given: Given, repo: Repo): void => {
  const { trees, blobs, chain } = repo;
  for (const missing of ["1".repeat(40), "2".repeat(40)]) given("commitKind", [missing], ok(false));
  for (const { sha, bytes } of chain) {
    given("commitKind", [sha], ok(true));
    given("commitObjectSize", [sha], ok(bytes.length));
    given("commitObjectBytes", [sha], ok(bytes));
    const tree = present(trees.get(sha));
    given("treeListing", [sha], ok([...tree.keys()].sort().map(path => ({ ...present(tree.get(path)), path }))));
    for (const name of [RECORD, "plan/briefs/ST-99.yaml", "plan/plans/ST-99.yaml", "bindings.yaml", "arch/v3/interfaces.md", "tools/gate/ai-tool-config.tsv"]) {
      given("treeEntry", [sha, name], ok(tree.get(name) ?? null));
    }
    // The places that the scope of the brief of `judge-repo.ts` names, and the folder of each.
    for (const name of ["README.md", "tools/gate/src", "tools/gate"]) given("treeEntry", [sha, name], ok([...tree.entries()].find(([file]) => file === name || file.startsWith(`${name}/`))?.[1] ?? null));
  }
  for (const [object, bytes] of blobs) {
    given("blobSize", [object], ok(bytes.length));
    given("blobBytes", [object], ok(bytes));
  }
};

/** The answers about the history between a base and a head. Returns the merge bases and the commits of the first-parent range. */
const givenHistory = (given: Given, chain: Repo["chain"], base: string, head: string) => {
  const ancestors = (tip: string, seen = new Set<string>()) => {
    if (!seen.has(tip)) {
      seen.add(tip);
      for (const p of present(chain.find(c => c.sha === tip)).parents) ancestors(p, seen);
    }
    return seen;
  };
  const left = ancestors(base), right = ancestors(head);
  const shared = [...left].filter(s => right.has(s));
  const bases = shared.filter(s => !shared.some(t => s !== t && ancestors(t).has(s)));
  given("mergeBases", [base, head], ok(bases));
  for (const { sha } of chain) {
    given("isAncestor", [sha, head], ok(right.has(sha)));
    given("isAncestor", [sha, base], ok(left.has(sha)));
    given("revCount", [[sha]], ok(ancestors(sha).size));
  }
  given("revCount", [[base, head]], ok(new Set([...left, ...right]).size));
  const commits = [];
  for (let tip: string | undefined = head; tip && !left.has(tip);) {
    const { sha, parents } = present(chain.find(c => c.sha === tip));
    commits.unshift({ sha, parents });
    tip = parents[0];
  }
  given("revCount", [{ base, head }], ok(commits.length));
  given("firstParentRange", [base, head, commits.length], ok(commits));
  return { bases, commits };
};

/** The number of lines that a blob adds or deletes: none for an absent object, one for a gitlink. */
const lineCount = (blobs: Repo["blobs"], object: string, mode: string): number => {
  if (object === absent.object) return 0;
  if (mode === "160000") return 1; // gitlink
  const text = present(blobs.get(object)).toString();
  return text === "" ? 0 : text.replace(/\n$/, "").split("\n").length;
};

/** The answers about the diffs: of each commit of the range against its first parent, and of the single merge base against the head. */
const givenDiffs = (given: Given, repo: Repo, history: ReturnType<typeof givenHistory>, head: string): void => {
  const { trees, blobs } = repo;
  const diff = (from: string, to: string) => {
    const rows = differences(present(trees.get(from)), present(trees.get(to)));
    given("diffNames", [from, to], ok(rows.map(r => r.path)));
    given("diffRaw", [from, to, "rows"], ok(rows));
    return rows;
  };
  for (const { sha, parents } of history.commits) if (parents[0]) diff(parents[0], sha);
  if (history.bases.length === 1) {
    const from = present(history.bases[0]);
    const rows = diff(from, head);
    const changes = rows.map(({ path, status }) => ({ path, status }));
    given("diffNameStatus", [from, head], ok(changes));
    given("diffNameStatus", [from, head, "records/", "rows"], ok(changes.filter(r => r.path.toString().startsWith("records/"))));
    given("diffNumstat", [from, head], ok(rows.map(r => ({
      path: r.path.toString(), added: r.object === r.oldObject ? 0 : lineCount(blobs, r.object, r.mode), deleted: r.object === r.oldObject ? 0 : lineCount(blobs, r.oldObject, r.oldMode),
    }))));
  }
};

export const plan = (repo: Repo, base = present(repo.chain[0]).sha, head = present(repo.chain.at(-1)).sha, checkout?: ReturnType<Repo["linked"]>) => {
  const { given, reader } = mockGit();
  const layout = givenCheckout(given, repo, head, checkout);
  givenObjects(given, repo);
  givenDiffs(given, repo, givenHistory(given, repo.chain, base, head), head);
  return { reader, layout };
};
