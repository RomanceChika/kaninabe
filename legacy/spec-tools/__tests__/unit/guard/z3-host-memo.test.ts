/**
 * Z3 の親(`lib/guard/z3-host.ts`)が、**確定した答えだけ**を覚えて、同じ問いを 2 度ソルバーに渡さないことを、偽の worker で固定する。
 *
 * 覚えるのは `sat`(モデルの値つき)と `unsat` だけで、キーは問い全体(文脈・`set` の組・本文の並び・モデルを読むか)。`unknown`・失敗・
 * 死亡は覚えず、覚えた答えでも死亡した host では返さない(確かめていないものを確かめたことにしない)。モデルの値は読み出しのたびに複製する。
 * 既定は覚えない(`memo` を渡したときだけ)。
 */

import { describe, expect, it } from 'vitest';
import type { Question } from '../../../lib/guard/z3-host.js';
import { memoKey } from '../../../lib/guard/z3-memo.js';
import { flush, hostWithFakes } from '../../helpers/fake-z3-worker.js';

const QUESTION: Question = { context: 'main', params: [['timeout', 5000]], sources: ['(declare-const x Int)', '(assert (> x 1))'], withModel: true, deadlineMs: 60_000 };
const BARRIER = '前の worker の終了を確認できないため、新しい worker を作らない。この問いは確かめていない';
const MODEL: readonly (readonly [string, string])[] = [['x', '2']];

