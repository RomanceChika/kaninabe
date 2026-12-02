/**
 * 範囲の表を読む手書きのテストの助け(`@kaninabe/runtime/testing/scope` の `walkInScope`)の単体テスト。
 *
 * 見るのは 6 点である。
 *   1. 範囲の中と外に分けて返す(`walked` の順・足すと `walked` の全部)
 *   2. 回す id が表の id と食い違えば、両側の id を名指して投げる(古い表・手で作った一覧・別の出どころ)
 *   3. 回す id が空なら投げる(0 件の合格にしない)
 *   4. 範囲の中が空でも、製品が範囲を宣言している(`declared: true`)なら返す。宣言が無いのに空なら投げる
 *   5. 表に `owners`(またはその種類)が無ければ投げる(古い表)
 *   6. 回す id に重複があれば投げる
 *
 * 持ち主の id は仮の語(図書館の題材)である。
 */

import { describe, expect, it } from 'vitest';
import { walkInScope, type ScopeTableLike, type WalkOwnerKind } from '@kaninabe/runtime/testing/scope';

const KINDS: readonly WalkOwnerKind[] = ['action', 'query', 'screen', 'table', 'usecase', 'scan', 'invariant', 'catalog'];

/** 種類ごとの持ち主を指定した表(指定の無い種類は空)。 */
function tableOf(declared: boolean, owners: Partial<Record<WalkOwnerKind, Record<string, boolean>>>): ScopeTableLike {
  return { declared, owners: Object.fromEntries(KINDS.map((kind) => [kind, owners[kind] ?? {}])) as ScopeTableLike['owners'] };
}

const SCREENS = { 'screen-loan-list': true, 'screen-loan-detail': false, 'screen-patron-home': false };

describe('walkInScope — 分ける', () => {
  it('範囲の中と外に分けて返し、足すと回す id の全部になる(回す id の順)', () => {
    const walked = ['screen-patron-home', 'screen-loan-list', 'screen-loan-detail'];
    const result = walkInScope(tableOf(true, { screen: SCREENS }), 'screen', walked);

    expect(result.inScope).toEqual(['screen-loan-list']);
    expect(result.outOfScope).toEqual(['screen-patron-home', 'screen-loan-detail']);
    expect(result.inScope.length + result.outOfScope.length).toBe(walked.length);
  });

  it('宣言が無い(全部が真)なら、全部が範囲の中', () => {
    const all = { 'screen-loan-list': true, 'screen-loan-detail': true };
    const result = walkInScope(tableOf(false, { screen: all }), 'screen', Object.keys(all));

    expect(result.inScope).toEqual(['screen-loan-list', 'screen-loan-detail']);
    expect(result.outOfScope).toEqual([]);
  });

  it('種類ごとに読む: 別の種類の持ち主は混ざらない', () => {
    const scope = tableOf(true, { screen: SCREENS, catalog: { 'job-catalog': false, 'auth-flow': true } });

    expect(walkInScope(scope, 'catalog', ['auth-flow', 'job-catalog'])).toEqual({ inScope: ['auth-flow'], outOfScope: ['job-catalog'] });
  });
});

describe('walkInScope — 食い違いは投げる', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-SCOPEWALK-001
  it('回す側にだけある id と、表にだけある id を、両側とも名指す', () => {
    const run = (): unknown => walkInScope(tableOf(true, { screen: SCREENS }), 'screen', ['screen-loan-list', 'screen-loan-detail', 'screen-extra']);

    expect(run).toThrow(/回す側にだけ: screen-extra/u);
    expect(run).toThrow(/表にだけ: screen-patron-home/u);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-SCOPEWALK-004
  it('表にだけある id(回し忘れ)だけでも投げる', () => {
    expect(() => walkInScope(tableOf(true, { screen: SCREENS }), 'screen', ['screen-loan-detail', 'screen-patron-home'])).toThrow(/回す側にだけ: なし \/ 表にだけ: screen-loan-list/u);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-SCOPEWALK-005
  it('回す側にだけある id だけでも投げる', () => {
    expect(() => walkInScope(tableOf(true, { screen: SCREENS }), 'screen', [...Object.keys(SCREENS), 'screen-extra'])).toThrow(/回す側にだけ: screen-extra \/ 表にだけ: なし/u);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-SCOPEWALK-002
  it('回す id が空なら投げる(0 件の合格にしない)', () => {
    expect(() => walkInScope(tableOf(true, { screen: SCREENS }), 'screen', [])).toThrow(/1 つも回しません/u);
  });

  it('回す id が空なら、表も空でも投げる(種類が読めなかったときの、空どうしの一致を通さない)', () => {
    expect(() => walkInScope(tableOf(true, {}), 'screen', [])).toThrow(/1 つも回しません/u);
  });

  it('回す id に重複があれば投げる', () => {
    expect(() => walkInScope(tableOf(true, { screen: SCREENS }), 'screen', ['screen-loan-list', 'screen-loan-list', 'screen-loan-detail', 'screen-patron-home'])).toThrow(/重複/u);
  });

  it('表に owners が無い(古い表)・その種類が無ければ投げる', () => {
    const old = { declared: true } as unknown as ScopeTableLike;
    const partial = { declared: true, owners: { screen: SCREENS } } as unknown as ScopeTableLike;

    expect(() => walkInScope(old, 'screen', ['screen-loan-list'])).toThrow(/owners\.screen/u);
    expect(() => walkInScope(partial, 'query', ['query-loans'])).toThrow(/owners\.query/u);
  });
});

describe('walkInScope — 範囲の中が空', () => {
  it('製品が範囲を宣言していて、この種類の持ち主が 1 つも範囲に無いなら、空の範囲の中を返す(宣言である)', () => {
    const off = { 'screen-loan-list': false, 'screen-loan-detail': false };
    const result = walkInScope(tableOf(true, { screen: off }), 'screen', Object.keys(off));

    expect(result.inScope).toEqual([]);
    expect(result.outOfScope).toEqual(['screen-loan-list', 'screen-loan-detail']);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-SCOPEWALK-003
  it('宣言が無いのに、回す種類に偽の値があれば投げる(表が壊れている。範囲の中が空でも一部だけ偽でも)', () => {
    const allOff = { 'screen-loan-list': false };
    const someOff = { 'screen-loan-list': true, 'screen-loan-detail': false };

    expect(() => walkInScope(tableOf(false, { screen: allOff }), 'screen', Object.keys(allOff))).toThrow(/宣言されていない/u);
    expect(() => walkInScope(tableOf(false, { screen: someOff }), 'screen', Object.keys(someOff))).toThrow(/screen-loan-detail/u);
  });
});
