# kaninabe

A spec-driven framework for building web apps with a small team and AI. The specs under `docs/specs/` are the source of truth. Verification, documents, implementation parts and tests are derived from them.

Status: pre-1.0 (0.1.12). The spec DSL, the checks and the shape of generated output can still change.

## Layout

| path | what it is |
|---|---|
| `bin/kaninabe.mjs` | the one command-line entry (`verify`, `generate`, ...). It decides the product root and passes it explicitly |
| `legacy/spec-tools` | spec parser, verifiers and generators (`verify`, `generate`) |
| `framework/runtime`, `framework/adapters/*` | runtime packages used by generated code |
| `framework/lint-config` | lint rules for generated and hand-written code |
| `docs/rules` | rules, principles and ADRs |
| `docs/specs`, `product.md`, `supabase/migrations` | the sample product (a small library app): specs and generated SQL only, no `app/` tree (declared in `product.md`, not carried). Replace them with your product's. |

## Commands

Node 24 is required (`.nvmrc`).

```
npm ci && npm --prefix legacy/spec-tools ci
npm run verify -- --fail-on-unclassified
npm run test:unit
npm run test:spec-tools
npm run check:fence && npm run test:bin

# from a product that mounts kaninabe as ./kaninabe
node kaninabe/bin/kaninabe.mjs verify
node kaninabe/bin/kaninabe.mjs generate
```

`scripts/check-import-fence.mjs` checks who may import whom (see its header for the rules).

## Using the packages in a product

The packages are linked with `file:`. A `file:` link is a symlink by default, so the packages would resolve their own copy of the database client and the other peers; with `install-links=true` npm installs them as copies and resolves their peer dependencies (the database client `@supabase/supabase-js`, the SSR helper `@supabase/ssr`, and `zod`; `pg` and `vitest` (and `@types/pg`, since `pg` ships no types) if the product uses `@kaninabe/runtime/testing/*`) from the product's own tree, so the product has one copy of each. Use a version inside the packages' `peerDependencies` range.

**First time (or switching from symlinks).** `npm ci` cannot do this switch: with a lockfile made without `install-links`, `npm ci` fails with "package.json and package-lock.json are not in sync" (the packages' own dependencies and peers are missing from that lockfile) and leaves the symlinks. So:

1. In the framework checkout, run `npm ci` and `npm run build:framework` (the copies contain `dist`, and installing does not build it).
2. In the product, put `install-links=true` in `.npmrc`, depend on each package you use by `file:` (pointing every reference at the same checkout: two paths to the runtime give two copies), and add the peers to the product's own `dependencies`: `@supabase/supabase-js`, `@supabase/ssr`, `zod`, and, if the product does not already have them, `react` and `next` (the runtime's peers) with `react-dom` (which `next` needs), plus `pg`, `vitest` and `@types/pg` if you use the testing entries.
3. Run `npm install` once with that setting. It rewrites the product's lockfile and turns the symlinks into copies. Commit the lockfile.
4. Check: delete `node_modules` and run `npm ci`. It installs the copies from the lockfile, with one copy of each peer.

**Updating the framework afterwards.**

1. In the framework checkout, update, run `npm ci` and `npm run build:framework`.
2. In the product, run `npm ci`. It replaces the copies with the new build. `npm install` reports "up to date" and keeps the old copies.
3. If a framework `package.json` changed (a dependency or peer range), refresh the lockfile first with `npm install file:<path to that package>` for each changed package, then `npm ci`. `npm ci` alone, `npm install` and `npm update @kaninabe/runtime` all keep the old lockfile entries. For a package the product does not list itself (one reached through another framework package), this command adds it to the product's `dependencies`; keep it, pointing at the same checkout.

Do not pass tarballs from `npm pack`: the packages refer to each other by `file:` paths that a tarball cannot resolve. The reasons and the measurements are in ADR-0013 (detail 7) and `docs/known-gaps.md`.

## Secret safety

No real key goes into this repository; samples use dummy values only. Run `npm run hooks:install` once (it runs `scripts/setup-dev-env.sh`, which installs pinned `gitleaks` and `actionlint` and sets the hook path) to enable the pre-commit secret scan and the pre-push gate (`scripts/push-gate.sh`; see AGENTS.md). The setup script supports linux x64 only and needs git 2.40 or newer; on another platform, install the pinned versions of `gitleaks` and `actionlint` by hand and set `core.hooksPath` to `.githooks` before any push. CI scans the whole tree and history on every push and pull request, including pushes to `main`.

## Disclaimer

Provided as-is, with no warranty. There is no commitment to maintain it or to give support, and this repository may not stay public forever. Use it at your own risk. Forks are welcome.

## License

MIT (see `LICENSE`).
