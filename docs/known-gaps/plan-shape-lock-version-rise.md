# A lock of `./plan` recomputed at the same version is green

`packages/contract/plan-shape.lock` holds `PLAN_VERSION` and the sha256 of the emitted declarations of `@kaninabe/contract/plan`. The test `CT-127` compares each with the tree it runs in.

- **The rule.** A change that changes that sha256 raises `PLAN_VERSION`. The version is how an emitted plan and the run time that reads it are known to have the same shape: with another shape and the same version, a newer run time reads an old plan without a word. Formatting and comments do not change the sha256, so they do not raise the version.
- **The one exception.** A pull request that upgrades TypeScript, changes no declaration, and gets another emitted text: it recomputes the sha256 and keeps the version.
- **No machine check.** A change that recomputes the sha256 and keeps the version is green. A test in the tree cannot read the lock of the base, and no check compares the two yet. That check belongs to a later unit of `tools/gate`.
- **Who looks until then.** The reviewer of a pull request of kind `contract`. The lock is a basis path, so the change stands in the diff of a basis commit as one line: the value of `sha256` changes and the value of `version` does not. Unless the pull request is the TypeScript upgrade above, that line is wrong.
