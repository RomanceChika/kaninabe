/**
 * 実装の範囲の宣言(`implemented`)を持たない製品の `generate` が、**この木に置かれたデモ製品**(リポジトリ直下の `product.md` と `docs/specs`)でも
 * キーを足す前と同じ出力であることを、別プロセスで見る。題材の写し(`generate-scope.test.ts`)と別に持つのは、デモ製品が
 * コミットされた生成ブロックを持つ唯一の製品だからである。
 *
 *   - キーが無い `generate` は、新しい行を出さず、コミットされた仕様の生成ブロックを 1 バイトも変えない
 *   - 持ち主の id を全部列挙すると、キーが無いときと出力が同じ(`product.md` の宣言の行と、宣言の写しである範囲の表の `declared` を除く。何も絞られない)
 *
 * 持ち主の一覧は verify の実行の結果(検査の仕分けと同じ 1 本)から取る。使い捨ての写しに対して実行する(木は触らない)。
 * **子プロセスを起こす**ので重い組に載せる。
 */

import { cpSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runAllVerifications } from '../../../lib/compose/verify-pipeline.js';
import { PRODUCT_DECL_FILE } from '../../../lib/io/paths.js';
import { cleanupTemps, cliPath, editFile, filesOf, SLOW, temp } from '../../helpers/book-entry-fixture.js';
import { TEST_VERIFY_INPUTS } from '../../helpers/platform.js';
import { scopeOf } from '../../helpers/implemented-scope-eval.js';
import { runToolCli, TOOL_ROOT, TOOL_TREE } from '../../helpers/run-tool-cli.js';

afterAll(cleanupTemps);

/** デモ製品の写し(宣言と仕様の木だけ。生成物・本の置き場はまだ無い)。 */
function demoCopy(label: string): string {
  const root = temp(label);
  cpSync(path.join(TOOL_ROOT, PRODUCT_DECL_FILE), path.join(root, PRODUCT_DECL_FILE));
  cpSync(path.join(TOOL_ROOT, 'docs/specs'), path.join(root, 'docs/specs'), { recursive: true });
  return root;
}

/** 本物の generate。 */
function generate(root: string): ReturnType<typeof runToolCli> {
  return runToolCli(cliPath('generate-docs.ts'), TOOL_TREE, ['--root', root]);
}

/** 範囲の行(要約)。 */
const summaryLines = (text: string): string[] => text.split('\n').filter((line) => line.startsWith('生成の範囲:'));

/** 実装の範囲の表(宣言の写しなので、宣言すると変わるのはこの file だけ)。 */
const SCOPE_TABLE = 'app/src/domain/generated/implemented-scope.ts';

/** 宣言の行と範囲の表を除いた木(相対パス → 本文)。 */
function treeOf(root: string): Map<string, string> {
  return new Map(filesOf(root).filter((file) => file !== PRODUCT_DECL_FILE && file !== SCOPE_TABLE).map((file) => [file, readFileSync(path.join(root, file), 'utf-8')]));
}

/** 範囲の表(書いてあるものを評価して取り出す)。 */
const scopeTableOf = (root: string) => scopeOf(readFileSync(path.join(root, SCOPE_TABLE), 'utf-8'));

describe('デモ製品の generate', () => {
  it(
    'キーが無ければ新しい行を出さず、コミットされた仕様の生成ブロックを変えない。持ち主を全部列挙した木と宣言の行以外が同じ',
    async () => {
      const plain = demoCopy('demo-plain');
      const plainRun = generate(plain);
      expect(plainRun.status, plainRun.stderr).toBe(0);
      expect(summaryLines(plainRun.stdout)).toEqual([]);
      expect(`${plainRun.stdout}${plainRun.stderr}`).not.toContain('範囲');

      // 仕様の生成ブロックは、リポジトリにコミットされた文書と同じ(キーが無ければ、仕様側は何も変わらない)
      const specs = [...treeOf(plain)].filter(([file]) => file.startsWith('docs/specs/'));
      expect(specs.length).toBeGreaterThan(0);
      for (const [file, text] of specs) expect(text, file).toBe(readFileSync(path.join(TOOL_ROOT, file), 'utf-8'));

      const { scopeOwners } = await runAllVerifications({ ...TEST_VERIFY_INPUTS, domainRoot: path.join(plain, 'docs/specs/domain') });
      const ids = [...new Set(scopeOwners.map((owner) => owner.id))];
      expect(ids.length).toBeGreaterThan(0);
      const listed = demoCopy('demo-listed');
      editFile(listed, PRODUCT_DECL_FILE, (text) => text.replace(/(\nuses:\n(?:  - .*\n)+)/u, `$1implemented: [${ids.join(', ')}]\n`));
      const listedRun = generate(listed);
      expect(listedRun.status, listedRun.stderr).toBe(0);

      expect(treeOf(listed)).toEqual(treeOf(plain));
      // 範囲の表は宣言の写し: 全部を列挙しても、違うのは declared だけ(全部の表・全部の関数が範囲の中)
      expect(scopeTableOf(plain).declared).toBe(false);
      expect(scopeTableOf(listed)).toEqual({ ...scopeTableOf(plain), declared: true });
      const strip = (text: string): string => text.split('\n').filter((line) => !line.startsWith('生成の範囲:')).join('\n');
      expect(strip(listedRun.stdout)).toBe(plainRun.stdout);
    },
    SLOW * 2,
  );
});
