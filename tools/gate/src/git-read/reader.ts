import type { GitOutcome, Sys } from "../collect/sys.ts";
import type { Local } from "../local-pass/local.ts";
import * as parse from "./parse.ts";

export type Result<T> = { kind: "ok"; value: T } | { kind: "not-started" | "interrupted" | "unexpected" | "malformed" };
type Range = { base: string; head: string };
type Commit = { sha: string; parents: string[] };
type Layout = { top: string; gitDir: string; common: string; attributes: string };

// A caller checking paths in order can request the rows even on a metadata error.
// Framing errors never have rows. A row with invalid metadata has only its path.
type Invalid = { path: Buffer; status?: undefined };
export type DiffResult<T> = Result<T[]> | { kind: "malformed"; rows: (T | Invalid)[] };

export interface GitRead {
  repoLayout(): Result<Layout | null>;
  repoTop(): Result<string>;
  gitPath(name: string): Result<string>;
  repoShallow(): Result<boolean>;
  headCommit(): Result<string | null>;
  commitKind(sha: string): Result<boolean>;
  mergeBases(base: string, head: string): Result<string[]>;
  isAncestor(base: string, head: string): Result<boolean>;
  revCount(revisions: readonly string[] | Range): Result<number>;
  firstParentRange(base: string, head: string, total: number): Result<Commit[]>;
  commitParents(sha: string): Result<string[]>;
  commitObjectSize(sha: string): Result<number>;
  commitObjectBytes(sha: string): Result<Buffer>;
  blobSize(object: string): Result<number>;
  blobBytes(object: string): Result<Buffer>;
  diffNames(from: string, to: string): Result<Buffer[]>;
  diffRaw(from: string, to: string, detail?: "rows"): DiffResult<parse.Raw>;
  diffNameStatus(from: string, to: string, folder?: string, detail?: "rows"): DiffResult<parse.Change>;
  diffNumstat(from: string, to: string): Result<({ path: string } & (
    { added: number; deleted: number } | { added: null; deleted: null }
  ))[]>;
  treeEntry(sha: string, target: string): Result<parse.Entry | null>;
  treeListing(sha: string): Result<parse.TreeEntry[]>;
  worktreeStatus(): Result<boolean>;
  indexFlags(): Result<string[]>;
  ignoredFiles(): Result<Buffer[]>;
  ignoreSource(files: readonly Buffer[]): Result<{ source: string; hidden: Buffer }[]>;
  trackedCheck(path: string): Result<boolean>;
}

const malformed = { kind: "malformed" } as const;
const decode = <T>(out: GitOutcome, read: (bytes: Buffer, status: number) => T | undefined, accepted = [0]): Result<T> => {
  if (out.kind === "not-started" || (out.kind === "done" && out.status === 129)) return { kind: "not-started" };
  if (out.kind === "over-limit" || out.status === null) return { kind: "interrupted" };
  if (!accepted.includes(out.status)) return { kind: "unexpected" };
  const value = read(out.stdout, out.status);
  return value === undefined ? malformed : { kind: "ok", value };
};

const pairs = <T extends parse.Change>(out: GitOutcome, read: (text: string, path: Buffer) => T | undefined, detail?: "rows"): DiffResult<T> => {
  const result = decode(out, parse.fields);
  if (result.kind !== "ok") return result;
  const fields = result.value;
  if (fields.length % 2) return malformed;
  const rows = Array.from({ length: fields.length / 2 }, (_, i) => {
    const [name = Buffer.alloc(0), path = Buffer.alloc(0)] = fields.slice(2 * i, 2 * i + 2);
    return read(name.toString("latin1"), path) ?? { path };
  });
  if (rows.every((row): row is T => "status" in row)) return { kind: "ok", value: rows };
  return detail ? { kind: "malformed", rows } : malformed;
};

const FIXED_DIFF = [
  "diff", "--no-renames", "--no-ext-diff", "--no-textconv", "--no-color", "--no-relative", "--ignore-submodules=none", "-O/dev/null",
  "--diff-algorithm=myers", "-z",
];
const range = (base: string, head: string) => ["--end-of-options", head, `^${base}`, "--"];
const success = (_bytes: Buffer, status: number) => status === 0;

