# The files that a carry moves are not read by `v3:lint`, and they fail it: 240 findings

`v3:lint` does not read a file of a part's destination in `tools/gate/fixtures/carry-moves.json` while the file has the same bytes and the same executable bit as its source (`tools/arch/src/lint/carried.ts` derives the list from the table). This is an exception to item 109 of `docs/known-gaps.md` (`v3:lint` reads the files of `packages/` and the like), added by ST-144; `docs/known-gaps.md` is not changed. This exception changes only `v3:lint`: it does not change what the type check or the tests read (the type check reads only what the `include` of each `tsconfig.json` names, so some carried files, such as the `.mts` and `.mjs` files, are not read by it).

What the exception hides is the lint failures of the destinations of KR-1 to KR-6 once they are carried: 240 findings in all, by rule:

| rule | findings |
|---|---|
| `@typescript-eslint/consistent-type-assertions` | 142 |
| `complexity` | 84 |
| `no-restricted-syntax` | 10 |
| `@typescript-eslint/no-non-null-assertion` | 4 |

Measured with `eslint --no-inline-config --max-warnings 0 -c tools/arch/src/eslint.config.mjs -f json` (the arguments of `v3:lint`, plus `-f json`) on `tools compiler packages conformance` of a tree where each file of each source tree of the list (the files tracked by git) was copied by hand to its destination, at the base commit `2a720d69f8ec3fb762dbe49357816c88409df26d`.

When these findings are paid (fixing the files, or another way) is decided when the plan of v3.1 is made.