describe('Z3Host の答えの記憶(memo)', () => {
  it('同じ問いを 2 度続けて出しても、ソルバー(worker)には 1 度しか届かず、答えは同じ(モデルの値つき)', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await expect(first).resolves.toEqual({ status: 'sat', values: MODEL });
    const second = await host.request({ ...QUESTION, deadlineMs: 1_000 });

    expect(second).toEqual({ status: 'sat', values: MODEL });
    expect(workers[0]?.posted).toHaveLength(1);
    expect(host.stats()).toEqual({ asked: 2, remembered: 1, solved: 1, replaced: 0 });
  });

  it('unsat も覚える', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request({ ...QUESTION, withModel: false });
    workers[0]?.reply('unsat');
    await first;

    await expect(host.request({ ...QUESTION, withModel: false })).resolves.toEqual({ status: 'unsat' });
    expect(workers[0]?.posted).toHaveLength(1);
  });

  it.each([
    ['set の値が違う', { params: [['timeout', 6000]] }],
    ['set の鍵が違う', { params: [['random_seed', 5000]] }],
    ['本文が違う', { sources: ['(declare-const x Int)', '(assert (> x 2))'] }],
    ['本文の並びが違う', { sources: ['(assert (> x 1))', '(declare-const x Int)'] }],
    ['本文を 1 本に畳んだ(同じ文字列の連結でも別の問い)', { sources: ['(declare-const x Int)(assert (> x 1))'] }],
    ['モデルを読むかが違う', { withModel: false }],
    ['文脈が違う', { context: 'scratch' }],
  ] as const)('%s: 別の問いなので覚えを引かず、ソルバーに届く', async (_label, change) => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await first;
    const other = host.request({ ...QUESTION, ...change } as Question);
    expect(workers[0]?.posted).toHaveLength(2);
    workers[0]?.reply('unsat');

    await expect(other).resolves.toMatchObject({ status: 'unsat' });
    expect(host.stats().remembered).toBe(0);
  });

  it('unknown(時間切れを含む)は覚えず、次の同じ問いはもう一度ソルバーに届く', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.reply('unknown');
    await expect(first).resolves.toEqual({ status: 'unknown' });
    const again = host.request(QUESTION);
    expect(workers[0]?.posted).toHaveLength(2);
    workers[0]?.reply('sat', { values: MODEL });

    await expect(again).resolves.toEqual({ status: 'sat', values: MODEL });
  });

  it('worker の失敗は覚えず、次の同じ問いはもう一度ソルバーに届く', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.fail('(error "line 1")');
    await expect(first).rejects.toThrow('line 1');
    const again = host.request(QUESTION);
    expect(workers[0]?.posted).toHaveLength(2);
    workers[0]?.reply('unsat');

    await expect(again).resolves.toMatchObject({ status: 'unsat' });
  });

  it('返したモデルの値は共有しない: 呼び手が書き換えても、覚えた答えも、次に返す答えも変わらない', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });
    const reply: [string, string][] = [['x', '2']];

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: reply });
    const firstAnswer = await first;
    reply[0] = ['x', 'tampered'];
    (firstAnswer.values as [string, string][])[0] = ['x', 'also tampered'];
    const second = await host.request(QUESTION);
    (second.values as [string, string][]).push(['y', '9']);
    const third = await host.request(QUESTION);

    expect(third).toEqual({ status: 'sat', values: [['x', '2']] });
    expect(third.values).not.toBe(second.values);
  });

  it('既定(memo を渡さない)は覚えず、同じ問いはそのたびにソルバーに届く', async () => {
    const { host, workers } = hostWithFakes();

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await first;
    const second = host.request(QUESTION);
    expect(workers[0]?.posted).toHaveLength(2);
    workers[0]?.reply('sat', { values: MODEL });
    await second;

    expect(host.stats()).toEqual({ asked: 2, remembered: 0, solved: 2, replaced: 0 });
  });

  it('shutdown では覚えを捨てない(host = プロセスの寿命の間)。新しい worker は作られない', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await first;
    const closing = host.shutdown();
    workers[0]?.finishTerminate();
    await closing;

    await expect(host.request(QUESTION)).resolves.toEqual({ status: 'sat', values: MODEL });
    expect(workers).toHaveLength(1);
  });

  it('死亡した host は、覚えた答えでも返さず、名指しの error で終える(確かめていないものを確かめたことにしない)', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await first;
    workers[0]?.crash('boom');
    await flush();

    await expect(host.request(QUESTION)).rejects.toThrow('確かめていない');
  });

  it('障壁だけが立った(死亡ではない)host も、覚えた答えを返さず、障壁の error で終える', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    if (workers[0] === undefined) throw new Error('worker が作られていない');
    workers[0].terminateMode = 'reject';
    // 静止点の入れ替え(`terminate()` が失敗する)。死亡ではないので `dead` は立たず、障壁だけが立つ。
    workers[0].reply('sat', { values: MODEL, recycle: true, allocBytes: 2000 });
    await first;
    await flush();

    await expect(host.request(QUESTION)).rejects.toThrow(BARRIER);
    expect(host.stats().remembered).toBe(0);
  });

  it('死亡して障壁も立った(手放した worker の終了を確認できない)host は、覚えた答えでも返さず、障壁の error で終える', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });

    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await first;
    await expect(host.request(QUESTION)).resolves.toEqual({ status: 'sat', values: MODEL });
    const lost = host.request({ ...QUESTION, sources: ['(assert false)'] }).catch(() => undefined);
    if (workers[0] === undefined) throw new Error('worker が作られていない');
    workers[0].terminateMode = 'reject';
    workers[0].exit(1);
    await lost;
    await flush();

    await expect(host.request(QUESTION)).rejects.toThrow(BARRIER);
    expect(host.stats().remembered).toBe(1);
  });
});

/** 覚えた答えを作り、worker を手放す(`terminate()` は保留のまま)。手放したあとは、確認待ちはあるが障壁はまだ立たない窓になる。 */
async function remembered(how: 'recycle' | 'abort') {
  const fakes = hostWithFakes({}, { memo: true });
  const { host, workers } = fakes;
  const first = host.request(QUESTION);
  if (workers[0] === undefined) throw new Error('worker が作られていない');
  workers[0].terminateMode = 'defer';
  if (how === 'recycle') {
    workers[0].reply('sat', { values: MODEL, recycle: true, allocBytes: 2000 });
    await first;
  } else {
    workers[0].reply('sat', { values: MODEL });
    await first;
    const other = host.request({ ...QUESTION, sources: ['(assert false)'] }).catch(() => undefined);
    workers[0].fail('Aborted()', { aborted: true });
    await other;
  }
  await flush();
  return { ...fakes, old: workers[0] };
}

