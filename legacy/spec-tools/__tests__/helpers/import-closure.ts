/**
 * 生成物の import の閉包(生成した file が、生成していない手書きの module を import していないか)を調べる道具。
 *
 * 実装の範囲(`implemented`)を絞った生成では、出した file が出していない手書きの module を import すると、実装の木が空の製品で型が通らない。
 * 閉包の test(`samples/generated-scope.test.ts`)がこの道具で、出た file の import を全部辿る。
 *
 * - import の指定子は TypeScript の字句走査(`preProcessFile`)で読む: 静的 import・`export … from`・リテラルの `import()`・型だけの import を拾い、
 *   **コメントの中の指定は数えない**(生成器が散文の中で手書きの module を名指すことがある)。
 * - 相対の指定と別名(`@/…`)は、出した file の集合に解く。解けなければ手書きとして数える。`./x.js` のような ESM の綴りは、
 *   拡張子を外して TypeScript の候補(`.ts` / `.tsx` / `.mts`)に当てる。別名の綴りと土台の置き場は呼び手が配置から渡す
 *   (`layoutModule(layout, 'source-root')` と `layoutPath(layout, appRoot, 'source-root')`。ここに綴りを持たない)。
 * - 裸の名前は、`node:` と組み込み・仕組みの実行時パッケージ(`FRAMEWORK_PACKAGES` に名前で並べたもの。`@kaninabe/*` を丸ごとは通さない)・**閉じた第三者の許可表**(この表はレビューした定数で、足すときは理由を添える)だけを通す。
 *   それ以外は未知のパッケージとして返す(黙って通さない)。
 */

import { builtinModules } from 'node:module';
import path from 'node:path';
import ts from 'typescript';
import type { ProductLayout } from '../../lib/model/product/layout.js';
import { testPlacerOf } from '../../lib/generate/render/test-placement.js';

/** 生成物が import してよい第三者のパッケージ(パッケージ名の完全一致。`next/navigation` のような部分パスは名前で見る)。 */
export const THIRD_PARTY_ALLOWLIST: readonly string[] = ['next', 'react', 'vitest', 'zod', 'pg', 'server-only'];

/** 名前空間ごと許す第三者(`@supabase/*`)。 */
export const THIRD_PARTY_ALLOWED_SCOPES: readonly string[] = ['@supabase'];

/** 生成物が import してよい仕組みの実行時パッケージ(`framework/` の下のもの。名前の完全一致で、`@kaninabe/*` を丸ごとは通さない)。 */
export const FRAMEWORK_PACKAGES: readonly string[] = ['@kaninabe/runtime', '@kaninabe/adapter-postgrest', '@kaninabe/adapter-supabase-session'];

/** import 1 件(出した file のどこが、どの指定で、どこに解けたか)。 */
export interface ImportEdge {
  /** import している、出した file(リポジトリルート相対)。 */
  readonly from: string;
  /** import の指定子(綴りのまま)。 */
  readonly specifier: string;
  /** 解いた先(リポジトリルート相対。拡張子は出した file に当たれば付く)。裸の名前は null。 */
  readonly resolved: string | null;
}

/** 閉包の判定の結果。 */
export interface ImportClosure {
  /** 出した file の集合に無い、相対・別名の import(手書きの module)。 */
  readonly handWritten: readonly ImportEdge[];
  /** 許可表に無い裸のパッケージの import。 */
  readonly unknownPackages: readonly ImportEdge[];
}

/** 解き方の入力(配置から引く)。 */
export interface ImportClosureOptions {
  /** 別名の綴り(`layoutModule(layout, 'source-root')`。`@/x` の `@`)。 */
  readonly aliasModule: string;
  /** 別名の指す土台の置き場(`layoutPath(layout, appRoot, 'source-root')`。リポジトリルート相対)。 */
  readonly aliasRoot: string;
  /**
   * 特定の 1 file にだけ許す第三者のパッケージ(出した file の path → パッケージ名の完全一致)。広げる理由は 1 file ごとに添える。
   * 全部の生成物に広げる表(`THIRD_PARTY_ALLOWLIST`)とは別で、ここに無い file が同じ名前を import すれば未知として返る。
   */
  readonly perFilePackages?: ReadonlyMap<string, readonly string[]>;
}

/**
 * 生成した ESLint の配線の見張りテスト 1 枚にだけ許すパッケージ(置き場は配置の役割 `lint-wiring-test` から引く)。
 * `eslint` は実効の設定を問うために、`@kaninabe/lint-config` は配線の組み立てを読むために要る。ほかの生成物には許さない。
 *
 * @param layout 生成の文脈の配置
 * @param appRoot 実装の木の根(無ければ空)
 * @returns 出した file の path → 許すパッケージ名
 */
