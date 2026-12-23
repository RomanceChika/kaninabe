import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { gitReader } from "../../git-read/reader.ts";
import { run } from "../run.ts";
import type { Row } from "../rows.ts";
import { BASE_FILES, capture, localOf, repos, row } from "./support.ts";
import type { Repo } from "./support.ts";

/**
 * ST-111, item 1: the row `frozen` of `gate local-pass run <base>` is told the records that the PR added: the `records/` files that the head tree has
 * and the base (the merge base of the head and the commit given) has not. The head tree alone decides: the order of the commits is not looked at.
 */

const make = repos();
const LOG = ".build/logs/local-pass";
const logOf = (repo: Repo, id: string): string => readFileSync(path.join(repo.dir, LOG, `${id}.log`), "utf8");
const ARCH_CLI = fileURLToPath(new URL("../../../../arch/src/cli.ts", import.meta.url));
const record = (kind: string, id = "ST-900"): string => JSON.stringify({ record: 1, id, unit: id, kind, rounds: [] });
const go = (repo: Repo, base: string, rows: readonly Row[]): { code: number; out: string[] } => {
  const c = capture();
  const local = localOf(repo);
  return { code: run(base, rows, local, c.io, gitReader(local)), out: c.out };
};

describe("gate local-pass run: the row frozen is given the records that the PR added", () => {
  const echo = row("frozen", `console.log(process.argv.slice(1).join(","))`);

  it("passes the one added record as --record before the paths", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix") }, "pr");
    expect(go(repo, base, [echo]).code).toBe(0);
    expect(logOf(repo, "frozen")).toBe("--record,records/ST-900.json,legacy/a.ts,records/ST-900.json\n");
  });

  it("decides by the head tree: a record added by a later commit than the frozen change is added all the same", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "frozen change");
    repo.commit({ "records/ST-900.json": record("frozen-security-fix") }, "record");
    go(repo, base, [echo]);
    expect(logOf(repo, "frozen")).toBe("--record,records/ST-900.json,legacy/a.ts,records/ST-900.json\n");
  });

  it("passes every added record in the order of the listing (arch decides that two are red)", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix"), "records/ST-901.json": record("frozen-security-fix", "ST-901") }, "pr");
    go(repo, base, [echo]);
    expect(logOf(repo, "frozen")).toBe("--record,records/ST-900.json,--record,records/ST-901.json,legacy/a.ts,records/ST-900.json,records/ST-901.json\n");
  });

  it("passes no record that the base already has, though the PR changes it", () => {
    const repo = make();
    const base = repo.commit({ ...BASE_FILES, "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-1.json": record("stopper", "ST-1") }, "pr");
    go(repo, base, [echo]);
    expect(logOf(repo, "frozen")).toBe("legacy/a.ts,records/ST-1.json\n");
  });

  it("passes no record that the PR deletes", () => {
    const repo = make();
    const base = repo.commit({ ...BASE_FILES, "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-1.json": null }, "pr");
    go(repo, base, [echo]);
    expect(logOf(repo, "frozen")).toBe("legacy/a.ts,records/ST-1.json\n");
  });

  it("passes no --record when the PR adds none: the row is called as it was", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "pr");
    go(repo, base, [echo]);
    expect(logOf(repo, "frozen")).toBe("legacy/a.ts\n");
  });

  it("takes the base from the merge base of the head and the commit given: a record that the given commit has and the merge base has not is not added by the PR", () => {
    const repo = make();
    const fork = repo.commit(BASE_FILES, "fork");
    repo.git("switch", "-q", "-c", "other");
    const other = repo.commit({ "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "dev moved on");
    repo.git("switch", "-q", "main");
    repo.commit({ "legacy/a.ts": "x\n" }, "pr");
    go(repo, other, [echo]);
    expect(logOf(repo, "frozen")).toBe("legacy/a.ts\n");
    expect(fork).not.toBe(other);
  });

  it("passes --record in every call of the 1,000-path chunks", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    const many = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`p/${i}.txt`, `${i}\n`]));
    repo.commit({ ...many, "records/ST-900.json": record("frozen-security-fix") }, "pr");
    go(repo, base, [row("frozen", `console.log(process.argv.slice(1,3).join(","))`)]);
    expect(logOf(repo, "frozen")).toBe("--record,records/ST-900.json\n--record,records/ST-900.json\n");
  });

  it("changes no other row", () => {
    const repo = make();
    const base = repo.commit(BASE_FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix") }, "pr");
    go(repo, base, [row("other", `console.log(process.argv.length-1)`)]);
    expect(logOf(repo, "other")).toBe("0\n");
  });
});

describe("gate local-pass run: the row frozen with the real arch frozen behind it", () => {
  const FILES = {
    ...BASE_FILES,
    "arch/v3/module-tree.json": readRoot("arch/v3/module-tree.json"),
    "arch/v3/gate-data.json": readRoot("arch/v3/gate-data.json"),
  };
  const real: Row = { id: "frozen", argv: [process.execPath, ARCH_CLI, "frozen"] };

  it("is green when the PR adds one record of kind frozen-security-fix and a frozen path (no test, one reviewer line: the judge of the PR asks for those, not this row)", () => {
    const repo = make();
    const base = repo.commit(FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "frozen change");
    repo.commit({ "records/ST-900.json": record("frozen-security-fix") }, "record");
    const r = go(repo, base, [real]);
    expect(r.out).toEqual(["frozen: green", "gate local-pass run: green"]);
    expect(r.code).toBe(0);
  });

  it("is red when the one record that the PR adds is of another kind", () => {
    const repo = make();
    const base = repo.commit(FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": record("stopper") }, "pr");
    expect(go(repo, base, [real]).code).toBe(1);
  });

  it("is red when the record of kind frozen-security-fix is in the base already and the PR adds none", () => {
    const repo = make();
    const base = repo.commit({ ...FILES, "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "pr");
    expect(go(repo, base, [real]).code).toBe(1);
  });

  it("is red when the PR adds a record of kind frozen-security-fix beside a record that the base has", () => {
    const repo = make();
    const base = repo.commit({ ...FILES, "records/ST-1.json": record("frozen-security-fix", "ST-1") }, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": record("stopper") }, "pr");
    expect(go(repo, base, [real]).code).toBe(1);
  });

  it("is red when the PR adds two records of kind frozen-security-fix", () => {
    const repo = make();
    const base = repo.commit(FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": record("frozen-security-fix"), "records/ST-901.json": record("frozen-security-fix", "ST-901") }, "pr");
    expect(go(repo, base, [real]).code).toBe(1);
  });

  it("is red when the record that the PR adds is not JSON", () => {
    const repo = make();
    const base = repo.commit(FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n", "records/ST-900.json": "not json" }, "pr");
    expect(go(repo, base, [real]).code).toBe(1);
  });

  it("is red on a frozen path when no record is added (the call of today)", () => {
    const repo = make();
    const base = repo.commit(FILES, "base");
    repo.commit({ "legacy/a.ts": "x\n" }, "pr");
    expect(go(repo, base, [real]).code).toBe(1);
  });
});
