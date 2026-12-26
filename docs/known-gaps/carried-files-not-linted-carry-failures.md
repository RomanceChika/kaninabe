# The files that a carry moves are not read by `v3:lint`, and they fail it: 446 findings

`v3:lint` does not read a file of a part's destination in `tools/gate/fixtures/carry-moves.json` while the file has the same bytes and the same executable bit as its source (`tools/arch/src/lint/carried.ts` derives the list from the table). This is an exception to item 109 of `docs/known-gaps.md` (`v3:lint` reads the files of `packages/` and the like), added by ST-144; `docs/known-gaps.md` is not changed. This exception changes only `v3:lint`: it does not change what the type check or the tests read.

What the exception hides is the lint failures of the destinations of KR-1 to KR-6 once they are carried: 446 findings in all, by rule:

| rule | findings |
|---|---|
| `arch/no-history-comment` | 189 |
| `@typescript-eslint/consistent-type-assertions` | 142 |
| `complexity` | 84 |
| `no-restricted-syntax` | 10 |
| `arch/value-in-sql` | 9 |
| `arch/doc-path-exists` | 7 |
| `@typescript-eslint/no-non-null-assertion` | 4 |
| `arch/file-name` | 1 |

Measured with `eslint --no-inline-config --max-warnings 0 -c tools/arch/src/eslint.config.mjs -f json` (the arguments of `v3:lint`, plus `-f json`, with the exception taken out of the configuration) on `tools compiler packages conformance` of a tree where each file of each source tree of the list (the files tracked by git) was copied by hand to its destination, on the base commit `ac886eaa55510b6056a78e5ebe033fbd2158fed6` with the change of ST-02b, which runs the four cleanliness rules on the tree. At the base commit `2a720d69f8ec3fb762dbe49357816c88409df26d`, before those rules and the rules about SQL ran, the count was 240.

When these findings are paid (fixing the files, or another way) is decided when the plan of v3.1 is made.
