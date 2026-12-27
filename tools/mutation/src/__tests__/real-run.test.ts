import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "../main.ts";
import { nodeIo } from "../node-io.ts";
import { SampleTree, SOURCE, TEST } from "./sample-tree.ts";
import { reportOf } from "./support.ts";

const trees: SampleTree[] = [];
const newTree = (): SampleTree => {
  const tree = new SampleTree();
  trees.push(tree);
  return tree;
};
afterEach(() => {
  vi.restoreAllMocks();
  for (const tree of trees.splice(0)) {
    for (const pid of processesIn(tree)) process.kill(Number(pid), "SIGKILL"); // only a red test leaves one
    rmSync(tree.root, { recursive: true, force: true });
  }
});

const start = async (tree: SampleTree, base: string, seconds?: number) => {
  const written: string[] = [];
  const code = await main([base], { ...nodeIo(tree.root, seconds), out: (text) => written.push(text) });
  const lines = written.join("").split("\n");
  return { code, first: lines[0], lines };
};

/** The same in a process of its own, to see what goes to which stream. */
const startAlone = (tree: SampleTree, base: string) => {
  const urls = ["../main.ts", "../node-io.ts"].map((name) => JSON.stringify(new URL(name, import.meta.url).href));
  const program = `import { main } from ${urls[0]}; import { nodeIo } from ${urls[1]}; process.exitCode = await main([${JSON.stringify(base)}], nodeIo(${JSON.stringify(tree.root)}));`;
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", program], { encoding: "utf8" });
  const lines = child.stdout.split("\n");
  return { code: child.status, first: lines[0], lines, log: child.stderr };
};

const loopMark = ({ root }: SampleTree): string => path.join(root, ".build/looping");

/** Both name the function under test: Stryker runs a test only when its file imports a changed one. */
const AT_ONCE = "decide !== undefined";
const IN_A_CHANGE = 'decide("guest", 3) === "allow"';

/** A test that never ends and never gives the processor back when `condition` holds. It leaves a mark when it is there. */
const endlessTest = (tree: SampleTree, condition = AT_ONCE): string =>
  `import { writeFileSync } from "node:fs";\nimport { it } from "vitest";\nimport { decide } from "../decide.ts";\nit("does not end", () => {\n  if (!(${condition})) return;\n  writeFileSync(${JSON.stringify(loopMark(tree))}, "");\n  for (;;);\n});\n`;

const folderOf = (pid: string): string => {
  try {
    return readlinkSync(`/proc/${pid}/cwd`);
  } catch {
    return ""; // it has ended, or it is not ours
  }
};

/** The processes that still work in the tree. */
const processesIn = ({ root }: SampleTree): string[] => readdirSync("/proc").filter((name) => /^\d+$/.test(name) && folderOf(name).startsWith(root));

/** Found by reading the sample and its tests, not by running them. */
const LEFT = [`| \`${SOURCE}\` | 4 | EqualityOperator | \`age >= 18\` | \`age > 18\` | Survived | 1 |  |`, `| \`${SOURCE}\` | 5 | StringLiteral | \`"unknown"\` | \`""\` | Survived | 1 |  |`];

