import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { main as arch } from "../../../../arch/src/main.ts";
import { preCommit } from "../run.ts";
import { ADDED, BASE_REF, BASE_SHA, LOG, MERGE_BASE, STAGED, STATUS, clean, done, fakeHook, fakeIo, listing } from "./support.ts";
import type { Ending } from "./support.ts";

/**
 * ST-111, item 1: the row `frozen` of the hook is told the records that the PR added, and nothing else of the exception is decided here.
 * The base is the merge base of HEAD and the remote tracking ref of `dev` (`refs/remotes/origin/dev`, the ref that the push gate takes its base
 * from); the tree is the staged tree, so a record that a later commit adds opens no earlier commit. A base that cannot be named, or is not one, is no base.
 */

const FROZEN_PATH = "legacy/spec-tools/lib/a.ts";
const ARCH_FROZEN = ["node", "tools/arch/src/cli.ts", "frozen"];
const RECORD = "records/ST-900.json";
const record = (kind: string, id: string = "ST-900"): string => JSON.stringify({ record: 1, id, unit: id, kind, rounds: [] });

const withBase = (staged: string[], added: string[], base: string = BASE_SHA): Record<string, ReturnType<typeof done>> => ({
  ...clean(...staged),
  [MERGE_BASE]: done(`${base}\n`),
  [ADDED(base)]: done(listing(...added)),
});

const go = (git: Record<string, ReturnType<typeof done>>, endings: Record<string, Ending> = {}) => {
  const fake = fakeHook(git, endings);
  const io = fakeIo();
  return { code: preCommit(fake.hook, io.io), out: io.out, fake };
};
const frozenCalls = (r: ReturnType<typeof go>) => r.fake.starts.filter((s) => s.log === `${LOG}/frozen.log`).map((s) => s.argv);

