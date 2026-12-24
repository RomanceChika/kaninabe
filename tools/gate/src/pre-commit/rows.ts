/**
 * One check of the commit hook (ST-40, 4.2): its id, the program with its arguments, and when it is selected. `when` is `always` or a
 * list of globs (the syntax of `glob.ts`): the row is selected when a staged path matches one of them. `headOnly` marks the rows that a
 * commit without implementation skips: a commit that stages no path of the class `implementation` and stages test code (the test-first commit), or a definition
 * table of the tools (`tools/<n>/src/commands.table.ts`, `tools/outside.table.ts`) without the root `package.json`: it can be red there for the reason "not built yet".
 */
export interface Row {
  readonly id: string;
  readonly argv: readonly string[];
  readonly when: "always" | readonly string[];
  readonly headOnly?: boolean;
}

const CODE = [
  "tools/**", "compiler/**", "packages/**", "conformance/**", "arch/v3/**", "architecture.json", "package.json", "package-lock.json",
  "tsconfig.json", "tsconfig.base.json", "vitest.v3.config.mts", "vitest.v3.aliases.json",
] as const;
/**
 * The places of the tools outside `tools/` (tool-interface.md). The paths that a row of `outside` names elsewhere need no glob of their own while they lie
 * under `CODE`; the test of this table reads `outside` and fails when a path of a row selects no `arch` row (the gate does not import `outside`: its copy in a
 * pull-request run holds `tools/gate` and `tools/shared` only).
 */
const OUTSIDE = ["scripts/**", ".githooks/**", "bin/**"] as const;
const DOCS = ["docs/**", "AGENTS.md", "CLAUDE.md"] as const;
const ROOT = ["package.json", "package-lock.json"] as const;

/**
 * The checks of the commit hook, in this order. A check that can be judged without running the code under test is a row; a test that runs
 * the code it judges (the unit tests, the tests that start the scripts) is not one: it stays with the local pass and with CI. No row is
 * selected by a path under `legacy/` or `framework/`: `frozen` refuses such a path, and nothing is gained by running the checks of those
 * trees beside that refusal (a change of the root lockfile selects the framework rows through `ROOT`).
 */
export const ROWS: readonly Row[] = [
  { id: "frozen", argv: ["node", "tools/arch/src/cli.ts", "frozen"], when: "always" },
  {
    id: "documents",
    argv: ["node", "--test", "tests/playbook-ledger/*.test.mjs", "tests/slot-ledger/*.test.mjs", "tests/rule-hierarchy/*.test.mjs"],
    when: "always",
  },
  { id: "tree", argv: ["python3", "arch/v3/module-tree-check.py"], when: ["arch/v3/**"] },
  { id: "arch", argv: ["npm", "run", "v3:arch"], when: [...CODE, ...OUTSIDE], headOnly: true },
  { id: "types", argv: ["npm", "run", "v3:typecheck"], when: CODE, headOnly: true },
  { id: "verify", argv: ["npm", "run", "verify", "--", "--fail-on-unclassified"], when: [...DOCS, ...ROOT, ".claude/skills/**"] }, // the term scan of `verify` reads `.claude/skills` as prose
  { id: "workflows", argv: ["actionlint", "-no-color", "-shellcheck=", "-pyflakes="], when: [".github/**"] },
  {
    id: "workflow-table",
    argv: ["node", "--test", "tests/pr-gate/privileged-workflows.test.mjs"],
    // the harness of that test cuts its detector out of no-pipes.test.mjs
    when: [
      ".github/**", "scripts/check-workflows.mjs", "scripts/privileged-workflows.tsv", "scripts/required-contexts.tsv",
      "tests/pr-gate/privileged-workflows.test.mjs", "tests/pr-gate/harness.mjs", "tests/push-gate/no-pipes.test.mjs",
    ],
  },
  { id: "script-text", argv: ["node", "--test", "tests/push-gate/no-pipes.test.mjs"], when: [".githooks/**", "scripts/**", "tests/push-gate/no-pipes.test.mjs"] },
  { id: "fence", argv: ["npm", "run", "check:fence"], when: ["tests/**", "scripts/**", ...ROOT] },
  { id: "framework-types", argv: ["npm", "run", "typecheck:framework"], when: ROOT },
  { id: "framework-lint", argv: ["npm", "run", "lint:framework"], when: ROOT },
];

/**
 * The paths that a PR may change and that select no row besides the two `always` rows, each with its reason. A path allowed by the freeze
 * list of `architecture.json` must match a glob of a row or of this list: the test of the table keeps that.
 */
export const NONE: readonly string[] = [
  "records/**", // the shape of a record is its own check (step 4 of the command)
  "labs/**", "samples/**", "plan/**", // data: no static check reads them today
  "basis-paths.tsv", "vitest.config.mts", // judged by tests that run code: the local pass and CI
  "bindings.yaml", // read by the row `documents`, which runs always, and by the gate
  "templates/workflows/ci.product.yml", // a template that a product copies: no check of this tree reads it (the file is added by ST-28b-1)
  ".gitignore", // read by the row `documents`, which runs always: the slot-ledger test asks git what is ignored
];
