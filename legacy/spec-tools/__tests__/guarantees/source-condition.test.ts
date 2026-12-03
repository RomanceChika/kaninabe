/**
 * **ソースを指す条件(`kaninabe-source`)は、このリポジトリのテストだけが付け、製品が付けたら入口を読む前に名指しで止まる**ことの見張り
 * (ADR-0013 の細目 7。保証 fw_source_condition)。
 *
 * 仕様: docs/rules/decisions/common/ADR-0013-framework-runtime-package.md
 *
 * 実行時パッケージの `exports` は、各入口に `kaninabe-source`(ソース)・`types`・`default`(`dist`)を持つ。写しの木(`install-links=true`)に `src` は無く、
 * vitest はこの条件を `ssr.resolve.conditions` からワーカーの Node の `--conditions` に渡すので、`dist` の自己参照の `require` が
 * `Cannot find module …/src/….ts` で落ちる(入口によって。実測は ADR-0013)。見張りは 4 つある。
 *   001・002: 守りの純関数 `sourceConditionProblem`(ワーカーの `execArgv`・パッケージの根・存在の判定を受ける)の判定。
 *   003: 仕組みが配る 2 つのセットアップファイルが、先頭で守りを読み込む(静的に読む)。
 *   004: このリポジトリの vitest 設定の全部(閉じた表)が、条件を `ssr.resolve.conditions` に持つ。外れるとカバレッジがソースに戻らず閾値が掛からない。
 *   006: 改名の閉世界。仕組みのどのパッケージの `exports` にも、旧名の `test` 条件が残らない。
 * 005(写しの木の上で子の vitest を回す)は `source-condition-copy.test.ts`(重い組)。DB は使わない。
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { detectRepoRoot } from '../../lib/io/paths.js';
import { includeVitestConfig } from '../../lib/targets/supabase/samples/db-parity-tree.js';
import { vitestConfig } from '../../lib/targets/supabase/samples/db-tree.js';
import { TEST_LAYOUT } from '../helpers/platform.js';
import { SOURCE_CONDITION, sourceConditionProblem } from '../../../../framework/runtime/testing/source-condition.mts';

const REPO_ROOT = detectRepoRoot(import.meta.dirname);
const RUNTIME_DIR = join(REPO_ROOT, 'framework', 'runtime');
const TESTING_DIR = join(RUNTIME_DIR, 'testing');

/** 守りの純関数に渡す「存在しない」判定(写しの木 = `src` が無い)。 */
const NOTHING = (): boolean => false;
/** 同じく「存在する」判定(このリポジトリ = `src` がある)。 */
const EVERYTHING = (): boolean => true;

