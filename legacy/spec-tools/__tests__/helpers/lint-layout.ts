/**
 * 仕組みのパッケージを **チェックアウトのまま(シンボリックリンク)** と **コピーとして入れた形** の 2 つの製品の木に置き、
 * 本物の境界の要素とポリシーを ESLint(`boundaries/dependencies`)で当てる道具(ADR-0013 の細目 7。`lint-install-layout.test.ts` が使う)。
 *
 * - **チェックアウトの形**: `app/node_modules/@kaninabe/<名前>` が `framework/<ディレクトリ>` へのシンボリックリンク(このリポジトリ自身のワークスペースと同じ解決)。
 * - **コピーの形**: 同じ場所に実体のディレクトリがあり、中身は `npm pack --dry-run` が挙げるファイルだけ。`install-links=true` で入れた copy と同じ
 *   (npm はそのパッケージの `npm pack` の一覧どおりに写す)。レジストリは要らない。
 *
 * 当てるものはどれも本物である: `runtimeBoundaryElements` / `lintConfigBoundaryElement` / `BOUNDARY_POLICIES` と、リポジトリの ESLint・
 * eslint-plugin-boundaries・eslint-import-resolver-typescript。製品の層の要素は文書の並び(仕組みの要素が先・製品の層が後)で置き、
 * ルールの設定は `checkAllOrigins: true` である。`dist` が作ってなければ、名指しのメッセージで落ちる(`npm run build:framework`)。
 */

import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { ESLint } from 'eslint';
import type { Linter } from 'eslint';
import { detectRepoRoot } from '../../lib/io/paths.js';
import { frameworkLayers } from '../../lib/model/framework-base-dirs.js';
import { NEXTJS_LAYOUT } from '../../lib/targets/nextjs/layout.js';

const require = createRequire(import.meta.url);

/** 仕組みのリポジトリの根。 */
export const REPO_ROOT = detectRepoRoot(import.meta.dirname);

/**
 * 仕組みでない外部モジュールの対照(どちらの形の木にも、解決できる実体として置く)。仕組みのパッケージを外部モジュールの許可から除いても、
 * 元から許していた仕組み以外の外部モジュールの import は緑のままであることを見るための相手。
 */
export const NON_FRAMEWORK_EXTERNAL = '@example-sdk/mail';

/** 製品の木の 2 つの形。 */
export type LayoutKind = 'checkout' | 'copy';

/** 2 つの形(この順に並べて比べる)。 */
export const LAYOUT_KINDS: readonly LayoutKind[] = ['checkout', 'copy'];

/** 生成物 `sdk-homes.json` のうち、境界の設定が読む分(外へ送る口の `outbound` は配線の見張りが読む)。 */
export interface SdkHomesTableShape {
  readonly homes: readonly { readonly owner: string; readonly dir: string; readonly packages: readonly string[] }[];
  readonly clientUi: readonly { readonly owner: string; readonly file: string; readonly packages: readonly string[] }[];
}

/** SDK の置き場が無い製品が渡す空の表(生成物が空のときの形)。 */
export const EMPTY_SDK_HOMES: SdkHomesTableShape = { homes: [], clientUi: [] };

/** `@kaninabe/lint-config/policies` が出すもののうち、このテストが使う分。 */
export interface LintPolicies {
  readonly BOUNDARY_POLICIES: readonly object[];
  readonly NODE_MODULES_WALK_POLICY: object;
  readonly boundarySetup: (table: SdkHomesTableShape) => { readonly files: readonly object[]; readonly options: { readonly policies: readonly object[] } };
  readonly RUNTIME_ELEMENTS: Readonly<Record<'domain' | 'operation' | 'infrastructure' | 'testing' | 'navigation' | 'adapter', string>>;
  readonly runtimeBoundaryElements: (structure: { readonly baseDirs: readonly { readonly root: string; readonly path: string }[] }) => readonly object[];
  readonly lintConfigBoundaryElement: () => object;
  readonly frameworkPackagePattern: (home: 'runtime' | 'adapters' | 'lintConfig') => string;
  readonly sdkHomeBoundaries: (table: {
    readonly homes: readonly { readonly owner: string; readonly dir: string; readonly packages: readonly string[] }[];
    readonly clientUi: readonly { readonly owner: string; readonly file: string; readonly packages: readonly string[] }[];
  }) => { readonly categories: readonly object[]; readonly policies: readonly object[] };
}

/** 仕組みが製品へ渡す設定の入口(製品の `eslint.config.mjs` が読むものと同じ)。 */
export const POLICIES = require('@kaninabe/lint-config/policies') as LintPolicies;

/** 仕組みのパッケージ 1 つ(`framework/` の下を走査して見つける)。 */
export interface FrameworkPackage {
  /** パッケージ名(`package.json` の `name`)。 */
  readonly name: string;
  /** `framework/` からの相対のディレクトリ(例: `adapters/postgrest`。ルートの `workspaces` の行)。 */
  readonly dir: string;
  /** 絶対パス。 */
  readonly abs: string;
  /** `package.json` の `exports`。 */
  readonly exports: Readonly<Record<string, unknown>>;
}

