import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { briefText } from "../../__tests__/judge-repo.ts";
import { outputText, scopeText } from "../collect.ts";
import { REASONS } from "../reasons.ts";
import type { Sys } from "../sys.ts";
import { MARKER, RECORD, args, attempt, commitLink, done, edited, failingScopeWrite, gitIn, line, reasonLine, recordFile, recordPr, repos, viaGit } from "./repo.ts";
import type { Attempt, Repo } from "./repo.ts";

const make = repos();
type Key = keyof typeof REASONS;

/** The texts that the brief quotes (4.4): the tests do not take them from the code. */
const EXACT: Partial<Record<Key, string>> = {
  notTopLevel: "the command does not run at the top level of a checkout",
  shallow: "the history is shallow",
  notCommit: "the base or the head is not a commit of this repository",
  noSharedHistory: "the base and the head share no history: rebuild the branch on the base",
  severalMergeBases: "the base and the head have several merge bases: rebuild the branch on the base",
  mergeBaseNotProved: "the merge base could not be proved to be the only one",
  noCommit: "the pull request has no commit",
  chain: "the base branch was merged into the pull request: rebuild the branch on the base",
  tooManyCommits: "more than 500 commits: a limit of this tool",
  recordsTooBig: "the record versions are above 16 MiB together: a limit of this tool",
  pathsTooBig: "the path lists are above 64 MiB together: a limit of this tool",
  badPath: "a path is not UTF-8 or holds a control character",
  gitStart: "git could not be started, or does not know --attr-source",
  attributes: "the checkout has an attributes file inside its git directory",
  gitRead: "git could not be read",
  invalidOutput: "collect produced an invalid output",
  bookBase: "the interface book of the base cannot be read",
};

const P = "records/ST-99.json";
const SHA = "1".repeat(40);
/** A `--raw -z` listing of two entries, whose ids and status letter are given. */
const rawOf = (before: string, after: string, letter: string): string => `:100644 100644 ${before} ${after} ${letter}\0a\0:100644 100644 ${before} ${after} ${letter}\0b\0`;
const short = (): { repo: Repo; b: string; h: string } => {
  const repo = make();
  const [b, h] = line(repo, 1) as [string, string];
  return { repo, b, h };
};
const go = (over: Parameters<typeof attempt>[3] = {}): Attempt => {
  const { repo, b, h } = short();
  return attempt(repo, b, h, over);
};
const withOut = (relative: (repo: Repo) => string): Attempt => {
  const { repo, b, h } = short();
  return attempt(repo, b, h, { out: relative(repo) });
};
const dirNamed = (repo: Repo, ...names: string[]): string => {
  const dir = path.join(repo.dir, ...names);
  mkdirSync(dir, { recursive: true });
  return dir;
};
const history = (build: (repo: Repo) => [string, string], over: Parameters<typeof attempt>[3] = {}): Attempt => {
  const repo = make();
  const [b, h] = build(repo);
  return attempt(repo, b, h, over);
};
const linear = (n: number) => (repo: Repo): [string, string] => {
  const shas = line(repo, n);
  return [shas[0] as string, shas.at(-1) as string];
};
const oneRecord = (repo: Repo): [string, string] => {
  const b = repo.commit({ "base.txt": "b\n" });
  return [b, repo.commit({ [P]: JSON.stringify({ record: 1, id: "ST-99", kind: "stopper", rounds: [] }) })];
};
const many = (count: number) => (repo: Repo): [string, string] => {
  const b = repo.commit({ "base.txt": "b\n" });
  let head = repo.commit({ [P]: "x".repeat(262144) });
  for (let i = 1; i < count; i += 1) head = repo.commit();
  return [b, head];
};
const listing = (repo: Repo): string[] => readdirSync(repo.outs);
const BOOK = "arch/v3/interfaces.md";
/** A PR of one commit with a record and two files (so that its numstat has three records): the base and the head. */
const twoFiles = (repo: Repo): [string, string] => recordPr(repo, { "src/a.ts": "a\n", "src/b.ts": "b\n" });
/** A PR of one commit that changes the book, from `before` (the base and the merge base hold it). */
const bookChange = (before: string | Buffer) => (repo: Repo): [string, string] => recordPr(repo, { [BOOK]: "changed\n" }, { [BOOK]: before });
/** A fake that changes the output of the `n`-th call that `match` accepts only. */
const nth = (n: number, match: (given: readonly string[]) => boolean, change: (out: Buffer) => Buffer | string) => {
  let seen = 0;
  return edited((given) => match(given) && ++seen === n, change);
};

