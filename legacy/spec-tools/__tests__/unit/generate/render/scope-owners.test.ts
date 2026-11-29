/**
 * 生成器が実装の範囲の印に使う持ち主を仕様から引く口(`generate/render/scope-owners.ts`)。
 *
 * 持ち主の id は検査が使う id と同じ(操作は action_spec の id・画面は画面の id)で、引けなかったときは
 * 印を付けずに出さず、生成器の前提の失敗として名指して止める(印の付け忘れを黙って通さない)。
 */

import { describe, expect, it } from 'vitest';
import { GeneratorPreconditionError } from '../../../../lib/kernel/generator-precondition.js';
import { computeExamplesByAction, ownedByOp, ownedByScreen, tablesByEntity } from '../../../../lib/generate/render/scope-owners.js';
import type { DataTableSpecModel } from '../../../../lib/model/data/types.js';
import type { ActionSpec, ActionSpecModel } from '../../../../lib/model/trace/types.js';

const SECTION = { file: 'app/src/_actions/loan/checkout.ts', content: 'body' };

/** 操作 `{handles.raw}` と id だけを持つ action_spec のモデル(引き口が読む欄だけ)。 */
function actionsOf(...specs: readonly { readonly id: string; readonly raw: string }[]): ActionSpecModel {
  return { actions: specs.map((spec) => ({ id: spec.id, handles: { raw: spec.raw } })) } as unknown as ActionSpecModel;
}

/** 失敗を捕まえて返す(throw しなければ test を落とす)。 */
function thrown(run: () => unknown): GeneratorPreconditionError {
  try {
    run();
  } catch (error) {
    if (error instanceof GeneratorPreconditionError) return error;
    throw error;
  }
  throw new Error('throw されませんでした');
}

describe('ownedByOp', () => {
  it('操作に当たる action_spec の id を持ち主の印にする', () => {
    const marked = ownedByOp(actionsOf({ id: 'loan-checkout-action', raw: 'loan.checkout' }), 'loan.checkout', SECTION);

    expect(marked.scope).toEqual({ owned: [{ kind: 'action', id: 'loan-checkout-action' }] });
    expect(marked.content).toBe('body');
  });

  it('同じ操作を名乗る仕様が無ければ生成器の前提の失敗で止め、操作を名指す', () => {
    const error = thrown(() => ownedByOp(actionsOf({ id: 'loan-return-action', raw: 'loan.return' }), 'loan.checkout', SECTION));

    expect(error.findings.length).toBeGreaterThan(0);
    expect(error.findings.map((finding) => finding.message).join('\n')).toContain('loan.checkout');
    expect(error.findings.every((finding) => finding.severity === 'error' && finding.verifier !== '')).toBe(true);
  });

  it('action_spec のモデルが無いときも(操作を持つのに仕様が無いので)止める', () => {
    expect(() => ownedByOp(undefined, 'loan.checkout', SECTION)).toThrow(GeneratorPreconditionError);
  });
});

describe('ownedByScreen', () => {
  it('画面の id を持ち主の印にする', () => {
    expect(ownedByScreen({ id: 'item-list' }, SECTION).scope).toEqual({ owned: [{ kind: 'screen', id: 'item-list' }] });
  });

  it('画面が仕様に見つからなければ生成器の前提の失敗で止める', () => {
    const error = thrown(() => ownedByScreen(undefined, SECTION));

    expect(error.findings.length).toBeGreaterThan(0);
    expect(error.findings.every((finding) => finding.severity === 'error' && finding.verifier !== '')).toBe(true);
  });
});

describe('tablesByEntity', () => {
  it('集約名で表を引き、同じ集約を名乗る表が複数あれば並びの後ろのものを返す', () => {
    const model = {
      tables: [
        { id: 'table-items', entity: 'item' },
        { id: 'table-items-extra', entity: 'item' },
        { id: 'table-loans', entity: 'loan' },
      ],
    } as unknown as DataTableSpecModel;

    const byEntity = tablesByEntity(model);

    expect(byEntity.get('item')?.id).toBe('table-items-extra');
    expect(byEntity.get('loan')?.id).toBe('table-loans');
    expect(byEntity.get('member')).toBeUndefined();
  });

  it('モデルが無ければ空', () => {
    expect(tablesByEntity(undefined).size).toBe(0);
  });
});

describe('computeExamplesByAction', () => {
  /** 例の行を n 本持つ計算値 1 つの action_spec。 */
  function action(id: string, raw: string, exampleCounts: readonly number[]): ActionSpec {
    return {
      id,
      handles: { raw },
      relPath: `${id}.md`,
      location: { file: `docs/specs/backend/actions/${id}.md` },
      computes: exampleCounts.map((count, index) => ({ ref: `fn${index}`, examples: Array.from({ length: count }, () => ({})) })),
    } as unknown as ActionSpec;
  }

  it('例の表を持つ action_spec だけを、仕様の並びのまま束ねる', () => {
    const grouped = computeExamplesByAction([action('a-one', 'loan.one', [2]), action('a-none', 'loan.none', [0]), action('a-two', 'loan.two', [1, 3])]);

    expect(grouped.map((entry) => entry.action.id)).toEqual(['a-one', 'a-two']);
    expect(grouped[1]?.sets.map((set) => set.examples.length)).toEqual([1, 3]);
  });

  it('通し番号は操作の中で 1 から振る(複数の計算値は続けて振る)', () => {
    const grouped = computeExamplesByAction([action('a-two', 'loan.two', [1, 2])]);

    expect(grouped[0]?.sets.flatMap((set) => set.examples.map((example) => example.index))).toEqual([1, 2, 3]);
  });

  it('action_spec が空なら空', () => {
    expect(computeExamplesByAction([])).toEqual([]);
  });
});
