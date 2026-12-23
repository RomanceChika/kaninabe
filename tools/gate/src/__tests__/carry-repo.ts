import { createHash } from "node:crypto";
import { appendFileSync, chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { CARRY_LIST } from "../carry/list.ts";
import { REPOSITORY, RECORD } from "../collect/__tests__/repo.ts";
import type { Repo } from "../collect/__tests__/repo.ts";
import { BRIEF, tables, withScope } from "./judge-repo.ts";

// Support of the tests of `gate carry` through `gate judge`: a repository with a carry PR, made with real git (brief GT-1, item 8.1).

/** The one-file move KR-1 and the two-part move KR-4 of the real list. */
export const ONE = { from: "framework/adapters/postgrest/testing/closed-surface.mts", to: "tools/closed-surface/closed-surface.mts" } as const;
export const LOCAL = { from: "framework/runtime/testing/local", to: "packages/testkit/local" } as const;
export const PG = { from: "framework/runtime/testing/pg", to: "packages/testkit/pg" } as const;

/** A file: its text, and whether it is executable. */
export type Put = string | { readonly text: string; readonly exec: true };

const SCOPE = ["## 4. Scope", "", "- may change: `tools/closed-surface/**`, `packages/testkit/**`", "- must not change: none", "- named:", "", "| path | change | why named |", "|---|---|---|", `| ${BRIEF} | add | the brief |`, `| ${RECORD} | add | the record |`].join("\n");

/** Writes the files into the work tree (an executable file gets the mode 755 on disk) without committing. */
export const put = (repo: Repo, files: Readonly<Record<string, Put | null>>): void => {
  for (const [name, value] of Object.entries(files)) {
    const target = path.join(repo.dir, name);
    if (value === null) {
      rmSync(target, { force: true });
      continue;
    }
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, typeof value === "string" ? value : value.text);
    if (typeof value !== "string") chmodSync(target, 0o755);
  }
};

/** The tables of the base, and the real list of carry moves (not tracked, as in a checkout of the base). */
export const carryTables = (repo: Repo): void => {
  appendFileSync(path.join(repo.gitDir, "info", "exclude"), "tools/gate/src/carry/\n");
  tables(repo, { [CARRY_LIST]: readRoot(CARRY_LIST) });
};

const link = (n: number): string => `https://github.com/${REPOSITORY}/pull/7#issuecomment-${n}`;
const recordText = (rounds: readonly object[]): string => `${JSON.stringify({ record: 1, id: "ST-99", unit: "ST-99", kind: "carry", rounds }, null, 1)}\n`;

/**
 * A carry PR: the base holds the `base` files; the PR adds the brief, the record and the `head` files in one commit, and then the
 * rounds that clear the review record. Returns the base and the head. Nothing but the move can make any gate red.
 */
export const carryPr = (repo: Repo, base: Readonly<Record<string, Put | null>>, head: Readonly<Record<string, Put | null>>): [string, string] => {
  put(repo, { "base.txt": "b\n", ...base });
  const from = repo.commit();
  const text = withScope(SCOPE, "carry");
  const digest = createHash("sha256").update(text).digest("hex");
  const briefRounds = ["reviewer-a", "reviewer-b"].map((role) => ({ scope: "brief", role, verdict: "clear", brief: digest }));
  put(repo, { [BRIEF]: text, [RECORD]: recordText(briefRounds), ...head });
  const moved = repo.commit();
  const rounds = [
    ...briefRounds,
    { scope: "full", role: "reviewer-a", verdict: "clear", commit: moved },
    { scope: "full", role: "reviewer-b", verdict: "clear", commit: moved, answer: link(11) },
    { scope: "intent", role: "reviewer-b", verdict: "clear", commit: moved, answer: link(12) },
  ];
  put(repo, { [RECORD]: recordText(rounds) });
  return [from, repo.commit()];
};
