/**
 * 手書きの土台の接地の読み手(`t12-surface-base-declared.ts`)のソースに、JavaScript の空白(`\s`・`.trim()`)を残さない見張り。
 *
 * JavaScript の空白は U+00A0・U+3000・U+FEFF などを含むが、PostgreSQL の空白は space・\t・\n・\r・\f・\v だけで、
 * 残りは識別子の文字である。空白の判断は PostgreSQL の空白を 1 か所で定義して使う(コメントの行は見ない)。
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SOURCE = join(import.meta.dirname, '..', '..', '..', '..', 'lib', 'data', 'verifiers', 't12-surface-base-declared.ts');

describe('手書きの土台の接地の読み手のソース', () => {
  it('コードの行に JavaScript の空白(\s の文字クラス・.trim())が無い', () => {
    const code = readFileSync(SOURCE, 'utf8')
      .split('\n')
      .filter((line) => !/^\s*(\/\*|\*|\/\/)/.test(line));
    expect(code.length).toBeGreaterThan(50);
    const found = code.filter((line) => /\\s|\.trim\(\)/.test(line));
    expect(found).toEqual([]);
  });
});
