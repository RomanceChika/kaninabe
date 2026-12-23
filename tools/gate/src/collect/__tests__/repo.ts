import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import type { Io } from "../../main.ts";
import { main } from "../../main.ts";
import { nodeIo } from "../../node-io.ts";
import { GIT_OUTPUT_LIMIT, realSys } from "../sys.ts";
import type { GitOutcome, Sys } from "../sys.ts";

/** A text that a PR could choose and that no output line may ever show. */
export const MARKER = "ZZMARKERZZ";
export const REPOSITORY = "owner/name";
export const LINE_NO_RECORD = "gate collect: wrote facts.json (no scope: the head has no well-formed record)";
export const LINE_BOTH = "gate collect: wrote facts.json and scope.json";
export const reasonLine = (reason: string): string => `gate: could not run (${reason})`;

export type Files = Readonly<Record<string, string | Buffer | null>>;

/** A repository in a temporary directory: the work tree, a directory beside it for outputs, and what is needed to build history. */
export interface Repo {
  readonly root: string;
  readonly dir: string;
  readonly outs: string;
  readonly gitDir: string;
  git(...args: string[]): string;
  /** Writes the files (`null` deletes), commits everything, returns the sha. */
  commit(files?: Files, message?: string, who?: Who): string;
}

/** The identity that the environment of git below sets for every commit (author and committer alike). */
export const IDENTITY = { name: "t", email: "t@example.com" } as const;
/** A pair of identities for one commit; the environment variables of git set them, and a `-c user.*` option does not win over them. */
export interface Who {
  readonly author?: { readonly name: string; readonly email: string };
  readonly committer?: { readonly name: string; readonly email: string };
}

const ENV = {
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_GLOBAL: "/dev/null",
  HOME: "/nonexistent",
  XDG_CONFIG_HOME: "/nonexistent",
  GIT_AUTHOR_NAME: IDENTITY.name,
  GIT_AUTHOR_EMAIL: IDENTITY.email,
  GIT_COMMITTER_NAME: IDENTITY.name,
  GIT_COMMITTER_EMAIL: IDENTITY.email,
  GIT_AUTHOR_DATE: "2020-01-01T00:00:00Z",
  GIT_COMMITTER_DATE: "2020-01-01T00:00:00Z",
};

const environmentOf = (who: Who): Record<string, string> => ({
  ...(who.author === undefined ? {} : { GIT_AUTHOR_NAME: who.author.name, GIT_AUTHOR_EMAIL: who.author.email }),
  ...(who.committer === undefined ? {} : { GIT_COMMITTER_NAME: who.committer.name, GIT_COMMITTER_EMAIL: who.committer.email }),
});

/** Runs git with an explicit environment made here (never the process environment, never the neutral one of the tool). */
export const gitIn = (cwd: string, args: readonly string[], who: Who = {}): string =>
  execFileSync("git", [...args], { cwd, env: { ...ENV, ...environmentOf(who), PATH: process.env.PATH ?? "" }, encoding: "utf8", maxBuffer: 1 << 28 }).trimEnd();

/** Call at the top of a `describe`: the returned function makes repositories that are removed after each test. */
export const repos = (): ((options?: { separate?: boolean }) => Repo) => {
  const made: string[] = [];
  afterEach(() => {
    for (const root of made.splice(0)) rmSync(root, { recursive: true, force: true });
  });
  return (options = {}) => {
    const root = realpathSync(mkdtempSync(path.join(tmpdir(), "gct-")));
    made.push(root);
    const dir = path.join(root, "work");
    const outs = path.join(root, "outs");
    const gitDir = options.separate === true ? path.join(root, "gitdir") : path.join(dir, ".git");
    mkdirSync(dir);
    mkdirSync(outs);
    const git = (...args: string[]): string => gitIn(dir, args);
    const gitAs = (who: Who, ...args: string[]): string => gitIn(dir, args, who);
    git("init", "-q", "-b", "main", ...(options.separate === true ? [`--separate-git-dir=${gitDir}`] : []));
    writeFileSync(path.join(gitDir, "info", "exclude"), "request.json\narchitecture.json\n");
    const commit = (files: Files = {}, message = `commit ${MARKER}`, who: Who = {}): string => {
      for (const [name, content] of Object.entries(files)) {
        const target = path.join(dir, name);
        if (content === null) rmSync(target, { recursive: true, force: true });
        else {
          rmSync(target, { recursive: true, force: true });
          mkdirSync(path.dirname(target), { recursive: true });
          writeFileSync(target, content);
        }
      }
      git("add", "-A");
      gitAs(who, "commit", "-q", "--allow-empty", "-m", message);
      return git("rev-parse", "HEAD");
    };
    return { root, dir, outs, gitDir, git, commit };
  };
};