const CASES: Record<Key, (() => Attempt)[]> = {
  requestMissing: [() => go({ file: "nope.json" })],
  requestNotJson: [() => go({ raw: "{" })],
  requestSchema: [
    () => go({ req: { extra: 1 } }),
    () => go({ req: { head: SHA.slice(0, 12) } }),
    () => go({ req: { pr: 0 } }),
    () => go({ req: { repository: "no-slash" } }),
    () => go({ req: { out: "" } }),
  ],
  notTopLevel: [
    () => {
      const { repo, b, h } = short();
      return attempt(repo, b, h, { root: dirNamed(repo, "sub") });
    },
    () => {
      const { repo, b, h } = short();
      return attempt(repo, b, h, { root: repo.outs });
    },
    () => {
      const { repo, b, h } = short();
      const bare = path.join(repo.root, "bare");
      mkdirSync(bare);
      gitIn(bare, ["init", "-q", "--bare"]);
      return attempt(repo, b, h, { root: bare });
    },
  ],
  outName: [() => withOut((r) => `${r.outs}/.`), () => withOut((r) => `${r.outs}/..`), () => withOut((r) => `${r.outs}/`)],
  outParent: [
    () => withOut((r) => path.join(r.outs, "missing", "out")),
    () => withOut((r) => (writeFileSync(path.join(r.outs, "file"), ""), path.join(r.outs, "file", "out"))),
  ],
  outInside: [
    () => withOut((r) => path.join(r.dir, "out")),
    () => withOut((r) => path.join(dirNamed(r, "sub"), "out")),
    () => withOut((r) => path.join(r.gitDir, "out")),
    () => withOut((r) => (symlinkSync(dirNamed(r, "sub"), path.join(r.outs, "link")), path.join(r.outs, "link", "out"))),
    () => {
      const repo = make({ separate: true });
      const [b, h] = line(repo, 1) as [string, string];
      return attempt(repo, b, h, { out: path.join(repo.gitDir, "out") });
    },
    () => {
      const repo = make();
      const [b, h] = line(repo, 1) as [string, string];
      const worktree = path.join(repo.root, "linked");
      repo.git("worktree", "add", "-q", worktree, "-b", "linked");
      return attempt(repo, b, h, { root: worktree, out: path.join(repo.gitDir, "out") });
    },
  ],
  outExists: [
    () => withOut((r) => (writeFileSync(path.join(r.outs, "out"), ""), path.join(r.outs, "out"))),
    () => withOut((r) => (mkdirSync(path.join(r.outs, "out")), path.join(r.outs, "out"))),
    () => withOut((r) => (mkdirSync(path.join(r.outs, "out", "x"), { recursive: true }), path.join(r.outs, "out"))),
  ],
  attributes: [
    () => {
      const { repo, b, h } = short();
      writeFileSync(path.join(repo.gitDir, "info", "attributes"), "# nothing\n");
      return attempt(repo, b, h);
    },
    () => {
      const { repo, b, h } = short();
      mkdirSync(path.join(repo.gitDir, "info", "attributes"));
      return attempt(repo, b, h);
    },
    () => {
      const { repo, b, h } = short();
      symlinkSync("nowhere", path.join(repo.gitDir, "info", "attributes"));
      return attempt(repo, b, h);
    },
  ],
  shallow: [
    () => {
      const { repo, b, h } = short();
      const clone = path.join(repo.root, "clone");
      gitIn(repo.root, ["clone", "-q", "--depth", "1", `file://${repo.dir}`, clone]);
      return attempt(repo, b, h, { root: clone });
    },
  ],
  notCommit: [() => go({ req: { base: SHA } }), () => history(linear(1), { sys: viaGit((a) => (args("--verify")(a) ? done("", 128) : undefined)) })],
  noSharedHistory: [
    () =>
      history((repo) => {
        const a = repo.commit({ "a.txt": "a\n" });
        repo.git("checkout", "-q", "--orphan", "other");
        repo.git("rm", "-rfq", ".");
        return [a, repo.commit({ "o.txt": "o\n" })];
      }),
  ],
  severalMergeBases: [
    () =>
      history((repo) => {
        const b0 = repo.commit({ "base.txt": "b\n" });
        repo.git("checkout", "-q", "-b", "x");
        const x1 = repo.commit({ "x.txt": "x\n" });
        repo.git("checkout", "-q", "-b", "y", b0);
        const y1 = repo.commit({ "y.txt": "y\n" });
        repo.git("checkout", "-q", "x");
        repo.git("merge", "--no-ff", "-q", y1, "-m", "m1");
        const m1 = repo.git("rev-parse", "HEAD");
        repo.git("checkout", "-q", "y");
        repo.git("merge", "--no-ff", "-q", x1, "-m", "m2");
        return [m1, repo.git("rev-parse", "HEAD")];
      }),
  ],
  mergeBaseNotProved: [
    () => history(linear(2), { sys: viaGit((a) => (args("--is-ancestor")(a) ? done("", 1) : undefined)) }),
    () => history(linear(2), { sys: viaGit((a) => (args("rev-list", "--count")(a) && !a.includes("--first-parent") && a.filter((x) => /^[0-9a-f]{40}$/.test(x)).length === 2 ? done("999\n") : undefined)) }),
  ],
  noCommit: [() => history((repo) => { const [b, h] = linear(1)(repo); return [h, b]; })],
  chain: [
    () =>
      history((repo) => {
        const b0 = repo.commit({ "base.txt": "b\n" });
        repo.commit({ "c.txt": "c\n" });
        repo.git("checkout", "-q", "-b", "dev", b0);
        const d1 = repo.commit({ "d.txt": "d\n" });
        repo.git("checkout", "-q", "main");
        repo.git("merge", "--no-ff", "-q", d1, "-m", "merge the base");
        return [d1, repo.git("rev-parse", "HEAD")];
      }),
  ],
  tooManyCommits: [() => history(linear(1), { sys: viaGit((a) => (args("rev-list", "--count", "--first-parent")(a) ? done("501\n") : undefined)) })],
  recordsTooBig: [() => history(many(65))],
  pathsTooBig: [
    () => {
      const long = "x".repeat(17 << 20);
      return history(linear(4), {
        sys: viaGit((a) => {
          if (args("--name-only")(a)) return done(`${long}\0`);
          return args("--raw")(a) ? done(`:100644 100644 ${SHA} ${SHA} M\0${long}\0`) : undefined;
        }),
      });
    },
  ],
  badPath: [
    () =>
      history((repo) => {
        const b = repo.commit({ "base.txt": "b\n" });
        writeFileSync(Buffer.concat([Buffer.from(`${repo.dir}/${MARKER}-`), Buffer.from([0xff, 0xfe])]), "x\n");
        return [b, repo.commit()];
      }),
    () => history((repo) => { const b = repo.commit({ "base.txt": "b\n" }); return [b, repo.commit({ [`a\u0001${MARKER}.txt`]: "x\n" })]; }),
    () =>
      history(linear(1), {
        sys: viaGit((a) => {
          if (args("--name-only")(a)) return done(Buffer.from([0xff, 0xfe, 0]));
          return args("--raw")(a) ? done(Buffer.concat([Buffer.from(`:100644 100644 ${SHA} ${SHA} M\0`), Buffer.from([0xff, 0xfe, 0])])) : undefined;
        }),
      }),
    // the paths of the whole PR are read as the paths of a commit are
    () => history(twoFiles, { sys: nth(2, args("--name-only"), (out) => Buffer.concat([Buffer.from([0xff, 0xfe, 0]), out.subarray(out.indexOf(0) + 1)])) }),
  ],
  gitStart: [() => go({ path: "" }), () => go({ sys: viaGit(() => done("", 129)) })],
  gitRead: [
    () => history(linear(1), { sys: viaGit((a) => (args("--raw")(a) ? { kind: "over-limit" } : undefined)) }),
    () => history(linear(1), { sys: edited(args("--name-only"), (out) => out.subarray(0, -1)) }),
    () => history(linear(1), { sys: edited(args("--name-only"), (out) => Buffer.concat([out, Buffer.from("extra.txt\0")])) }),
    () => history(linear(2), { sys: viaGit((a) => (args("rev-list", "--count", "--first-parent")(a) ? done("9\n") : undefined)) }),
    // a count of 500 is within the limit; a list of 499 lines does not match it
    () =>
      history(linear(2), {
        sys: viaGit((a) => {
          if (args("rev-list", "--parents")(a)) return done(Array.from({ length: 499 }, () => `${SHA} ${SHA}\n`).join(""));
          return args("rev-list", "--count", "--first-parent")(a) ? done("500\n") : undefined;
        }),
      }),
    () => history(linear(1), { sys: viaGit((a) => (args("merge-base", "--all")(a) ? done("not-a-sha\n") : undefined)) }),
    () => history(oneRecord, { sys: viaGit((a) => (args("cat-file", "-s")(a) ? done("", 3) : undefined)) }),
    () => history(oneRecord, { sys: viaGit((a) => (args("ls-tree")(a) ? done("garbage\0") : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("--name-status")(a) ? done("A\0other/x\0") : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("--name-status")(a) ? done("A\0") : undefined)) }),
    () => history(oneRecord, { sys: viaGit((a) => (args("cat-file", "-s")(a) ? done("many\n") : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("merge-base", "--all")(a) ? done("") : undefined)) }),
    // the objects of the commits (ST-33, 4.3): the size call fails or is not a count; the object call fails or prints nothing
    () => history(linear(1), { sys: viaGit((a) => (args("cat-file", "-s")(a) ? done("", 3) : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("cat-file", "-s")(a) ? done("many\n") : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("cat-file", "commit")(a) ? done("", 3) : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("cat-file", "commit")(a) ? done("") : undefined)) }),
    () => history(linear(1), { sys: edited(args("merge-base", "--all"), (out) => Buffer.concat([out, out]).subarray(0, -1)) }),
    // an empty path in any listing is not in the form
    () => history(linear(1), { sys: viaGit((a) => (args("--name-only")(a) ? done("\0") : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("--raw")(a) ? done(`:100644 100644 ${SHA} ${SHA} M\0\0`) : undefined)) }),
    () => history(linear(1), { sys: viaGit((a) => (args("--name-status")(a) ? done("A\0\0") : undefined)) }),
    // the metadata field of a --raw entry is not in its form, though the number of fields is right
    () => history(linear(1), { sys: edited(args("--raw"), (out) => out.toString().replace(/^:[0-7]{6} [0-7]{6}/, ":xxxxxx yyyyyy")) }),
    // the ids and the status letter of a --raw entry, and the status letter of a --name-status entry, are of the form of brief 4.3 points 6 and 7
    // (two entries, as many as the two paths of `linear(1)`, so that only the form of the entry is wrong)
    ...[SHA.slice(0, 39), `${SHA}1`, "A".repeat(40), SHA.slice(0, 7)].flatMap((id) => [
      () => history(linear(1), { sys: viaGit((a) => (args("--raw")(a) ? done(rawOf(id, SHA, "M")) : undefined)) }),
      () => history(linear(1), { sys: viaGit((a) => (args("--raw")(a) ? done(rawOf(SHA, id, "M")) : undefined)) }),
    ]),
    ...["R", "C", "U", "X", "m"].map((letter) => () => history(linear(1), { sys: viaGit((a) => (args("--raw")(a) ? done(rawOf(SHA, SHA, letter)) : undefined)) })),
    ...["R", "C", "U", "X", "m", "constructor", "toString", "__proto__"].map((letter) => () => history(linear(1), { sys: viaGit((a) => (args("--name-status")(a) ? done(`${letter}\0records/x\0`) : undefined)) })),
    () => history(oneRecord, { sys: viaGit((a) => (args("ls-tree")(a) ? done(`100644 blob ${SHA}\t\0`) : undefined)) }),
    () =>
      history(linear(1), {
        sys: edited(args("--show-toplevel"), (out) => out.toString().split("\n").map((l, i) => (i === 1 ? "/nonexistent-git-dir" : l)).join("\n")),
      }),
    // the scope: the listing of the whole PR is not proven complete, or a call of the scope fails or is not in its form
    () => history(twoFiles, { sys: nth(2, args("--name-only"), () => "extra.txt\0") }),
    () => history(twoFiles, { sys: nth(2, args("--raw"), (out) => out.subarray(0, out.length - 1)) }),
    // the form of an entry of the listing of the whole PR (the ids and the status letter), as for a commit
    () => history(twoFiles, { sys: nth(2, args("--raw"), (out) => out.toString().replace(/ A\0/, " R\0")) }),
    () => history(twoFiles, { sys: nth(2, args("--raw"), (out) => out.toString().replace(/[0-9a-f]{40}/, (id) => id.slice(1))) }),
    () => history(twoFiles, { sys: viaGit((a) => (args("--numstat")(a) ? done("", 3) : undefined) ) }),
    () => history(twoFiles, { sys: viaGit((a) => (args("--numstat")(a) ? { kind: "over-limit" } : undefined)) }),
    // the numbers of a listing that is not of the paths of the PR (one lacks, one more, one twice), and a record in a form that is not that of numstat
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => out.subarray(0, out.lastIndexOf(0, out.length - 2) + 1)) }),
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => Buffer.concat([out, Buffer.from("1\t1\textra.txt\0")])) }),
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => Buffer.concat([out, out.subarray(0, out.indexOf(0) + 1)])) }),
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => out.toString().replace(/^[^\t]*\t/, "-\t")) }),
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => out.toString().replace(/^[^\t]*\t/, "x\t")) }),
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => out.subarray(0, out.length - 1)) }),
    () => history(twoFiles, { sys: edited(args("--numstat"), (out) => out.toString().replace(/\t[^\t]*\0/, "\t\0")) }),
    // the entry of the book: a call that fails, and an entry that is not in its form
    () => history(bookChange("book\n"), { sys: viaGit((a) => (args("ls-tree", BOOK)(a) ? done("", 3) : undefined)) }),
    () => history(bookChange("book\n"), { sys: viaGit((a) => (args("ls-tree", BOOK)(a) ? done("garbage\0") : undefined)) }),
    ...["base", "head"].map((side) => () => {
      const repo = make();
      const [b, h] = bookChange("book\n")(repo);
      const oid = repo.git("rev-parse", `${side === "base" ? b : h}:${BOOK}`);
      return attempt(repo, b, h, { sys: viaGit((a) => (args("cat-file", "blob", oid)(a) ? done("", 3) : undefined)) });
    }),
    ...["base", "head"].map((side) => () => {
      const repo = make();
      const [b, h] = bookChange("book\n")(repo);
      const oid = repo.git("rev-parse", `${side === "base" ? b : h}:${BOOK}`);
      return attempt(repo, b, h, { sys: viaGit((a) => (args("cat-file", "-s", oid)(a) ? done("many\n") : undefined)) });
    }),
  ],
  outWrite: [
    () => history(oneRecord, { sys: failingScopeWrite }),
    () => go({ sys: (real: Sys) => ({ ...real, write: () => { throw new Error("disk full"); } }) }),
    () => go({ sys: (real: Sys) => ({ ...real, makeTemp: () => { throw new Error("no space"); } }) }),
    () => go({ sys: (real: Sys) => ({ ...real, rename: (from: string, to: string) => { mkdirSync(path.join(to, "x"), { recursive: true }); real.rename(from, to); } }) }),
  ],
  bookBase: [
    () => history(bookChange(`\`\`\`\nnever closed ${MARKER}\n`)),
    () => history(bookChange(Buffer.from([0xff, 0xfe, 0x0a]))),
    // the book comes before the size: a broken listing of numbers does not hide it
    () => history(bookChange("```\nnever closed\n"), { sys: edited(args("--numstat"), () => "garbage") }),
    () => history((repo) => {
      const b = commitLink(repo, BOOK, "elsewhere.md");
      return [b, repo.commit({ [RECORD]: recordFile(), [BOOK]: "changed\n" })];
    }),
    () => history((repo) => recordPr(repo, { [BOOK]: "changed\n" }, { [BOOK]: "x".repeat((8 << 20) + 1) })),
  ],
  invalidOutput: [
    // a defect of collect, not an answer of git: the function that checks an output is given an object that does not fit
    () => {
      try {
        outputText({});
      } catch (error) {
        return { code: 2, out: [reasonLine((error as Error).message)], dest: "" };
      }
      return { code: 0, out: [], dest: "" };
    },
    // the same for the scope
    () => {
      try {
        scopeText({});
      } catch (error) {
        return { code: 2, out: [reasonLine((error as Error).message)], dest: "" };
      }
      return { code: 0, out: [], dest: "" };
    },
  ],
};