/** ルートの `package.json` の `workspaces` のうち `framework/` の下のもの = 仕組みのパッケージの閉世界(新しいパッケージはここに載せないと入らない)。 */
export function frameworkPackages(): readonly FrameworkPackage[] {
  const root = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf-8')) as { workspaces: readonly string[] };
  return root.workspaces
    .filter((rel) => rel.startsWith('framework/'))
    .map((rel) => {
      const json = JSON.parse(readFileSync(join(REPO_ROOT, rel, 'package.json'), 'utf-8')) as { name: string; exports?: Record<string, unknown> };
      return { name: json.name, dir: rel.slice('framework/'.length), abs: join(REPO_ROOT, rel), exports: json.exports ?? {} };
    });
}

/**
 * eslint-plugin-boundaries 自身の matcher(`@boundaries/elements` の `Micromatch`。要素のパターンも `source` もこれで照合する)。
 * プラグインの解決の位置から読むので、巻き上げに頼らない。
 */
export function boundariesMatcher(): (value: string, pattern: string | string[]) => boolean {
  const elements = createRequire(require.resolve('eslint-plugin-boundaries'))('@boundaries/elements') as {
    Micromatch: new (flag: boolean) => { isMatch(value: string, pattern: string | string[]): boolean };
  };
  const matcher = new elements.Micromatch(false);
  return (value, pattern) => matcher.isMatch(value, pattern);
}

/** `npm pack --dry-run` が挙げるファイル(パッケージの根からの相対)。`install-links` のコピーはこの一覧どおりになる。 */
export function packList(pkg: FrameworkPackage): readonly string[] {
  const out = execFileSync('npm', ['pack', '--dry-run', '--json', '--ignore-scripts'], { cwd: pkg.abs, encoding: 'utf-8', maxBuffer: 1 << 26 });
  const parsed = JSON.parse(out) as { files: { path: string }[] }[];
  return (parsed[0]?.files ?? []).map((f) => f.path);
}

/** 製品の木の 1 つ。 */
export interface ProductTree {
  readonly kind: LayoutKind;
  /** `app/` の絶対パス。 */
  readonly app: string;
}

/** 製品の層の名前(層の一覧の正は後段の配置の宣言。`framework-structure.json` の `layers` と同じ関数が返す)。 */
export const PRODUCT_LAYER_NAMES: readonly string[] = frameworkLayers(NEXTJS_LAYOUT).map((layer) => layer.name);

/** 層の要素の外に置く、どの層にも入らない要素(本物の分類に当たらない代表。検査が「未分類の置き場」を拾うかの見張り)。 */
const PROBE_ELEMENT = 'probe';

/** 製品の層の要素(仕組みの要素の後ろ)。層の要素は層の一覧から作る(手で挙げない)。 */
const PRODUCT_ELEMENTS: readonly object[] = [PROBE_ELEMENT, ...PRODUCT_LAYER_NAMES].map((name) => ({ type: name, pattern: `src/${name}` }));

/** 製品の本番のコードの置き場の代表(要素ごとに 1 つ。`__tests__` でも `.test.ts` でもない)。層の一覧から導くので、層が増えれば代表も増える。 */
export const PRODUCTION_PLACES: readonly string[] = [PROBE_ELEMENT, ...PRODUCT_LAYER_NAMES].map((name) => `src/${name}/door.ts`);

/**
 * ファイル分類の全部(ポリシーの `from.file.categories` が名指すもの。分類の表の正は仕組みのポリシーで、ここは読むだけ)。
 * 分類が増えれば、ここも増える。
 */
export const FILE_CATEGORIES: readonly string[] = [
  ...new Set(
    (POLICIES.BOUNDARY_POLICIES as readonly { from?: { file?: { categories?: string | readonly string[] } } }[]).flatMap((policy) => {
      const categories = policy.from?.file?.categories;
      return categories === undefined ? [] : [categories].flat();
    }),
  ),
].sort();

/** 分類ごとの探りの置き場(層の一覧にも本物の分類にも当たらない `probe` の要素の下。分類だけが判定を分ける)。 */
export const CATEGORY_PROBE_PLACES: ReadonlyMap<string, string> = new Map(FILE_CATEGORIES.map((category) => [category, `src/${PROBE_ELEMENT}/category-${category}.ts`]));

/**
 * テストの軸の分類(`BOUNDARY_POLICIES` の `from.file.categories` が名指すもの)。**ファイルは先に当たった 1 つの分類だけを持つ**ので、
 * 絞った分類を先に・広い `test` を後ろに置く。分類ごとの探りの置き場は、分類の一覧(上)から作る。
 */
const PRODUCT_FILES: readonly object[] = [
  ...[...CATEGORY_PROBE_PLACES].map(([category, place]) => ({ category, pattern: `**/${place}` })),
  { category: 'structure-static-scan', pattern: '**/structure-static-scan.test.ts' },
  { category: 'eslint-rule-test', pattern: '**/eslint-rule.test.ts' },
  { category: 'session-harness', pattern: '**/src/app/__tests__/**' },
  { category: 'infrastructure-test-support', pattern: '**/src/infrastructure/__tests__/**' },
  { category: 'test', pattern: '**/*.test.ts' },
  { category: 'ports', pattern: '**/ports.ts' },
];