/** A history for most cases: the base commit, then `n` commits of a PR, each changing `src/f<i>.ts`. Returns the shas, base first. */
export const line = (repo: Repo, n: number): string[] => [
  repo.commit({ "base.txt": "base\n" }, "base"),
  ...Array.from({ length: n }, (_, i) => repo.commit({ [`src/f${i + 1}.ts`]: `export const f${i + 1} = ${i};\n`, [`${MARKER}.md`]: `${i}\n` })),
];

/** The value itself, where it is there (a fixture read that must not come back empty). */
export const need = <T>(found: T | undefined): T => {
  if (found === undefined) throw new Error("expected a value in the fixture");
  return found;
};

/** A line of one commit after the base: the base and the commit. */
export const line1 = (repo: Repo): [string, string] => {
  const [b0, c1] = line(repo, 1);
  return [need(b0), need(c1)];
};

/** A line of two commits after the base. */
export const line2 = (repo: Repo): [string, string, string] => {
  const [b0, c1, c2] = line(repo, 2);
  return [need(b0), need(c1), need(c2)];
};

/** A line of three commits after the base. */
export const line3 = (repo: Repo): [string, string, string, string] => {
  const [b0, c1, c2, c3] = line(repo, 3);
  return [need(b0), need(c1), need(c2), need(c3)];
};

/** The value as an object, checked. */
export const recordOf = (parsed: unknown): Record<string, unknown> => {
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("expected an object");
  return Object.fromEntries(Object.entries(parsed));
};

/** The commits of a written object, each checked as an object. */
export const commitsOf = (object: Record<string, unknown>): Record<string, unknown>[] => {
  const commits = object.commits;
  if (!Array.isArray(commits)) throw new Error("expected the commits");
  return commits.map(recordOf);
};

/** A link entry (mode 120000) at `name` in a new commit, made without `git add` (no such file is on disk). */
export const commitLink = (repo: Repo, name: string, target: string): string => {
  const blob = execFileSync("git", ["hash-object", "-w", "--stdin"], { cwd: repo.dir, env: { ...ENV, PATH: process.env.PATH ?? "" }, input: target, encoding: "utf8" }).trim();
  repo.git("update-index", "--add", "--cacheinfo", `120000,${blob},${name}`);
  repo.git("commit", "-q", "-m", `link ${MARKER}`);
  return repo.git("rev-parse", "HEAD");
};

export interface Options {
  /** The root of the run (default: the work tree). */
  root?: string;
  /** The `out` of the request (default: `out` in the outputs directory). */
  out?: string;
  /** Replaces keys of the request. */
  req?: Record<string, unknown>;
  /** The whole text of the request file. */
  raw?: string;
  /** The name of the request file (default `request.json`). */
  file?: string;
  /** Builds the interface from the real one (a fake around it). */
  sys?: (real: Sys) => Sys;
  /** The `PATH` that the real interface starts git with. */
  path?: string;
  /** Do not put `architecture.json` in the root. */
  noArchitecture?: boolean;
  /** Standard output is closed: writing a line throws. */
  closedOut?: boolean;
}

export interface Attempt {
  readonly code: number;
  readonly out: string[];
  /** Where the request asked for the output. */
  readonly dest: string;
}

/** `main` as the command line calls it for `collect`: with the interface of git as its third argument. */
export const run: (args: readonly string[], io: Io, sys: Sys) => number = main;