export const gitReader = (source: Pick<Sys, "git"> | Local): GitRead => {
  const sys = "sys" in source ? source.sys : source;
  const plain = (args: string[], input?: Buffer): GitOutcome =>
    "gitPlain" in source ? source.gitPlain(args, input) : { kind: "not-started" };
  const diff = (from: string, to: string, kinds: string[], paths: string[] = []) =>
    sys.git([...FIXED_DIFF, ...kinds, "--end-of-options", from, to, "--", ...paths]);
  const size = (id: string) => decode(sys.git(["cat-file", "-s", id]), parse.count);
  return {
    repoLayout: () => decode(sys.git(["rev-parse", "--show-toplevel", "--absolute-git-dir", "--git-common-dir", "--git-path", "info/attributes"]), parse.layout, [0, 128]),
    repoTop: () => decode(plain(["rev-parse", "--show-toplevel"]), b => b.toString().replace(/\n$/, "")),
    gitPath: name => decode(sys.git(["rev-parse", "--git-path", name]), parse.line),
    repoShallow: () => decode(sys.git(["rev-parse", "--is-shallow-repository"]), b => {
      const text = b.toString();
      return text === "false\n" ? false : text === "true\n" ? true : undefined;
    }),
    headCommit: () => decode(sys.git(["rev-parse", "--verify", "--end-of-options", "HEAD^{commit}"]), parse.head, [0, 128]),
    commitKind: sha => {
      const verify = decode(sys.git(["rev-parse", "--verify", "--end-of-options", `${sha}^{commit}`]), b => b.toString() === sha + "\n", [0, 128]);
      if (verify.kind !== "ok") return verify;
      return decode(sys.git(["cat-file", "-t", sha]), b => verify.value && b.toString() === "commit\n", [0, 128]);
    },
    mergeBases: (base, head) => decode(sys.git(["merge-base", "--all", base, head]), parse.bases, [0, 1]),
    isAncestor: (base, head) => decode(sys.git(["merge-base", "--is-ancestor", base, head]), success, [0, 1]),
    revCount: revisions => decode(sys.git("base" in revisions
      ? ["rev-list", "--first-parent", "--count", ...range(revisions.base, revisions.head)]
      : ["rev-list", "--count", "--end-of-options", ...revisions, "--"]), parse.count),
    firstParentRange: (base, head, total) =>
      decode(sys.git(["rev-list", "--first-parent", "--parents", "--reverse", ...range(base, head)]), b => parse.commits(b, total)),
    commitParents: sha => decode(sys.git(["rev-list", "--parents", "--max-count=1", sha]), b => {
      const row = parse.commits(b, 1)?.[0];
      return row?.sha === sha ? row.parents : undefined;
    }),
    commitObjectSize: size,
    commitObjectBytes: sha => decode(sys.git(["cat-file", "commit", sha]), b => b.length ? b : undefined),
    blobSize: size,
    blobBytes: object => decode(sys.git(["cat-file", "blob", object]), b => b),
    diffNames: (from, to) => decode(diff(from, to, ["--name-only"]), parse.fields),
    diffRaw: (from, to, detail) => pairs(diff(from, to, ["--raw", "--no-abbrev"]), parse.raw, detail),
    diffNameStatus: (from, to, folder, detail) =>
      pairs(diff(from, to, ["--name-status"], folder === undefined ? [] : [folder]), parse.change, detail),
    diffNumstat: (from, to) => decode(diff(from, to, ["--numstat"]), parse.numstat),
    treeEntry: (sha, target) => decode(sys.git(["ls-tree", "--full-tree", "-z", sha, "--", target]), b => parse.entry(b, target)),
    treeListing: sha => decode(sys.git(["ls-tree", "-r", "-z", "--full-tree", sha]), b => parse.tree(b)),
    worktreeStatus: () => decode(plain(["status", "--porcelain", "-z", "--untracked-files=all"]), b => b.length > 0),
    indexFlags: () => decode(sys.git(["ls-files", "-v", "-z"]), parse.flags),
    ignoredFiles: () => decode(plain(["ls-files", "-o", "-i", "-z", "--exclude-standard"]), parse.fields),
    ignoreSource: files => {
      const input = Buffer.concat(files.flatMap(file => [file, Buffer.from([0])]));
      return decode(plain(["check-ignore", "-v", "-z", "--stdin"], input), b => parse.sources(b, files.length));
    },
    trackedCheck: path => decode(sys.git(["ls-files", "-z", "--error-unmatch", "--", `:(literal)${path}`]), success, [0, 1]),
  };
};
