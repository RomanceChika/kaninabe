import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LOCAL_REASONS } from "../reasons.ts";
import { need } from "../../collect/__tests__/repo.ts";
import { run } from "../run.ts";
import type { Local } from "../local.ts";
import { BASE_FILES, OK, capture, localOf, reasonLine, repos } from "./support.ts";
import type { Repo } from "./support.ts";

const make = repos();

/** The readings of a clean work tree (4.4), seen through `run` over a repository of a base and one commit of a PR with `files`; `touch` changes the work tree before. */
const attempt = (files: Record<string, string>, touch: (repo: Repo) => void = () => undefined, base: Record<string, string> = BASE_FILES, fake?: (local: Local) => Local): { code: number; out: string[] } => {
  const repo = make();
  const first = repo.commit(base, "base");
  repo.commit({ "src/a.ts": "export const a = 1;\n", ...files }, "pr");
  touch(repo);
  const c = capture();
  const local = fake === undefined ? localOf(repo) : fake(localOf(repo));
  return { code: run(first, OK, local, c.io), out: c.out };
};
const at = (repo: Repo, name: string): string => path.join(repo.dir, name);
const write = (repo: Repo, name: string, text = "x\n"): void => {
  mkdirSync(path.dirname(at(repo, name)), { recursive: true });
  writeFileSync(at(repo, name), text);
};
const passes = (r: { code: number; out: string[] }): void => {
  expect(r.out.at(-1)).toBe("gate local-pass run: green");
  expect(r.code).toBe(0);
};
const refused = (r: { code: number; out: string[] }): void => {
  expect(r.out).toEqual([reasonLine(LOCAL_REASONS.unclean)]);
  expect(r.code).toBe(2);
};

describe("the readings of a clean work tree: what passes (ST-26, 4.4)", () => {
  it("an untracked folder that holds only a file hidden by the committed root .gitignore", () =>
    passes(attempt({}, (repo) => write(repo, "gen/only/hidden.txt"), { ...BASE_FILES, ".gitignore": ".build/\nhidden.txt\n" })));
  it("a source folder whose name holds [ and ] (the literal pathspec)", () =>
    passes(attempt({ "a[b]/.gitignore": "x.txt\n" }, (repo) => write(repo, "a[b]/x.txt"))));
  it("a file under text conversion by a committed attributes file, unchanged (the reading uses the attributes of the work tree)", () =>
    passes(attempt({ ".gitattributes": "*.txt text eol=crlf\n", "t.txt": "one\r\ntwo\r\n" }, (repo) => write(repo, "t.txt", "one\r\ntwo\r\n"))));
  it("a tracked .gitignore in a subfolder hiding a file of that subfolder", () =>
    passes(attempt({ "sub/.gitignore": "x.txt\n" }, (repo) => write(repo, "sub/x.txt"))));
  it("a tracked root .gitignore hiding a folder", () =>
    passes(attempt({}, (repo) => write(repo, "cache/a.txt"), { ...BASE_FILES, ".gitignore": ".build/\ncache/\n" })));
  it("an empty folder", () => passes(attempt({}, (repo) => mkdirSync(at(repo, "empty")))));
  it("a file at the root hidden by the committed root .gitignore", () =>
    passes(attempt({}, (repo) => write(repo, "hidden.txt"), { ...BASE_FILES, ".gitignore": ".build/\nhidden.txt\n" })));
  it("a file in a folder below the one of the tracked .gitignore that hides it", () =>
    passes(attempt({ "sub/.gitignore": "*.out\n" }, (repo) => write(repo, "sub/deeper/x.out"))));
});

