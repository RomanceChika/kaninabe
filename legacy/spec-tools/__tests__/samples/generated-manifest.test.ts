/**
 * 実装の範囲(`implemented`)のキーが無い 6 題材の `generate` の出力は、**この PR より前の出力と 1 byte も変わらない**。
 *
 * 他の test は比べる 2 つを同じ版の生成器から作るので、両方が同じように動く変更(出力を変える変更)には気づけない。ここは **コミットした目録**
 * (`__tests__/fixtures/generated-manifests/{題材}.sha256`。file の相対パス → 内容の sha256 と件数。PR の前の基準の木で作ったもの)と比べ、
 * 食い違った file のパスを名指して落とす。
 *
 * 生成の出力を意図して変えるときは、目録の更新で宣言する(basis の変更): `UPDATE_GENERATED_MANIFEST=1` を付けてこの test を回すと書き直し、**その回は必ず赤で終わる**
 * (旗を外して回し直した緑だけが「目録と同じ」を言う)。`CI` が設定された環境では旗を拒む。目録は **変えた後の木から書き直さない限り**緑にならない —— つまり、出力の変化は目録の差分としてレビューに必ず載る。
 */

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { manifestDiff, manifestOf, manifestText, parseManifest } from './generated-manifest.js';
import { runSampleSystem } from './harness.js';

const MANIFESTS = path.join(import.meta.dirname, '../fixtures/generated-manifests');
const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
const UPDATE = process.env.UPDATE_GENERATED_MANIFEST === '1';

describe('キー無しの出力は目録(PR の前の基準)と同じ', () => {
  it.each(SAMPLES)('題材 %s: 出る file の集合と内容の hash が目録と一致する', async (name) => {
    // 更新の旗は、単独では緑にしない: CI では拒み、書いた回は必ず赤で終える(旗を外して回し直した緑だけが「目録と同じ」を言う)
    expect(UPDATE && process.env.CI !== undefined && process.env.CI !== '', 'UPDATE_GENERATED_MANIFEST は CI では使えない(目録は手元で更新してコミットする)').toBe(false);
    const run = await runSampleSystem(name);
    const actual = manifestOf(run.generatedFiles);
    const file = path.join(MANIFESTS, `${name}.sha256`);
    if (UPDATE) {
      writeFileSync(file, manifestText(actual));
      expect.fail(`目録 ${name}.sha256 を書き直しました。UPDATE_GENERATED_MANIFEST を外して回し直してください(旗を付けた回は緑にならない)`);
    }
    const expected = parseManifest(readFileSync(file, 'utf-8'));
    const diff = manifestDiff(expected, actual);

    expect(diff, `目録と違う file(追加 / 消えた / 内容が変わった)。出力を意図して変えたなら UPDATE_GENERATED_MANIFEST=1 で目録を更新する`).toEqual({ added: [], removed: [], changed: [] });
    expect(actual.count).toBe(expected.count);
  }, 600_000);

  it('目録は 6 題材ぶんあり、どれも空でない(空の目録で緑にならない)', () => {
    for (const name of SAMPLES) {
      const manifest = parseManifest(readFileSync(path.join(MANIFESTS, `${name}.sha256`), 'utf-8'));

      expect(manifest.count, name).toBeGreaterThan(0);
      expect(Object.keys(manifest.files)).toHaveLength(manifest.count);
    }
  });
});
