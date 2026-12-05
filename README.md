# kaninabe

A spec-driven framework for building web apps with a small team and AI. The specs under `docs/specs/` are the source of truth. Verification, documents, implementation parts and tests are derived from them.

Status: pre-1.0 (0.1.23). The spec DSL, the checks and the shape of generated output can still change.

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

# from a product that mounts kaninabe as ./kaninabe (generate first, then verify: a verify before generate judges the old tree)
node kaninabe/bin/kaninabe.mjs generate
node kaninabe/bin/kaninabe.mjs verify --fail-on-unclassified
```

`scripts/check-import-fence.mjs` checks who may import whom (see its header for the rules).

## Using the packages in a product

The packages are linked with `file:`. A `file:` link is a symlink by default, so the packages would resolve their own copy of the database client and the other peers; with `install-links=true` npm installs them as copies and resolves their peer dependencies (the database client `@supabase/supabase-js`, the SSR helper `@supabase/ssr`, and `zod`; `pg` and `vitest` (and `@types/pg`, since `pg` ships no types) if the product uses `@kaninabe/runtime/testing/*`) from the product's own tree, so the product has one copy of each. Use a version inside the packages' `peerDependencies` range.

**First time (or switching from symlinks).** `npm ci` cannot do this switch: with a lockfile made without `install-links`, `npm ci` fails with "package.json and package-lock.json are not in sync" (the packages' own dependencies and peers are missing from that lockfile) and leaves the symlinks. So:

1. In the framework checkout, run `npm ci` and `npm run build:framework` (the copies contain `dist`, and installing does not build it).
2. In the product, put `install-links=true` in `.npmrc`, depend on each package you use by `file:` (pointing every reference at the same checkout: two paths to the runtime give two copies), and add the peers to the product's own `dependencies`: `@supabase/supabase-js`, `@supabase/ssr`, `zod`, and, if the product does not already have them, `react` and `next` (the runtime's peers) with `react-dom` (which `next` needs), plus `pg`, `vitest` and `@types/pg` if you use the testing entries (these three may go in `devDependencies`; see **Testing peers** below).
3. Run `npm install` once with that setting. It rewrites the product's lockfile and turns the symlinks into copies. Commit the lockfile.
4. Check: delete `node_modules` and run `npm ci`. It installs the copies from the lockfile, with one copy of each peer.

**Updating the framework afterwards.**

1. In the framework checkout, update, run `npm ci` and `npm run build:framework`.
2. In the product, run `npm ci`. It replaces the copies with the new build. `npm install` reports "up to date" and keeps the old copies.
3. If a framework `package.json` changed (a dependency or peer range), refresh the lockfile first with `npm install file:<path to that package>` for each changed package, then `npm ci`. `npm ci` alone, `npm install` and `npm update @kaninabe/runtime` all keep the old lockfile entries. For a package the product does not list itself (one reached through another framework package), this command adds it to the product's `dependencies`; keep it, pointing at the same checkout.
4. Run `generate`, then `verify --fail-on-unclassified` (that order): a `verify` before `generate` judges the old tree, so a generated file that fails a check (for example a test without its annotation) shows up only after `generate`.

**Testing peers.** `pg`, `@types/pg` and `vitest` are needed only if the product's tests import `@kaninabe/runtime/testing/*`. They may go in `devDependencies`: npm resolves a peer from the product's tree wherever it is declared. Note that npm still installs them with `npm ci --omit=dev` (they are optional peers of a production package, which the lockfile records as `devOptional`); add `--omit=optional` if a production image must not contain them. Keep the runtime peers that production code imports (`@supabase/supabase-js`, `@supabase/ssr` and `zod`) in `dependencies`. If the product declares none of the three, npm does not install them, and a test that imports a testing entry fails to resolve them. This install (`install-links=true` with `vitest` in the tree) needs npm 11 or later: npm 10 fails on it. Node 24 ships npm 11.

**Lint.** The lint configuration recognises a framework package in two places, both from one table (`FRAMEWORK_HOMES` in `@kaninabe/lint-config`): the checkout (`framework/…`) and an installed copy (`node_modules/@kaninabe/…`). The checkout path is there because this repository's own workspace resolves the packages through symlinks; it is not a second way for a product to install (a product uses copies, as above). Because an installed copy is an external module, every policy in `BOUNDARY_POLICIES` that allows external modules broadly excludes `@kaninabe/**`, so framework imports are judged by their layer element only. Build the options of `boundaries/dependencies` with `boundarySetup(sdkHomes)` (from `@kaninabe/lint-config/policies`), passing the generated `sdk-homes.json` table even when it is empty: it returns `{ files, options }`, where `files` is the `boundaries/files` categories of the declared SDK homes and `options` is the rule options (`default: "disallow"`, `checkAllOrigins: true`, and `BOUNDARY_POLICIES` plus the policies of the table). There is no options constant that does not need the table, and a call without it throws, so a product cannot drop `checkAllOrigins` or forget the table silently. A generated test (`src/infrastructure/__tests__/generated/lint-wiring.unit.test.ts`) asks ESLint for the effective config of every layer folder (the `layers` of `framework-structure.json`) and of the declared SDK homes, and compares it with the generated tables (`sdk-homes.json`, `lint-exceptions.json`, `framework-structure.json`): `boundaries/dependencies` must be on with exactly the policies `boundarySetup` returns (nothing added or removed), `layer/no-external-network` must be on outside the outbound homes, and a probe that ESLint ignores is reported. It needs no database. It is named `*.unit.test.ts` inside `src/infrastructure/__tests__/generated`, so by the rule in integration.md (only `*.unit.test.ts` inside `__tests__` belongs to the unit run) it runs with the product's unit run, and the lint category `infrastructure-test-support` allows its imports of `eslint` and `@kaninabe/lint-config/wiring`. It finds the product root from its own location, not from the working directory. What it cannot see: the table closed over by `createLayerPlugin(frameworkStructure)`, and a loosening aimed only at a folder deeper than the probes (for example under `generated/`). A product that writes its own patterns for framework files builds them with `frameworkPackagePattern`, not with a `framework/…` path, and does not need a local bridge that adds `node_modules/@kaninabe/*` to `boundaries/elements`.

Do not pass tarballs from `npm pack`: the packages refer to each other by `file:` paths that a tarball cannot resolve. The reasons and the measurements are in ADR-0013 (detail 7) and `docs/known-gaps.md`.

## Secret safety

No real key goes into this repository; samples use dummy values only. Run `npm run hooks:install` once (it runs `scripts/setup-dev-env.sh`, which installs pinned `gitleaks` and `actionlint` and sets the hook path) to enable the pre-commit secret scan and the pre-push gate (`scripts/push-gate.sh`; see AGENTS.md). The setup script supports linux x64 only and needs git 2.40 or newer; on another platform, install the pinned versions of `gitleaks` and `actionlint` by hand and set `core.hooksPath` to `.githooks` before any push. CI scans the whole tree and history on every push and pull request, including pushes to `main`.

## Disclaimer

Provided as-is, with no warranty. There is no commitment to maintain it or to give support, and this repository may not stay public forever. Use it at your own risk. Forks are welcome.

## License

MIT (see `LICENSE`).
