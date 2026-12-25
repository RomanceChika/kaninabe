# The root name of `runtime` is still resolved, though the book says `runtime` has no root entry

The book (`arch/v3/interfaces.md`) says that `runtime` has no root entry, but `arch sync` still writes the name `@kaninabe/runtime`, and `arch check` does not stop an import of it. The check of Stage 0 (`conformance/src/__tests__/names.type-check.ts`) reads the root of the skeleton, so the module row of `runtime` in `arch/v3/module-tree.json` has no `root: false` yet. Once that check no longer reads the root, the row can get `root: false` and this file is deleted.