export function lintWiringTestAllowance(layout: ProductLayout, appRoot: string | null): ReadonlyMap<string, readonly string[]> {
  const place = testPlacerOf(layout, { app: appRoot }, 'lint-wiring-test', { what: 'ESLint の配線の見張りテスト', location: { file: 'legacy/spec-tools/__tests__/helpers/import-closure.ts' } });
  return place === null ? new Map() : new Map([[place(''), ['eslint', '@kaninabe/lint-config']]]);
}

/** 読む file の拡張子(これ以外は import を持たない = css・json など)。 */
const CODE_FILE = /\.(?:ts|tsx|mts|js|jsx|mjs)$/;

/** 拡張子を省いた指定が当たりうる候補。 */
const RESOLVE_SUFFIXES = ['', '.ts', '.tsx', '.mts', '.js', '.jsx', '.mjs', '/index.ts', '/index.tsx', '/index.js'];

/**
 * ソースの import の指定子を、現れた順に返す(コメントの中は数えない)。
 *
 * @param content ソースの本文
 * @returns 指定子(静的・`export … from`・リテラルの動的・型だけの import。非リテラルの動的 import は拾えない)
 */
export function importSpecifiers(content: string): readonly string[] {
  return ts.preProcessFile(content, true, true).importedFiles.map((file) => file.fileName);
}

/** 裸のパッケージ名(`next/navigation` → `next`・`@supabase/ssr/x` → `@supabase/ssr`)。 */
function packageNameOf(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

/** 通してよい裸のパッケージか(組み込み・仕組みの実行時・許可表)。 */
function bareAllowed(specifier: string, from: string, perFile: ReadonlyMap<string, readonly string[]> | undefined): boolean {
  if (specifier.startsWith('node:')) return true;
  const name = packageNameOf(specifier);
  if (builtinModules.includes(name)) return true;
  if (THIRD_PARTY_ALLOWLIST.includes(name) || FRAMEWORK_PACKAGES.includes(name)) return true;
  if (perFile?.get(from)?.includes(name) === true) return true;
  return THIRD_PARTY_ALLOWED_SCOPES.some((scope) => name.startsWith(`${scope}/`));
}

/**
 * 出した file の集合の中で、拡張子を補って当たる file(無ければ null)。
 *
 * @param base 拡張子を省いてよい解いた先(リポジトリルート相対)
 * @param emitted 出した file の集合
 * @returns 当たった file の path
 */
export function matchEmitted(base: string, emitted: ReadonlySet<string>): string | null {
  for (const suffix of RESOLVE_SUFFIXES) if (emitted.has(`${base}${suffix}`)) return `${base}${suffix}`;
  // `./x.js` は TypeScript の木では `./x.ts` を指す(ESM の綴り)。拡張子を外して候補に当て直す
  const stripped = base.replace(/\.(?:js|mjs|jsx)$/u, '');
  if (stripped === base) return null;
  for (const suffix of RESOLVE_SUFFIXES) if (emitted.has(`${stripped}${suffix}`)) return `${stripped}${suffix}`;
  return null;
}

/**
 * 出した file の import を全部辿り、手書きの module と未知のパッケージを返す。
 *
 * @param emitted 出した file(リポジトリルート相対 → 本文。コードでない file は import を持たないので読まない)
 * @param options 別名の綴りと土台の置き場
 * @returns 出した file の外に出る相対・別名の import と、未知の裸のパッケージ
 */
export function importClosure(emitted: ReadonlyMap<string, string>, options: ImportClosureOptions): ImportClosure {
  // 別名の綴りが空のまま `/` で解くと、絶対パスの指定を黙って土台の下へ読み替える。配置から引けなかったなら止める
  if (options.aliasModule === '' || options.aliasRoot === '') throw new Error('別名の綴りと土台の置き場を配置から引けません(空のまま解かない)');
  const known = new Set(emitted.keys());
  const alias = `${options.aliasModule}/`;
  const handWritten: ImportEdge[] = [];
  const unknownPackages: ImportEdge[] = [];
  for (const [from, content] of emitted) {
    if (!CODE_FILE.test(from)) continue;
    for (const specifier of importSpecifiers(content)) {
      const base = specifier.startsWith('.')
        ? path.posix.normalize(path.posix.join(path.posix.dirname(from), specifier))
        : specifier.startsWith(alias)
          ? path.posix.normalize(path.posix.join(options.aliasRoot, specifier.slice(alias.length)))
          : null;
      if (base === null) {
        if (!bareAllowed(specifier, from, options.perFilePackages)) unknownPackages.push({ from, specifier, resolved: null });
        continue;
      }
      const resolved = matchEmitted(base, known);
      if (resolved === null) handWritten.push({ from, specifier, resolved: base });
    }
  }
  return { handWritten, unknownPackages };
}
