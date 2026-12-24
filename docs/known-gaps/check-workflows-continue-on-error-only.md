# `arch check-workflows` names `continue-on-error` and nothing else, and no gate runs it

CI, `local-pass` and the commit hook do not call it. The design record asks `check-workflows` for more (no flag that skips a check, `dev` and the nightly workflow run every check, the shape of `pr-gate` and of the PR CI); row ST-17 is not met by this check alone. It sits beside `scripts/check-workflows.mjs` under a similar name, and merging the two waits for after Stage 0.

**Not read: anything but the tracked working-tree files of `.github/workflows/` whose names end in `.yml` or `.yaml`.** The actions a workflow calls, the workflows of other repositories and other extensions under that folder are not read.

**Named as `workflow-unreadable` (the file is not passed): a tracked file missing from the working tree, and a file written outside the subset of YAML that `tools/arch/src/yaml-subset.ts` reads.** Outside it: tags, complex keys, an anchor before a key, tabs in indentation, directives and a second document, plain or quoted scalars over more than one line (a block scalar is read), flow collections over more than one line, a plain scalar that holds `: `, a duplicate key, an unknown alias or escape, a merge of something that is not a mapping, and a `jobs` that is not a mapping of mappings with `steps` a sequence of mappings.
