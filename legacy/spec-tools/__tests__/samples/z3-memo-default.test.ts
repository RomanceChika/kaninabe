/**
 * 本物の入口(`lib/guard/z3.ts`)は、切り替えを呼ばなくても答えを覚えていることのテスト。
 *
 * 記憶の口は `memo` の既定が「覚えない」なので、本物の入口が `memo: true` を渡し忘れても、host の単体テストは緑のままである。
 * ここは**切り替え(`setZ3MemoForTests`)を呼ばずに**同じ題材を 2 回通し、2 回目が記憶から返ったことを見る(入口の既定が「覚える」であることの番人)。
 */

import { describe, expect, it } from 'vitest';
import { z3Stats } from '../../lib/guard/z3.js';
import { verifySample } from './harness.js';

describe('本物の入口は既定で答えを覚える(題材 library)', () => {
  it('同じ題材を 2 回通すと、2 回目の問いは記憶から返り、ソルバーへ届いた数は問いの数より少ない', async () => {
    const first = await verifySample('library');
    const afterFirst = z3Stats();
    const second = await verifySample('library');
    const afterSecond = z3Stats();

    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(afterSecond.asked).toBeGreaterThan(afterFirst.asked);
    expect(afterSecond.remembered).toBeGreaterThan(afterFirst.remembered);
    expect(afterSecond.solved).toBeLessThan(afterSecond.asked);
  });
});
