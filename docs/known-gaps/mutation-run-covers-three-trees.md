# The mutation run covers three trees, and no CI job starts it

`tools/mutation` runs Stryker on the changed TypeScript files of `compiler/`, `packages/` and `conformance/` that `tools/gate/security-paths.tsv` lists. Every other listed path is written out as not run, with its reason.

- **What it lets through.** A weak test of a listed file under `tools/`, `framework/` or `legacy/`, or of SQL, a workflow, a table or a shell script, is not shown by this program. A file that only the database tests guard ends as not run too. The controls made by hand stay for all of them.
- **A test that shares a place with others.** Stryker runs the tests of several changes at the same time. A test that writes to a fixed path or listens on a fixed port can then fail because of its neighbour, and a change that no test sees reads as found. No test of the three trees does this today, and no check stops the first one that does.
- **A change taken back while it runs.** The program compares HEAD and the uncommitted changes before and after Stryker runs. A file that is edited after the start and put back before the end is not seen, and the list can then be about the edited text. A path that `.gitignore` names, such as an installed package, is not compared at all.
- **A line that git and the parser count differently.** A file that holds a carriage return alone, U+2028 or U+2029 has other line numbers in the parser than in git, so a changed line can be missing from the lines that need a control made by hand. No file of the three trees holds one today.
- **Nobody is reminded.** No CI job starts the program, so a strict pull request can be merged without its list.
- **Where it closes.** The last point closes with the workflow that starts the program (ST-216). For the first point, the trees are reconsidered after the first five pull requests that used it.
