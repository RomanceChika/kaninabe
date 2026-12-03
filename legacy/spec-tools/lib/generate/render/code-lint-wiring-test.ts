/**
 * **ESLint の配線の見張りテスト**(`app/src/infrastructure/__tests__/generated/lint-wiring.unit.test.ts`)の生成器(F20)。
 *
 * 製品の `eslint.config.mjs` は、生成物の表 —— SDK の置き場(`sdk-homes.json`。外へ送る口の `outbound` を含む)・免除(`lint-exceptions.json`)・
 * 構造(`framework-structure.json`)—— を手で読んで配線する。配線を外す・古い表を渡すと、型も lint も緑のまま検査だけが緩む。
 * そこで、設定のコードではなく **ESLint が実際に解いた設定**を、表と突き合わせる 1 本のテストを生成する。
 * 突き合わせの本体は `@kaninabe/lint-config/wiring` の `lintWiringProblems` が持ち、ここは表の置き場と ESLint の根を渡すだけである
 * (表の中身をテストに写さない —— 正は生成物の JSON 1 か所)。SDK の表が空の製品にも出す(SDK を足す前から配線が済んでいることを見る)。出す条件は実装の木があり、実装の範囲に持ち主が 1 つでも入ること(`implemented` の宣言が無い製品は常に)。
 *
 * 規約どおりファイル I/O はしない純粋関数である。アプリの語彙は 1 語も持たない。
 */

import type { SpecModel } from '../../model/types.js';
import type { DocGenerator, GeneratedSection, GenerateContext } from '../../gen-kit/generator.js';
import { generatedFile, generatedHeader, tsString } from '../../gen-kit/code-emit.js';
import type { ConsumerKey } from '../../kernel/scope-owner.js';
import { KIND_ORDER } from '../../scope/generation.js';
import { supportFor } from '../../gen-kit/scope-mark.js';
import { testPlacerOf } from './test-placement.js';
import type { SourceLocation } from '../../kernel/source-location.js';

/** この生成器の ID(置き場の配置の `lint-wiring-test` の持ち主と同じ)。 */
export const LINT_WIRING_TEST_GENERATOR_ID = 'code-lint-wiring-test';

/** 前提の失敗が指す位置(値の正)。 */
const PROFILE_LOCATION: SourceLocation = { file: 'legacy/spec-tools/lib/generate/render/code-lint-wiring-test.ts' };

/**
 * このテストが付ける注釈の持ち主と id。**仕組み自身の保証台帳の行**(`framework/guarantees.md` の `TC-FW-LINTWIRE-007`。`generated_role: lint-wiring-test` で宣言する)に結ぶ。
 * これは製品の仕様に行を持たない、仕組みが製品の設定について持つ見張りなので、製品の台帳に行を書かせる道(固定の id を製品の行に宣言させる `TC-GUAR-` の道)ではなく、
 * 仕組みの台帳の id を使う(製品の検証は仕組みの台帳の行をテストケースの台帳に入れるので、製品は何も宣言せずに A6 の突合を通る)。
 * この id を持つテストは製品の木のこのファイルだけである(仕組みの根のテストが持つと、製品の verify で根をまたぐ重複になる)。出力がこの注釈を持つことは、
 * 仕組みの台帳の別の行(`TC-FW-LINTWIRE-006`)の仕組みの根のテストが見る。
 */
export const LINT_WIRING_TEST_ANNOTATION = '// @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-007';

/** 配線を見る生成物の表(ファイル名)。 */
export const LINT_WIRING_TABLES = ['sdk-homes.json', 'lint-exceptions.json', 'framework-structure.json'] as const;

/**
 * 製品の根(`app/`)からの相対にする(根の外のパスはそのまま)。
 *
 * @param appRoot 製品の根(リポジトリルート相対)
 * @param repoPath リポジトリルート相対のパス
 * @returns 製品の根からの相対
 */
function underApp(appRoot: string, repoPath: string): string {
  return repoPath.startsWith(`${appRoot}/`) ? repoPath.slice(appRoot.length + 1) : repoPath;
}

/**
 * テストの本文。表は実行時に読む(製品の根は、このファイルの置き場から決める。作業ディレクトリに依らない)。
 *
 * @param ctx 生成の文脈
 * @param appRoot 製品の根(リポジトリルート相対)
 * @param placed このテストの置き場(リポジトリルート相対)。製品の根へ戻る相対パスをここから決める(作業ディレクトリに依らない)
 * @returns ファイルの全文
 */
function renderFile(ctx: GenerateContext, appRoot: string, placed: string): string {
  const depth = underApp(appRoot, placed).split('/').length - 1;
  const [homes, exceptions, structure] = LINT_WIRING_TABLES.map((name) => underApp(appRoot, generatedFile(ctx.roots, name)));
  return [
    generatedHeader([PROFILE_LOCATION.file]),
    '',
    "import { readFileSync } from 'node:fs';",
    "import path from 'node:path';",
    "import { fileURLToPath } from 'node:url';",
    "import { ESLint } from 'eslint';",
    "import { describe, expect, it } from 'vitest';",
    "import { lintWiringProblems } from '@kaninabe/lint-config/wiring';",
    '',
    '/** 製品の根(このファイルの置き場から決める。作業ディレクトリに依らない)。 */',
    `const root = fileURLToPath(new URL(${tsString('../'.repeat(depth))}, import.meta.url));`,
    '',
    '/** 生成物の表(製品の根からの相対)を読む。 */',
    'function table(rel: string): unknown {',
    "  return JSON.parse(readFileSync(path.join(root, rel), 'utf-8')) as unknown;",
    '}',
    '',
    "describe('lint wiring', () => {",
    `  ${LINT_WIRING_TEST_ANNOTATION}`,
    "  it('the effective ESLint config matches the generated tables (sdk-homes, lint-exceptions, framework-structure)', async () => {",
    '    const problems = await lintWiringProblems({',
    '      eslint: new ESLint({ cwd: root }),',
    '      root,',
    `      sdkHomes: table(${tsString(homes ?? '')}),`,
    `      lintExceptions: table(${tsString(exceptions ?? '')}) as Record<string, unknown>,`,
    `      frameworkStructure: table(${tsString(structure ?? '')}),`,
    '    });',
    '',
    '    expect(problems).toEqual([]);',
    '  });',
    '});',
    '',
  ].join('\n');
}

/** 範囲に持ち主が 1 つでも入れば要る(全部の種類)。 */
const ANY_OWNER_KIND: readonly ConsumerKey[] = KIND_ORDER.map((kind) => ({ kind }));

/** ESLint の配線の見張りテストの生成器(実装の木が無い製品は何も出さない)。 */
export const lintWiringTestGenerator: DocGenerator = {
  id: LINT_WIRING_TEST_GENERATOR_ID,

  generate(_model: SpecModel, ctx: GenerateContext): GeneratedSection[] {
    const appRoot = ctx.roots.app;
    const place = testPlacerOf(ctx.layout, ctx.roots, 'lint-wiring-test', { what: 'ESLint の配線の見張りテスト', location: PROFILE_LOCATION });
    if (appRoot === null || place === null) return [];
    // 持ち主を仕様の側に引けない(3 つの表の全体を見る)ので、どの種類でも範囲に持ち主が 1 つでも入るときだけ出す(実装の木に何も出さない `implemented: []` では出さない)。読む表(生成の根の下の JSON)は常に出る。
    return [supportFor(ANY_OWNER_KIND, { file: place(''), content: renderFile(ctx, appRoot, place('')), wholeFile: true })];
  },
};
