/**
 * 生成物が呼ぶ手書きの土台が無いとき、製品の型検査がそのモジュールの名前を挙げて落ちることのテスト。
 *
 * 型検査の対象にはリクエスト前段(`proxy.ts`。生成物)が入っていて、それが呼ぶセッションの更新(土台)の代用は
 * `harness.ts` の `FOUNDATION_STUBS` が 1 か所で宣言して置く。置けば型が通り、1 本外せば落ちる —— 落ちなければ、
 * 土台の欠けが「製品の型検査が見つける」という主張を誰も踏んでいないことになる。
 */

import { describe, expect, it } from 'vitest';
import { runSampleSystem } from './harness.js';

describe('土台の代用と型検査(library 題材)', () => {
  it('土台の代用を置けば、リクエスト前段まで含めた型検査が通る', async () => {
    const run = await runSampleSystem('library');
    expect(run.generatedFiles.has('app/src/proxy.ts')).toBe(true);
    expect(run.typecheck.diagnostics).toEqual([]);
    expect(run.typecheck.ok).toBe(true);
  });

  it('セッションの更新の代用を 1 本外すと、型検査がそのモジュールの名前を挙げて落ちる', async () => {
    const run = await runSampleSystem('library', { withoutFoundation: 'session-refresh' });
    expect(run.typecheck.ok).toBe(false);
    const named = run.typecheck.diagnostics.filter((line) => line.includes('proxy-session') && line.includes('app/src/proxy.ts'));
    expect(named.length).toBeGreaterThan(0);
  });
});
