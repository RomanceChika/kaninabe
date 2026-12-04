/**
 * 題材の通し実行の進め方(`db-run.ts`)。許可を失ったかを手放す前に確定させ、正常な返却は終了コード 0・喪失は戻しなしで 1 になることを、
 * 偽の構築・戻し・許可で挙動として固定する。
 */

import { describe, expect, it } from 'vitest';
import { exitCodeOf, runSamples, type RunDeps } from '../../../../../lib/targets/supabase/samples/db-run.js';
import type { SampleOutcome } from '../../../../../lib/targets/supabase/samples/db-report.js';
import type { ResetResult } from '../../../../../lib/targets/supabase/samples/db-reset.js';

const OK_RESET: ResetResult = { ok: true, elapsedMs: 1, output: '', ready: null };
const outcome = (name: string): SampleOutcome => ({ name, migrations: 1, reset: OK_RESET, tests: null, rlsFiles: 0, parity: null, wiring: null, noDb: null });

/** 偽の部品。`loseAfterBuild` 番目の構築のあとに許可を失い、手放す(release)と以後いつも「持っていない」になる(実物の子が終わるのと同じ)。 */
function fakes(options: { readonly loseAfterBuild?: number; readonly loseInRestore?: boolean; readonly throwOnBuild?: number; readonly restoreThrows?: boolean } = {}): { readonly deps: RunDeps; readonly log: string[]; readonly built: string[]; readonly restored: number[]; readonly released: number[] } {
  const log: string[] = [];
  const built: string[] = [];
  const restored: number[] = [];
  const released: number[] = [];
  let lost = false;
  let released_ = false;
  const deps: RunDeps = {
    build: (name) => {
      built.push(name);
      if (options.loseAfterBuild === built.length) lost = true;
      if (options.throwOnBuild === built.length) return Promise.reject(new Error('build failed'));
      return Promise.resolve(outcome(name));
    },
    restoreReset: () => {
      restored.push(1);
      if (options.restoreThrows === true) return Promise.reject(new Error('restore failed'));
      if (options.loseInRestore === true) lost = true;
      return Promise.resolve(OK_RESET);
    },
    release: () => {
      released.push(1);
      released_ = true;
      return Promise.resolve();
    },
    held: () => !lost && !released_,
    log: (line) => log.push(line),
    error: (line) => log.push(line),
    lostMessage: 'LOST',
    restoreLines: () => [],
    seconds: () => '0.0 秒',
  };
  return { deps, log, built, restored, released };
}

describe('題材の通し実行の進め方', () => {
  it('戻しありの正常終了: 戻して手放し、許可は失っておらず、終了コードは 0', async () => {
    const f = fakes();
    const result = await runSamples(['a', 'b'], true, f.deps);
    expect(f.built).toEqual(['a', 'b']);
    expect(f.restored).toHaveLength(1);
    expect(f.released).toHaveLength(1);
    expect(result.lost).toBe(false);
    expect(exitCodeOf(0, result.lost)).toBe(0);
  });

  it('戻しなしの正常終了: 戻さず、許可は失っておらず、終了コードは 0(手放したあとの子の終了を喪失と取り違えない)', async () => {
    const f = fakes();
    const result = await runSamples(['a', 'b'], false, f.deps);
    expect(f.restored).toHaveLength(0);
    expect(f.released).toHaveLength(1);
    expect(result.lost).toBe(false);
    expect(exitCodeOf(0, result.lost)).toBe(0);
  });

  it('途中で許可を失ったら、次の題材にも戻しにも進まず、終了コードは 1', async () => {
    const f = fakes({ loseAfterBuild: 1 });
    const result = await runSamples(['a', 'b', 'c'], true, f.deps);
    expect(f.built).toEqual(['a']);
    expect(f.restored).toHaveLength(0);
    expect(f.released).toHaveLength(1);
    expect(result.lost).toBe(true);
    expect(f.log).toContain('samples:db: LOST');
    expect(exitCodeOf(0, result.lost)).toBe(1);
  });

  it('戻しの reset の取り直しで失ったときも、終了コードは 1', async () => {
    const f = fakes({ loseInRestore: true });
    const result = await runSamples(['a'], true, f.deps);
    expect(result.lost).toBe(true);
    expect(exitCodeOf(0, result.lost)).toBe(1);
  });

  it('構築が例外で抜けても、許可があり戻しを求められていれば戻しが 1 回走り、手放し、元の例外が出る', async () => {
    const f = fakes({ throwOnBuild: 1 });
    await expect(runSamples(['a', 'b'], true, f.deps)).rejects.toThrow('build failed');
    expect(f.built).toEqual(['a']);
    expect(f.restored).toHaveLength(1);
    expect(f.released).toHaveLength(1);
  });

  it('構築が例外で抜け、戻しなしなら戻さず、元の例外が出る', async () => {
    const f = fakes({ throwOnBuild: 1 });
    await expect(runSamples(['a'], false, f.deps)).rejects.toThrow('build failed');
    expect(f.restored).toHaveLength(0);
    expect(f.released).toHaveLength(1);
  });

  it('構築が例外で抜け、許可も失っていれば、戻しは 0 回で元の例外が出る', async () => {
    const f = fakes({ throwOnBuild: 1, loseAfterBuild: 1 });
    await expect(runSamples(['a'], true, f.deps)).rejects.toThrow('build failed');
    expect(f.restored).toHaveLength(0);
    expect(f.released).toHaveLength(1);
  });

  it('構築の例外のあとで戻しが投げても、元の例外を隠さない', async () => {
    const f = fakes({ throwOnBuild: 1, restoreThrows: true });
    await expect(runSamples(['a'], true, f.deps)).rejects.toThrow('build failed');
    expect(f.released).toHaveLength(1);
  });

  it('結末の報告が失敗なら、許可を失っていなくても 1', () => {
    expect(exitCodeOf(1, false)).toBe(1);
  });
});
