# A file that no row of the table of security paths hits is not noticed

`tools/gate/security-paths.tsv` lists the paths that make a pull request strict. A test asks one thing only, from the rows to the tree: every row has to hit a file, or a path that `architecture.json` has. It says nothing of a file that no row hits. Both reviewers still read every change to such a file. `docs/handoffs/ST-201.md` has the three measures of what belongs in the table, and the paths that it did not read.

- **Why it stays.** The three measures are about what the code does, and a test that reads paths cannot tell.
- **Where it closes.** In the unit that makes every source file outside the tests be hit by a row, or be named, with its reason, as a file that needs none. The change that builds it deletes this file.
