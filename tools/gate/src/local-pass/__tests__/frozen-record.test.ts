import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { main as arch } from "../../../../arch/src/main.ts";
import { make, plan } from "../../__tests__/st98-fixture.ts";
import type { Repo } from "../../__tests__/st98-fixture.ts";
import { realLocal } from "../local.ts";
import { run } from "../run.ts";
import type { Row } from "../rows.ts";
import { capture } from "./support.ts";

/**
 * ST-111, item 1: the row `frozen` of `gate local-pass run <base>` is told the records that the PR added: the `records/` files that the head tree has
 * and the base (the merge base of the head and the commit given) has not. The head tree alone decides: the order of the commits is not looked at.
 * The history is the in-memory one of `st98-fixture.ts` and git is the mock of the reads (ARCH-0004: a judgement does not start git; the precedent is
 * `check.test.ts`); the row is started by a fake, which runs the real `arch frozen` over the files of the head tree when it is asked to.
 */

const ROW: readonly string[] = ["node", "tools/arch/src/cli.ts", "frozen"];
const FROZEN_ROW: Row = { id: "frozen", argv: ROW };
const record = (kind: string, id = "ST-900"): string => JSON.stringify({ record: 1, id, unit: id, kind, rounds: [] });
const DESIGN = { "arch/v3/module-tree.json": readRoot("arch/v3/module-tree.json"), "arch/v3/gate-data.json": readRoot("arch/v3/gate-data.json") };

interface Went {
  readonly code: number;
  readonly out: string[];
  /** The arguments that each start of the row got after the row's own. */
  readonly calls: string[][];
  /** What the real `arch frozen` printed and ended with, one entry per start (empty unless `real`). */
  readonly arch: { readonly lines: string[]; readonly statuses: number[] };
}

/** `run` over the history of a repository from `base` to `head`: the row is started by a fake, and the work tree is clean. */
const go = (repo: Repo, base: string, head: string, rows: readonly Row[], real = false): Went => {
  const files = Object.fromEntries([...(repo.trees.get(head) ?? [])].map(([name, item]) => [name, (repo.blobs.get(item.object) ?? Buffer.alloc(0)).toString()]));
  const calls: string[][] = [];
  const lines: string[] = [];
  const statuses: number[] = [];
  const local = {
    ...realLocal(repo.dir, process.env),
    start: (argv: readonly string[]) => {
      calls.push(argv.slice(ROW.length));
      if (!real) return { kind: "done", status: 0 } as const;
      const status = arch(argv.slice(2), { tracked: () => Object.keys(files), read: (path) => files[path], write: () => undefined, out: (line) => void lines.push(line) });
      statuses.push(status);
      return { kind: "done", status } as const;
    },
  };
  const c = capture();
  return { code: run(base, rows, local, c.io, plan(repo, base, head).reader), out: c.out, calls, arch: { lines, statuses } };
};

/** A repository with a base commit holding `files` and one commit of the PR on it. */
const pr = (base: Record<string, string>, change: Record<string, string | null>): { repo: Repo; base: string; head: string } => {
  const repo = make();
  const root = repo.commit(base, "base");
  return { repo, base: root, head: repo.commit(change, "pr") };
};

describe("gate local-pass run: the row frozen is given the records that the PR added", () => {
  it("passes the one added record as --record, then `--`, then the paths", () => {
    const { repo, base, head } = pr({}, { "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix") });
    const r = go(repo, base, head, [FROZEN_ROW]);
    expect(r.code).toBe(0);
    expect(r.calls).toEqual([["--record", "records/ST-900.json", "--", "legacy/a.ts", "records/ST-900.json"]]);
  });

  it("decides by the head tree: a record added by a later commit than the frozen change is added all the same", () => {
    const repo = make();
    const base = repo.commit({}, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "frozen change");
    const head = repo.commit({ "records/ST-900.json": record("frozen-security-fix") }, "record");
    expect(go(repo, base, head, [FROZEN_ROW]).calls).toEqual([["--record", "records/ST-900.json", "--", "legacy/a.ts", "records/ST-900.json"]]);
  });

  it("passes every added record in the order of the listing (arch decides that two are red)", () => {
    const { repo, base, head } = pr({}, { "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix"), "records/ST-901.json": record("frozen-security-fix", "ST-901") });
    expect(go(repo, base, head, [FROZEN_ROW]).calls).toEqual([
      ["--record", "records/ST-900.json", "--record", "records/ST-901.json", "--", "legacy/a.ts", "records/ST-900.json", "records/ST-901.json"],
    ]);
  });

  it("passes every added path of records/ as --record, whatever it is: arch decides that it is not a record file", () => {
    const { repo, base, head } = pr({}, { "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix"), "records/notes.txt": "n\n", "records/sub/ST-901.json": "{}\n" });
    expect(go(repo, base, head, [FROZEN_ROW]).calls[0]?.slice(0, 7)).toEqual(["--record", "records/ST-900.json", "--record", "records/notes.txt", "--record", "records/sub/ST-901.json", "--"]);
  });

  it("passes no record that the base already has, though the PR changes it", () => {
    const { repo, base, head } = pr({ "records/ST-1.json": record("frozen-security-fix", "ST-1") }, { "legacy/a.ts": "x\n", "records/ST-1.json": record("stopper", "ST-1") });
    expect(go(repo, base, head, [FROZEN_ROW]).calls).toEqual([["legacy/a.ts", "records/ST-1.json"]]);
  });

  it("passes no record that the PR deletes", () => {
    const { repo, base, head } = pr({ "records/ST-1.json": record("frozen-security-fix", "ST-1") }, { "legacy/a.ts": "x\n", "records/ST-1.json": null });
    expect(go(repo, base, head, [FROZEN_ROW]).calls).toEqual([["legacy/a.ts", "records/ST-1.json"]]);
  });

  it("passes no --record when the PR adds none: the row is called as it was", () => {
    const { repo, base, head } = pr({}, { "legacy/a.ts": "x\n" });
    expect(go(repo, base, head, [FROZEN_ROW]).calls).toEqual([["legacy/a.ts"]]);
  });

  it("takes the base from the merge base of the head and the commit given: dev moved on and deleted a record that the fork has, and the PR did not touch it", () => {
    const repo = make();
    const fork = repo.commit({ "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "fork");
    const other = repo.commit({ "records/ST-1.json": null }, "dev moved on", {}, {}, [fork]);
    const head = repo.commit({ "legacy/a.ts": "x\n" }, "pr", {}, {}, [fork]);
    // against the given commit, ST-1 would look added by the PR; against the merge base (the fork) it is not
    expect(go(repo, other, head, [FROZEN_ROW]).calls).toEqual([["legacy/a.ts"]]);
  });

  it("takes the base from the merge base: a record that only the given commit has is not added by the PR either", () => {
    const repo = make();
    const fork = repo.commit({}, "fork");
    const other = repo.commit({ "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "dev moved on", {}, {}, [fork]);
    const head = repo.commit({ "legacy/a.ts": "x\n" }, "pr", {}, {}, [fork]);
    expect(go(repo, other, head, [FROZEN_ROW]).calls).toEqual([["legacy/a.ts"]]);
  });

  it("passes --record in every call of the 1,000-path chunks", () => {
    const many = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`p/${i}.txt`, `${i}\n`]));
    const { repo, base, head } = pr({}, { ...many, "records/ST-900.json": record("frozen-security-fix") });
    const calls = go(repo, base, head, [FROZEN_ROW]).calls;
    expect(calls).toHaveLength(2);
    for (const call of calls) expect(call.slice(0, 3)).toEqual(["--record", "records/ST-900.json", "--"]);
  });

  it("changes no other row", () => {
    const { repo, base, head } = pr({}, { "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix") });
    expect(go(repo, base, head, [{ id: "other", argv: [...ROW, "--keep"] }]).calls).toEqual([["--keep"]]);
  });
});

