import type { CommandRow, OutsideRow } from "./shared/src/commands.ts";

const none: CommandRow["args"] = [];
const rootOption = { name: "--root", summary: "the root of the product, the directory of product.md (default: searched upward from the place the command is called from)", value: "path" } as const;
const handedOn = (program: string): CommandRow["args"] => [{ name: "options", summary: `options and arguments handed on to ${program}`, optional: true, repeat: true }];
const setupOptions = [
  { name: "--bin-dir", summary: "where the tools go", value: "dir" },
  { name: "--words", summary: "the word list file", value: "file" },
  { name: "--owner", summary: "the repository owner", value: "name" },
  { name: "--no-hooks", summary: "installs the tools only" },
  { name: "--no-path-check", summary: "does not require the installed tools to be first on PATH" },
] as const;
const headOption = (what: string): { name: string; summary: string; value: string } => ({ name: "--head", summary: what, value: "sha" });

/**
 * The tools outside the programs of `tools/` (tool-interface.md): the scripts, the hooks, `bin/`, the root `package.json`
 * scripts and the programs elsewhere that a hook, a workflow or another tool starts. Frozen ones have a row too; they are not changed.
 * A name is a path from the root or a key of the root `scripts`; the check `outside-table` refuses a key that is also a tracked path.
 */