describe("the readings of a clean work tree: what is refused", () => {
  it("a source folder with [ and ] that is not tracked is refused although a glob would match a tracked folder (the literal pathspec)", () =>
    refused(attempt({ "ab/.gitignore": "y\n" }, (repo) => write(repo, "a[b]/.gitignore", "*\n"))));
  it("a changed tracked file", () => refused(attempt({}, (repo) => appendFileSync(at(repo, "base.txt"), "more\n"))));
  it("a staged change", () => refused(attempt({}, (repo) => { appendFileSync(at(repo, "base.txt"), "more\n"); repo.git("add", "base.txt"); })));
  it("an untracked file", () => refused(attempt({}, (repo) => write(repo, "new.txt"))));
  it("an entry marked assume-unchanged, changed", () =>
    refused(attempt({}, (repo) => { repo.git("update-index", "--assume-unchanged", "base.txt"); appendFileSync(at(repo, "base.txt"), "more\n"); })));
  it("an entry marked skip-worktree, changed", () =>
    refused(attempt({}, (repo) => { repo.git("update-index", "--skip-worktree", "base.txt"); appendFileSync(at(repo, "base.txt"), "more\n"); })));
  it("an untracked .gitignore that hides itself and a file beside it", () =>
    refused(attempt({}, (repo) => { write(repo, "sub/.gitignore", "*\n"); write(repo, "sub/f.txt"); })));
  it("a file hidden by the exclude file inside the git directory", () =>
    refused(attempt({}, (repo) => { appendFileSync(path.join(repo.gitDir, "info", "exclude"), "hide.txt\n"); write(repo, "hide.txt"); })));
  it("a file hidden by a file that core.excludesFile of the configuration names", () =>
    refused(attempt({}, (repo) => { write(repo, "../rules.txt", "hide.txt\n"); repo.git("config", "core.excludesFile", path.join(repo.root, "rules.txt")); write(repo, "hide.txt"); })));
  it("a tracked file of another name used as a rule file through the configuration", () =>
    refused(attempt({ "rules.txt": "hide.txt\n" }, (repo) => { repo.git("config", "core.excludesFile", at(repo, "rules.txt")); write(repo, "hide.txt"); })));
  it("a rule file whose name only ends in .gitignore", () =>
    refused(attempt({ "sub/x.gitignore": "x.txt\n" }, (repo) => { repo.git("config", "core.excludesFile", at(repo, "sub/x.gitignore")); write(repo, "x.txt"); })));
});

describe("check-ignore is held to its listing (fake: the output of check-ignore is changed, each name says how)", () => {
  const files = { "sub/.gitignore": "*.out\n" };
  const touch = (repo: Repo): void => { write(repo, "sub/a.out"); write(repo, "sub/b.out"); };
  const changeGroups = (change: (groups: Buffer[]) => Buffer[]) => (local: Local): Local => ({
    ...local,
    gitPlain: (args, input) => {
      const out = local.gitPlain(args, input);
      if (!args.includes("check-ignore") || out.kind !== "done") return out;
      const fields: Buffer[] = [];
      let from = 0;
      for (let i = out.stdout.indexOf(0, from); i !== -1; i = out.stdout.indexOf(0, from)) { fields.push(out.stdout.subarray(from, i)); from = i + 1; }
      const groups = Array.from({ length: fields.length / 4 }, (_, n) => Buffer.concat(fields.slice(4 * n, 4 * n + 4).map((f) => Buffer.concat([f, Buffer.from([0])]))));
      return { ...out, stdout: Buffer.concat(change(groups)) };
    },
  });
  it("the unchanged output passes", () => passes(attempt(files, touch)));
  it("fake: fewer groups than listed", () => refused(attempt(files, touch, BASE_FILES, changeGroups((g) => g.slice(0, 1)))));
  it("fake: more groups than listed", () => refused(attempt(files, touch, BASE_FILES, changeGroups((g) => [...g, ...g]))));
  it("fake: another order than listed", () => refused(attempt(files, touch, BASE_FILES, changeGroups((g) => [...g].reverse()))));
  it("fake: another path than listed", () =>
    refused(attempt(files, touch, BASE_FILES, changeGroups((g) => [need(g[0]), Buffer.from(need(g[1]).toString("latin1").replace("b.out", "c.out"), "latin1")]))));
  it("fake: a source that is empty", () =>
    refused(attempt(files, touch, BASE_FILES, changeGroups((g) => g.map((x) => Buffer.from(`\0${x.toString("latin1").split("\0").slice(1).join("\0")}`, "latin1"))))));
  it("fake: a source with a .. segment", () =>
    refused(attempt(files, touch, BASE_FILES, changeGroups((g) => g.map((x) => Buffer.from(x.toString("latin1").replace("sub/.gitignore", "sub/../.gitignore"), "latin1"))))));
  it("fake: a source whose folder is not the folder of the file or above it", () =>
    refused(attempt({ ...files, "other/.gitignore": "*.out\n" }, touch, BASE_FILES, changeGroups((g) => g.map((x) => Buffer.from(x.toString("latin1").replace("sub/.gitignore", "other/.gitignore"), "latin1"))))));
  it("fake: a source that is not tracked", () =>
    refused(attempt(files, touch, BASE_FILES, changeGroups((g) => g.map((x) => Buffer.from(x.toString("latin1").replace("sub/.gitignore", "sub/not-tracked/.gitignore"), "latin1"))))));
  it("fake: the output is not in groups of four", () =>
    refused(attempt(files, touch, BASE_FILES, changeGroups((g) => [...g, Buffer.from("x\0")]))));
});

