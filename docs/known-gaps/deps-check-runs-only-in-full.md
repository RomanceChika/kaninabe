# A red of `deps:check` is not seen in a pull request

`npm run deps:check` runs only in the job `full` of [ci.yml](../../.github/workflows/ci.yml), and `full` runs only at night and at a push to `dev` that brings a version without a tag. So a change that turns it red is merged green, and the red shows up in the night.

- **How it was met.** The pull request of [D-01a](../handoffs/D-01a.md) added `packages/contract/plan-shape.lock`. The check takes every file whose name ends in `.lock` for the lockfile of another package manager, whatever the file holds. [ST-217](../handoffs/ST-217.md) named the file `plan-shape.json` and left the check as it is.
- **What stays open.** Another file of such a name, a lockfile of another package manager, or an entry of a `package-lock.json` that is not pinned, is still not seen in a pull request. `npm run deps:check:offline` finds these without the network and without an install. ST-218 runs it in a job of a pull request.
- **An old name.** [plan-shape-lock-version-rise.md](plan-shape-lock-version-rise.md) still says `plan-shape.lock`: a pull request of kind `contract` may add a known gap and not change one. ST-218 corrects it.
