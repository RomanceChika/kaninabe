import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { unitBrief } from "../../__tests__/judge-repo.ts";
import { outputText, scopeText } from "../collect.ts";
import { REASONS } from "../reasons.ts";
import type { Sys } from "../sys.ts";
import { MARKER, RECORD, attempt as collectIn, failingScopeWrite, line, line1, need, reasonLine, recordFile, recordPr } from "./repo.ts";
import type { Attempt, Options } from "./repo.ts";
import { make, ok, plan, type Repo } from "../../__tests__/st98-fixture.ts";
import { gitReader, type GitRead } from "../../git-read/reader.ts";
import * as parse from "../../git-read/parse.ts";

vi.mock("../../git-read/reader.ts", () => ({ gitReader: vi.fn() }));

type Scenario = Options & { reads?: (reader: GitRead) => Partial<GitRead> };
const attempt = (repo: Repo, b: string, h: string, options: Scenario = {}): Attempt => {
  const { reader } = plan(repo, b, h);
  vi.mocked(gitReader).mockReturnValueOnce({ ...reader, ...options.reads?.(reader) });
  return collectIn(repo, b, h, options);
};
type Key = keyof typeof REASONS;
const isKey = (name: string): name is Key => Object.hasOwn(REASONS, name);
const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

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