describe("the statuses of the git calls of a to c (fake: each name says which call and how)", () => {
  const sys = (local: Local, pick: (args: readonly string[]) => boolean, outcome: ReturnType<Local["gitPlain"]>): Local => ({
    ...local,
    gitPlain: (args, input) => (pick(args) ? outcome : local.gitPlain(args, input)),
    sys: { ...local.sys, git: (args) => (pick(args) ? outcome : local.sys.git(args)) },
  });
  const stopsWith = (r: { code: number; out: string[] }, reason: string): void => {
    expect(r.out).toEqual([reasonLine(reason)]);
    expect(r.code).toBe(2);
  };
  const status = (n: number | null, out = ""): ReturnType<Local["gitPlain"]> => ({ kind: "done", status: n, stdout: Buffer.from(out) });
  const pickStatus = (args: readonly string[]): boolean => args[0] === "status";
  const pickLsV = (args: readonly string[]): boolean => args[0] === "ls-files" && args.includes("-v");
  it("fake: status that cannot be started", () => stopsWith(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickStatus, { kind: "not-started" })), "git could not be started, or does not know --attr-source"));
  it("fake: status that ends with 129", () => stopsWith(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickStatus, status(129))), "git could not be started, or does not know --attr-source"));
  it("fake: status that prints more than the limit", () => stopsWith(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickStatus, { kind: "over-limit" })), "git could not be read"));
  it("fake: status that is ended by a signal", () => stopsWith(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickStatus, status(null))), "git could not be read"));
  it("fake: status that ends with another status fails the reading", () => refused(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickStatus, status(1)))));
  it("fake: ls-files -v with a field that is not of the form <letter> <path>", () => refused(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickLsV, status(0, "Hx\0")))));
  it("fake: ls-files -v with a field of an empty path", () => refused(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickLsV, status(0, "H \0")))));
  it("fake: ls-files -v whose last field is not ended by a NUL", () => refused(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, pickLsV, status(0, "H a")))));
  it("fake: ls-files -o -i whose last field is not ended by a NUL", () =>
    refused(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, (a) => a.includes("-o") && a.includes("-i"), status(0, "a.txt")))));
  it("fake: check-ignore that ends with a status other than 0", () =>
    refused(attempt({ "sub/.gitignore": "*.out\n" }, (repo) => write(repo, "sub/a.out"), BASE_FILES, (l) => sys(l, (a) => a.includes("check-ignore"), status(1)))));
  it("fake: check-ignore whose output is not ended by a NUL", () =>
    refused(attempt({ "sub/.gitignore": "*.out\n" }, (repo) => write(repo, "sub/a.out"), BASE_FILES, (l) => sys(l, (a) => a.includes("check-ignore"), status(0, "sub/.gitignore\x001\x00*.out\x00sub/a.out")))));
  it("fake: check-ignore that gives one field for the one file", () =>
    refused(attempt({ "sub/.gitignore": "*.out\n" }, (repo) => write(repo, "sub/a.out"), BASE_FILES, (l) => sys(l, (a) => a.includes("check-ignore"), status(0, "sub/.gitignore\0")))));
  it("fake: ls-files -o -i that ends with a status other than 0", () =>
    refused(attempt({}, () => undefined, BASE_FILES, (l) => sys(l, (a) => a.includes("-o") && a.includes("-i"), status(2)))));
});
