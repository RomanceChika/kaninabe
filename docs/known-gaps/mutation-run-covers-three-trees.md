# The mutation run covers three trees, and no CI job starts it

`tools/mutation` runs Stryker on the changed TypeScript files of `compiler/`, `packages/` and `conformance/` that `tools/gate/security-paths.tsv` lists. Every other listed path is written out as not run, with its reason.

- **What it lets through.** A weak test of a listed file under `tools/`, `framework/` or `legacy/`, or of SQL, a workflow, a table or a shell script, is not shown by this program. A file that only the database tests guard ends as not run too. The controls made by hand stay for all of them.
- **Nobody is reminded.** No CI job starts the program, so a strict pull request can be merged without its list.
- **Where it closes.** The second point closes with the workflow that starts the program (ST-216). For the first, the trees are reconsidered after the first five pull requests that used it.
