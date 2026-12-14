import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { repos } from "../collect/__tests__/repo.ts";
import { briefText, judged, pr, tables } from "./judge-repo.ts";

const make = repos();

describe("gate judge checks the command form (ST-56, rule 9)", () => {
  it("exits 1 with one brief-form finding for an unquoted command", () => {
    const repo = make();
    tables(repo);
    const brief = briefText().replace("`git status`", "git status");
    const [base, head] = pr(repo, { brief });
    const result = judged(repo, base, head);
    expect(result.code).toBe(1);
    expect(result.out).toContain("gate brief-form: 1 finding(s)");
    expect(result.out).toContain("gate judge: red");
  });

  it("exits 0 for backquoted commands", () => {
    const repo = make();
    tables(repo);
    const [base, head] = pr(repo);
    const result = judged(repo, base, head);
    expect(result.code).toBe(0);
    expect(result.out).toContain("gate brief-form: green");
    expect(result.out).toContain("gate judge: green");
  });
});

it("keeps brief-run out of judge, local-pass, workflows and hooks (ST-56)", () => {
  for (const file of ["tools/gate/src/judge.ts", "tools/gate/src/local-pass/rows.ts"]) {
    expect(readRoot(file), file).not.toMatch(/\bbrief-run\b/);
  }
  for (const folder of [".github/workflows", ".githooks", "tools/gate/src/pre-commit"]) {
    const root = new URL(`../../../../${folder}/`, import.meta.url);
    for (const entry of readdirSync(root, { recursive: true, withFileTypes: true })) {
      if (entry.isDirectory() || entry.parentPath.split(path.sep).includes("__tests__")) continue;
      const file = path.join(entry.parentPath, entry.name);
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\bbrief-run\b/);
    }
  }
});