describe("Stryker, really run on a small tree", () => {
  it("gives the list that was written by hand, whatever settings of Stryker and older reports the tree holds", async () => {
    const tree = newTree();
    tree.write("stryker.config.json", '{ "timeoutMS": -100000, "mutator": { "excludedMutations": ["StringLiteral", "EqualityOperator"] } }\n');
    tree.write(".build/mutation/run-old/report.json", '{ "files": {} }\n');
    tree.write(".build/mutation/run-old/copy/sandbox-a/node_modules/a/index.js", "\n");
    const r = startAlone(tree, tree.withChange());
    expect([r.code, r.first]).toEqual([0, "変更 17 通り、残り 2 件、時間切れ 0 件、流れていない 0 件"]);
    expect(r.lines.filter((l) => l.startsWith(`| \`${SOURCE}`))).toEqual(LEFT);
    expect(r.lines).toContain(`- \`${SOURCE}\`: 6, 7`);
    expect(r.log).toContain("Instrumented 2 source file(s) with 17 mutant(s)");
    expect(readdirSync(path.join(tree.root, ".build/mutation"))).toEqual(["run-old"]);
  });

  it("gives each of two runs at the same time its own list", async () => {
    const tree = newTree();
    const base = tree.withChange();
    for (const r of await Promise.all([start(tree, base), start(tree, base)])) {
      expect([r.code, r.lines.filter((l) => l.startsWith(`| \`${SOURCE}`))]).toEqual([0, LEFT]);
    }
  });

  it("gives no list when the first run of the tests fails, and the list when it passes again", async () => {
    const tree = newTree();
    const passing = readFileSync(path.join(tree.root, TEST), "utf8");
    tree.write(TEST, 'import { it } from "vitest";\nimport "../decide.ts";\nit("fails", () => {\n  throw new Error("red");\n});\n');
    tree.write(".build/mutation/run-old/report.json", '{ "files": {} }\n');
    const base = tree.withChange();
    const r = await start(tree, base);
    expect([r.code, r.first]).toEqual([2, "流れていない: Stryker が exit 1 で終わった(理由は標準 error の log に在る)"]);
    expect(r.lines.some((l) => l.startsWith(`- \`${SOURCE}\`: `))).toBe(true);
    tree.write(TEST, passing);
    tree.commit();
    expect((await start(tree, base)).first).toBe("変更 17 通り、残り 2 件、時間切れ 0 件、流れていない 1 件"); // the one is the test file, which changed too
  });

  it("stops at its own limit of time, and leaves nothing behind", async () => {
    const tree = newTree();
    tree.write(TEST, endlessTest(tree));
    const base = tree.withChange();
    const before = readdirSync(tree.root);
    const r = await start(tree, base, 3);
    expect([r.code, r.first]).toEqual([2, "流れていない: 道具の時間の上限を過ぎた"]);
    expect(readdirSync(tree.root).filter((name) => name !== ".build")).toEqual(before);
    expect(readdirSync(path.join(tree.root, ".build/mutation"))).toEqual([]);
    await vi.waitUntil(() => processesIn(tree).length === 0, { timeout: 2_000 });
  });

  it("has a limit of 15 minutes when nobody gives one", () => {
    expect(nodeIo().seconds).toBe(900);
  });

  it("says so when Stryker cannot be started", async () => {
    const tree = newTree();
    tree.withChange();
    expect(await nodeIo(tree.root, 5, path.join(tree.root, "no-node")).run([SOURCE])).toEqual({ kind: "not-started" });
  });

  it.each([
    ["SIGINT", "the first run of the tests", AT_ONCE],
    ["SIGHUP", "the first run of the tests", AT_ONCE],
    ["SIGTERM", "the tests of a change", IN_A_CHANGE],
  ] as const)("stops Stryker and its processes on %s during %s", async (signal, _phase, condition) => {
    const tree = newTree();
    tree.write(TEST, endlessTest(tree, condition));
    const base = tree.withChange();
    const before = process.listenerCount(signal);
    const running = start(tree, base);
    await vi.waitUntil(() => existsSync(loopMark(tree)), { timeout: 20_000 });
    process.emit(signal, signal);
    const r = await running;
    expect([r.code, r.first]).toEqual([2, "流れていない: Stryker が途中で止められた"]);
    expect(process.listenerCount(signal)).toBe(before);
    await vi.waitUntil(() => processesIn(tree).length === 0, { timeout: 2_000 });
  });
});

const OTHER = "packages/sample/src/other.ts";

describe("Stryker, stopped or hindered by others", () => {
  it("gives no list and leaves no process when Stryker alone is killed", async () => {
    const tree = newTree();
    tree.write(TEST, endlessTest(tree, IN_A_CHANGE));
    const running = start(tree, tree.withChange());
    await vi.waitUntil(() => existsSync(loopMark(tree)), { timeout: 20_000 });
    const [stryker] = processesIn(tree).filter((pid) => readFileSync(`/proc/${pid}/status`, "utf8").includes(`PPid:\t${process.pid}\n`));
    process.kill(Number(stryker), "SIGKILL");
    const r = await running;
    expect([r.code, r.first]).toEqual([2, "流れていない: Stryker が途中で止められた"]);
    await vi.waitUntil(() => processesIn(tree).length === 0, { timeout: 2_000 });
  });

  it("gives no list when a file is edited while it runs", async () => {
    const tree = newTree();
    const base = tree.withChange();
    const io = nodeIo(tree.root);
    const written: string[] = [];
    const run = async (paths: readonly string[]) => {
      const ended = await io.run(paths);
      writeFileSync(path.join(tree.root, SOURCE), "export {};\n");
      return ended;
    };
    expect(await main([base], { ...io, run, out: (text) => written.push(text) })).toBe(2);
    expect(written.join("").split("\n")[0]).toBe("流れていない: 流している間に木が変わった。もう一度流す");
  });

  it("gives a reason without a path of the machine when its folder cannot be made", async () => {
    const tree = newTree();
    tree.write(".build", "\n");
    const r = await start(tree, tree.withChange());
    expect([r.code, r.first]).toEqual([2, "流れていない: file か process を扱えない(ENOTDIR)"]);
    expect(r.lines.join("\n")).not.toContain(tree.root);
  });
});

