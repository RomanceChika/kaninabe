/** One check of the local pass: its id and the program with its arguments (ST-26, 4.2). */
export interface Row {
  readonly id: string;
  readonly argv: readonly string[];
}

/**
 * The list of checks that `gate local-pass run` runs, as data: the v3 job of CI, so that "one full test run" before a push is this list.
 * `frozen` is completed at run time with the paths of the PR (recognised by its id).
 */
export const ROWS: readonly Row[] = [
  { id: "tree", argv: ["python3", "arch/v3/module-tree-check.py"] },
  { id: "typecheck", argv: ["npm", "run", "v3:typecheck"] },
  { id: "lint", argv: ["npm", "run", "v3:lint"] },
  { id: "test", argv: ["npm", "run", "v3:test"] },
  { id: "arch", argv: ["npm", "run", "v3:arch"] },
  { id: "frozen", argv: ["node", "tools/arch/src/cli.ts", "frozen"] },
  { id: "scripts", argv: ["npm", "run", "test:bin"] },
];