describe('ソースを指す条件の守り(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-001
  it('src が無い写しの上で、ワーカーが条件を持つなら、3 つの書き方(--conditions x / --conditions=x / -C x)のどれでも名指しで報告する', () => {
    const forms: readonly (readonly string[])[] = [
      ['--conditions', SOURCE_CONDITION],
      [`--conditions=${SOURCE_CONDITION}`],
      ['-C', SOURCE_CONDITION],
      // ほかの条件と並ぶ(vitest が実際に渡す形: 条件ごとに 1 組)
      ['--conditions', 'node', '--conditions', SOURCE_CONDITION, '--conditions', 'development'],
    ];
    for (const execArgv of forms) {
      const problem = sourceConditionProblem(execArgv, '/somewhere/node_modules/@kaninabe/runtime', NOTHING);
      expect(problem, execArgv.join(' ')).toBeDefined();
      expect(problem).toContain(SOURCE_CONDITION);
      expect(problem).toContain('ssr.resolve.conditions');
      expect(problem).toContain('ADR-0013');
    }
    // NODE_OPTIONS で渡された条件も見る(空白で区切った、ほかの項目と並ぶ形・--conditions=x・-C x)
    for (const nodeOptions of [`--conditions=${SOURCE_CONDITION}`, `--max-old-space-size=512 --conditions ${SOURCE_CONDITION}`, `-C ${SOURCE_CONDITION}`]) {
      expect(sourceConditionProblem([], '/somewhere/node_modules/@kaninabe/runtime', NOTHING, nodeOptions), nodeOptions).toContain(SOURCE_CONDITION);
    }
    expect(sourceConditionProblem([], '/pkg', NOTHING, '--max-old-space-size=512')).toBeUndefined();
    expect(sourceConditionProblem([], '/pkg', EVERYTHING, `--conditions=${SOURCE_CONDITION}`)).toBeUndefined();
    // 存在の判定は、パッケージの根の下の `src` に対して聞く(別の場所を聞かない)
    const asked: string[] = [];
    sourceConditionProblem(['--conditions', SOURCE_CONDITION], '/pkg', (path) => {
      asked.push(path);
      return false;
    });
    expect(asked).toEqual([join('/pkg', 'src')]);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-002
  it('src がある(このリポジトリ)か、ワーカーが条件を持たないなら、報告しない', () => {
    expect(sourceConditionProblem(['--conditions', SOURCE_CONDITION], '/pkg', EVERYTHING)).toBeUndefined();
    expect(sourceConditionProblem([`--conditions=${SOURCE_CONDITION}`], '/pkg', EVERYTHING)).toBeUndefined();
    expect(sourceConditionProblem([], '/pkg', NOTHING)).toBeUndefined();
    expect(sourceConditionProblem(['--conditions', 'node', '--conditions', 'development'], '/pkg', NOTHING)).toBeUndefined();
    // 名前が似ているだけの条件・旧名・別のフラグの値には反応しない
    expect(sourceConditionProblem(['--conditions', `${SOURCE_CONDITION}-x`], '/pkg', NOTHING)).toBeUndefined();
    expect(sourceConditionProblem(['--conditions', 'test'], '/pkg', NOTHING)).toBeUndefined();
    expect(sourceConditionProblem(['--import', SOURCE_CONDITION], '/pkg', NOTHING)).toBeUndefined();
    // 実際のこのリポジトリでも通る(実在の runtime の根・実在の判定)
    expect(sourceConditionProblem(['--conditions', SOURCE_CONDITION], RUNTIME_DIR, existsSync)).toBeUndefined();
  });

  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-003
  it('仕組みが配る 2 つのセットアップファイルは、先頭の import で守りを読み込む', () => {
    const guardFile = join(TESTING_DIR, 'source-condition.mts');
    expect(existsSync(guardFile)).toBe(true);
    for (const setup of ['local/setup-env.mts', 'http/next-async-context.mts']) {
      const file = join(TESTING_DIR, setup);
      const source = ts.createSourceFile(file, readFileSync(file, 'utf-8'), ts.ScriptTarget.Latest, true);
      const first = source.statements.find(ts.isImportDeclaration);
      expect(first, `${setup} に import が無い`).toBeDefined();
      const specifier = first !== undefined && ts.isStringLiteral(first.moduleSpecifier) ? first.moduleSpecifier.text : '';
      // 副作用だけの import(名前を取らない)で、ファイルの最初の import である
      expect(first?.importClause, `${setup} の最初の import は守りの副作用 import`).toBeUndefined();
      expect(resolve(join(file, '..'), specifier.replace(/\.mjs$/u, '.mts')), `${setup} の最初の import ${specifier}`).toBe(guardFile);
    }
  });
});

/** 閉じた表: リポジトリの vitest 設定の全部(理由つき)。足したら表に足す。 */
const CONFIGS: Readonly<Record<string, 'source' | 'projects'>> = {
  'framework/runtime/vitest.config.mts': 'source',
  'framework/adapters/log-axiom/vitest.config.mts': 'source',
  'framework/adapters/postgrest/vitest.config.mts': 'source',
  'framework/adapters/supabase-session/vitest.config.mts': 'source',
  'legacy/spec-tools/vitest.config.ts': 'source',
  'legacy/spec-tools/vitest.heavy.config.ts': 'source',
  'legacy/spec-tools/vitest.integration.config.ts': 'source',
  // 4 つのパッケージの設定を projects で束ねるだけ(解決の設定を持たない)
  'vitest.config.mts': 'projects',
};

/** リポジトリの全 vitest 設定(`node_modules`・`dist`・`.git` の外)。 */
function vitestConfigsOnDisk(dir: string, found: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) vitestConfigsOnDisk(path, found);
    else if (/^vitest(\.[a-z-]+)?\.config\.(m?ts|m?js)$/u.test(entry.name)) found.push(relative(REPO_ROOT, path));
  }
  return found;
}

interface LoadedConfig {
  readonly resolve?: { readonly conditions?: readonly string[] };
  readonly ssr?: { readonly resolve?: { readonly conditions?: readonly string[] } };
  readonly test?: { readonly projects?: readonly unknown[] };
}

