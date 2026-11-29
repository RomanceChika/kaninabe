/**
 * 題材の通し実行が生成した木に、`p_actor_*` を書いたファイルが 1 つも無いことのテスト(`layer/no-wire-identity-keys`)。
 *
 * 実行者の識別(`p_actor_id` / `p_actor_roles`)を DB の引数に書くのは、識別(`WireIdentity`)を受けた PostgREST の adapter だけである。
 * 生成物に例外の口を作らない(生成物の見出しで免除する形は採らない)ので、**生成した全部のファイルがそのまま規則の下に入る**。
 * 見るのは、3 つの題材(`stores` は外から届く通知の受信口を持ち、`expenses` と `library` は持たない)の生成物のうち、
 * 実行する TypeScript の全部(`domain/generated` の純粋なデータと、テストを除く)で、規則の報告が 0 件であること。
 * 通し実行は生成した木の型検査も行うので、受信口の配線が識別を受ける `apply` の型もここで見える。
 */

import { createRequire } from 'node:module';
import { join } from 'node:path';
import * as tsParser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import type { Rule } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';
import { FRAMEWORK_LINT_CONFIG_DIR, detectRepoRoot } from '../../lib/io/paths.js';
import { runSampleSystem } from './harness.js';
import type { SampleRun } from './harness.js';

const toolRoot = detectRepoRoot(import.meta.dirname);
const rule: Rule.RuleModule = createRequire(join(toolRoot, 'package.json'))(
  join(toolRoot, FRAMEWORK_LINT_CONFIG_DIR, 'src', 'rules', 'no-wire-identity-keys.mjs'),
).noWireIdentityKeys;

/** 規則を実際の ESLint(フラット config。TypeScript の構文を読む)に載せて 1 ファイルを検査し、報告の行(ファイル: メッセージ)を返す。 */
function reportsOf(file: string, source: string): readonly string[] {
  const linter = new Linter({ configType: 'flat' });
  const messages = linter.verify(
    source,
    [
      {
        files: ['**/*.{ts,tsx,mts}'],
        plugins: { layer: { rules: { 'no-wire-identity-keys': rule } } },
        rules: { 'layer/no-wire-identity-keys': 'error' },
        languageOptions: { parser: tsParser as Linter.Parser, ecmaVersion: 2022, sourceType: 'module' },
      },
    ],
    file,
  );
  return messages.map((message) => `${file}:${String(message.line)} ${message.fatal === true ? '構文を読めない: ' : ''}${message.message}`);
}

/** 規則の対象のファイル(実行する TypeScript。`domain/generated` の純粋なデータと、テストと、テストの置き場を除く)。 */
function linted(run: SampleRun): readonly string[] {
  return [...run.generatedFiles.keys()].filter(
    (file) => /\.(ts|tsx|mts)$/u.test(file) && !file.includes('/domain/generated/') && !file.includes('/__tests__/') && !/\.test\.[a-z]+$/u.test(file),
  );
}

describe.each([
  ['expenses', false],
  ['stores', true],
  ['library', false],
] as const)('題材 %s の生成物は p_actor_ を書かない', (name, hasInbound) => {
  let run: SampleRun;

  beforeAll(async () => {
    run = await runSampleSystem(name);
  });

  it('規則の対象のファイルが全部、規則の報告 0 件である(受信口の配線を含む)', () => {
    const files = linted(run);
    const inbound = files.filter((file) => file.includes('/composition/inbound/'));

    // 空振りの緑にしない: 見たファイルが在り、受信口を持つ題材ではその配線を見ている。
    expect(files.length).toBeGreaterThan(0);
    expect(inbound.length > 0).toBe(hasInbound);
    expect(files.flatMap((file) => reportsOf(file, run.generatedFiles.get(file) ?? ''))).toEqual([]);
  });

  it('生成した木の型検査が通る(受信口の配線が識別を受ける apply の型を含む)', () => {
    expect(run.typecheck.diagnostics).toEqual([]);
    expect(run.typecheck.ok).toBe(true);
  });
});
