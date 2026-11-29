/**
 * Z3 の答えの記憶(`lib/guard/z3-host.ts` の `memo`)が、判定を変えないことのテスト。
 *
 * 同じ題材の検証を、覚えない host と覚える host で 1 回ずつ通し、指摘が全部同じであることを見る。あわせて、覚える側では同じ問いが
 * ソルバーに何度も届いていないこと(問いの数より届いた数が少ない)を見る。通し実行が同じ問いを繰り返すと worker の割当が尽き、
 * 入れ替えが増えて、入れ替えの後のネイティブの落ち方(`generated-scope.test.ts` で観測)の危険が増えるので、その繰り返しを作らないことの番人でもある。
 */

import { afterAll, describe, expect, it } from 'vitest';
import { setZ3MemoForTests, z3Stats } from '../../lib/guard/z3.js';
import { verifySample } from './harness.js';

afterAll(async () => {
  await setZ3MemoForTests(true);
});

describe('Z3 の答えの記憶は判定を変えない(題材 library)', () => {
  it('覚えない検証と覚える検証の指摘は同じで、覚える側は同じ問いをソルバーに繰り返し渡さない', async () => {
    await setZ3MemoForTests(false);
    const plain = await verifySample('library');
    const plainStats = z3Stats();

    await setZ3MemoForTests(true);
    // 同じ題材を続けて 2 回通す(通し実行が同じ題材を何度も通すのと同じ形)。
    const first = await verifySample('library');
    const second = await verifySample('library');
    const memoStats = z3Stats();

    expect(plainStats.asked).toBeGreaterThan(0);
    expect(plainStats.remembered).toBe(0);
    expect(JSON.stringify(first)).toBe(JSON.stringify(plain));
    expect(JSON.stringify(second)).toBe(JSON.stringify(plain));
    expect(memoStats.asked).toBe(2 * plainStats.asked);
    expect(memoStats.remembered).toBeGreaterThan(0);
    expect(memoStats.solved).toBeLessThan(plainStats.solved + 1);
    expect(memoStats.asked - memoStats.remembered).toBe(memoStats.solved);
  });
});
