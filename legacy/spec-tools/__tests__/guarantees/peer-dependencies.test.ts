/**
 * **製品と仕組みの境界を型や実体が渡るパッケージは、peer 依存である**ことの見張り(ADR-0013 の細目 7)。
 *
 * 仕様: docs/rules/decisions/common/ADR-0013-framework-runtime-package.md
 *
 * `file:` で結んだ仕組みは、自分の `node_modules` の写しを解く。クラスは宣言で比べられる(`protected` の欄を持つクラスは、別の
 * 写しどうしが型検査を通らない)ので、データベースのクライアントとセッションの補助、入力のスキーマの型を作る `zod` が 2 つの写しに
 * 分かれると、製品が作ったクライアントやスキーマを仕組みに渡す口が落ちる。約束は 2 つである。
 *   1. 境界を渡るパッケージ(下の表)は、`peerDependencies` に `^x.y.z`(完全な版)で書き(`file:` ではない)、`dependencies` にも
 *      `optionalDependencies` にも無く、仕組み自身のテストのために `devDependencies` に**同じ範囲**である。下限 x.y.z は、ルートの
 *      lockfile がその名前で解く版(そのパッケージの下に入れ子の項目があれば、そのパッケージが解くほう)に一致する(= 仕組みのテストで
 *      回した版。下限は、回していない版を言わない)。lockfile を上げたら下限も上げる(この test が赤で知らせる)。この下限の規則は
 *      表にだけ掛け、枠組みの peer(`react` / `next`)には掛けない(製品が選ぶ広い範囲のまま)。
 *   2. 閉世界: runtime と adapter は、表の外のパッケージを peer にしない(表に足してから peer にする)。また、境界を渡るとされた
 *      名前(表と `react` / `next`)を `dependencies` にも `optionalDependencies` にも持たない。
 *   3. 各パッケージの配布物の型(dist の `.d.ts` / `.d.mts` / `.d.cts`)と、配る `testing/` の `.mts` / `.cts` / `.ts` / `.mjs` / `.cjs` / `.js` が
 *      import する素の指定子(`node:`・組み込み・`@types/node` と `@kaninabe/*` を除く)は、そのパッケージの `peerDependencies` にある
 *      (`dependencies` だけにあるもの・どこにも無いものは赤)。表が今日の名前だけを固定するのを、型の側から塞ぐ。
 *      `/// <reference types="x">` は `@types/x` として数える。作ったあとの `dist` を読むので、`dist` が無ければ、また宣言ファイルが 1 つも
 *      無ければ(パッケージごとに)、空で通らず、`npm run build:framework` を促して落ちる(`files` に無い `testing/` は配らないので見ない)。
 *
 * 1 と 2 は `package.json` の宣言だけを見る。製品への入れ方(`install-links=true`)で 1 つに畳まれることは、レジストリが要るので
 * 手元の実測で見た(known-gaps 46)。DB は使わない。
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { builtinModules } from 'node:module';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { detectRepoRoot } from '../../lib/io/paths.js';

const REPO_ROOT = detectRepoRoot(import.meta.dirname);

/** ルートの lockfile(解いた版を引く)。 */
const LOCK = JSON.parse(readFileSync(join(REPO_ROOT, 'package-lock.json'), 'utf-8')) as { readonly packages: Readonly<Record<string, { readonly version?: string }>> };

interface PackageJson {
  readonly name: string;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
  readonly optionalDependencies?: Readonly<Record<string, string>>;
  readonly peerDependenciesMeta?: Readonly<Record<string, { readonly optional?: boolean }>>;
  readonly files?: readonly string[];
}

/** 仕組みのパッケージの根(`package.json` を持つ、runtime・lint-config・adapter の全部)。 */
const PACKAGE_DIRS: readonly string[] = [
  join(REPO_ROOT, 'framework', 'runtime'),
  join(REPO_ROOT, 'framework', 'lint-config'),
  ...readdirSync(join(REPO_ROOT, 'framework', 'adapters'))
    .map((name) => join(REPO_ROOT, 'framework', 'adapters', name))
    .filter((dir) => statSync(dir).isDirectory() && existsSync(join(dir, 'package.json'))),
];

