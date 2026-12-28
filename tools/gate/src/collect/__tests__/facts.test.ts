import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { unitBrief } from "../../__tests__/judge-repo.ts";
import { factsSchema } from "../../facts.ts";
import { main } from "../../main.ts";
import { STANDARD_BINDINGS, baseFiles, fake } from "../../__tests__/support.ts";
import { IDENTITY, LINE_BOTH, LINE_NO_RECORD, MARKER, REPOSITORY, attempt, commitLink, commitsOf, line1, line2, line3, recordOf, repos, viaGit, written } from "./repo.ts";
import type { Attempt } from "./repo.ts";

const make = repos();
const P = "records/ST-99.json";
const BRIEF_PATH = "plan/briefs/ST-99.yaml";
const recordText = (place: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({ record: 1, id: "ST-99", unit: "ST-99", kind: "module", place, rounds: [], ...extra });
const textOrNull = (v: unknown): string | null => (typeof v === "string" ? v : null);
const NO_KEYS: string[] = [];
/** What the facts hold of the form and the identity of an ordinary commit of the test repositories (ST-33). */
const PLAIN = { form: "plain", author: { ...IDENTITY }, committer: { ...IDENTITY }, keys: NO_KEYS };
const step = (sha: string, parent: string, paths: string[], record: string | null = null) => ({ sha, parents: [parent], paths, record, ...PLAIN });
const regular = (path: string) => ({ path, mode: "100644" });
const facts = (base: string, head: string, mergeBase: string, commits: unknown[], netDiff: { path: string; mode: string }[], more: Record<string, unknown> = {}) => ({
  base, head, mergeBase, repository: REPOSITORY, pr: 7, records: [], commits, netDiff, brief: null, plan: null, pointed: [], ...more,
});
const ok = (a: Attempt, last = LINE_NO_RECORD): void => {
  expect(a.out).toEqual([last]);
  expect(a.code).toBe(0);
};

describe("the history and the commits (brief S0-2b3a, 4.3)", () => {
  it("writes the facts of a linear PR whose base is ahead of the merge base, and prints nothing of the PR", () => {
    const repo = make();
    const [b0, c1, c2, c3] = line3(repo);
    repo.git("checkout", "-q", "-b", "dev", b0);
    const d1 = repo.commit({ "dev.txt": "d\n" }, "dev");
    const a = attempt(repo, d1, c3);
    ok(a);
    expect(a.out.join("\n")).not.toContain(MARKER);
    const paths = (n: number): string[] => [`${MARKER}.md`, `src/f${n}.ts`];
    expect(written(a)).toEqual(facts(d1, c3, b0, [step(c1, b0, paths(1)), step(c2, c1, paths(2)), step(c3, c2, paths(3))], [`${MARKER}.md`, "src/f1.ts", "src/f2.ts", "src/f3.ts"].map(regular)));
  });

  it("keeps a byte order mark at the start of a path", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const c1 = repo.commit({ "\uFEFFscripts/x.sh": "x\n" });
    expect(written(attempt(repo, b0, c1))).toMatchObject({ commits: [{ paths: ["\uFEFFscripts/x.sh"] }] });
  });

  it("gives both paths of a rename", () => {
    const repo = make();
    const content = "a line long enough that git sees one file moved\n".repeat(20);
    const b0 = repo.commit({ "a.txt": content });
    const c1 = repo.commit({ "a.txt": null, "b.txt": content });
    ok(attempt(repo, b0, c1));
    expect(written(attempt(repo, b0, c1, { out: path.join(repo.outs, "again") }))).toEqual(facts(b0, c1, b0, [step(c1, b0, ["a.txt", "b.txt"])], [{ path: "a.txt", mode: "000000" }, regular("b.txt")]));
  });

  it("keeps a merge commit whose first parent is the commit before it, with both parents", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const c1 = repo.commit({ "x.txt": "1\n" });
    repo.git("checkout", "-q", "-b", "side");
    const s1 = repo.commit({ "side.txt": "s\n" });
    repo.git("checkout", "-q", "main");
    repo.git("merge", "--no-ff", "-q", "side", "-m", "merge");
    const m = repo.git("rev-parse", "HEAD");
    const a = attempt(repo, b0, m);
    ok(a);
    expect(written(a)).toEqual(facts(b0, m, b0, [step(c1, b0, ["x.txt"]), { sha: m, parents: [c1, s1], paths: ["side.txt"], record: null, ...PLAIN }], ["side.txt", "x.txt"].map(regular)));
  });

  it("accepts a root that is reached through a link to the top level", () => {
    const repo = make();
    const [b0, c1] = line1(repo);
    const link = path.join(repo.root, "rootlink");
    symlinkSync(repo.dir, link);
    ok(attempt(repo, b0, c1, { root: link }));
  });

  it("accepts a repository whose git directory is outside its work tree", () => {
    const repo = make({ separate: true });
    const [b0, c1] = line1(repo);
    ok(attempt(repo, b0, c1));
  });
});

