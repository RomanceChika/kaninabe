import { describe, expect, it } from "vitest";
import { REASONS } from "../collect/reasons.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../collect/sys.ts";
import type { Sys } from "../collect/sys.ts";
import { args, done, recording, repos, run, viaGit } from "../collect/__tests__/repo.ts";
import type { Repo } from "../collect/__tests__/repo.ts";
import { BINDINGS_REASONS } from "../review-record.ts";
import { STANDARD_BINDINGS, fake } from "./support.ts";

// The command `gate commit-identity <commit>` (brief ST-41, 4.2): the rule `commit-identity` for one commit, by the `bindings.yaml` of that commit.
// The repositories are real (the environment of git in `repo.ts` makes every commit as author and committer "t"); a fake wraps the real
// interface of git where a call must fail or print something else.
const make = repos();
const OTHER = { name: "Someone Else", email: "someone.else@example.com" };

const sha8 = (id: string): string => id.slice(0, 8);
/** The text of the `bindings.yaml` that names `name` as the author's name instead of the one of the standard block. */
const bindingsFor = (name: string): string => STANDARD_BINDINGS.replace('  author_name: "t"', `  author_name: "${name}"`);

/** `gate commit-identity <id>` through `main` with the real interface of git (or a fake around it); the lines and the exit code. */
const attempt = (repo: Repo, id: string, wrap?: (real: Sys) => Sys): { code: number; out: string[] } => {
  const f = fake({});
  const real = realSys(repo.dir, GIT_OUTPUT_LIMIT, process.env.PATH ?? "");
  return { code: run(["commit-identity", id], f.io, wrap === undefined ? real : wrap(real)), out: f.out };
};

const withBindings = (repo: Repo, message?: string, who?: Parameters<Repo["commit"]>[2]): string =>
  repo.commit({ "bindings.yaml": STANDARD_BINDINGS }, message, who);