describe("every reason of 4.4 has a case (brief S0-2b3a, 4.7)", () => {
  it("has cases for exactly the reasons of the code, and the reasons are different texts", () => {
    expect(Object.keys(CASES).sort()).toEqual(Object.keys(REASONS).sort());
    expect(new Set(Object.values(REASONS)).size).toBe(Object.keys(REASONS).length);
  });

  it("gives the quoted reasons in the quoted words", () => {
    for (const [key, text] of Object.entries(EXACT)) expect(REASONS[key as Key]).toBe(text);
  });

  it.each(Object.entries(CASES).flatMap(([key, runs]) => runs.map((run, i) => [`${key} ${i + 1}`, key as Key, run] as const)))(
    "%s: exit 2, one line with the reason, nothing of the PR printed",
    (_name, key, run) => {
      const a = run();
      expect(a.code).toBe(2);
      expect(a.out).toEqual([reasonLine(REASONS[key])]);
      expect(a.out.join("\n")).not.toContain(MARKER);
    },
    60000,
  );
});

describe("failures that leave the output side as it was (brief S0-2b3a, 4.1)", () => {
  it("answers the architecture file as the other commands do", () => {
    expect(go({ noArchitecture: true }).out).toEqual(["gate: could not run (architecture.json is not there)"]);
  });

  it("reports the first failure of the order: the output directory before the history", () => {
    const { repo, b } = short();
    writeFileSync(path.join(repo.outs, "out"), "");
    expect(attempt(repo, b, SHA).out).toEqual([reasonLine(REASONS.outExists)]);
  });

  it("answers an architecture file that is not JSON or not of its schema as the other commands do", () => {
    const outs = (repo: Repo): { out: string } => ({ out: path.join(repo.outs, "o") });
    for (const [text, expected] of [["{", /^gate: could not run \(architecture\.json is not JSON\)$/], ["{}", /^gate: could not run \(tree: .+\)$/]] as const) {
      const { repo, b, h } = short();
      const missing = attempt(repo, b, h, { noArchitecture: true, req: outs(repo) });
      expect(missing.out).toEqual(["gate: could not run (architecture.json is not there)"]);
      writeFileSync(path.join(repo.dir, "architecture.json"), text);
      const again = attempt(repo, b, h, { noArchitecture: true, req: outs(repo) });
      expect(again.code).toBe(2);
      expect(again.out).toHaveLength(1);
      expect(again.out[0]).toMatch(expected);
    }
  });

  it("changes nothing at an `out` that exists: a file, an empty directory, a directory with a file", () => {
    const { repo, b, h } = short();
    const out = path.join(repo.outs, "out");
    const refused = (): void => {
      const a = attempt(repo, b, h);
      expect(a.code).toBe(2);
      expect(a.out).toEqual([reasonLine(REASONS.outExists)]);
    };
    writeFileSync(out, "kept");
    refused();
    expect(readFileSync(out, "utf8")).toBe("kept");
    rmSync(out);
    mkdirSync(out);
    refused();
    expect(readdirSync(out)).toEqual([]);
    writeFileSync(path.join(out, "f"), "kept");
    refused();
    expect(listing(repo)).toEqual(["out"]);
    expect(readdirSync(out)).toEqual(["f"]);
  });

  it("leaves no `gate-collect-` entry and no `out` after a failed write or rename", () => {
    const { repo, b, h } = short();
    const failed = (a: Attempt): void => {
      expect(a.code).toBe(2);
      expect(a.out).toEqual([reasonLine(REASONS.outWrite)]);
    };
    failed(attempt(repo, b, h, { sys: (real) => ({ ...real, write: () => { throw new Error("full"); } }) }));
    expect(listing(repo)).toEqual([]);
    failed(attempt(repo, b, h, { sys: (real) => ({ ...real, rename: (from: string, to: string) => { mkdirSync(path.join(to, "x"), { recursive: true }); real.rename(from, to); } }) }));
    expect(listing(repo)).toEqual(["out"]);
    expect(readdirSync(path.join(repo.outs, "out"))).toEqual(["x"]);
  });

  it("does not ask for the list of commits when the count is above 500", () => {
    const { repo, b, h } = short();
    const asked: string[][] = [];
    const spy = viaGit((a) => {
      if (a.includes("--parents")) asked.push([...a]);
      return args("rev-list", "--count", "--first-parent")(a) ? done("501\n") : undefined;
    });
    expect(attempt(repo, b, h, { sys: spy }).out).toEqual([reasonLine(REASONS.tooManyCommits)]);
    expect(asked).toEqual([]);
  });

  it("asks for the full ids in every `--raw` call", () => {
    const { repo, b, h } = short();
    const raws: string[][] = [];
    const spy = viaGit((a) => {
      if (a.includes("--raw")) raws.push([...a]);
      return undefined;
    });
    expect(attempt(repo, b, h, { sys: spy }).code).toBe(0);
    expect(raws.length).toBeGreaterThan(0);
    expect(raws.every((a) => a.includes("--no-abbrev"))).toBe(true);
  });

  it("asks the size of every version before it reads the content of any (record and brief)", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const record = JSON.stringify({ record: 1, id: "ST-99", unit: "ST-99", kind: "stopper", rounds: [] });
    repo.commit({ [P]: record, "docs/handoffs/ST-99.md": briefText() });
    const head = repo.commit({ "more.txt": "m\n" });
    const calls: string[] = [];
    const spy = viaGit((a) => {
      if (a[0] === "cat-file" && (a[1] === "-s" || a[1] === "blob" || a[1] === "commit")) calls.push(a[1]);
      return undefined;
    });
    expect(attempt(repo, b0, head, { sys: spy }).code).toBe(0);
    // the record versions, then the brief, then for each of the two commits of the PR the size and the object (ST-33, 4.3)
    expect(calls).toEqual(["-s", "-s", "blob", "blob", "-s", "blob", "-s", "commit", "-s", "commit"]);
  });
});
