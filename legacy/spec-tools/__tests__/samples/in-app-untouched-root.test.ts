/**
 * 通し実行(`harness.ts`)も、`generate`(CLI)と同じ入口 `composeGenerationScope` に**製品の宣言の根**を渡すだけで、
 * 絞らない木の決め方(置き場ではなく役割が先)が同じになることのテスト。
 *
 * 絞る側が知る根は入口が作る(呼び手は作れない)ので、`migrations` を実装の木の中に宣言した製品を通し実行へ通すと、CLI と同じく
 * migration は印を持たず・絞られず・全部が出る。入口を通らない呼び手が(位置だけの古い規則で)根を作れる形に戻れば、
 * この test は印の無い section の誤りで落ちる。
 */

import { describe, expect, it } from 'vitest';
import { declareImplemented, runSampleSystem } from './harness.js';

const DEFAULT_DIR = 'supabase/migrations/';
const IN_APP_DIR = 'app/migrations/';

/** ある置き場の file(置き場を除いた名前 → 本文)。 */
function under(files: ReadonlyMap<string, string>, dir: string): Map<string, string> {
  return new Map([...files].filter(([file]) => file.startsWith(dir)).map(([file, text]) => [file.slice(dir.length), text]));
}

describe('migrations を実装の木の中に宣言した通し実行は、CLI と同じ入口で同じ結果になる', () => {
  const moveMigrations = { 'product.md': (text: string): string => text.replace('migrations: supabase/migrations', 'migrations: app/migrations') };

  it.each([
    ['キー無し', {}],
    ['implemented: []', declareImplemented([])],
  ] as const)('%s: 止まらず、migration は既定の置き場と同じ中身で全部が出る', async (_label, scope) => {
    const reference = await runSampleSystem('library', { skipTypecheck: true, rewrite: { ...scope } });
    const inApp = await runSampleSystem('library', { skipTypecheck: true, rewrite: { ...scope, ...moveMigrations } });

    const expected = under(reference.generatedFiles, DEFAULT_DIR);
    expect(expected.size).toBeGreaterThan(0);
    expect(under(inApp.generatedFiles, IN_APP_DIR)).toEqual(expected);
    expect(inApp.dropped.filter((file) => file.startsWith(IN_APP_DIR))).toEqual([]);
  });
});
