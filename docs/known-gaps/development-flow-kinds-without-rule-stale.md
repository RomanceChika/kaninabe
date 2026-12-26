# development-flow.md still says that seven PR kinds have a scope rule, and `sample` has one now

The section on the kind of a PR in [development-flow.md](../rules/process/common/development-flow.md) says that the scope rule is built for `module`, `contract`, `stopper`, `gate-hotfix`, `frozen-security-fix`, `carry` and `wiring` (seven kinds), and that a `sample` PR is red with `kind-not-built` until its rule exists. Since ST-171 the rule exists: a `sample` PR may change the files of its own place (`labs` or `samples`) and the brief of its own unit, so the built kinds are eight and `kind-not-built` remains for `docs` and `legacy-removal` only.

The same section says that a record's header names a `place` only when the kind is `module` or `contract`; a `sample` PR needs one as well, and `gate pr-scope` stops without it. Also `arch/v3/test-layers.tsv` still marks `labs/*` as not present yet, and a PR of kind `sample` cannot change `arch/`.

The sentences are left as they are because ST-171 does not change `docs/rules/`. The next change that touches that section of `development-flow.md` corrects the sentences and deletes this file.