const PACKAGES: readonly PackageJson[] = PACKAGE_DIRS.map((dir) => JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as PackageJson);

const packageNamed = (name: string): PackageJson => {
  const found = PACKAGES.find((pkg) => pkg.name === name);
  if (found === undefined) throw new Error(`仕組みのパッケージ ${name} が無い`);
  return found;
};

/** そのパッケージが解く版(パッケージの下の入れ子の項目があればそれ・無ければルートの項目)。 */
function lockedVersion(pkg: PackageJson, name: string): string | undefined {
  const dir = PACKAGE_DIRS[PACKAGES.indexOf(pkg)];
  const local = dir === undefined ? undefined : LOCK.packages[`${relative(REPO_ROOT, dir)}/node_modules/${name}`]?.version;
  return local ?? LOCK.packages[`node_modules/${name}`]?.version;
}

/** 境界を渡るパッケージの表: 仕組みのパッケージ → peer にするもの(クライアントのクラスと補助・入力のスキーマの型)。 */
const BOUNDARY_PEERS: Readonly<Record<string, readonly string[]>> = {
  '@kaninabe/adapter-supabase-session': ['@supabase/supabase-js', '@supabase/ssr'],
  // `testing/*` の入口が型や実体を渡す道具(`pg` のクライアントとエラーのクラス・その型の `@types/pg`・`vitest`)も同じ類(製品がテストでだけ使うので optional)。
  '@kaninabe/runtime': ['zod', 'pg', '@types/pg', 'vitest'],
};

/** optional の peer(製品がテストでだけ使うもの)。 */
const OPTIONAL_PEERS: readonly string[] = ['pg', '@types/pg', 'vitest'];

/** 表のほかに、peer にしてよい(製品が選ぶ枠組みの)パッケージ。 */
const FRAMEWORK_PEERS: readonly string[] = ['react', 'next'];

/** ディレクトリの下の全ファイル(絶対パス)。 */
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)]));
}

/** ファイルが import する素の指定子のパッケージ名(コメントは読まない。`node:`・組み込み・`@types/node`(`/// <reference types="node">`)・`@kaninabe/*` は除く)。 */
function bareSpecifiersOf(file: string): string[] {
  const info = ts.preProcessFile(readFileSync(file, 'utf-8'), true, true);
  // `/// <reference types="x">` は型のパッケージ `@types/x` として数える(`@scope/name` は `@types/scope__name`)。
  const typeRefs = info.typeReferenceDirectives.map(({ fileName }) => (fileName.startsWith('@') ? `@types/${fileName.slice(1).replace('/', '__')}` : `@types/${fileName}`));
  const names = [...info.importedFiles.map(({ fileName }) => fileName), ...typeRefs].filter((name) => !name.startsWith('.') && !name.startsWith('/'));
  const packages = names.map((name) => (name.startsWith('@') ? name.split('/').slice(0, 2).join('/') : (name.split('/')[0] ?? name)));
  return [...new Set(packages)].filter((name) => !name.startsWith('node:') && name !== '@types/node' && !name.startsWith('@kaninabe/') && !builtinModules.includes(name));
}

const BOUNDARY_NAMES: readonly string[] = [...Object.values(BOUNDARY_PEERS).flat(), ...FRAMEWORK_PEERS];