/** 製品の木を作る(`parent` の下に `<kind>/app`)。パッケージのコピーは `packs` の一覧どおりに写す。 */
export function buildProduct(kind: LayoutKind, parent: string, packages: readonly FrameworkPackage[], packs: ReadonlyMap<string, readonly string[]>): ProductTree {
  const app = join(parent, kind, 'app');
  mkdirSync(join(app, 'node_modules', '@kaninabe'), { recursive: true });
  for (const pkg of packages) {
    const target = join(app, 'node_modules', pkg.name);
    if (kind === 'checkout') {
      symlinkSync(pkg.abs, target, 'dir');
      continue;
    }
    for (const file of packs.get(pkg.name) ?? []) {
      mkdirSync(dirname(join(target, file)), { recursive: true });
      copyFileSync(join(pkg.abs, file), join(target, file));
    }
  }
  const external = join(app, 'node_modules', NON_FRAMEWORK_EXTERNAL);
  mkdirSync(external, { recursive: true });
  writeFileSync(join(external, 'package.json'), JSON.stringify({ name: NON_FRAMEWORK_EXTERNAL, version: '0.0.0', main: 'index.js', types: 'index.d.ts' }));
  writeFileSync(join(external, 'index.js'), 'exports.x = 1;\n');
  writeFileSync(join(external, 'index.d.ts'), 'export declare const x: number;\n');
  writeFileSync(join(app, 'package.json'), JSON.stringify({ name: 'probe-product', private: true, type: 'module' }));
  writeFileSync(
    join(app, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2022', strict: true, skipLibCheck: true, baseUrl: '.', paths: { '@/*': ['./src/*'] } }, include: ['src'] }),
  );
  return { kind, app };
}

/** 一時の置き場を作る(使い終わりは呼ぶ側が消す)。 */
export function makeScratch(): string {
  return mkdtempSync(join(tmpdir(), 'kaninabe-lint-layout-'));
}

/** `dist` が作ってあることを確かめる(無ければ名指しのメッセージ)。 */
export function missingDist(packages: readonly FrameworkPackage[]): readonly string[] {
  return packages.filter((p) => p.name !== '@kaninabe/lint-config' && !existsSync(join(p.abs, 'dist'))).map((p) => p.name);
}

/** 製品の木に当てる ESLint の設定(本物の要素・本物のポリシー・`checkAllOrigins: true`)。 */
function probeConfig(tree: ProductTree, options: unknown): Linter.Config[] {
  // 層の一覧は製品の生成物(`framework-structure.json`)の写し。`infrastructure` は行が無くても必ず立つ。
  const structure = { baseDirs: [{ root: 'framework', path: 'src/domain' }, { root: 'framework', path: 'src/operation' }] };
  const parser = require('@typescript-eslint/parser') as Linter.Parser;
  const boundaries = require('eslint-plugin-boundaries') as ESLint.Plugin;
  return [
    {
      files: ['src/**/*.ts'],
      languageOptions: { parser },
      plugins: { boundaries },
      settings: {
        'import/resolver': { typescript: { project: join(tree.app, 'tsconfig.json') } },
        'boundaries/elements': [...POLICIES.runtimeBoundaryElements(structure), POLICIES.lintConfigBoundaryElement(), ...PRODUCT_ELEMENTS],
        'boundaries/files': PRODUCT_FILES,
      },
      rules: { 'boundaries/dependencies': ['error', options] },
    },
  ] as Linter.Config[];
}

/** ファイルごとの `boundaries/dependencies` のメッセージ(行番号つき)。 */
export type Findings = ReadonlyMap<string, readonly { readonly line: number; readonly message: string }[]>;

/**
 * 製品の木に `files`(`app` からの相対パス → 本文)を書き、全部を lint して、ファイルごとの違反を返す。
 * 構文エラーなど `boundaries/dependencies` 以外のメッセージが出たら投げる(黙って緑にしない)。
 */
export async function lintProbe(tree: ProductTree, files: Readonly<Record<string, string>>, options: unknown = POLICIES.boundarySetup(EMPTY_SDK_HOMES).options): Promise<Findings> {
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(tree.app, rel)), { recursive: true });
    writeFileSync(join(tree.app, rel), text);
  }
  const eslint = new ESLint({ cwd: tree.app, overrideConfigFile: true, overrideConfig: probeConfig(tree, options) });
  const results = await eslint.lintFiles(Object.keys(files));
  const found = new Map<string, { line: number; message: string }[]>();
  for (const result of results) {
    const rel = result.filePath.slice(tree.app.length + 1);
    const rows: { line: number; message: string }[] = [];
    for (const m of result.messages) {
      if (m.ruleId !== 'boundaries/dependencies') throw new Error(`${tree.kind} の ${rel} に想定外のメッセージ(${String(m.ruleId)}): ${m.message}`);
      rows.push({ line: m.line, message: m.message });
    }
    found.set(rel, rows);
  }
  return found;
}
