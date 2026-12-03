/**
 * **写しの木の上で、ソースを指す条件を付けた製品のテストは、入口を読む前に名指しで止まる**ことの見張り(ADR-0013 の細目 7。保証 fw_source_condition の 005)。
 *
 * 仕様: docs/rules/decisions/common/ADR-0013-framework-runtime-package.md
 *
 * `npm pack` の一覧どおりに作った写しの木(`install-links=true` の形。`src` は無い)に、子の vitest を実際に回す。重い組に置く(子のプロセスを起こす)。
 *   - 条件を `ssr.resolve.conditions` に付け、仕組みのセットアップファイルを読む: 守りの文言で落ち、`Cannot find module` ではない。
 *   - 同じ条件で、セットアップファイルを読まない(対照): `@kaninabe/runtime/template` が `Cannot find module` で落ちる。
 *     これは ADR の「入口によって落ちる」の前提の実測で、vitest が将来 `default` に落とすようになれば、ここが赤で ADR の更新を知らせる。
 *   - 条件なし: 同じ入口が読める。
 * `dist` を読むので、無ければ(`npm run build:framework`)名指しのメッセージで落ちる。DB は使わない。
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { REPO_ROOT, buildProduct, frameworkPackages, makeScratch, missingDist, packList } from '../helpers/lint-layout.js';

const PACKAGES = frameworkPackages();
const SCRATCH = makeScratch();
let app = '';

/** 子の vitest が写しの外から解く依存(写しの `dist` と vitest 自身が引く)。 */
const BORROWED = ['vitest', 'zod', 'server-only'];

beforeAll(() => {
  expect(missingDist(PACKAGES), '仕組みのパッケージの dist が無い(npm run build:framework で作ってから)').toEqual([]);
  const packs = new Map(PACKAGES.map((pkg) => [pkg.name, packList(pkg)] as const));
  app = buildProduct('copy', SCRATCH, PACKAGES, packs).app;
  expect(existsSync(join(app, 'node_modules', '@kaninabe', 'runtime', 'src')), '写しの木に src は無い').toBe(false);
  for (const name of BORROWED) symlinkSync(join(REPO_ROOT, 'node_modules', name), join(app, 'node_modules', name), 'dir');
  mkdirSync(join(app, 't'), { recursive: true });
  writeFileSync(
    join(app, 't', 'entry.test.ts'),
    "import { expect, it } from 'vitest';\nit('template', async () => { expect(await import('@kaninabe/runtime/template')).toBeDefined(); });\n",
  );
});

afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true });
});

/** 子の vitest を 1 回回す。`conditions` は ssr.resolve.conditions、`setup` は仕組みのセットアップファイル。 */
function runChild(conditions: readonly string[], setup: readonly string[]): { readonly status: number | null; readonly output: string } {
  const name = `c${conditions.length}s${setup.length}.config.mjs`;
  writeFileSync(
    join(app, name),
    `import { defineConfig } from 'vitest/config';\nexport default defineConfig({ ssr: { resolve: { conditions: ${JSON.stringify(conditions)} } }, test: { include: ['t/**/*.test.ts'], setupFiles: ${JSON.stringify(setup)}, expect: { requireAssertions: true } } });\n`,
  );
  const result = spawnSync(process.execPath, [join(REPO_ROOT, 'node_modules', 'vitest', 'vitest.mjs'), 'run', '--config', name], {
    cwd: app,
    encoding: 'utf-8',
    env: { PATH: process.env.PATH ?? '', HOME: SCRATCH, CI: '1', NO_COLOR: '1' },
    timeout: 120_000,
  });
  return { status: result.status, output: `${result.stdout}\n${result.stderr}` };
}

describe('写しの木の上の子の vitest(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-005
  it('条件を付けると、守りの文言で止まる(Cannot find module ではない)。対照として、守りが無ければ落ち、条件が無ければ読める', () => {
    const guarded = runChild(['kaninabe-source', 'module', 'node', 'development'], ['@kaninabe/runtime/testing/http/next-async-context']);
    expect(guarded.status, guarded.output).not.toBe(0);
    expect(guarded.output).toContain('ssr.resolve.conditions');
    expect(guarded.output).toContain('kaninabe-source');
    expect(guarded.output).not.toContain('Cannot find module');

    const unguarded = runChild(['kaninabe-source', 'module', 'node', 'development'], []);
    expect(unguarded.status, unguarded.output).not.toBe(0);
    expect(unguarded.output).toContain('Cannot find module');

    const without = runChild(['module', 'node', 'development'], ['@kaninabe/runtime/testing/http/next-async-context']);
    expect(without.status, without.output).toBe(0);
  });
});
