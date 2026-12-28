/** One check that a plan may name in `done_when`: its id, the program with its arguments, and whether it takes a path (added as the last argument). */
export interface Check {
  readonly id: string;
  readonly argv: readonly [string, ...string[]];
  readonly target: "none" | "needed";
}

/** Every check that a plan may name. A check without a command that the tree holds has no row, so a plan cannot name it. */
export const checks: readonly Check[] = [
  { id: "v3:arch", argv: ["npm", "run", "v3:arch", "--ignore-scripts"], target: "none" },
  { id: "v3:typecheck", argv: ["npm", "run", "v3:typecheck", "--ignore-scripts"], target: "none" },
  { id: "v3:lint", argv: ["npm", "run", "v3:lint", "--ignore-scripts"], target: "none" },
  { id: "v3:test", argv: ["npm", "run", "v3:test", "--ignore-scripts"], target: "none" },
  { id: "v3:db", argv: ["npm", "run", "v3:db", "--ignore-scripts"], target: "none" },
  { id: "test:bin", argv: ["npm", "run", "test:bin", "--ignore-scripts"], target: "none" },
  { id: "verify", argv: ["npm", "run", "verify", "--ignore-scripts", "--", "--fail-on-unclassified"], target: "none" },
  { id: "tree", argv: ["python3", "arch/v3/module-tree-check.py"], target: "none" },
  { id: "vitest", argv: ["npx", "vitest", "run", "-c", "vitest.v3.config.mts"], target: "needed" },
];
