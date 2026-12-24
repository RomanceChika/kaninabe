import { describe, expect, it } from "vitest";
import { readRoot } from "../../../../shared/src/__tests__/read-root.ts";
import { ROWS } from "../rows.ts";
import type { Row } from "../rows.ts";

/** The job `v3-tree` of a workflow text, as lines: from the line `  v3-tree:` up to the next line of two spaces and a character that is neither a space nor `#`. */
const jobOf = (workflow: string): string[] => {
  const lines = workflow.split("\n");
  const from = lines.indexOf("  v3-tree:");
  if (from < 0) return [];
  const rest = lines.slice(from + 1);
  const end = rest.findIndex((line) => /^ {2}[^ #]/.test(line));
  return end < 0 ? rest : rest.slice(0, end);
};

const NAMES = ["No changed path is of a frozen tree", "The two contract-change inputs through the gate command line", "Every red fixture of the gate through the gate command line, on the real configuration"];

/** The failures of the list against a workflow text (4.2): empty when the list cannot fall behind the job. */
export const listFailures = (workflow: string, rows: readonly Row[]): string[] => {
  const failures: string[] = [];
  const job = jobOf(workflow);
  if (job.length === 0) failures.push("the job v3-tree is not there");
  const steps = job.filter((line) => /^ {6}- /.test(line)).map((line) => line.slice(8));
  const commands = rows.filter((row) => row.id !== "frozen" && row.id !== "scripts").map((row) => `run: ${row.argv.join(" ")}`);
  const once = new Set(["uses: actions/checkout@v4", "uses: actions/setup-node@v4", "run: npm ci --ignore-scripts", ...NAMES.map((n) => `name: ${n}`), ...commands]);
  for (const step of steps) if (!once.has(step)) failures.push(`a step that no row and no fixed step explains: ${step}`);
  for (const wanted of once) {
    const count = steps.filter((step) => step === wanted).length;
    if (count !== 1) failures.push(`${count} step(s) for ${wanted}`);
  }
  return failures;
};

const REAL = readRoot(".github/workflows/ci.yml");
const edit = (change: (job: string[]) => string[]): string => {
  const lines = REAL.split("\n");
  const from = lines.indexOf("  v3-tree:");
  const job = jobOf(REAL);
  return [...lines.slice(0, from + 1), ...change(job), ...lines.slice(from + 1 + job.length)].join("\n");
};

describe("the list of the local pass cannot fall behind the CI job (ST-26, 4.2)", () => {
  it("the real workflow passes with ROWS", () => expect(listFailures(REAL, ROWS)).toEqual([]));
  it("the rows are in the order of the brief, with the ids of the brief", () => {
    expect(ROWS.map((row) => row.id)).toEqual(["tree", "typecheck", "lint", "test", "arch", "frozen", "scripts"]);
    expect(ROWS.map((row) => row.argv.join(" "))).toEqual([
      "python3 arch/v3/module-tree-check.py", "npm run v3:typecheck", "npm run v3:lint", "npm run v3:test", "npm run v3:arch",
      "node tools/arch/src/cli.ts frozen", "npm run test:bin",
    ]);
  });
  it("a run line added to the job fails", () => expect(listFailures(edit((job) => [...job, "      - run: echo more"]), ROWS)).not.toEqual([]));
  it("a name line with a new name fails", () => expect(listFailures(edit((job) => [...job, "      - name: Something new"]), ROWS)).not.toEqual([]));
  it("a uses line with another action fails", () => expect(listFailures(edit((job) => [...job, "      - uses: actions/cache@v4"]), ROWS)).not.toEqual([]));
  for (const command of ["python3 arch/v3/module-tree-check.py", "npm run v3:typecheck", "npm run v3:lint", "npm run v3:test", "npm run v3:arch"]) {
    it(`the command ${command} removed fails`, () => expect(listFailures(edit((job) => job.filter((line) => !line.endsWith(`- run: ${command}`))), ROWS)).not.toEqual([]));
    it(`the command ${command} twice fails`, () => expect(listFailures(edit((job) => [...job, `      - run: ${command}`]), ROWS)).not.toEqual([]));
  }
  it("a row added to the list without a step fails", () => expect(listFailures(REAL, [...ROWS, { id: "more", argv: ["npm", "run", "more"] }])).not.toEqual([]));
  it("a step added to another job does not fail", () => {
    const changed = REAL.replace("  db:\n", "  db:\n    steps:\n      - run: echo more\n");
    expect(changed).not.toBe(REAL);
    expect(listFailures(changed, ROWS)).toEqual([]);
  });
});