describe('このリポジトリのテストの設定は、ソースを指す条件を持つ(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-004
  it('vitest 設定の全部(閉じた表)が、条件を ssr.resolve.conditions に持つ(resolve.conditions だけでは効かない)', async () => {
    expect(vitestConfigsOnDisk(REPO_ROOT).sort()).toEqual(Object.keys(CONFIGS).sort());
    for (const [path, kind] of Object.entries(CONFIGS)) {
      const loaded = (await import(pathToFileURL(join(REPO_ROOT, path)).href)) as { readonly default: LoadedConfig };
      const config = loaded.default;
      if (kind === 'projects') {
        expect(config.test?.projects?.length ?? 0, `${path} は projects だけを持つ`).toBeGreaterThan(0);
        expect(config.ssr, `${path} は解決の設定を持たない`).toBeUndefined();
        continue;
      }
      expect(config.ssr?.resolve?.conditions, `${path} の ssr.resolve.conditions`).toContain(SOURCE_CONDITION);
    }
  });
});

interface PackageJson {
  readonly name: string;
  readonly exports?: Readonly<Record<string, unknown>>;
  readonly files?: readonly string[];
}

/** 条件の鍵の全部(入れ子の条件も数える)。 */
function conditionKeys(value: unknown, into: Set<string> = new Set()): ReadonlySet<string> {
  if (typeof value !== 'object' || value === null) return into;
  for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
    if (!key.startsWith('.')) into.add(key);
    conditionKeys(nested, into);
  }
  return into;
}

/** `exports` を歩いて、文字列の目標とそれを持つ直近の鍵(条件名またはサブパス)を全部集める(入れ子も)。 */
function stringTargets(value: unknown, key = ''): readonly { readonly key: string; readonly target: string }[] {
  if (typeof value === 'string') return [{ key, target: value }];
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, nested]) => stringTargets(nested, k));
}

describe('旧名の条件は残らない(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-006
  it('仕組みのどのパッケージの exports にも、旧名の test 条件は無く、ソースを指す条件は kaninabe-source だけである', () => {
    const dirs = [RUNTIME_DIR, join(REPO_ROOT, 'framework', 'lint-config')];
    const adapters = join(REPO_ROOT, 'framework', 'adapters');
    for (const name of readdirSync(adapters)) if (existsSync(join(adapters, name, 'package.json'))) dirs.push(join(adapters, name));
    let sourceEntries = 0;
    for (const dir of dirs) {
      const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf-8')) as PackageJson;
      const shipsSource = pkg.files === undefined || pkg.files.some((entry) => entry === 'src' || entry.startsWith('src/'));
      expect(conditionKeys(pkg.exports).has('test'), `${pkg.name} の exports に旧名の test 条件が残っている`).toBe(false);
      // 入れ子も含めて、./src/ を指す文字列の目標は全部 kaninabe-source の鍵の下にある(別の名前でソースを指す条件を作らない)
      for (const { key, target } of stringTargets(pkg.exports)) {
        if (!target.startsWith('./src/')) continue;
        // サブパスの鍵が直に src を指してよいのは、src を配るパッケージ(`files` を持たない lint-config)だけ
        if (key.startsWith('.')) {
          expect(shipsSource, `${pkg.name}: 入口 ${key} が、配らない src(${target})を直に指す`).toBe(true);
          continue;
        }
        expect(key, `${pkg.name}: ${target} を指す条件`).toBe(SOURCE_CONDITION);
        sourceEntries += 1;
        // 条件の指す先は src の実在するファイルである(指す先の無い条件を足さない)
        expect(existsSync(join(dir, target)), `${pkg.name} の ${SOURCE_CONDITION} の指す先 ${target}`).toBe(true);
      }
    }
    // runtime は多数の入口を持つ(条件が 1 本も無い = 改名が全部落ちた、ではない)
    expect(sourceEntries).toBeGreaterThan(10);
  });
});

describe('設定を書き出す生成器も、ソースを指す条件を書く(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-SRCCOND-007
  it('題材の木へ書き出す vitest 設定の 2 つの書き手は、conditions の 2 行ともに kaninabe-source を持ち、旧名の test を持たない', () => {
    const writers: readonly (readonly [string, readonly string[]])[] = [
      ['vitestConfig', vitestConfig(TEST_LAYOUT)],
      ['includeVitestConfig', includeVitestConfig(['src/x.test.ts'])],
    ];
    let checked = 0;
    for (const [name, lines] of writers) {
      const conditionLines = lines.filter((line) => /^\s*conditions:/u.test(line));
      expect(conditionLines.length, `${name} の conditions の行(ssr.resolve と resolve の 2 つ)`).toBe(2);
      for (const line of conditionLines) {
        expect(line, name).toContain(`'${SOURCE_CONDITION}'`);
        expect(line, name).not.toContain("'test'");
        checked += 1;
      }
    }
    // 2 つの書き手 × 2 行(母集合が空になった日に黙って緑にならない)
    expect(checked).toBe(4);
  });
});