describe("the environment of git (brief S0-2b3a, 4.2)", () => {
  const history = (repo: ReturnType<typeof make>) => {
    const content = "a line long enough that git sees one file moved\n".repeat(20);
    const b0 = repo.commit({ "a.txt": content, "z.txt": "z\n" });
    const c1 = repo.commit({ "a.txt": null, "b.txt": content, "m.txt": "m\n" });
    const c2 = repo.commit({ "z.txt": "zz\n", "y.txt": "y\n", [`${MARKER}.bin`]: Buffer.from([0, 1, 2]) });
    return [b0, c1, c2] as const;
  };

  it("gives the same facts whatever the configuration of the repository, its attributes, its replace refs and a file named as the head say", () => {
    const repo = make();
    const [b0, c1, c2] = history(repo);
    const plain = written(attempt(repo, b0, c2, { out: path.join(repo.outs, "plain") }));
    expect(plain).toMatchObject({ commits: [{ paths: ["a.txt", "b.txt", "m.txt"] }, { paths: [`${MARKER}.bin`, "y.txt", "z.txt"] }] });
    writeFileSync(path.join(repo.outs, "order"), "z*\ny*\nm*\nb.txt\na.txt\n");
    writeFileSync(path.join(repo.outs, "attrs"), "* -diff\n");
    writeFileSync(path.join(repo.dir, ".gitattributes"), "* -diff\n");
    for (const [key, value] of [
      ["diff.renames", "true"], ["color.ui", "always"], ["diff.noprefix", "true"], ["diff.orderFile", path.join(repo.outs, "order")],
      ["diff.external", "/bin/false"], ["core.bigFileThreshold", "1"], ["core.attributesFile", path.join(repo.outs, "attrs")], ["diff.default.binary", "true"],
    ] as const) repo.git("config", key, value);
    repo.git("replace", "-f", c2, c1);
    writeFileSync(path.join(repo.dir, c2), "a file named as the head\n");
    expect(written(attempt(repo, b0, c2, { out: path.join(repo.outs, "hostile") }))).toEqual(plain);
  });

  it("does not follow GIT_DIR of the process", () => {
    const repo = make();
    const [b0, c1] = line1(repo);
    const other = make();
    other.commit({ "other.txt": "o\n" });
    const before = process.env.GIT_DIR;
    process.env.GIT_DIR = other.gitDir;
    try {
      ok(attempt(repo, b0, c1));
    } finally {
      if (before === undefined) delete process.env.GIT_DIR;
      else process.env.GIT_DIR = before;
    }
  });

  it("accepts an empty attributes file inside the git directory", () => {
    const repo = make();
    const [b0, c1] = line1(repo);
    writeFileSync(path.join(repo.gitDir, "info", "attributes"), "");
    ok(attempt(repo, b0, c1));
  });
});