describe("the row frozen is given the records that the PR added", () => {
  it("names the base ref: the merge base is asked of HEAD and refs/remotes/origin/dev", () => {
    const r = go(withBase([FROZEN_PATH], [RECORD]));
    expect(r.fake.gitCalls).toContain(`merge-base --all HEAD ${BASE_REF}`);
    expect(r.fake.gitCalls).toContain(ADDED(BASE_SHA));
  });

  it("passes the one added record as --record, then `--`, then the paths", () => {
    const r = go(withBase([FROZEN_PATH], [RECORD]));
    expect(frozenCalls(r)).toEqual([[...ARCH_FROZEN, "--record", RECORD, "--", FROZEN_PATH]]);
  });

  it("passes every added record, in the order of the listing (arch decides that two are red)", () => {
    const r = go(withBase([FROZEN_PATH], [RECORD, "records/ST-901.json"]));
    expect(frozenCalls(r)).toEqual([[...ARCH_FROZEN, "--record", RECORD, "--record", "records/ST-901.json", "--", FROZEN_PATH]]);
  });

  it("passes it in every call of the 1,000-path chunks", () => {
    const paths = Array.from({ length: 1001 }, (_, i) => `legacy/f${i}.ts`);
    const r = go(withBase(paths, [RECORD]));
    const calls = frozenCalls(r);
    expect(calls.length).toBe(2);
    for (const argv of calls) expect(argv.slice(0, 6)).toEqual([...ARCH_FROZEN, "--record", RECORD, "--"]);
  });

  it("gives the row no --record when the staged tree has no record that the base has not (the commit before the record was added)", () => {
    const r = go(withBase([FROZEN_PATH], []));
    expect(frozenCalls(r)).toEqual([[...ARCH_FROZEN, FROZEN_PATH]]);
    expect(r.code).toBe(0);
  });

  it.each([
    ["no merge base (exit 1, nothing printed)", done("", 1)],
    ["the ref is not there (exit 128)", done("", 128)],
    ["the ref could not be read (not a commit id)", done("not-a-commit\n")],
    ["a short id", done(`${"a".repeat(39)}\n`)],
    ["an upper case id", done(`${"A".repeat(40)}\n`)],
    ["two merge bases (the base is not one)", done(`${"a".repeat(40)}\n${"b".repeat(40)}\n`)],
    ["an empty answer with exit 0", done("")],
    ["an id with trailing text", done(`${"a".repeat(40)} x\n`)],
  ])("opens nothing, and runs the row as before, when the base is not known: %s", (_name, answer) => {
    const r = go({ ...withBase([FROZEN_PATH], [RECORD]), [MERGE_BASE]: answer });
    expect(frozenCalls(r)).toEqual([[...ARCH_FROZEN, FROZEN_PATH]]);
    expect(r.out.at(-1)).toBe("gate pre-commit: green");
  });

  it("opens nothing when the listing of the added records cannot be read (exit 128, not a NUL list)", () => {
    for (const answer of [done("", 128), done(Buffer.from("records/ST-900.json"))]) {
      const r = go({ ...withBase([FROZEN_PATH], [RECORD]), [ADDED(BASE_SHA)]: answer });
      expect(frozenCalls(r)).toEqual([[...ARCH_FROZEN, FROZEN_PATH]]);
    }
  });

  it("passes every listed path as --record, whatever it is: the hook does not filter, arch decides that a path that is not records/<id>.json is red", () => {
    const r = go(withBase([FROZEN_PATH], [RECORD, "records/notes.txt", "records/sub/ST-901.json"]));
    expect(frozenCalls(r)).toEqual([[...ARCH_FROZEN, "--record", RECORD, "--record", "records/notes.txt", "--record", "records/sub/ST-901.json", "--", FROZEN_PATH]]);
  });

  it("changes no other row: they get their arguments as before", () => {
    const r = go(withBase(["docs/rules/x.md"], [RECORD]));
    const argvs = Object.fromEntries(r.fake.starts.map((s) => [s.log, s.argv]));
    expect(argvs[`${LOG}/documents.log`]?.includes("--record")).toBe(false);
    expect(argvs[`${LOG}/verify.log`]?.includes("--record")).toBe(false);
  });

  it("asks nothing of the base for a commit of records only (the shape of the record is its only check)", () => {
    const r = go({ [STAGED]: done(listing(RECORD)), "diff --cached --name-only -z --no-renames --diff-filter=d HEAD -- records/": done(listing(RECORD)), [`cat-file blob :${RECORD}`]: done(record("frozen-security-fix")) });
    expect(r.fake.gitCalls.some((call) => call.startsWith("merge-base"))).toBe(false);
    expect(r.fake.starts).toEqual([]);
  });

  it("asks nothing of the base before the work tree is shown to be as staged", () => {
    const r = go({ ...withBase([FROZEN_PATH], [RECORD]), [STATUS]: done(listing(" M legacy/spec-tools/lib/a.ts")) });
    expect(r.fake.gitCalls.some((call) => call.startsWith("merge-base"))).toBe(false);
    expect(r.code).toBe(1);
  });
});

/** The real `arch frozen` behind the row: the work tree holds the design files and the records that the test names. */
const withArch = (files: Record<string, string>) => {
  const tree: Record<string, string> = {
    "arch/v3/module-tree.json": readRoot("arch/v3/module-tree.json"),
    "arch/v3/gate-data.json": readRoot("arch/v3/gate-data.json"),
    ...files,
  };
  return (git: Record<string, ReturnType<typeof done>>) => {
    const fake = fakeHook(git);
    const start = fake.hook.start;
    const lines: string[] = [];
    const statuses: number[] = [];
    fake.hook.start = (argv, log, append) => {
      start(argv, log, append);
      if (!log.endsWith("frozen.log")) return { kind: "done", status: 0 };
      // argv is `node <cli> frozen <args>`: arch gets the command name and its arguments
      const status = arch(argv.slice(2), { tracked: () => Object.keys(tree), read: (p) => tree[p], write: () => undefined, out: (l) => void lines.push(l) });
      statuses.push(status);
      return { kind: "done", status };
    };
    const io = fakeIo();
    return { code: preCommit(fake.hook, io.io), out: io.out, arch: { lines, statuses } };
  };
};

/** What the real `arch frozen` printed: the frozen path named and exit 1 (an exit 2 or a usage would be a wrong call, not a verdict). */
const RED = { statuses: [1], lines: [`frozen ${FROZEN_PATH}`, "arch frozen: 1 frozen path(s)"] };
const GREEN = { statuses: [0], lines: ["arch frozen: 0 frozen path(s)"] };