/** Runs `gate collect` through `main` on a repository, as the command line would, with the real interface unless `sys` wraps it. */
export const attempt = (repo: Repo, base: string, head: string, options: Options = {}): Attempt => {
  const root = options.root ?? repo.dir;
  const dest = options.out ?? path.join(repo.outs, "out");
  const file = options.file ?? "request.json";
  const text = options.raw ?? JSON.stringify({ base, head, repository: REPOSITORY, pr: 7, out: dest, ...options.req });
  if (options.file === undefined) writeFileSync(path.join(root, file), text);
  if (options.noArchitecture !== true) writeFileSync(path.join(root, "architecture.json"), readRoot("architecture.json"));
  // the list of carry moves of the base, which only a carry PR reads
  mkdirSync(path.join(root, "tools/gate/fixtures"), { recursive: true });
  writeFileSync(path.join(root, "tools/gate/fixtures/carry-moves.json"), readRoot("tools/gate/fixtures/carry-moves.json"));
  const lines: string[] = [];
  const io: Io = { ...nodeIo(root), out: (l) => { if (options.closedOut === true) throw new Error("closed"); lines.push(l); } };
  const code = run(["collect", file], io, systemOf(root, options));
  return { code, out: lines, dest };
};

/** The interface of git of a run: the real one over `root`, wrapped by `options.sys` when it has one. */
const systemOf = (root: string, options: Options): Sys => {
  const real = realSys(root, GIT_OUTPUT_LIMIT, options.path ?? process.env.PATH ?? "");
  return options.sys === undefined ? real : options.sys(real);
};

/** The facts that a successful run wrote. */
export const written = (a: Attempt): unknown => JSON.parse(readFileSync(path.join(a.dest, "facts.json"), "utf8"));

/** A git call that ended with `status` and printed `stdout`. */
export const done = (stdout: string | Buffer, status = 0): GitOutcome => ({ kind: "done", status, stdout: Buffer.from(stdout) });

/** An interface that answers the git calls whose arguments `answer` knows, and passes through every other call to the real one. */
export const viaGit =
  (answer: (args: readonly string[], real: Sys) => GitOutcome | undefined) =>
  (real: Sys): Sys => ({ ...real, git: (args: readonly string[]) => answer(args, real) ?? real.git(args) });

/** A test of the arguments of a git call: it holds when the call has every one of `wanted`. */
export const args = (...wanted: string[]) => (given: readonly string[]): boolean => wanted.every((w) => given.includes(w));

/** The output of a real call, changed by `change`. */
export const edited = (match: (given: readonly string[]) => boolean, change: (out: Buffer) => Buffer | string) =>
  viaGit((given, real) => {
    if (!match(given)) return undefined;
    const out = real.git(given);
    return out.kind === "done" ? done(change(out.stdout), out.status ?? 0) : out;
  });

/** Every git call of a run, in order, made through `inner` (or the real interface). */
export const recording = (calls: string[][], inner?: (real: Sys) => Sys) => (real: Sys): Sys => {
  const used = inner === undefined ? real : inner(real);
  return { ...real, git: (given: readonly string[]) => (calls.push([...given]), used.git(given)) };
};

export const RECORD = "records/ST-99.json";
/** The text of a well-formed record file of kind `stopper`; `over` replaces keys (`undefined` drops one). */
export const recordFile = (over: Record<string, unknown> = {}): string => JSON.stringify({ record: 1, id: "ST-99", kind: "stopper", rounds: [], ...over });

/** A PR of one commit with a well-formed record: the base commit holds `before`, the PR's commit the record and `files`. Returns the base and the head. */
export const recordPr = (repo: Repo, files: Files = {}, before: Files = {}, over: Record<string, unknown> = {}): [string, string] => {
  const base = repo.commit({ "base.txt": "b\n", ...before });
  return [base, repo.commit({ [RECORD]: recordFile(over), ...files })];
};

/** The `scope.json` that a successful run wrote. */
export const scopeOf = (a: Attempt): Record<string, unknown> => recordOf(JSON.parse(readFileSync(path.join(a.dest, "scope.json"), "utf8")));

/** A real interface whose write of `scope.json` fails (the write of `facts.json` goes through). */
export const failingScopeWrite = (real: Sys): Sys => ({
  ...real,
  write: (target, text) => {
    if (target.endsWith("scope.json")) throw new Error("disk full");
    real.write(target, text);
  },
});