describe("gate local-pass run: the row frozen with the real arch frozen behind it", () => {
  const RED = { statuses: [1], lines: ["frozen legacy/a.ts", "arch frozen: 1 frozen path(s)"] };
  const GREEN = { statuses: [0], lines: ["arch frozen: 0 frozen path(s)"] };

  it("is green when the PR adds one record of kind frozen-security-fix and a frozen path (no test, one reviewer line: the judge of the PR asks for those, not this row)", () => {
    const repo = make();
    const base = repo.commit(DESIGN, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "frozen change");
    const head = repo.commit({ "records/ST-900.json": record("frozen-security-fix") }, "record");
    const r = go(repo, base, head, [FROZEN_ROW], true);
    expect(r.arch).toEqual(GREEN);
    expect(r.out).toEqual(["frozen: green", "gate local-pass run: green"]);
    expect(r.code).toBe(0);
  });

  it.each([
    ["the one record that the PR adds is of another kind", { "records/ST-900.json": record("stopper") }, {}],
    ["the PR adds two records of kind frozen-security-fix", { "records/ST-900.json": record("frozen-security-fix"), "records/ST-901.json": record("frozen-security-fix", "ST-901") }, {}],
    ["the record that the PR adds is not JSON", { "records/ST-900.json": "not json" }, {}],
    ["the PR adds a record of kind frozen-security-fix beside a record of kind stopper that it adds too", { "records/ST-900.json": record("frozen-security-fix"), "records/ST-901.json": record("stopper", "ST-901") }, {}],
    ["the PR adds a valid record of kind frozen-security-fix and a file records/notes.txt (two added files)", { "records/ST-900.json": record("frozen-security-fix"), "records/notes.txt": record("frozen-security-fix") }, {}],
    ["the PR adds a valid record of kind frozen-security-fix and a record in a subfolder (two added files)", { "records/ST-900.json": record("frozen-security-fix"), "records/sub/ST-901.json": record("frozen-security-fix", "ST-901") }, {}],
    ["the record that the PR adds is of kind frozen-security-fix but is not of the form of a record", { "records/ST-900.json": JSON.stringify({ kind: "frozen-security-fix" }) }, {}],
    ["the PR adds a record of another kind beside a record of kind frozen-security-fix that the base has", { "records/ST-900.json": record("stopper") }, { "records/ST-1.json": record("frozen-security-fix", "ST-1") }],
  ])("is red when %s", (_name, added, inBase) => {
    const { repo, base, head } = pr({ ...DESIGN, ...inBase }, { "legacy/a.ts": "x\n", ...added });
    const r = go(repo, base, head, [FROZEN_ROW], true);
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });

  it("is red when the record of kind frozen-security-fix is in the base already and the PR adds none", () => {
    const { repo, base, head } = pr({ ...DESIGN, "records/ST-1.json": record("frozen-security-fix", "ST-1") }, { "legacy/a.ts": "x\n" });
    const r = go(repo, base, head, [FROZEN_ROW], true);
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });

  it("is red on a frozen path when no record is added (the call of today)", () => {
    const { repo, base, head } = pr(DESIGN, { "legacy/a.ts": "x\n" });
    const r = go(repo, base, head, [FROZEN_ROW], true);
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });
});
