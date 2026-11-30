import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import * as tsParser from '@typescript-eslint/parser';
import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';
import { detectRepoRoot } from '../../../lib/io/paths.js';

/**
 * **テスト専用の口(`setZ3MemoForTests`)を製品のコードから読めなくする**設定(`eslint.config.mjs` の `no-restricted-imports`)の単体テスト。
 *
 * 実際の設定を読み、`lib/` の file として検査する。名前つき import・再エクスポート・名前空間 import は error、読んでよい口(`z3Stats`)は緑、
 * テストの path(`__tests__/`)は対象外。設定の他の規則の指摘は数えない。
 */

const toolRoot = detectRepoRoot(import.meta.dirname);
const config = (await import(pathToFileURL(join(toolRoot, 'legacy/spec-tools/eslint.config.mjs')).href)) as { readonly default: Linter.Config[] };

/** 本文を `file`(ツールの木の相対 path)として検査し、この規則の指摘の数を返す。 */
function restricted(source: string, file: string): number {
  const linter = new Linter({ configType: 'flat', cwd: join(toolRoot, 'legacy/spec-tools') });
  const base = config.default.map((block) => ({ ...block, languageOptions: { ...block.languageOptions, parser: tsParser as Linter.Parser } }));
  const messages = linter.verify(source, base, file);
  const fatal = messages.filter((message) => message.fatal === true);
  if (fatal.length > 0) throw new Error(`構文を読めない: ${fatal[0]?.message ?? ''}`);
  return messages.filter((message) => message.ruleId === 'no-restricted-imports').length;
}

const RED: Readonly<Record<string, string>> = {
  '名前つき import': "import { setZ3MemoForTests } from '../guard/z3.js';\nexport const used = setZ3MemoForTests;\n",
  '再エクスポート': "export { setZ3MemoForTests } from '../guard/z3.js';\n",
  '名前空間 import': "import * as z3 from '../guard/z3.js';\nexport const used = z3;\n",
};

describe('テスト専用の口は製品のコード(lib / cli)から読めない', () => {
  it.each(Object.entries(RED))('%s は lib の file では error', (_name, source) => {
    expect(restricted(source, 'lib/compose/x.ts')).toBeGreaterThan(0);
  });

  it('cli の file でも error', () => {
    expect(restricted(RED['名前つき import'] ?? '', 'cli/x.ts')).toBeGreaterThan(0);
  });

  it('読んでよい口(z3Stats)は緑', () => {
    expect(restricted("import { z3Stats } from '../guard/z3.js';\nexport const used = z3Stats;\n", 'lib/compose/x.ts')).toBe(0);
  });

  it('テストの path は対象外', () => {
    expect(restricted(RED['名前つき import'] ?? '', '__tests__/samples/x.test.ts')).toBe(0);
  });
});
