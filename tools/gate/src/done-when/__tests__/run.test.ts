import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checks } from "../checks.table.ts";
import { doneWhen } from "../run.ts";
import { GATE_USAGE } from "../../__tests__/usage.ts";
import { BRIEF_FILE, PLAN_FILE, unitBrief, unitPlan } from "../../__tests__/judge-repo.ts";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { repos } from "../../collect/__tests__/repo.ts";
import { realLocal } from "../../local-pass/local.ts";
import { main } from "../../main.ts";
import { nodeIo } from "../../node-io.ts";

const make = repos();
const RUNNERS = ["vitest.v3.config.mts", "tsconfig.base.json", "tools/tsconfig.json", "legacy/spec-tools/package.json", "tools/arch/src/eslint.config.mjs", "tools/quiet/src/cli.ts", "tools/quiet/src/rows.table.ts"];
const packageOf = (more: Record<string, string>): string => JSON.stringify({ scripts: { "v3:test": "echo ran", "v3:lint": "exit 3", ...more } });
/** A tree whose npm scripts stand for the checks: `v3:test` prints a line and `v3:lint` fails. Its `vitest` prints its words. */
const run = async (plan: string, words: readonly string[] = ["ST-99"], brief: string | null = unitBrief(), after: Record<string, string> = {}) => {
  const repo = make();
  repo.commit({
    [BRIEF_FILE]: brief, [PLAN_FILE]: plan, "README.md": "r\n", "tools/gate/src/a.ts": "", "plan/pbis.yaml": "pbis:\n  - issue: 1\n    title: The gate\n", "arch/v3/interfaces.md": "# Book\n",
    "package.json": packageOf({}), ...Object.fromEntries(RUNNERS.map((file) => [file, "{}\n"])),
  });
  repo.git("update-ref", "refs/remotes/origin/dev", "HEAD");
  if (Object.keys(after).length > 0) repo.commit(after);
  mkdirSync(path.join(repo.dir, "node_modules/.bin"), { recursive: true });
  writeFileSync(path.join(repo.dir, "node_modules/.bin/vitest"), '#!/bin/sh\necho "$@"\n', { mode: 0o755 });
  const out: string[] = [];
  const io = { ...nodeIo(repo.dir), out: (line: string) => void out.push(line) };
  const code = await main(["done-when", ...words], io, undefined, realLocal(repo.dir, process.env), undefined, undefined, doneWhen);
  return { code, out, dir: repo.dir };
};

describe("gate done-when", () => {
  it("runs each check of the plan, writes its output to a log, and is red when one is, though a later one is green", async () => {
    const { code, out, dir } = await run(unitPlan().replace("check: v3:test", "check: v3:lint\n  - check: v3:test"));
    expect(out.slice(1)).toEqual(["done_when[0] v3:lint red 3 .build/logs/done-when/ST-99/0.log", "done_when[1] v3:test green 0 .build/logs/done-when/ST-99/1.log"]);
    expect(readFileSync(path.join(dir, ".build/logs/done-when/ST-99/1.log"), "utf8")).toContain("ran\n");
    expect(code).toBe(1);
  });

  it.each([{ "package.json": packageOf({ "v3:test": "echo other" }) }, { "package.json": packageOf({ "prev3:test": "echo before" }) }, { "package.json": packageOf({ "postv3:test": "echo after" }) }, ...[".npmrc", "legacy/spec-tools/.npmrc"].map((file) => ({ [file]: "script-shell=/bin/true\n" })), ...RUNNERS.map((file) => ({ [file]: "" }))])("does not run a check whose scripts are not those of the base: %j", async (after) => {
    const { code, out } = await run(unitPlan(), undefined, undefined, after);
    expect(out.slice(1)).toEqual(["done_when[0] v3:test red: not run, its definition is not that of the base"]);
    expect(code).toBe(1);
  });

  it("does not run a check whose file is not that of the base", async () => {
    const plan = unitPlan().replace("check: v3:test", "check: tree\n  - check: vitest\n    target: tools/gate/src/a.ts");
    const { out } = await run(plan, undefined, undefined, { "arch/v3/module-tree-check.py": "", "vitest.v3.config.mts": "export default {}\n" });
    expect(out.slice(1).map((line) => line.split(":")[0])).toEqual(["done_when[0] tree red", "done_when[1] vitest red"]);
  });

  it.each([`${unitPlan()}facts: []\n`, unitPlan().replace("questions: []", "questions:\n  - at: goal[0]")])("runs nothing for a plan that is not of the form, or holds a question: %j", async (plan) => {
    const { code, out } = await run(plan);
    expect(code).toBe(2);
    expect(out.join("\n")).not.toContain("done_when[0]");
  });

  it("gives the check that takes a path the path of the plan", async () => {
    const target = "tools/gate/src/a.ts";
    const { code, out, dir } = await run(unitPlan().replace("check: v3:test", `check: vitest\n    target: ${target}`));
    expect(out[1]).toBe("done_when[0] vitest green 0 .build/logs/done-when/ST-99/0.log");
    expect(readFileSync(path.join(dir, ".build/logs/done-when/ST-99/0.log"), "utf8")).toBe(`run -c vitest.v3.config.mts ${target}\n`);
    expect(code).toBe(0);
  });

  it("runs nothing without a brief, a tree of git or the interface of the processes", async () => {
    expect(await run(unitPlan(), ["ST-99"], null)).toMatchObject({ code: 2, out: [expect.stringContaining("plan/briefs/ST-99.yaml")] });
    const out: string[] = [];
    const io = { ...nodeIo(tmpdir()), out: (line: string) => void out.push(line) };
    expect(await main(["done-when", "ST-99"], io, undefined, realLocal(tmpdir(), process.env), undefined, undefined, doneWhen)).toBe(2);
    expect(out).toEqual(["gate: could not run (cannot determine work tree root)"]);
    expect(main(["done-when", "ST-99"], io)).toBe(2);
  });

  it.each([[[]], [["ST-99", "x"]], [["../ST-99"]]])("prints the usage for %j", async (words) => {
    expect(await run(unitPlan(), words)).toMatchObject({ code: 2, out: GATE_USAGE });
  });
});

it("every check of the table is a script of the root or a file that is there", () => {
  const scripts = Object.keys(JSON.parse(readRoot("package.json")).scripts);
  for (const { argv } of checks) {
    const [program, first, name] = argv;
    if (program === "npm") expect([scripts.includes(String(name)), argv.includes("--ignore-scripts")]).toEqual([true, true]);
    if (program === "python3") expect(readRoot(String(first))).not.toBe("");
  }
});
