import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { rows } from "../rows.table.ts";
import { fixture, runMain } from "./support.ts";
import type { Script } from "./support.ts";

/** The rows whose verdict is read from the results that the command wrote, each with its file of results. */
const READ: readonly (readonly [string, string])[] = [["v3:test", ".build/logs/v3-test.json"], ["v3:db", ".build/logs/v3-db.json"]];

const without = (text: string, from: string, to: string): string => {
  if (!text.includes(from)) throw new Error(`the recorded report does not hold ${from}`);
  return text.replace(from, to);
};
const green = fixture("vitest-green.json");
const oneNotRun = without(green, '"status":"passed","title"', '"status":"skipped","title"');

const ended = (side: string, text: string, code = 0): Script => ({ chunks: ["out\n"], outcome: { kind: "exit", code }, writes: { [side]: text } });

describe("the rows that read results (ST-202)", () => {
  it("are exactly v3:test and v3:db", () => {
    expect(rows.filter((r: { parser: string }) => r.parser === "vitest-json").map((r: { name: string; sideFile?: string }) => [r.name, r.sideFile])).toEqual(READ);
  });

  it.each(READ)("%s exits 1 when the command exits 0 and one test did not run, and says why", async (row: string, side: string) => {
    const { code, fake } = await runMain([row], { script: ended(side, oneNotRun) });
    expect(code).toBe(1);
    const lines = fake.lines().map((l: string) => l.trim());
    expect(lines[0]).toBe(`${row}: failed (exit 0, but not every test ran and passed)`);
    expect(lines).toContain("did not run (skipped)");
    expect(lines.at(-1)).toBe(`log .build/logs/${row.replace(":", "-")}.log`);
  });

  it.each(READ)("%s exits 1 for the same results under CI, where the output is passed through as well", async (row: string, side: string) => {
    const { code, fake } = await runMain([row], { script: ended(side, oneNotRun), env: { CI: "true" } });
    expect(code).toBe(1);
    expect(fake.stdout()).toContain(`${row}: failed (exit 0, but not every test ran and passed)`);
  });

  it.each(READ)("control: %s exits 0 with one line for the same report when that test passed", async (row: string, side: string) => {
    const { code, fake } = await runMain([row], { script: ended(side, green) });
    expect([code, fake.lines().length]).toEqual([0, 1]);
    expect(fake.stdout()).toContain(`${row}: ok, 3 passed, 0 failed, `);
  });

  it.each(READ)("%s exits 1 when the command exits 0 and writes no results", async (row: string) => {
    const { code, fake } = await runMain([row], { script: { chunks: ["out\n"], outcome: { kind: "exit", code: 0 } } });
    expect(code).toBe(1);
    expect(fake.lines().map((l: string) => l.trim())).toContain("report not readable");
  });

  it.each(READ)("%s keeps the exit code of the command when it is not 0", async (row: string, side: string) => {
    const { code, fake } = await runMain([row], { script: ended(side, oneNotRun, 7) });
    expect([code, fake.lines()[0]]).toEqual([7, `${row}: failed (exit 7)`]);
  });
});

/** The body of a test file next to one passing test, and the exit code of the run. A form that vitest itself makes red is not listed. */
const FORMS: readonly (readonly [string, string, 0 | 1])[] = [
  ["two tests that pass", "it('b', () => {});", 0],
  ["a test that is expected to fail, and fails", "it.fails('b', () => { throw new Error('x'); });", 0],
  ["it.skip", "it.skip('b', () => {});", 1],
  ["it.todo", "it.todo('b');", 1],
  ["a test without a body", "it('b');", 1],
  ["it.only", "it.only('b', () => {});", 1],
  ["it.skipIf", "it.skipIf(true)('b', () => {});", 1],
  ["it.runIf", "it.runIf(false)('b', () => {});", 1],
  ["the option skip", "it('b', { skip: true }, () => {});", 1],
  ["a skip while the test runs", "it('b', (context) => { context.skip(); });", 1],
  ["it.skip.each", "it.skip.each([1])('b %i', () => {});", 1],
  ["describe.skip", "describe.skip('g', () => { it('b', () => {}); });", 1],
  ["describe.only", "describe.only('g', () => { it('b', () => {}); });", 1],
  ["describe.todo", "describe.todo('g');", 1],
];

describe("the forms of vitest, through the real command of the row (ST-202)", () => {
  const repository = fileURLToPath(new URL("../../../../", import.meta.url));
  const cli = fileURLToPath(new URL("../cli.ts", import.meta.url));
  let base = "";
  beforeAll(() => { base = mkdtempSync(path.join(tmpdir(), "quiet-results-")); });
  afterAll(() => { rmSync(base, { recursive: true, force: true }); });

  /** A folder with one test file, in which `quiet` starts the vitest of this repository for the row. */
  const run = (name: string, text: string, row = "v3:test"): { code: number | null; out: string } => {
    const root = path.join(base, name.replaceAll(/\W/g, "-"));
    mkdirSync(root);
    symlinkSync(path.join(repository, "node_modules"), path.join(root, "node_modules"));
    writeFileSync(path.join(root, "vitest.v3.config.mts"), "export default { test: { include: ['*.test.ts'], coverage: { thresholds: {} } } };\n");
    writeFileSync(path.join(root, "a.test.ts"), text);
    const env = { ...process.env, CI: "", GITHUB_ACTIONS: "" };
    const { status, stdout } = spawnSync(process.execPath, [cli, row], { cwd: root, env, encoding: "utf8" });
    return { code: status, out: stdout };
  };

  it.each(FORMS)("%s", (name: string, body: string, expected: 0 | 1) => {
    const { code, out } = run(name, `import { describe, it } from "vitest";\ndescribe("first", () => { it("a", () => {}); });\n${body}\n`);
    expect([code, out.split("\n")[0]]).toEqual([expected, expected === 0 ? expect.stringMatching(/^v3:test: ok, 2 passed, 0 failed, /) : "v3:test: failed (exit 0, but not every test ran and passed)"]);
  });

  it.each([["it.skip('b', () => {});", 1, "v3:db: failed (exit 0, but not every test ran and passed)"], ["it('b', () => {});", 0, expect.stringMatching(/^v3:db: ok, 2 passed, 0 failed, /)]])("v3:db reads its own results the same way: %s", (body: string, expected: number, first: unknown) => {
    const { code, out } = run(`db ${expected}`, `import { it } from "vitest";\nit("a", () => {});\n${body}\n`, "v3:db");
    expect([code, out.split("\n")[0]]).toEqual([expected, first]);
  });

  it("a file whose only group is empty and skipped holds no test", () => {
    const { code, out } = run("only an empty group", 'import { describe } from "vitest";\ndescribe.skip("g", () => {});\n');
    expect(code).toBe(1);
    expect(out).toContain("holds no test");
    expect(out).toContain("no test passed");
  });
});