export const outside = [
  // .githooks/
  {
    name: ".githooks/commit-msg",
    summary: "Builds the commit that is about to be made as an object that no ref names and judges it: the scan of the word list and of the generic rules (`scan-public.sh`), then its form, identity and message keys (`gate commit-identity`).",
    args: [{ name: "message file", summary: "the path of the file that holds the message (git gives it)" }],
    when: ["commit"],
  },
  { name: ".githooks/pre-commit", summary: "Scans the staged content for secrets (gitleaks), asks for Node.js 24 and the installed dependencies, then runs `gate pre-commit`.", args: none, when: ["commit"] },
  {
    name: ".githooks/pre-push",
    summary: "Refuses the push of a tag (a deletion too) and of any ref outside refs/heads/*, of an object that is not the checked-out commit, of a head without a content review record that names it and the range id the push has now, and of a head that `gate local-pass check` does not pass; a branch deletion passes. Then runs `push-gate.sh` in words mode over the commits that the destination does not have.",
    args: [
      { name: "remote", summary: "the name of the remote (git gives it; the hook asks the destination by the URL, not by this name)" },
      { name: "url", summary: "the URL of the destination (git gives it)" },
    ],
    when: ["push"],
  },
  // bin/
  {
    name: "bin/kaninabe.mjs",
    summary: "Starts a command of the framework on a product (the verifier, the generator and the other programs that its usage lists), or installs the framework's dependencies.",
    args: [
      { name: "command", summary: "setup, or a command of the framework (not needed with `--help`)", optional: true },
      { name: "arguments", summary: "options and arguments of that command; for verify, a path among them is read from the place the command is typed in and must lie inside the product root", optional: true, repeat: true },
    ],
    options: [
      { name: "--root", summary: "the directory that holds product.md (for a command of the framework; `setup` refuses it)", value: "product-root" },
      { name: "--help", summary: "in the place of the command, or after `setup`: prints the usage (also as `-h`)" },
    ],
    when: ["product", "hand"],
  },
  // arch/v3/
  {
    name: "arch/v3/module-tree-check.py",
    summary: "Checks the shape of the module tree table; exit 1 on any violation.",
    args: [{ name: "path", summary: "the table to check (default: the module tree table)", optional: true }],
    when: ["commit", "ci", "hand"],
  },
  // scripts/
  {
    name: "scripts/check-basis-record.sh",
    summary: "Checks the basis record of a pull request body against the commits of the change.",
    args: none,
    options: [
      { name: "--body", summary: "the pull request body", value: "file" },
      headOption("the head commit"),
      { name: "--base", summary: "the tip of the base branch", value: "sha" },
      { name: "--repo", summary: "the repository the links must point to", value: "owner/repo" },
      { name: "--pr", summary: "the number of the pull request", value: "number" },
      { name: "--list", summary: "the list of the basis rule of the base", value: "file" },
    ],
    when: ["product"],
  },
  { name: "scripts/check-import-fence.mjs", summary: "Checks who may import whom, from the import specifiers of the TypeScript syntax tree.", args: none, when: ["commit", "ci", "hand"] },
  {
    name: "scripts/check-review-record.sh",
    summary: "Checks the review record in a pull request body against a head commit.",
    args: [
      { name: "body-file", summary: "the pull request body" },
      { name: "head-sha", summary: "the head commit" },
    ],
    options: [{ name: "--emit", summary: "writes the values of the basis lines when the verdict is matches", value: "file" }],
    when: ["hand", "product"],
  },
  {
    name: "scripts/check-workflows.mjs",
    summary: "Checks that the workflow files of a head keep the required check and the table of privileged workflows.",
    args: none,
    options: [
      headOption("the head commit whose workflow files are read from git"),
      { name: "--contexts", summary: "the table of required checks", value: "file" },
      { name: "--privileged", summary: "the table of privileged workflows", value: "file" },
    ],
    when: ["ci", "product"],
  },
  {
    name: "scripts/classify-paths.sh",
    summary: "Classifies paths as basis, generated or implementation by a basis list.",
    args: none,
    options: [
      { name: "--list", summary: "the basis list", value: "file" },
      { name: "--paths", summary: "a file of NUL-terminated paths", value: "file" },
      { name: "--range", summary: "the paths changed between two commits (two values)", value: "a b" },
      { name: "--out", summary: "writes one class and path per line", value: "file" },
      { name: "--quiet", summary: "prints no line per path: the count line, and the line of a failed `--require`" },
      { name: "--require", summary: "fails when a path has the class implementation (basis-only) or the class basis (no-basis); a generated path fails neither, and any fails nothing", value: "basis-only|no-basis|any" },
    ],
    when: ["hand", "product"],
  },
  {
    name: "scripts/neutral-git.sh",
    summary: "Runs git commands in a throwaway repository without any configuration (sourced by push-range.sh, push-gate.sh, scan-public.sh and scan-rules.sh).",
    args: none,
    when: ["commit", "push", "ci", "hand", "product"],
  },
  {
    name: "scripts/push-gate.sh",
    summary: "Runs every check that must be green before commits are pushed to a public repository.",
    args: none,
    options: [
      { name: "--mode", summary: "words (with the word list) or general", value: "words|general" },
      headOption("the commit that is pushed"),
      { name: "--list-id", summary: "the id of the commit list the range id was computed from", value: "id" },
      { name: "--base", summary: "scans the commits after this one", value: "sha" },
      { name: "--not-on", summary: "scans the commits that none of these commits has", value: "sha,sha..." },
      { name: "--all", summary: "scans every commit reachable from the head" },
    ],
    when: ["push", "ci"],
  },
  {
    name: "scripts/push-range.sh",
    summary: "Prints the commits that a push puts in front of the scans, and the range id to record for the review.",
    args: [
      { name: "remote", summary: "a remote name or a URL" },
      { name: "remote sha", summary: "a commit the destination had for the ref; it is used only when the destination still says it has it", optional: true, repeat: true },
    ],
    options: [{ name: "--gate-args", summary: "prints the arguments for push-gate.sh, the range id and the count" }, headOption("the commit that is pushed")],
    when: ["push", "hand", "product"],
  },
  { name: "scripts/range-id.sh", summary: "Computes the list id and the range id of a push (sourced by the pre-push hook, push-range.sh and push-gate.sh).", args: none, when: ["push", "ci", "hand", "product"] },
  { name: "scripts/repo-context.sh", summary: "Reads the git directory and the top of the work tree once (sourced by push-range.sh, push-gate.sh and scan-public.sh).", args: none, when: ["commit", "push", "ci", "hand", "product"] },
  {
    name: "scripts/scan-pr-text.sh",
    summary: "Scans a text of a pull request for attribution lines, local paths, the shapes of keys and of mail addresses, and, when SCAN_WORDS_FILE names a word list, for its words.",
    args: [{ name: "file", summary: "the text to scan" }],
    when: ["ci", "hand", "product"],
  },
  {
    name: "scripts/scan-public.sh",
    summary: "Scans the commits of a range for the patterns of the word list and for the generic rules, which hold without a word list; prints counts and places, never a line.",
    args: [{ name: "base", summary: "scans the commits after this one (default: every commit reachable from HEAD)", optional: true }],
    options: [
      { name: "--revs", summary: "scans exactly the commits that `git rev-list` names for the arguments that follow", value: "rev-list arguments..." },
      { name: "--inside-clean-env", summary: "as the first argument: the mark of the second start, which the script gives itself when it starts again in a clean environment; no caller writes it" },
    ],
    when: ["commit", "push", "ci"],
  },
  { name: "scripts/scan-rules.sh", summary: "Holds the scan rules of the public scans (sourced by scan-public.sh and scan-pr-text.sh).", args: none, when: ["commit", "push", "ci", "hand", "product"] },
  {
    name: "scripts/setup-dev-env.sh",
    summary: "Installs the scanners at pinned versions and sets the hook path of the repository.",
    args: none,
    options: setupOptions,
    when: ["hand", "ci"],
  },
  {
    name: "scripts/strip-pr-signature.sh",
    summary: "Removes the signature block that a writing service adds to a pull request body.",
    args: [
      { name: "in", summary: "the body as stored" },
      { name: "out", summary: "where the cleaned body is written" },
    ],
    when: ["ci", "hand", "product"],
  },
  // the root package.json scripts
  { name: "arch", wraps: "arch", when: ["hand"] },
  {
    name: "book",
    summary: "Runs the generator of the handbook of the legacy tools.",
    args: none,
    options: [
      { name: "--out", summary: "writes under this directory (needed, when the handbook is written, for a product that has an implementation tree; not with `--check`)", value: "dir" },
      { name: "--check", summary: "writes nothing and compares the output with the handbook that `generate` wrote" },
      rootOption,
    ],
    when: ["hand"],
  },
  { name: "build:framework", summary: "Builds the runtime and the adapters and records the freshness of the build.", args: none, when: ["install", "hand"] },
  { name: "check:exports", summary: "Checks the exports of the runtime and the adapters.", args: handedOn("npm"), when: ["hand"] },
  { name: "check:exports:write", summary: "Writes the exports record of the runtime and the adapters.", args: none, when: ["hand"] },
  {
    name: "check:exposure",
    summary: "Asks the hosted API which schemas it exposes and compares them with the specification.",
    args: none,
    options: [
      { name: "--url-env", summary: "the name of the environment variable that holds the URL of the hosted API", value: "name" },
      { name: "--key-env", summary: "the name of the environment variable that holds its public key", value: "name" },
      { name: "--timeout-ms", summary: "how long an answer is waited for", value: "milliseconds" },
      rootOption,
    ],
    when: ["hand"],
  },
  { name: "check:fence", summary: "Runs scripts/check-import-fence.mjs.", args: none, when: ["commit", "ci", "hand"] },
  {
    name: "deps:check",
    summary: "Checks the dependencies of every lockfile under the root of the product against the registry.",
    args: none,
    options: [
      { name: "--sbom", summary: "writes the software bill of materials after the check" },
      { name: "--ship-gate", summary: "judges by the rules of the gate of a shipment (legacy/spec-tools/lib/deps/ship-gate.ts), which turn red a waiting-time warning and most parts that were not checked" },
      { name: "--complete", summary: "judges as a complete run: every part that was not checked is red" },
      { name: "--fresh", summary: "runs no check and answers whether the record of the last run, whatever it was, is of a complete green run, recent, and of the lockfiles of now" },
      rootOption,
    ],
    when: ["hand"],
  },
  {
    name: "deps:check:gate",
    summary: "Runs the check of `deps:check` with `--ship-gate`, without the installed dependencies.",
    args: none,
    options: [{ name: "--sbom", summary: "writes the software bill of materials after the check" }, { name: "--fresh", summary: "as for `deps:check`" }, rootOption],
    when: ["hand"],
  },
  { name: "deps:check:offline", summary: "Checks the lockfiles under the root of the product without the registry.", args: none, options: [rootOption], when: ["hand"] },
  { name: "docs:build", summary: "Builds the documentation site.", args: handedOn("npm"), when: ["hand"] },
  {
    name: "generate",
    summary: "Generates documents and parts of the implementation from the specifications.",
    args: none,
    options: [
      { name: "--base", summary: "shows in the chapters what changed since this commit (a reading that is not committed)", value: "ref" },
      { name: "--check", summary: "writes nothing, as `generate:check`" },
      rootOption,
    ],
    when: ["hand"],
  },
  {
    name: "generate:check",
    summary: "Checks that the generated files are what the specifications generate now.",
    args: none,
    options: [{ name: "--base", summary: "as for `generate`", value: "ref" }, rootOption],
    when: ["hand"],
  },
  { name: "hooks:install", summary: "Runs scripts/setup-dev-env.sh.", args: none, options: setupOptions, when: ["hand"] },
  { name: "lint:framework", summary: "Lints the runtime, the adapters and the lint configuration.", args: handedOn("npm"), when: ["commit", "ci", "hand"] },
  { name: "lint:spec-tools", summary: "Lints the legacy tools.", args: [{ name: "options", summary: "options handed on to eslint", optional: true, repeat: true }], when: ["ci", "hand"] },
  { name: "prepare", summary: "Builds the framework packages after an install.", args: handedOn("npm"), when: ["install"] },
  { name: "quiet", wraps: "quiet", when: ["hand"] },
  {
    name: "samples:db",
    summary: "Runs the samples against a database; a started local environment is asked for, whatever samples are named.",
    args: [{ name: "sample", summary: "the name of a sample to run (default: all the samples; one without a data table runs the wiring stage only)", optional: true, repeat: true }],
    options: [{ name: "--no-restore", summary: "does not bring the database back to the form of the repository after the run" }, rootOption],
    when: ["ci", "hand"],
  },
  { name: "secrets:scan", summary: "Scans the work tree for secrets with gitleaks.", args: handedOn("gitleaks"), when: ["hand"] },
  {
    name: "spec:diff",
    summary: "Prints the difference of two states of the specifications.",
    args: none,
    options: [
      { name: "--base", summary: "the earlier state to compare with", value: "ref" },
      { name: "--head", summary: "the later state (default: the work tree)", value: "ref" },
      { name: "--out", summary: "writes the text to this file too", value: "path" },
      { name: "--help", summary: "prints the usage" },
      rootOption,
    ],
    when: ["hand"],
  },
  { name: "test:bin", summary: "Runs every test of `tests/` (`tests/**/*.test.mjs`): the scripts, the documents, the gate of a pull request, the list of classes, the entry.", args: handedOn("node --test"), when: ["ci", "hand"] },
  { name: "test:spec-tools", summary: "Runs the tests of the legacy tools.", args: none, when: ["ci", "hand"] },
  { name: "test:unit", summary: "Runs the unit tests of the framework with coverage.", args: handedOn("vitest"), when: ["ci", "hand"] },
  { name: "typecheck:framework", summary: "Type-checks the runtime and the adapters.", args: handedOn("npm"), when: ["commit", "ci", "hand"] },
  { name: "typecheck:spec-tools", summary: "Type-checks the legacy tools.", args: [{ name: "options", summary: "options handed on to tsc", optional: true, repeat: true }], when: ["ci", "hand"] },
  { name: "v3:arch", summary: "Runs `arch check` through quiet.", args: none, when: ["commit", "ci", "hand"] },
  { name: "v3:db", summary: "Runs the tests of the v3 tree that need a PostgreSQL server (`*.db.test.ts`) through quiet, on the server that `V3_DB_URL` and `V3_DB_MAJOR` name.", args: [{ name: "options", summary: "options and arguments handed on to vitest through quiet, which refuses those that its row fixes (the reporters, the output file, the root, the configuration and the mode)", optional: true, repeat: true }], when: ["hand"] },
  { name: "v3:lint", summary: "Runs the failing lint of the v3 tree (the rows of `tools/lint-limits.table.ts` whose effect is `fail`, and the SQL rules of `tools/lint`) through quiet, which hands no extra argument on.", args: none, when: ["ci", "hand"] },
  { name: "v3:test", summary: "Runs the tests of the v3 tree with coverage through quiet.", args: [{ name: "options", summary: "options and arguments handed on to vitest through quiet, which refuses those that its row fixes (the reporters, the output file, the root and the configuration)", optional: true, repeat: true }], when: ["ci", "hand"] },
  { name: "v3:typecheck", summary: "Type-checks the v3 tree through quiet.", args: handedOn("tsc through quiet"), when: ["commit", "ci", "hand"] },
  {
    name: "verify",
    summary: "Verifies the specifications and traces them to the tests.",
    args: [{ name: "path", summary: "the tree of domain specifications to verify (default: the one that product.md declares); with a path, the root of the product is searched upward from that path and `--root` does not decide it", optional: true }],
    options: [
      { name: "--fail-on-unclassified", summary: "exits 1 when a warning is not in the ledger" },
      { name: "--implemented-base", summary: "the product.md to compare the implemented range with", value: "product.md" },
      { name: "--list-out-of-scope", summary: "prints the names of the specifications outside the implemented range" },
      rootOption,
    ],
    when: ["commit", "ci", "hand"],
  },
] as const satisfies readonly OutsideRow[];
