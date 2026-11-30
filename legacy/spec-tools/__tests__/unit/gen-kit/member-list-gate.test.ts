/**
 * 生成器のソースが、メンバーを一覧から作る型の宣言を**gen-kit の補助を通さず直書きしない**ことの構造の見張り
 * (`docs/rules/process/common/tooling/standards/scripts-code-quality.md` §実装)。
 *
 * 一覧が空の製品で空のオブジェクト型(製品の lint が落とす)を出す穴は、生成器ごとに塞ぐと新しい生成器がまた開ける。
 * そこで `lib/generate` と `lib/gen-kit` のソースを走査し、「型の宣言の開きの行の直後が一覧の展開だけで、閉じに続く」形を、
 * 補助(`member-list-type.ts`)の外では 1 件も許さない。字面だけを見るので、固定の行が 1 つでもある宣言(Props など)は見ない。
 * 走査自身(正例・負例)もここで固定する。
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { rawMemberLists } from '../../helpers/raw-member-lists.js';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const HELPER = 'lib/gen-kit/member-list-type.ts';

/** 配下の `.ts` ファイル(ルート相対)。 */
function sourcesUnder(dir: string): readonly string[] {
  return readdirSync(join(ROOT, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourcesUnder(path);
    return entry.name.endsWith('.ts') ? [relative('.', path)] : [];
  });
}

describe('メンバー一覧の型の直書きの走査(仕組み自身)', () => {
  const lines = (...rows: string[]): string => rows.join('\n');

  it('開きの直後が展開 1 つだけで閉じに続く形を見つける(複数行の展開・テンプレート・type 別名も)', () => {
    expect(rawMemberLists(lines("  return [", "    'export interface X {',", "    ...xs.map((x) => `  readonly ${x}: string;`),", "    '}',", "  ];"))).toHaveLength(1);
    expect(rawMemberLists(lines("    `export interface ${name} {`,", "    ...xs", "      .map((x) => x),", "    '}',"))).toHaveLength(1);
    expect(rawMemberLists(lines("    'export type X = {',", "    ...xs,", "    '};',"))).toHaveLength(1);
  });

  it('固定の行が 1 つでもあれば、展開があっても見つけない(空にならない)', () => {
    expect(rawMemberLists(lines("    'export interface X {',", "    ...xs,", "    '  readonly skin?: string;',", "    '}',"))).toEqual([]);
    expect(rawMemberLists(lines("    'export interface X {',", "    '  readonly id: string;',", "    ...xs,", "    '}',"))).toEqual([]);
    expect(rawMemberLists(lines("    'export interface X {',", "    ...a,", "    ...b,", "    '}',"))).toEqual([]);
  });

  it('展開が開きの直後でなければ見つけない。開きに見えない行も見つけない', () => {
    expect(rawMemberLists(lines("    'export interface X {',", "    '  /** doc */',", "    ...xs,", "    '}',"))).toEqual([]);
    expect(rawMemberLists(lines("    ...xs,", "    '}',"))).toEqual([]);
    expect(rawMemberLists("const a = [...xs];")).toEqual([]);
  });
});

describe('生成器のソースに、メンバー一覧の型の直書きは無い', () => {
  it('lib/generate と lib/gen-kit の全ソース(補助そのものを除く)を走査して 0 件', () => {
    const sources = [...sourcesUnder('lib/generate'), ...sourcesUnder('lib/gen-kit')].filter((path) => path !== HELPER);
    expect(sources.length, '走査の対象が空で緑にならない').toBeGreaterThan(50);
    const found = sources.flatMap((path) => rawMemberLists(readFileSync(join(ROOT, path), 'utf8')).map((entry) => `${path}:${entry.line} ${entry.text}`));
    expect(found, '一覧が空のとき空のオブジェクト型を出す。interfaceLines / objectTypeLines を通す').toEqual([]);
  });
});