describe.each(['recycle', 'abort'] as const)('手放した worker の終了の確認を待つ間に来た、覚えのある問い(%s)', (how) => {
  it('確認が済むまで決着しない(覚えがあっても、普通の問いと同じ待ちを通る)', async () => {
    const { host, old } = await remembered(how);
    let settled = false;
    const again = host.request(QUESTION);
    again.then(() => (settled = true), () => (settled = true));
    await flush();

    expect(settled).toBe(false);
    old.finishTerminate();
    await again;
  });

  it('確認できなければ、待っていた問いは障壁の error で終わり、覚えで済んだ数は増えない', async () => {
    const { host, old } = await remembered(how);
    const again = host.request(QUESTION);
    await flush();

    old.failTerminate(new Error('terminate が失敗した'));

    await expect(again).rejects.toThrow(BARRIER);
    expect(host.stats().remembered).toBe(0);
  });

  it('確認できれば、新しい worker を作らず覚えた答えが返り、ソルバーへ届いた数は増えない', async () => {
    const { host, workers, old } = await remembered(how);
    const solved = host.stats().solved;
    const again = host.request(QUESTION);
    await flush();

    old.finishTerminate();

    await expect(again).resolves.toEqual({ status: 'sat', values: MODEL });
    expect(workers).toHaveLength(1);
    expect(host.stats().solved).toBe(solved);
    expect(host.stats().remembered).toBe(1);
  });
});

describe('覚えのある問いも、普通の問いと同じ入口の検査を通る', () => {
  it('範囲外の期限は、覚えがあっても error で、問いとして数えない', async () => {
    const { host, workers } = hostWithFakes({}, { memo: true });
    const first = host.request(QUESTION);
    workers[0]?.reply('sat', { values: MODEL });
    await first;

    await expect(host.request({ ...QUESTION, deadlineMs: 0 })).rejects.toThrow('範囲外');
    expect(host.stats()).toEqual({ asked: 1, remembered: 0, solved: 1, replaced: 0 });
  });

  it('確認待ちの間に shutdown でセッションを閉じたら、待っていた覚えのある問いも「閉じた」error で終わる', async () => {
    const { host, old } = await remembered('recycle');
    const again = host.request(QUESTION);
    await flush();
    const closing = host.shutdown().catch(() => undefined);

    old.finishTerminate();
    await closing;

    await expect(again).rejects.toThrow('閉じた');
  });
});

describe('Z3Host の統計: worker の入れ替えの数', () => {
  it('静止点の入れ替えと abort の直ちの入れ替えは数え、死亡は数えない', async () => {
    const recycled = hostWithFakes({}, { memo: true });
    const one = recycled.host.request(QUESTION);
    recycled.workers[0]?.reply('sat', { recycle: true, allocBytes: 2000, values: MODEL });
    await one;
    await flush();
    expect(recycled.host.stats().replaced).toBe(1);

    const aborted = hostWithFakes({}, { memo: true });
    const two = aborted.host.request(QUESTION).catch(() => undefined);
    aborted.workers[0]?.fail('Aborted()', { aborted: true });
    await two;
    await flush();
    expect(aborted.host.stats().replaced).toBe(1);

    const died = hostWithFakes({}, { memo: true });
    const three = died.host.request(QUESTION).catch(() => undefined);
    died.workers[0]?.crash('boom');
    await three;
    expect(died.host.stats().replaced).toBe(0);
  });
});

describe('memoKey: 答えを変えうる欄の取りこぼしを作らない', () => {
  const { deadlineMs: _deadline, ...ASKED } = QUESTION;
  // 問いの欄(期限を除く)を全部ここに挙げさせる: 欄が増えるとこの表が型エラーになり、キーに入るかを確かめずに通せない。
  const CHANGES: { readonly [K in keyof typeof ASKED]: Pick<Question, K> } = {
    context: { context: 'scratch' },
    params: { params: [['timeout', 1]] },
    sources: { sources: ['(assert false)'] },
    withModel: { withModel: false },
  };

  it.each(Object.entries(CHANGES))('欄 %s が違えば別のキー', (_field, change) => {
    expect(memoKey({ ...ASKED, ...change })).not.toBe(memoKey(ASKED));
  });

  it('問いに足された欄(いまの型に無い欄)も、名指しの登録なしでキーに入る', () => {
    expect(memoKey({ ...ASKED, extra: 1 } as typeof ASKED)).not.toBe(memoKey(ASKED));
  });

  it('欄の並び順にも依らない', () => {
    const { context, params, sources, withModel } = ASKED;
    expect(memoKey({ withModel, sources, params, context })).toBe(memoKey(ASKED));
  });
});