describe("the row frozen with the real arch frozen behind it", () => {
  it("is green on a frozen path when the PR added one record and it is of kind frozen-security-fix", () => {
    const r = withArch({ [RECORD]: record("frozen-security-fix") })(withBase([FROZEN_PATH], [RECORD]));
    expect(r.arch).toEqual(GREEN);
    expect(r.out).toEqual(["frozen: green", "documents: green", "gate pre-commit: green"]);
    expect(r.code).toBe(0);
  });

  it("is red on a frozen path when the PR added one record and it is of another kind", () => {
    const r = withArch({ [RECORD]: record("stopper") })(withBase([FROZEN_PATH], [RECORD]));
    expect(r.arch).toEqual(RED);
    expect(r.out[0]).toBe(`frozen: red, log ${LOG}/frozen.log`);
    expect(r.code).toBe(1);
  });

  it("is red on a frozen path when the record of kind frozen-security-fix is already in the base (it is not added by this PR)", () => {
    const r = withArch({ [RECORD]: record("frozen-security-fix") })(withBase([FROZEN_PATH], []));
    expect(r.arch).toEqual(RED);
    expect(r.out[0]).toBe(`frozen: red, log ${LOG}/frozen.log`);
    expect(r.code).toBe(1);
  });

  it("is red on a frozen path when the record is added by a later commit (the staged tree of this commit does not have it)", () => {
    const r = withArch({})(withBase([FROZEN_PATH], []));
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });

  it("is red on a frozen path when the base is not known, though the work tree holds a record of kind frozen-security-fix", () => {
    const r = withArch({ [RECORD]: record("frozen-security-fix") })({ ...withBase([FROZEN_PATH], [RECORD]), [MERGE_BASE]: done("", 128) });
    expect(r.arch).toEqual(RED);
    expect(r.out[0]).toBe(`frozen: red, log ${LOG}/frozen.log`);
    expect(r.code).toBe(1);
  });

  it("is red on a frozen path when the PR added two records, both of kind frozen-security-fix", () => {
    const r = withArch({ [RECORD]: record("frozen-security-fix"), "records/ST-901.json": record("frozen-security-fix", "ST-901") })(withBase([FROZEN_PATH], [RECORD, "records/ST-901.json"]));
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });

  it.each([
    ["a file that is not records/<id>.json (records/notes.txt)", "records/notes.txt"],
    ["a record in a subfolder (records/sub/ST-901.json)", "records/sub/ST-901.json"],
  ])("is red on a frozen path when the PR added a valid record of kind frozen-security-fix and also %s (it counts: two added files)", (_name, extra) => {
    const r = withArch({ [RECORD]: record("frozen-security-fix"), [extra]: record("frozen-security-fix", "ST-901") })(withBase([FROZEN_PATH], [RECORD, extra]));
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });

  it("is red on a frozen path when the only added path is a handoff, though its text says frozen-security-fix", () => {
    const brief = "docs/handoffs/ST-900.md";
    const r = withArch({ [brief]: record("frozen-security-fix") })(withBase([FROZEN_PATH], [brief]));
    expect(r.arch).toEqual(RED);
    expect(r.code).toBe(1);
  });

  it("is green on a frozen path with no test path and no reviewer line: the hook does not judge them (the judge of the PR does)", () => {
    const r = withArch({ [RECORD]: record("frozen-security-fix") })(withBase([FROZEN_PATH, "docs/a.md"], [RECORD]));
    expect(r.arch).toEqual(GREEN);
    expect(r.out.slice(0, 2)).toEqual(["frozen: green", "documents: green"]);
  });

  it("keeps the other rows of the commit running when the exception is open: the shape of the record is checked as before", () => {
    const shape = { [STAGED]: done(listing(FROZEN_PATH, RECORD)) };
    const r = withArch({ [RECORD]: record("frozen-security-fix") })({
      ...withBase([FROZEN_PATH, RECORD], [RECORD]),
      ...shape,
      "diff --cached --name-only -z --no-renames --diff-filter=d HEAD -- records/": done(listing(RECORD)),
      [`cat-file blob :${RECORD}`]: done(record("frozen-security-fix")),
    });
    expect(r.arch).toEqual(GREEN);
    expect(r.out).toEqual(["record: green", "frozen: green", "documents: green", "gate pre-commit: green"]);
  });
});