describe("gate commit-identity (brief ST-41, 4.2)", () => {
  describe("green", () => {
    it("a plain commit under the identity of its own bindings, with one parent", () => {
      const repo = make();
      repo.commit({ "base.txt": "b\n" });
      const id = withBindings(repo);
      expect(attempt(repo, id)).toEqual({ code: 0, out: ["gate commit-identity: green"] });
    });

    it("the same commit with no parent", () => {
      const repo = make();
      const id = withBindings(repo);
      expect(attempt(repo, id)).toEqual({ code: 0, out: ["gate commit-identity: green"] });
    });

    it("asks git for the parents with exactly one rev-list call", () => {
      const repo = make();
      repo.commit({ "base.txt": "b\n" });
      const id = withBindings(repo);
      const calls: string[][] = [];
      expect(attempt(repo, id, recording(calls)).code).toBe(0);
      expect(calls.filter((call) => call[0] === "rev-list")).toEqual([["rev-list", "--parents", "--max-count=1", id]]);
    });
  });

  describe("each of the four findings of the rule, with the two lines and exit 1", () => {
    const red = (id: string, message: string): { code: number; out: string[] } => ({
      code: 1,
      out: [`commit-identity ${sha8(id)}: ${message}`, "gate commit-identity: 1 finding(s)"],
    });

    it("the object is not in the plain form (a header line after the committer line that is not a signature)", () => {
      const repo = make();
      repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      repo.git("-c", "i18n.commitEncoding=ISO-8859-1", "commit", "-q", "--allow-empty", "-m", "an encoded commit");
      const id = repo.git("rev-parse", "HEAD");
      expect(repo.git("cat-file", "commit", id)).toContain("\nencoding ISO-8859-1\n");
      expect(attempt(repo, id)).toEqual(red(id, "the commit object is not in the plain form"));
    });

    it("another author name", () => {
      const repo = make();
      repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      const id = repo.commit({ "f.txt": "x\n" }, "m", { author: OTHER });
      expect(attempt(repo, id)).toEqual(red(id, "the author is not the identity of the bindings"));
    });

    it("another committer address", () => {
      const repo = make();
      repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      const id = repo.commit({ "f.txt": "x\n" }, "m", { committer: { name: "t", email: OTHER.email } });
      expect(attempt(repo, id)).toEqual(red(id, "the committer is not the identity of the bindings"));
    });

    it("a message line that opens with a refused key in another case of letters", () => {
      const repo = make();
      repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      const id = repo.commit({ "f.txt": "x\n" }, "subject\n\nCo-Authored-By: x\n");
      expect(attempt(repo, id)).toEqual(red(id, "a line of the message opens with a refused key"));
    });
  });

  describe("the block that is read is the one of the given commit", () => {
    it("a commit whose own bindings name the identity of its maker is green, though its parent's name another one", () => {
      const repo = make();
      repo.commit({ "bindings.yaml": bindingsFor("Zed") });
      const id = repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      expect(attempt(repo, id)).toEqual({ code: 0, out: ["gate commit-identity: green"] });
    });

    it("and the other way: the parent's block would have passed it, its own refuses it", () => {
      const repo = make();
      const parent = repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      const id = repo.commit({ "bindings.yaml": bindingsFor("Zed") });
      expect(attempt(repo, parent).code).toBe(0);
      expect(attempt(repo, id)).toEqual({ code: 1, out: [`commit-identity ${sha8(id)}: the author is not the identity of the bindings`, "gate commit-identity: 1 finding(s)"] });
    });
  });

  describe("could not run: one line, exit 2", () => {
    const stopped = (reason: string): { code: number; out: string[] } => ({ code: 2, out: [`gate: could not run (${reason})`] });

    it("bindings.yaml is not in the tree of the commit", () => {
      const repo = make();
      const id = repo.commit({ "f.txt": "x\n" });
      expect(attempt(repo, id)).toEqual(stopped(BINDINGS_REASONS.missing));
    });

    it("the identity block is not well formed", () => {
      const repo = make();
      const id = repo.commit({ "bindings.yaml": STANDARD_BINDINGS.replace("  refused_keys: [co-authored-by, refused-key]", '  refused_keys: "not-a-list"') });
      expect(attempt(repo, id)).toEqual(stopped(BINDINGS_REASONS.identity));
    });

    it("the id is not a commit of the repository", () => {
      const repo = make();
      repo.commit({ "bindings.yaml": STANDARD_BINDINGS });
      expect(attempt(repo, "1".repeat(40))).toEqual(stopped(REASONS.gitRead));
    });

    const listing = (answer: ReturnType<typeof done>) => viaGit((given) => (args("rev-list")(given) ? answer : undefined));
    const gitRead = stopped(REASONS.gitRead);

    it("rev-list ends with 128", () => {
      const repo = make();
      const id = withBindings(repo);
      expect(attempt(repo, id, listing(done("", 128)))).toEqual(gitRead);
    });

    it("rev-list prints two lines", () => {
      const repo = make();
      const id = withBindings(repo);
      expect(attempt(repo, id, listing(done(`${id}\n${id}\n`)))).toEqual(gitRead);
    });

    it("rev-list prints a first id that is not the commit", () => {
      const repo = make();
      const id = withBindings(repo);
      expect(attempt(repo, id, listing(done(`${"2".repeat(40)}\n`)))).toEqual(gitRead);
    });

    it("rev-list prints nothing", () => {
      const repo = make();
      const id = withBindings(repo);
      expect(attempt(repo, id, listing(done("")))).toEqual(gitRead);
    });

    it("rev-list prints the line without its line feed, or ids separated by anything but one space", () => {
      const repo = make();
      const id = withBindings(repo);
      expect(attempt(repo, id, listing(done(id)))).toEqual(gitRead);
      expect(attempt(repo, id, listing(done(`${id}  ${id}\n`)))).toEqual(gitRead);
      expect(attempt(repo, id, listing(done(`${id} not-an-id\n`)))).toEqual(gitRead);
    });
  });
});
