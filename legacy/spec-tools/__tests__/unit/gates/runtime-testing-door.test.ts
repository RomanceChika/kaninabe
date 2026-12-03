import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectRepoRoot } from '../../../lib/io/paths.js';

/**
 * **実行時パッケージのテスト用の口(`./testing/*`)は、テストだけが引け、配布物だけで閉じる。**
 *
 * 識別を封じる関数は本番のコードから作れてはならないので、テストが識別を作る口(`@kaninabe/runtime/testing/identity`)は
 * 実行条件で 2 つの実体に分かれる: テスト(`kaninabe-source` 条件)はソース、利用側の型検査と実行(`types` / `default`)は配布物。
 * ここは、その口が配布物の外へ手を伸ばさないことを見る。
 *
 *   1. `testing/**` の TypeScript / JavaScript(`.mts` `.ts` `.mjs` `.js` など全部)の相対 import は、すべて `testing/` の中に着く(パッケージは `dist` と `testing` だけを配る。
 *      `../../src` へ伸びる import は、製品で読み込みに失敗する。`check:exports` は `.mts` の実体の有無しか見ない)
 *   2. `./testing/identity` は条件つきの口: `kaninabe-source` はソース、`types` / `default` は配布物。ソースを直に指す `./testing/*` は他に無い
 *
 * 本番のコードがこの口を引けないことは、境界のプラグインの分類ではなく、自作規則 `layer/no-wire-identity-keys` が見る
 * (口の指定と、最後の 2 区切りが `testing/testing-seal` の相対 import が赤。`no-wire-identity-keys.test.ts`)。
 * 実体は `src/testing/`(配布物では `dist/testing/`)に住み、境界の要素ではテスト基盤に分類される(`TC-FW-LINTLAYOUT-006`)。識別を封じる手を持つので、
 * 境界の分類だけには頼らず、この規則でも止める。
 */

const root = detectRepoRoot(import.meta.dirname);
const runtimeDir = join(root, 'framework', 'runtime');
const testingDir = join(runtimeDir, 'testing');

/** `dir` の下の TypeScript / JavaScript のファイルを全部返す(拡張子で取りこぼさない)。 */
function sourceFiles(dir: string): readonly string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(mts|cts|ts|tsx|mjs|cjs|js|jsx)$/u.test(path) ? [path] : [];
  });
}

/** 本文から相対指定子(`./` `../` で始まる import / export-from / 動的 import)を取り出す。 */
function relativeSpecifiers(source: string): readonly string[] {
  const found: string[] = [];
  for (const match of source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]*)['"]/g)) found.push(match[1] ?? '');
  return found;
}

describe('testing/** は配布物の外へ手を伸ばさない', () => {
  const files = sourceFiles(testingDir);

  it('走査は空振りでない(testing/ の下にソースが在り、相対 import も在る)', () => {
    expect(files.length).toBeGreaterThan(10);
    expect(files.flatMap((file) => relativeSpecifiers(readFileSync(file, 'utf8'))).length).toBeGreaterThan(0);
  });

  it('すべての相対 import は testing/ の中に着く(src/ や dist/ へ出る import が 0 本)', () => {
    const escapes = files.flatMap((file) =>
      relativeSpecifiers(readFileSync(file, 'utf8'))
        .map((specifier) => ({ file: relative(runtimeDir, file), specifier, target: resolve(dirname(file), specifier) }))
        .filter(({ target }) => target !== testingDir && !target.startsWith(`${testingDir}${sep}`))
        .map(({ file: from, specifier }) => `${from} -> ${specifier}`),
    );
    expect(escapes).toEqual([]);
  });
});

describe('./testing/identity は条件つきの口', () => {
  const pkg = JSON.parse(readFileSync(join(runtimeDir, 'package.json'), 'utf8')) as { readonly exports: Readonly<Record<string, unknown>> };

  it('kaninabe-source はソースの封じる口・types と default は配布物。口の実体は testing/identity/ には無い', () => {
    expect(pkg.exports['./testing/identity']).toStrictEqual({
      'kaninabe-source': './src/testing/testing-seal.ts',
      types: './dist/testing/testing-seal.d.ts',
      default: './dist/testing/testing-seal.js',
    });
    expect(existsSync(join(testingDir, 'identity'))).toBe(false);
  });

  it('ソースを直に指す ./testing/* の口は他に無い(あれば製品で読み込めない)', () => {
    const direct = Object.entries(pkg.exports).filter(([key, target]) => key.startsWith('./testing/') && typeof target === 'string' && target.includes('/src/'));
    expect(direct).toEqual([]);
  });
});
