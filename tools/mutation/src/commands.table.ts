import type { CommandRow } from "../../shared/src/commands.ts";

/*
 * The two packages of Stryker are in the root `devDependencies` with exact versions. To raise them, write the lockfile with
 * versions that are at least 7 days old (`npm install --package-lock-only --ignore-scripts --before=<date>`), look at which
 * other packages changed, and run `npm run deps:check`: without `--before` the lockfile takes versions of the last hours.
 */
export const commands = [
  {
    name: "",
    summary:
      "Runs mutation testing (Stryker) on the TypeScript files of `compiler/`, `packages/` and `conformance/` that the commits from the merge base to HEAD add or change and that `tools/gate/security-paths.tsv` of the base lists, and writes to standard output, in Markdown, the changes that no test turned red (with those that ran out of time), the changed lines that no change starts on, and every listed path that was not run with its reason; exits 0 when at least one file ran, whatever is left, or when there is none to run, and 2 when there are files to run and not one of them did (or the arguments, the table, the diff or the report cannot be read, something is not committed, or HEAD or the tree is another one at the end of the run).",
    args: [{ name: "base", summary: "The commit at the head of the base branch: the table is read from it, and the diff starts at its merge base with HEAD" }],
    when: ["ci", "hand"],
  },
] as const satisfies readonly CommandRow[];
