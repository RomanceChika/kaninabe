# A pull request that moves or deletes a file may be unable to repair its row in the table of security paths

A row of `tools/gate/security-paths.tsv` that hits neither a file nor a path of `architecture.json` is red. The change that brings this about has to repair the row too, but not every kind of pull request may change the table. One example is `frozen-security-fix`: it may change a frozen file, and the table is not in its scope.

- **Until then.** Where neither the row nor the file can be changed, the work stops and is reported. A row is not deleted before its file.
- **Limit.** There are cases that no machine stops and that only the two reviewers see.
- **Where it closes.** When every kind of pull request that may move or delete a file can also repair its row, or has a settled way to have it repaired. The change that completes this deletes this file.