describe("the record versions (brief S0-2b3a, 4.3 points 7 and 8)", () => {
  const base = (repo: ReturnType<typeof make>, files: Record<string, string> = {}): string => repo.commit({ "base.txt": "b\n", ...files });

  it("follows one added record through three commits", () => {
    const repo = make();
    const b0 = base(repo);
    const [t1, t2, t3] = [recordText("a"), recordText("b"), recordText("c")];
    const [c1, c2, c3] = [repo.commit({ [P]: t1 }), repo.commit({ [P]: t2 }), repo.commit({ [P]: t3 })];
    const a = attempt(repo, b0, c3);
    ok(a, LINE_BOTH);
    expect(written(a)).toEqual(
      facts(b0, c3, b0, [step(c1, b0, [P], t1), step(c2, c1, [P], t2), step(c3, c2, [P], t3)], [regular(P)], { recordPath: P, records: [{ path: P, status: "added" }] }),
    );
  });

  it("has no version in a commit that deleted the record, and the text of the head where it came back", () => {
    const repo = make();
    const b0 = base(repo);
    repo.commit({ [P]: recordText("a") });
    repo.commit({ [P]: null });
    const c3 = repo.commit({ [P]: recordText("c") });
    const out = recordOf(written(attempt(repo, b0, c3)));
    expect(commitsOf(out).map((c) => c.record)).toEqual([recordText("a"), null, recordText("c")]);
    expect(out).toMatchObject({ recordPath: P, records: [{ path: P, status: "added" }], head: c3 });
  });

  it("has the empty text where a middle commit holds a directory at the record path", () => {
    const repo = make();
    const b0 = base(repo);
    repo.commit({ [`${P}/x`]: "d\n" });
    const c2 = repo.commit({ [P]: recordText("b") });
    const out = recordOf(written(attempt(repo, b0, c2)));
    expect(commitsOf(out).map((c) => c.record)).toEqual(["", recordText("b")]);
    expect(commitsOf(out)[1]?.paths).toEqual([P, `${P}/x`]);
  });

  it("has no record path for two added records, and none for a record that is modified but not added", () => {
    const repo = make();
    const b0 = base(repo, { [P]: recordText("a") });
    const c1 = repo.commit({ [P]: recordText("b") });
    const modified = recordOf(written(attempt(repo, b0, c1)));
    expect(modified).toMatchObject({ records: [{ path: P, status: "modified" }], commits: [{ record: null }] });
    expect(modified).not.toHaveProperty("recordPath");
    const c2 = repo.commit({ "records/ST-1.json": recordText("x"), "records/ST-2.json": recordText("y") });
    const two = recordOf(written(attempt(repo, b0, c2, { out: path.join(repo.outs, "two") })));
    expect(two.records).toEqual([
      { path: "records/ST-1.json", status: "added" }, { path: "records/ST-2.json", status: "added" }, { path: P, status: "modified" },
    ]);
    expect(two).not.toHaveProperty("recordPath");
    expect(commitsOf(two).map((c) => c.record)).toEqual([null, null]);
  });

  it("reads a record that changed its type (a file that became a link) as modified, and the same facts with a configured short id length", () => {
    const repo = make();
    const b0 = base(repo, { [P]: recordText("a") });
    const c1 = commitLink(repo, P, "elsewhere");
    const plain = written(attempt(repo, b0, c1));
    expect(plain).toMatchObject({ records: [{ path: P, status: "modified" }], commits: [{ sha: c1, paths: [P], record: null }] });
    expect(plain).not.toHaveProperty("recordPath");
    repo.git("config", "core.abbrev", "4");
    expect(written(attempt(repo, b0, c1, { out: path.join(repo.outs, "short") }))).toEqual(plain);
  });

  it("has the empty text for a record that became a link at the head, and keeps the one added entry", () => {
    const repo = make();
    const b0 = base(repo);
    const c1 = repo.commit({ [P]: recordText("a") });
    const c2 = commitLink(repo, P, "elsewhere");
    const a = attempt(repo, b0, c2);
    ok(a);
    expect(written(a)).toEqual(
      facts(b0, c2, b0, [step(c1, b0, [P], recordText("a")), step(c2, c1, [P], "")], [{ path: P, mode: "120000" }], { recordPath: P, records: [{ path: P, status: "added" }] }),
    );
  });

  it("reads a blob of 262,144 bytes, and does not ask for the content of 262,145 bytes or of bytes that are not UTF-8", () => {
    const run = (content: string | Buffer): { reads: number; record: string | null } => {
      const repo = make();
      const b0 = base(repo);
      const c = repo.commit({ [P]: content });
      let reads = 0;
      const spy = viaGit((args) => {
        if (args.includes("blob")) reads += 1;
        return undefined;
      });
      const a = attempt(repo, b0, c, { sys: spy });
      expect(a.code).toBe(0);
      return { reads, record: textOrNull(commitsOf(recordOf(written(a)))[0]?.record) };
    };
    expect(run("a".repeat(262144))).toEqual({ reads: 1, record: "a".repeat(262144) });
    expect(run("a".repeat(262145))).toEqual({ reads: 0, record: "" });
    expect(run(Buffer.from([0xff, 0xfe, 0x61]))).toEqual({ reads: 1, record: "" });
  });

  it("writes the facts when the versions add up to exactly 16 MiB (64 commits of 262,144 bytes)", () => {
    const repo = make();
    const b0 = base(repo);
    let head = repo.commit({ [P]: "x".repeat(262144) });
    for (let i = 1; i < 64; i += 1) head = repo.commit();
    ok(attempt(repo, b0, head));
  }, 60000);
});