const short = (): { repo: Repo; b: string; h: string } => {
  const repo = make();
  const [b, h] = line1(repo);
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
  return [need(shas[0]), need(shas.at(-1))];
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
const unexpected = { kind: "unexpected" } as const;
const interrupted = { kind: "interrupted" } as const;
const malformed = { kind: "malformed" } as const;
const invalid = (decoded: unknown) => {
  expect(decoded).toBeUndefined();
  return malformed;
};
const value = <T>(result: { kind: "ok"; value: T } | { kind: string }): T => {
  if (!("value" in result)) throw new Error("expected a successful fixture read");
  return result.value;
};
const layoutOf = (r: GitRead) => {
  const layout = value(r.repoLayout());
  if (layout === null) throw new Error("expected a layout in the fixture");
  return layout;
};
const count = (n: number) => (r: GitRead): Partial<GitRead> => ({
  revCount: range => "base" in range ? ok(n) : r.revCount(range),
});
const pathBytes = (path: Buffer): Scenario => ({
  reads: () => ({
    diffNames: () => ok([path]),
    diffRaw: () => ok([{ path, oldMode: "100644", mode: "100644", oldObject: SHA, object: SHA, status: "M" as const }]),
  }),
});
const badBytes = Buffer.from([0xff, 0xfe]);
const second = <A extends unknown[], T>(read: (...args: A) => T, change: (original: T) => T) => {
  let n = 0;
  return (...args: A) => ++n === 2 ? change(read(...args)) : read(...args);
};
const badRaw = (before: string, after: string, letter: string, modes = "100644 100644") => (rows: parse.Raw[]) => {
  const metadata = `:${modes} ${before} ${after} ${letter}`;
  for (const row of rows) expect(parse.raw(metadata, row.path)).toBeUndefined();
  return { ...malformed, rows: rows.map(({ path }) => ({ path })) };
};
const rawFailure = (before: string, after: string, letter: string, modes?: string) => () =>
  history(linear(1), { reads: r => ({ diffRaw: (...a) => badRaw(before, after, letter, modes)(value(r.diffRaw(...a))) }) });
const stats = (change: (rows: NonNullable<ReturnType<typeof parse.numstat>>) => ReturnType<GitRead["diffNumstat"]>) => () =>
  history(twoFiles, { reads: r => ({ diffNumstat: (...a) => change(value(r.diffNumstat(...a))) }) });
const badBook = (answer: typeof unexpected | typeof malformed) => () =>
  history(bookChange("book\n"), { reads: r => ({ treeEntry: (sha, name) => name === BOOK ? answer : r.treeEntry(sha, name) }) });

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
      return attempt(repo, b, h, { root: repo.outs, reads: () => ({ repoLayout: () => ok(null) }) });
    },
    () => {
      const { repo, b, h } = short();
      const bare = path.join(repo.root, "bare");
      mkdirSync(bare);
      return attempt(repo, b, h, { root: bare, reads: () => ({ repoLayout: () => ok(null) }) });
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
      const [b, h] = line1(repo);
      return attempt(repo, b, h, { out: path.join(repo.gitDir, "out") });
    },
    () => {
      const repo = make();
      const [b, h] = line1(repo);
      const layout = repo.linked();
      return attempt(repo, b, h, { root: layout.top, out: path.join(repo.gitDir, "out"), reads: () => ({ repoLayout: () => ok(layout) }) });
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
      mkdirSync(path.join(clone, ".git"), { recursive: true });
      const dir = path.join(clone, ".git");
      return attempt(repo, b, h, { root: clone, reads: () => ({
        repoLayout: () => ok({ top: clone, gitDir: dir, common: ".git", attributes: ".git/info/attributes" }),
        repoShallow: () => ok(true),
        commitKind: sha => ok(sha === h),
      }) });
    },
  ],
  notCommit: [() => go({ req: { base: SHA } }), () => go({ reads: () => ({ commitKind: () => ok(false) }) })],
  noSharedHistory: [
    () =>
      history((repo) => {
        const a = repo.commit({ "a.txt": "a\n" });
        return [a, repo.commit({ "o.txt": "o\n" }, "other", {}, {}, [])];
      }),
  ],
  severalMergeBases: [
    () =>
      history((repo) => {
        const b0 = repo.commit({ "base.txt": "b\n" });
        const x = repo.commit({ "x.txt": "x\n" });
        const y = repo.commit({ "y.txt": "y\n" }, "y", {}, {}, [b0]);
        return [repo.commit({}, "m1", {}, {}, [x, y]), repo.commit({}, "m2", {}, {}, [y, x])];
      }),
  ],
  mergeBaseNotProved: [
    () => history(linear(2), { reads: () => ({ isAncestor: () => ok(false) }) }),
    () => history(linear(2), { reads: r => ({ revCount: a => !("base" in a) && a.length === 2 ? ok(999) : r.revCount(a) }) }),
  ],
  noCommit: [() => history((repo) => { const [b, h] = linear(1)(repo); return [h, b]; })],
  chain: [
    () =>
      history((repo) => {
        const b0 = repo.commit({ "base.txt": "b\n" });
        const c = repo.commit({ "c.txt": "c\n" });
        const d = repo.commit({ "d.txt": "d\n" }, "dev", {}, {}, [b0]);
        return [d, repo.commit({}, "merge the base", {}, {}, [c, d])];
      }),
  ],
  tooManyCommits: [() => history(linear(1), { reads: count(501) })],
  recordsTooBig: [() => {
    const body = vi.fn<GitRead["blobBytes"]>();
    const result = history(many(65), { reads: () => ({ blobBytes: body }) });
    expect(body).not.toHaveBeenCalled();
    return result;
  }],
  pathsTooBig: [() => history(linear(4), pathBytes(Buffer.alloc(17 << 20, "x")))],
  badPath: [
    () => go(pathBytes(Buffer.concat([Buffer.from(`${MARKER}-`), badBytes]))),
    () => history((repo) => { const b = repo.commit({ "base.txt": "b\n" }); return [b, repo.commit({ [`a\u0001${MARKER}.txt`]: "x\n" })]; }),
    () => go(pathBytes(badBytes)),
    () => history(twoFiles, { reads: r => ({ diffNames: second(r.diffNames, a => ok([badBytes, ...value(a).slice(1)])) }) }),
  ],
  // Both startup failures map to not-started (the contract checks status 129 separately).
  gitStart: [true, false].map(emptyPath => () => go({
    ...(emptyPath ? { path: "" } : {}),
    reads: () => ({ repoLayout: () => ({ kind: "not-started" }) }),
  })),
  gitRead: [
    () => go({ reads: () => ({ diffRaw: () => interrupted }) }),
    () => go({ reads: () => ({ diffNames: () => invalid(parse.fields(Buffer.from("a\0b"))) }) }),
    () => go({ reads: r => ({ diffNames: (...a) => ok([...value(r.diffNames(...a)), Buffer.from("extra.txt")]) }) }),
    ...[9, 500].map(total => () => history(linear(2), { reads: r => ({
      ...count(total)(r),
      firstParentRange: (_b, _h, n) => {
        expect(n).toBe(total);
        return invalid(parse.commits(Buffer.from(`${SHA} ${SHA}\n`.repeat(total === 500 ? 499 : 2)), n));
      },
    }) })),
    () => go({ reads: () => ({ mergeBases: () => invalid(parse.bases(Buffer.from("not-a-sha\n"), 0)) }) }),
    () => history(oneRecord, { reads: () => ({ blobSize: () => unexpected }) }),
    () => history(oneRecord, { reads: () => ({ treeEntry: () => invalid(parse.entry(Buffer.from("garbage\0"), P)) }) }),
    () => go({ reads: () => ({ diffNameStatus: () => ok([{ status: "A" as const, path: Buffer.from("other/x") }]) }) }),
    () => go({ reads: () => ({ diffNameStatus: () => malformed }) }), // odd field count in diff-name-status contract
    () => history(oneRecord, { reads: () => ({ blobSize: () => invalid(parse.count(Buffer.from("many\n"))) }) }),
    () => go({ reads: () => ({ mergeBases: () => invalid(parse.bases(Buffer.alloc(0), 0)) }) }),
    () => go({ reads: () => ({ commitObjectSize: () => unexpected }) }),
    () => go({ reads: () => ({ commitObjectSize: () => invalid(parse.count(Buffer.from("many\n"))) }) }),
    () => go({ reads: () => ({ commitObjectBytes: () => unexpected }) }),
    () => go({ reads: () => ({ commitObjectBytes: () => malformed }) }), // empty object in contract
    () => go({ reads: () => ({ mergeBases: () => invalid(parse.bases(Buffer.from(`${SHA}\n${SHA}`), 0)) }) }),
    () => go({ reads: r => ({ diffNames: (...a) => ok(value(r.diffNames(...a)).map(() => Buffer.alloc(0))) }) }),
    () => go({ reads: r => ({ diffRaw: (...a) => ok(value(r.diffRaw(...a)).map(row => ({ ...row, path: Buffer.alloc(0) }))) }) }),
    () => go({ reads: () => ({ diffNameStatus: () => ok([{ status: "A" as const, path: Buffer.alloc(0) }]) }) }),
    rawFailure(SHA, SHA, "M", "xxxxxx yyyyyy"),
    ...[SHA.slice(0, 39), SHA + "1", "A".repeat(40), SHA.slice(0, 7)].flatMap(id => [
      rawFailure(id, SHA, "M"), rawFailure(SHA, id, "M"),
    ]),
    ...["R", "C", "U", "X", "m"].map(letter => rawFailure(SHA, SHA, letter)),
    ...["R", "C", "U", "X", "m", "constructor", "toString", "__proto__"].map(letter => () =>
      go({ reads: () => ({ diffNameStatus: () => {
        const path = Buffer.from("records/x");
        return { ...invalid(parse.change(letter, path)), rows: [{ path }] };
      } }) })),
    () => history(oneRecord, { reads: () => ({ treeEntry: () => invalid(parse.entry(Buffer.from(`100644 blob ${SHA}\t\0`), P)) }) }),
    () => go({ reads: r => ({ repoLayout: () => ok({ ...layoutOf(r), gitDir: "/nonexistent-git-dir" }) }) }),
    // Only the net diff is broken.
    () => history(twoFiles, { reads: r => ({ diffNames: second(r.diffNames, () => ok([Buffer.from("extra.txt")])) }) }),
    () => history(twoFiles, { reads: r => ({ diffRaw: second(r.diffRaw, () => invalid(parse.fields(Buffer.from("meta\0path")))) }) }),
    ...[badRaw(SHA, SHA, "R"), badRaw(SHA.slice(1), SHA, "A")].map(change => () =>
      history(twoFiles, { reads: r => ({ diffRaw: second(r.diffRaw, a => change(value(a))) }) })),
    () => history(twoFiles, { reads: () => ({ diffNumstat: () => unexpected }) }),
    () => history(twoFiles, { reads: () => ({ diffNumstat: () => interrupted }) }),
    stats(rows => ok(rows.slice(0, -1))),
    stats(rows => ok([...rows, { added: 1, deleted: 1, path: "extra.txt" }])),
    stats(rows => ok([...rows, need(rows[0])])),
    ...["-\t1\ta\0", "x\t1\ta\0", "1\t1\ta", "1\t1\t\0"].map(text => stats(() => invalid(parse.numstat(Buffer.from(text))))),
    badBook(unexpected),
    badBook(malformed),
    ...(["blobBytes", "blobSize"] as const).flatMap(key => ["base", "head"].map(side => () => {
      const repo = make();
      const [b, h] = bookChange("book\n")(repo);
      const oid = repo.entry(side === "base" ? b : h, BOOK).object;
      return attempt(repo, b, h, { reads: r => key === "blobBytes"
        ? { blobBytes: object => object === oid ? unexpected : r.blobBytes(object) }
        : { blobSize: object => object === oid ? invalid(parse.count(Buffer.from("many\n"))) : r.blobSize(object) } });
    })),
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
    () => {
      const numbers = vi.fn<GitRead["diffNumstat"]>(() => malformed);
      const result = history(bookChange("```\nnever closed\n"), { reads: () => ({ diffNumstat: numbers }) });
      expect(numbers).not.toHaveBeenCalled();
      return result;
    },
    () => history((repo) => {
      const b = repo.commit({}, "link", {}, { [BOOK]: repo.file("elsewhere.md", "120000") });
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
        return { code: 2, out: [reasonLine(messageOf(error))], dest: "" };
      }
      return { code: 0, out: [], dest: "" };
    },
    // the same for the scope
    () => {
      try {
        scopeText({});
      } catch (error) {
        return { code: 2, out: [reasonLine(messageOf(error))], dest: "" };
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
    for (const key of Object.keys(EXACT).filter(isKey)) expect(REASONS[key]).toBe(EXACT[key]);
  });

  it.each(Object.keys(CASES).filter(isKey).flatMap((key) => CASES[key].map((run, i) => [`${key} ${i + 1}`, key, run] as const)))(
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
    const { repo, b, h } = short();
    writeFileSync(path.join(repo.outs, "out"), "");
    expect(attempt(repo, b, h, { req: { head: SHA } }).out).toEqual([reasonLine(REASONS.outExists)]);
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
    const asked = vi.fn<GitRead["firstParentRange"]>();
    const reads = (r: GitRead) => ({ ...count(501)(r), firstParentRange: asked });
    expect(attempt(repo, b, h, { reads }).out).toEqual([reasonLine(REASONS.tooManyCommits)]);
    expect(asked).not.toHaveBeenCalled();
  });

  it("asks for the full ids in every `--raw` call", () => {
    const { repo, b, h } = short();
    const raws: parse.Raw[][] = [];
    const reads = (r: GitRead): Partial<GitRead> => ({
      diffRaw: (...a) => {
        const result = r.diffRaw(...a);
        raws.push(value(result));
        return result;
      },
    });
    expect(attempt(repo, b, h, { reads }).code).toBe(0);
    expect(raws).toHaveLength(2);
    for (const rows of raws) {
      expect(rows).toHaveLength(2);
      for (const row of rows) {
        expect(row.oldObject).toMatch(/^[0-9a-f]{40}$/);
        expect(row.object).toMatch(/^[0-9a-f]{40}$/);
      }
    }
  });

  it("asks the size of every version before it reads the content of any (record and brief)", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const record = JSON.stringify({ record: 1, id: "ST-99", unit: "ST-99", kind: "stopper", rounds: [] });
    repo.commit({ [P]: record, "plan/briefs/ST-99.yaml": unitBrief() });
    const head = repo.commit({ "more.txt": "m\n" });
    const calls: string[] = [];
    const reads = (r: GitRead): Partial<GitRead> => ({
      blobSize: id => (calls.push("size " + id), r.blobSize(id)),
      blobBytes: id => (calls.push("blob " + id), r.blobBytes(id)),
      commitObjectSize: id => (calls.push("size " + id), r.commitObjectSize(id)),
      commitObjectBytes: id => (calls.push("commit " + id), r.commitObjectBytes(id)),
    });
    expect(attempt(repo, b0, head, { reads }).code).toBe(0);
    const rec = repo.entry(head, P).object;
    const brief = repo.entry(head, "plan/briefs/ST-99.yaml").object;
    const first = need(repo.chain[1]).sha;
    expect(calls).toEqual([
      "size " + rec, "size " + rec, "blob " + rec, "blob " + rec, "size " + brief, "blob " + brief,
      "size " + first, "commit " + first, "size " + head, "commit " + head, "size " + brief, "blob " + brief,
    ]);
  });
});
