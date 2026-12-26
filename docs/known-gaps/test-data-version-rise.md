# A change of the test data at the same version is green

`TESTDATA_VERSION` of `@kaninabe/contract/test-data` tells a reader of `TestData` or `OracleData` which shape and meaning the data has.

- **The rule.** A change of the shape or of the meaning of `TestData` or `OracleData` raises `TESTDATA_VERSION`. With another shape and the same version, a reader takes data that was written before the change without a word.
- **No machine check.** The design book gives a lock file to `./plan` only, so there is none here, and no test compares the declarations with those of the base.
- **Who looks until then.** The reviewer of a pull request of kind `contract` that touches `packages/contract/src/test-data/index.ts`.