describe('仕組みのパッケージの peer 依存(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-PEERDEPS-001
  it('境界を渡るパッケージは、peer に lockfile の版を下限とする ^x.y.z で書き、devDependencies に同じ範囲で置き、dependencies にも optionalDependencies にも無い', () => {
    expect(Object.keys(BOUNDARY_PEERS).length, '表が空では何も見ない').toBeGreaterThan(0);
    for (const [name, peers] of Object.entries(BOUNDARY_PEERS)) {
      const pkg = packageNamed(name);
      for (const peer of peers) {
        const range = pkg.peerDependencies?.[peer];
        expect(range, `${name} の peerDependencies に ${peer} が無い`).toBeDefined();
        expect(range, `${name} の peer ${peer} は ^x.y.z(完全な版)で書く`).toMatch(/^\^\d+\.\d+\.\d+$/u);
        expect(range, `${name} の peer ${peer} の下限が lockfile の版と違う(下限は、仕組みのテストで回した版)`).toBe(`^${lockedVersion(pkg, peer) ?? '(lockfile に無い)'}`);
        expect(pkg.devDependencies?.[peer], `${name} の devDependencies の ${peer} が peer と同じ範囲でない`).toBe(range);
        expect(pkg.optionalDependencies?.[peer], `${name} の optionalDependencies に ${peer} がある(peer にだけ置く)`).toBeUndefined();
        expect(pkg.peerDependenciesMeta?.[peer]?.optional === true, `${name} の peer ${peer} の optional の宣言が表と食い違う`).toBe(OPTIONAL_PEERS.includes(peer));
        expect(pkg.dependencies?.[peer], `${name} の dependencies に ${peer} が残っている(peer にだけ置く)`).toBeUndefined();
      }
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-PEERDEPS-002
  it('閉世界(peer は表と react / next だけで、境界を渡る名前はどのパッケージの dependencies にも無い)', () => {
    expect(PACKAGES.length, '仕組みのパッケージが 1 つも読めていない').toBeGreaterThanOrEqual(5);
    for (const pkg of PACKAGES) {
      const allowed = [...(BOUNDARY_PEERS[pkg.name] ?? []), ...FRAMEWORK_PEERS];
      // lint-config の peer は lint の道具(eslint など)で、製品が選ぶもの。境界を渡る型や実体ではないので閉世界の外に置く。
      const peers = pkg.name === '@kaninabe/lint-config' ? [] : Object.keys(pkg.peerDependencies ?? {});
      for (const peer of peers) {
        expect(allowed, `${pkg.name} の peer ${peer} が表に無い(表に足してから peer にする)`).toContain(peer);
      }
      for (const name of BOUNDARY_NAMES) {
        expect(pkg.dependencies?.[name], `${pkg.name} の dependencies に ${name} がある(境界を渡る名前は peer にする)`).toBeUndefined();
        expect(pkg.optionalDependencies?.[name], `${pkg.name} の optionalDependencies に ${name} がある(境界を渡る名前は peer にする)`).toBeUndefined();
      }
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-PEERDEPS-003
  it('配布物の型と配る testing/ が import する素の指定子は、そのパッケージの peerDependencies にある', () => {
    let scanned = 0;
    let specifiers = 0;
    for (const dir of PACKAGE_DIRS) {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as PackageJson;
      if (pkg.name === '@kaninabe/lint-config') continue;
      const dist = join(dir, 'dist');
      expect(existsSync(dist), `${pkg.name} の dist が無い(npm run build:framework で作ってから)`).toBe(true);
      expect(pkg.files, `${pkg.name} は files を宣言する(無ければ全部が配られ、走査の範囲が決まらない)`).toBeDefined();
      const shipsTesting = (pkg.files ?? []).some((entry) => /^(\.\/)?testing(\/|$)/u.test(entry));
      expect(filesUnder(dist).filter((name) => /\.d\.(m|c)?ts$/u.test(name)).length, `${pkg.name} の dist に宣言ファイルが 1 つも無い(npm run build:framework で作ってから。空で通さない)`).toBeGreaterThan(0);
      const roots = [dist, ...(shipsTesting ? [join(dir, 'testing')] : [])];
      for (const root of roots) {
        for (const file of filesUnder(root).filter((name) => (root === dist ? /\.d\.(m|c)?ts$/u.test(name) : /\.(m|c)?[tj]s$/u.test(name)))) {
          scanned += 1;
          for (const specifier of bareSpecifiersOf(file)) {
            specifiers += 1;
            expect(pkg.peerDependencies?.[specifier], `${pkg.name} の ${relative(REPO_ROOT, file)} が import する ${specifier} が peerDependencies に無い(dependencies だけ・どこにも無いは赤)`).toBeDefined();
          }
        }
      }
    }
    expect(scanned, '読んだファイルが 0 件(空で通さない)').toBeGreaterThan(0);
    expect(specifiers, 'import する素の指定子が 0 件(走査が壊れている)').toBeGreaterThan(0);
  });
});