describe("the brief (brief S0-2b3a, 4.3 point 9)", () => {
  const withBrief = (bytes: Buffer, record = recordText("a")) => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const c1 = repo.commit({ [P]: record, [BRIEF_PATH]: bytes });
    return { repo, b0, c1, a: attempt(repo, b0, c1) };
  };
  const briefOf = (a: Attempt): unknown => recordOf(written(a)).brief;
  const sha256 = (bytes: Buffer): string => createHash("sha256").update(bytes).digest("hex");

  it("gives the sha256 of the brief file of the unit of the head's record, up to 65,536 bytes", () => {
    for (const size of [5, 65536]) {
      const bytes = Buffer.alloc(size, 0x62);
      expect(briefOf(withBrief(bytes).a)).toEqual({ sha256: sha256(bytes) });
    }
  });

  it("gives the places that hold something in the brief of the merge base and in that of each commit", () => {
    const repo = make();
    const [first, second, third] = ["docs", "wiring", "carry"].map((kind) => unitBrief(kind, [["a", "b"].map((one) => `${one.repeat(60)}/`).join("") + "c".repeat(38)]));
    const round = { scope: "brief", role: "reviewer-a", verdict: "findings", causes: { "brief-gap": 1 }, brief: "1".repeat(64), at: ["goal[0]"] };
    const base = repo.commit({ [BRIEF_PATH]: String(first) });
    repo.commit({ [BRIEF_PATH]: String(second), [P]: recordText("base", { rounds: [round] }) });
    const [head, tip] = [repo.commit({ [BRIEF_PATH]: String(third) }), repo.git("checkout", "-q", "-b", "dev", base) + repo.commit({ [BRIEF_PATH]: null })];
    expect(recordOf(written(attempt(repo, tip, head))).pointed).toEqual([first, second, third].map((text) => ({ sha256: sha256(Buffer.from(String(text))), at: ["goal[0]"] })));
  });

  it("gives null for a file above 65,536 bytes, a head record without a unit, and a malformed head record", () => {
    expect(briefOf(withBrief(Buffer.alloc(65537)).a)).toBeNull();
    expect(briefOf(withBrief(Buffer.from("x"), JSON.stringify({ record: 1, id: "ST-99", kind: "stopper", rounds: [] })).a)).toBeNull();
    const wrongShape = withBrief(Buffer.from("x"), JSON.stringify({ record: 2 }));
    expect(briefOf(wrongShape.a)).toBeNull();
    expect(wrongShape.a.out).toEqual([LINE_NO_RECORD]);
    const malformed = withBrief(Buffer.from("x"), "{");
    expect(briefOf(malformed.a)).toBeNull();
    expect(malformed.a.out).toEqual([LINE_NO_RECORD]);
  });

  it("prints nothing of a record text or of the name of a brief", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const text = unitBrief().replaceAll("ST-99", MARKER);
    const c1 = repo.commit({ [P]: recordText(MARKER, { unit: MARKER }), [`plan/briefs/${MARKER}.yaml`]: text });
    const a = attempt(repo, b0, c1);
    ok(a, LINE_BOTH);
    expect(a.out.join("\n")).not.toContain(MARKER);
    expect(briefOf(a)).toEqual({ sha256: sha256(Buffer.from(text)) });
  });

  it("gives null when the file is absent or a link", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const c1 = repo.commit({ [P]: recordText("a") });
    expect(briefOf(attempt(repo, b0, c1))).toBeNull();
    const c2 = commitLink(repo, BRIEF_PATH, "../elsewhere");
    expect(briefOf(attempt(repo, b0, c2, { out: path.join(repo.outs, "link") }))).toBeNull();
  });
});

