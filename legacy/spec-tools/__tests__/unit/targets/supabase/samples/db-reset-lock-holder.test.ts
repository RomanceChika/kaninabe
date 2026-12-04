/**
 * 錠を持つ子プロセスの起こし方のテスト(`db-reset.ts` の `lockHolderSpawnOptions`)。
 *
 * 作業ディレクトリは**リポジトリルート**である。製品の実装の木(`app/`)を作業ディレクトリにすると、実装の木が無いこの木では
 * 子が起きない(F28 で通し実行がここで落ちた)。
 */

import { describe, expect, it } from 'vitest';
import { lockHolderSpawnOptions } from '../../../../../lib/targets/supabase/samples/db-reset.js';

describe('lockHolderSpawnOptions', () => {
  it('作業ディレクトリは渡したリポジトリルートそのもの(app/ を足さない)', () => {
    expect(lockHolderSpawnOptions('/repo').cwd).toBe('/repo');
  });

  it('標準入出力は pipe・pipe・inherit(合図を読み、入力を閉じて放す)', () => {
    expect(lockHolderSpawnOptions('/repo').stdio).toEqual(['pipe', 'pipe', 'inherit']);
  });
});