describe("the diff that the program reads with git", () => {
  it.each<[string, (tree: SampleTree) => void]>([
    ["a tracked file changed", (tree) => { tree.write(TEST, "\n"); }],
    ["a test file is not tracked", (tree) => { tree.write("packages/sample/src/__tests__/new.test.ts", "\n"); }],
    ["a test file is not tracked and the settings of the repository hide it", (tree) => {
      tree.git("config", "status.showUntrackedFiles", "no");
      tree.write("packages/sample/src/__tests__/new.test.ts", "\n");
    }],
    ["a test file is not tracked and the exclude file of this machine hides it", (tree) => {
      tree.write(".git/info/exclude", "new.test.ts\n");
      tree.write("packages/sample/src/__tests__/new.test.ts", "\n");
    }],
    ["git was told to assume that a changed file is unchanged", (tree) => {
      tree.git("update-index", "--assume-unchanged", TEST);
      tree.write(TEST, "\n");
    }],
    ["git was told to skip a changed file", (tree) => {
      tree.git("update-index", "--skip-worktree", TEST);
      tree.write(TEST, "\n");
    }],
  ])("asks for a commit when %s", async (_name, change) => {
    const tree = newTree();
    const base = tree.withChange();
    change(tree);
    const r = await start(tree, base);
    expect([r.code, r.first]).toEqual([2, "流れていない: commit していない変更が在る。commit してから流す"]);
  });

  it("reads the table of the base, not the one of the branch", async () => {
    const tree = newTree();
    const base = tree.commit();
    tree.git("rm", "-q", SOURCE);
    tree.write("tools/gate/security-paths.tsv", "docs/**\tx\n");
    tree.commit();
    const r = await start(tree, base);
    expect([r.code, r.first]).toEqual([0, "流した file は無い(流れていない 1 件)"]);
    expect(r.lines).toContain(`- \`${SOURCE}\`: 消した`);
  });

  it("starts at the merge base when the base went on", async () => {
    const tree = newTree();
    tree.commit();
    const branch = tree.git("branch", "--show-current");
    tree.git("switch", "-q", "-c", "other");
    tree.git("rm", "-q", SOURCE);
    const base = tree.commit();
    tree.git("switch", "-q", branch);
    tree.write("a.md", "a\n");
    tree.commit();
    const r = await start(tree, base);
    expect(r.first).toBe("流した file は無い(流れていない 0 件)");
  });

  it("lists only the changed lines, whatever the repository says about how a diff is shown", async () => {
    const tree = newTree();
    tree.withChange();
    tree.write(".gitattributes", "*.ts -diff\n");
    tree.git("config", "diff.external", "false");
    tree.git("config", "color.ui", "always");
    tree.git("config", "diff.interHunkContext", "10");
    const base = tree.commit();
    tree.write(SOURCE, readFileSync(path.join(tree.root, SOURCE), "utf8").replace("export { decide };", "export { decide, decide as check };").replace('"admin"', '"head"'));
    tree.write(OTHER, "export const a = 1;\nexport const b = 2;\n");
    tree.commit();
    const report = reportOf({}, { [SOURCE]: [{ line: 1, status: "Killed" }], [OTHER]: [{ line: 1, status: "Killed" }] });
    const written: string[] = [];
    const code = await main([base], { ...nodeIo(tree.root), run: () => Promise.resolve({ kind: "ended", code: 0, report }), out: (text) => written.push(text) });
    expect(code).toBe(0);
    expect(written.join("").split("\n")).toEqual(expect.arrayContaining([`- \`${SOURCE}\`: 7`, `- \`${OTHER}\`: 2`]));
  });

  it.each(["no-such-branch", "HEAD^{tree}"])("exits with 2 when the base is %s, which is no commit", async (base) => {
    const tree = newTree();
    tree.commit();
    const r = await start(tree, base);
    expect(r.code).toBe(2);
    expect(r.first).toContain("git rev-parse");
  });
});

describe("the command line", () => {
  const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));

  it("runs node cli.ts", () => {
    const child = spawnSync(process.execPath, [cli], { encoding: "utf8" });
    expect([child.status, child.stdout.split("\n")[0], child.stderr]).toEqual([2, "流れていない: base の commit を 1 つ渡す", ""]);
  });

  // Also exercise the entry point in the Vitest worker, where coverage is collected.
  it("passes the arguments and the exit code", async () => {
    const { argv, exitCode } = process;
    try {
      process.argv = [process.execPath, cli];
      vi.spyOn(process.stdout, "write").mockReturnValue(true);
      await import("../cli.ts");
      expect(process.exitCode).toBe(2);
    } finally {
      process.argv = argv;
      process.exitCode = exitCode;
    }
  });

  it("passes on the base that it is given", () => {
    const child = spawnSync(process.execPath, [cli, "no-such-branch"], { encoding: "utf8" });
    expect([child.status, child.stdout]).toEqual([2, "流れていない: git rev-parse no-such-branch が読めない\n"]);
  });

  it("reads a clock that counts milliseconds", async () => {
    const { now } = nodeIo();
    const before = now();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(now() - before).toBeGreaterThan(50);
    expect(now() - before).toBeLessThan(20_000);
  });

  it("runs on this repository", () => {
    expect(existsSync(path.join(nodeIo().root, "architecture.json"))).toBe(true);
  });
});