describe("the output directory (brief S0-2b3a, 4.1)", () => {
  it("leaves in the parent `out` only, holding `facts.json` only: JSON of the schema with a final line feed", () => {
    const repo = make();
    const [b0, c1] = line2(repo);
    const a = attempt(repo, b0, c1);
    ok(a);
    expect(readdirSync(repo.outs)).toEqual(["out"]);
    expect(readdirSync(a.dest)).toEqual(["facts.json"]);
    const text = readFileSync(path.join(a.dest, "facts.json"), "utf8");
    expect(text.endsWith("}\n")).toBe(true);
    expect(factsSchema.safeParse(JSON.parse(text)).success).toBe(true);
  });

  it("resolves a relative `out` against the root", () => {
    const repo = make();
    const [b0, c1] = line1(repo);
    ok(attempt(repo, b0, c1, { out: "../outs/rel" }));
    expect(existsSync(path.join(repo.outs, "rel", "facts.json"))).toBe(true);
  });

  it("replaces an empty directory that appeared at `out` after the check", () => {
    const repo = make();
    const [b0, c1] = line1(repo);
    const a = attempt(repo, b0, c1, {
      sys: (real) => ({ ...real, rename: (from: string, to: string) => (mkdirSync(to), real.rename(from, to)) }),
    });
    ok(a);
    expect(readdirSync(a.dest)).toEqual(["facts.json"]);
  });

  it("exits 0 when the line on standard output cannot be written", () => {
    const repo = make();
    const [b0, c1] = line1(repo);
    const a = attempt(repo, b0, c1, { closedOut: true });
    expect(a.code).toBe(0);
    expect(existsSync(path.join(a.dest, "facts.json"))).toBe(true);
  });

  it("writes facts that `gate review-record` takes as input", () => {
    const repo = make();
    const b0 = repo.commit({ "base.txt": "b\n" });
    const c1 = repo.commit({ [P]: recordText("a") });
    const a = attempt(repo, b0, c1);
    const f = fake({ ...baseFiles(), "facts.json": readFileSync(path.join(a.dest, "facts.json"), "utf8"), "bindings.yaml": STANDARD_BINDINGS });
    expect(main(["review-record", "facts.json"], f.io)).toBeLessThan(2);
  });
});
