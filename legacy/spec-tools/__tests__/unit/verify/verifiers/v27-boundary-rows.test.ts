/**
 * V27(境界の行。ADR-0020)の規約網羅テスト。
 *
 * 順序のある比較(< <= > >=)ごとに、人が書く before / at / after の結果が式と合うこと、行が過不足なく
 * 比較に対応すること、値域の外の点が out_of_range で書かれていること、点に届く割り当てがあることを見る。
 * 結果は評価器から借りない(比較の向きと not の数で決まる)ので、演算子を取り違えた式はここで赤になる。
 * 文面は演算子・式・評価した値を引用しない(変異の目録の verify 検出器が文面を指紋にするため)。
 */

import { describe, expect, it } from 'vitest';
import type { GuardServices } from '../../../../lib/guard/ast.js';
import { createGuardServices } from '../../../../lib/guard/services.js';
import type { BoundaryOutcome, BoundaryRow, FieldDef } from '../../../../lib/model/types.js';
import { boundaryRowsVerifier } from '../../../../lib/verify/verifiers/v27-boundary-rows.js';
import type { VerifyContext } from '../../../../lib/check-api/contract.js';
import {
  accessSpec,
  aggregate,
  createRule,
  deleteRule,
  entitySpec,
  event,
  field,
  loc,
  machine,
  readRule,
  specModel,
  writeRule,
} from '../../../helpers/model-builder-v8plus.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { NO_DOMAIN_INPUTS } from '../../../helpers/verify-inputs.js';

type Outcomes = readonly [BoundaryOutcome, BoundaryOutcome, BoundaryOutcome];

const FIELDS: readonly FieldDef[] = [
  field('state', { kind: 'state', machine: 'entry' }),
  field('due_at', { kind: 'datetime' }),
  field('opens_on', { kind: 'date' }),
  field('amount', { kind: 'integer' }, { min: 0, max: 100 }),
  field('wide', { kind: 'integer' }),
  field('narrow', { kind: 'integer' }, { min: 0, max: 1 }),
  field('limit', { kind: 'integer' }, { min: 5, max: 10 }),
  field('rate', { kind: 'decimal' }, { min: 0, max: 1 }),
  field('kind', { kind: 'enum', values: ['solo', 'duo'] }),
  field('title', { kind: 'string' }),
  field('closes_at', { kind: 'datetime' }),
  field('score', { kind: 'integer' }, { min: 0, max: 100 }),
];

/** 実行者の属性(session: true)の欄 level(0..10)を持つ集約。`actor.level` はこの欄を指す。 */
const MEMBER = aggregate({
  name: 'member',
  entity: entitySpec('member', [field('level', { kind: 'integer' }, { min: 0, max: 10, session: true }), field('reach', { kind: 'integer' }, { min: 0, max: 3, session: true })]),
});

function row(left: string, right: string, outcomes: Outcomes, extra: Partial<BoundaryRow> = {}): BoundaryRow {
  const [before, after, at] = [outcomes[0], outcomes[2], outcomes[1]];
  return { left, right, before, at, after, note: '意図の説明', location: loc('docs/specs/domain/entry/states.md', 'events.go.boundaries[0]'), ...extra };
}

function incompleteRow(left: string, right: string, extra: Partial<BoundaryRow>): BoundaryRow {
  return { left, right, location: loc('docs/specs/domain/entry/states.md', 'events.go.boundaries[0]'), ...extra };
}

/** 遷移 go の guard と、その行を持つモデル。 */
function modelWith(guard: string | undefined, rows: readonly BoundaryRow[]) {
  const go = event({ id: 'go', from: ['draft'], to: 'done', ...(guard === undefined ? {} : { guard }) });
  return specModel({
    aggregates: [
      aggregate({
        name: 'entry',
        entity: entitySpec('entry', FIELDS),
        stateMachines: [machine({ machine: 'entry', states: ['draft', 'done'], events: [rows.length === 0 ? go : { ...go, boundaries: rows }] })],
      }),
      MEMBER,
    ],
  });
}

/** アクセス規則(deletes)の when と行を持つモデル。 */
function deleteModelWith(when: string, rows: readonly BoundaryRow[]) {
  return specModel({
    aggregates: [
      aggregate({
        name: 'entry',
        entity: entitySpec('entry', FIELDS),
        stateMachines: [machine({ machine: 'entry', states: ['draft', 'done'], events: [event({ id: 'go', from: ['draft'], to: 'done' })] })],
        access: accessSpec('entry', { deletes: [{ ...deleteRule('member', when), boundaries: rows }] }),
      }),
      MEMBER,
    ],
  });
}

type RuleKind = 'creates' | 'writes' | 'deletes' | 'reads';

/** 4 つの置き場のどれか 1 つに when と行を持つモデル。 */
function ruleModelWith(kind: RuleKind, condition: string, rows: readonly BoundaryRow[]) {
  const when = condition === '' ? undefined : condition;
  const access = {
    creates: () => accessSpec('entry', { creates: [{ ...createRule('member', when), boundaries: rows }] }),
    writes: () => accessSpec('entry', { writes: [{ ...writeRule('member', ['title'], when), boundaries: rows }] }),
    deletes: () => accessSpec('entry', { deletes: [{ ...deleteRule('member', when), boundaries: rows }] }),
    reads: () => accessSpec('entry', { reads: [{ ...readRule('member', { kind: 'all' }, when), boundaries: rows }] }),
  }[kind]();
  return specModel({
    aggregates: [
      aggregate({
        name: 'entry',
        entity: entitySpec('entry', FIELDS),
        stateMachines: [machine({ machine: 'entry', states: ['draft', 'done'], events: [event({ id: 'go', from: ['draft'], to: 'done' })] })],
        access,
      }),
      MEMBER,
    ],
  });
}

function contextWith(guards: GuardServices = createGuardServices()): VerifyContext {
  return { guards, roots: TEST_ROOTS, ...NO_DOMAIN_INPUTS };
}

function run(model: ReturnType<typeof modelWith>, guards?: GuardServices) {
  return boundaryRowsVerifier.verify(model, contextWith(guards));
}

describe('V27: 順序のある比較の 4 つの形(演算子 × 向き)', () => {
  // [演算子, before, at, after]: left が right の 1 つ手前 / ちょうど / 1 つ先のときの比較の真偽。
  const FORMS: readonly (readonly [string, Outcomes])[] = [
    ['>', [false, false, true]],
    ['>=', [false, true, true]],
    ['<', [true, false, false]],
    ['<=', [true, true, false]],
  ];

  it.each(FORMS)('now %s 欄: 結果の全部が合う行はエラーにならない', (op, outcomes) => {
    expect(run(modelWith(`now ${op} entry.due_at`, [row('now', 'entry.due_at', outcomes)]))).toEqual([]);
  });

  it.each(FORMS)('欄 %s now: 動く側は左辺で、同じ結果になる', (op, outcomes) => {
    expect(run(modelWith(`entry.due_at ${op} now`, [row('entry.due_at', 'now', outcomes)]))).toEqual([]);
  });

  it.each(FORMS)('now %s 欄: 結果を 1 つずつ取り違えると、その点だけを名指して止まる', (op, outcomes) => {
    const points = ['before', 'at', 'after'] as const;
    for (const [index, point] of points.entries()) {
      const wrong = outcomes.map((value, at) => (at === index ? !value : value)) as unknown as Outcomes;
      const findings = run(modelWith(`now ${op} entry.due_at`, [row('now', 'entry.due_at', wrong)]));
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ verifier: 'V27', severity: 'error', counterexample: { check: 'mismatch' } });
      expect(findings[0]?.message).toContain(`${point} の結果が式と合いません`);
      expect(findings[0]?.message).toContain('entry.go の guard');
    }
  });

  it('not が付くと結果が反転する(not now > 欄 は、> の点を入れ替えた結果)', () => {
    expect(run(modelWith('not now > entry.due_at', [row('now', 'entry.due_at', [true, true, false])]))).toEqual([]);
    expect(run(modelWith('not now > entry.due_at', [row('now', 'entry.due_at', [false, false, true])]))).toHaveLength(3);
  });

  it('数のリテラルは綴りの違い(0.0 と 0)を同じ両辺として引く', () => {
    expect(run(modelWith('entry.wide > 0', [row('entry.wide', '0.0', [false, false, true])]))).toEqual([]);
    expect(run(modelWith('entry.rate > 0.50', [row('entry.rate', '0.5', [false, false, true], { step: 0.1 })]))).toEqual([]);
  });

  it('日付の欄・リテラル右辺も同じ向きで見る', () => {
    expect(run(modelWith('entry.opens_on >= now', [row('entry.opens_on', 'now', [false, true, true])]))).toEqual([]);
    expect(run(modelWith('entry.wide > 3', [row('entry.wide', '3', [false, false, true])]))).toEqual([]);
  });
});

describe('V27: 行が足りない・余る・曖昧', () => {
  it('順序のある比較に行が無いと、式を名指しして止まる(不足)', () => {
    const findings = run(modelWith('now > entry.due_at', []));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ severity: 'error', counterexample: { check: 'missing' } });
    expect(findings[0]?.message).toContain('entry.go の guard');
    expect(findings[0]?.message).toContain('now と entry.due_at の比較');
  });

  it('順序のない比較・in・is だけの式は行を要らない', () => {
    expect(run(modelWith('entry.kind == solo and state in [draft]', []))).toEqual([]);
    expect(run(modelWith(undefined, []))).toEqual([]);
  });

  it('式のどの順序のある比較にも合わない行は余り(向きの入れ替え・等号の比較・guard の無い遷移)', () => {
    const swapped = run(modelWith('now > entry.due_at', [row('now', 'entry.due_at', [false, false, true]), row('entry.due_at', 'now', [true, false, false])]));
    expect(swapped).toHaveLength(1);
    expect(swapped[0]).toMatchObject({ counterexample: { check: 'extra' } });
    expect(run(modelWith('entry.kind == solo', [row('entry.kind', 'solo', [false, true, false])]))[0]).toMatchObject({ counterexample: { check: 'extra' } });
    expect(run(modelWith(undefined, [row('now', 'entry.due_at', [false, false, true])]))[0]).toMatchObject({ counterexample: { check: 'extra' } });
  });

  it('同じ両辺の比較が式に 2 回あると、どの比較の行か決まらず止まる(曖昧)', () => {
    const findings = run(modelWith('now > entry.due_at and now >= entry.due_at', [row('now', 'entry.due_at', [false, false, true])]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'ambiguous' } });
  });

  it('同じ両辺の行が 2 本あると、結果が同じでも止まる(曖昧)', () => {
    const same = row('now', 'entry.due_at', [false, false, true]);
    const findings = run(modelWith('now > entry.due_at', [same, same]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'ambiguous' } });
  });

  it('アクセス規則の when も同じ形で見る(deletes。複合の式の中の比較)', () => {
    const when = 'state == done and now > entry.due_at and entry.kind == solo';
    expect(boundaryRowsVerifier.verify(deleteModelWith(when, [row('now', 'entry.due_at', [false, false, true])]), contextWith())).toEqual([]);
    const missing = boundaryRowsVerifier.verify(deleteModelWith(when, []), contextWith());
    expect(missing).toHaveLength(1);
    expect(missing[0]?.message).toContain('entry の deletes(by: member)の when');
  });
});

describe('V27: 不完全な行', () => {
  it('before / at / after が欠けると、欠けた点を名指しして止まる', () => {
    const findings = run(modelWith('now > entry.due_at', [incompleteRow('now', 'entry.due_at', { before: false, after: true, note: 'n' })]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'incomplete' } });
    expect(findings[0]?.message).toContain('at が無い');
  });

  it('note が無い・空白だけでも止まる', () => {
    const base = { before: false, at: false, after: true } as const;
    expect(run(modelWith('now > entry.due_at', [incompleteRow('now', 'entry.due_at', base)]))[0]?.message).toContain('note が無い');
    expect(run(modelWith('now > entry.due_at', [incompleteRow('now', 'entry.due_at', { ...base, note: '  ' })]))[0]?.message).toContain('note が無い');
  });

  it('decimal の欄は step が要り、それ以外では step を書けない', () => {
    const decimal = row('entry.rate', '0.5', [false, false, true]);
    expect(run(modelWith('entry.rate > 0.5', [decimal]))[0]?.message).toContain('decimal の欄には 0 より大きい step が要る');
    expect(run(modelWith('entry.rate > 0.5', [{ ...decimal, step: 0.1 }]))).toEqual([]);
    expect(run(modelWith('entry.rate > 0.5', [{ ...decimal, step: 0 }]))[0]?.message).toContain('step が要る');
    const integer = row('entry.wide', '3', [false, false, true], { step: 1 });
    expect(run(modelWith('entry.wide > 3', [integer]))[0]?.message).toContain('step は decimal の欄にだけ書ける');
  });

  it('順序で比べられない種類(列挙・文字列)の比較に行を書くと止まる。行が無いのは要求しない', () => {
    const named = run(modelWith('entry.kind > solo', [row('entry.kind', 'solo', [false, false, true])]));
    expect(named).toHaveLength(1);
    expect(named[0]?.message).toContain('順序で比べられない');
    expect(run(modelWith('entry.title > a', []))).toEqual([]);
  });
});

describe('V27: 値域の外の点(out_of_range)', () => {
  it('欄の下限で断たれる点は out_of_range と書き、値域の中の点は結果を書く', () => {
    expect(run(modelWith('entry.amount > 0', [row('entry.amount', '0', ['out_of_range', false, true])]))).toEqual([]);
  });

  it('上限で断たれる点も同じ規則で決まる(下にも上にも)', () => {
    expect(run(modelWith('entry.amount < 100', [row('entry.amount', '100', [true, false, 'out_of_range'])]))).toEqual([]);
  });

  it('値域の外の点に結果を書く・値域の中の点に out_of_range を書くのは、どちらも止まる(範囲の取り違え)', () => {
    const wrote = run(modelWith('entry.amount > 0', [row('entry.amount', '0', [false, false, true])]));
    expect(wrote).toHaveLength(1);
    expect(wrote[0]).toMatchObject({ counterexample: { check: 'range' } });
    expect(wrote[0]?.message).toContain('before は値域の外にあるので out_of_range と書きます');
    const skipped = run(modelWith('entry.amount > 0', [row('entry.amount', '0', ['out_of_range', 'out_of_range', true])]));
    expect(skipped).toHaveLength(1);
    expect(skipped[0]?.message).toContain('at は値域の中にあるので out_of_range とは書けません');
  });

  it('範囲を宣言していない欄・now には値域の外の点が無い', () => {
    expect(run(modelWith('entry.wide > 0', [row('entry.wide', '0', ['out_of_range', false, true])]))[0]).toMatchObject({ counterexample: { check: 'range' } });
    expect(run(modelWith('now > entry.due_at', [row('now', 'entry.due_at', ['out_of_range', false, true])]))[0]).toMatchObject({ counterexample: { check: 'range' } });
  });

  it('3 つの点がすべて値域の外なら、真偽が変わらない比較として止まる(動かない比較)', () => {
    const findings = run(modelWith('entry.amount > 500', [row('entry.amount', '500', ['out_of_range', 'out_of_range', 'out_of_range'])]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'immovable' } });
  });

  it('値域の中の点が 1 つ以下の比較は、向きが行で固定されないので止まる(step が大きい decimal)', () => {
    // rate(0..1)を 0 と step 2 で比べると before / after は値域の外で、at の 1 点しか残らない。> でも < でも同じ行が通ってしまう。
    const lone = row('entry.rate', '0', ['out_of_range', false, 'out_of_range'], { step: 2 });
    for (const guard of ['entry.rate > 0', 'entry.rate < 0']) {
      const findings = run(modelWith(guard, [lone]));
      expect(findings).toHaveLength(1);
      expect(findings[0]).toMatchObject({ counterexample: { check: 'immovable' } });
      expect(findings[0]?.message).toContain('値域の中の点が 1 つ以下');
    }
  });

  it('値域の中の点が 2 つある比較(片側だけ値域の外)は止まらない', () => {
    expect(run(modelWith('entry.amount > 0', [row('entry.amount', '0', ['out_of_range', false, true])]))).toEqual([]);
  });

  it('両辺が欄のとき、固定の側の範囲をずらして決める', () => {
    // amount(0..100) vs limit(5..10): before = limit-1(4..9) と at(5..10) は amount の中、after(6..11) も中。
    expect(run(modelWith('entry.amount > entry.limit', [row('entry.amount', 'entry.limit', [false, false, true])]))).toEqual([]);
  });
});

describe('V27: 点に届く割り当て', () => {
  it('刻み 1 つぶんの幅しかない範囲では、3 つの点に共通の値が無く止まる(届かない点)', () => {
    const findings = run(modelWith('entry.narrow > entry.wide', [row('entry.narrow', 'entry.wide', [false, false, true])]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'unreachable' } });
  });

  it('ほかの条件が結果をいつも決めてしまう式では、その比較を決め手にする割り当てが無く止まる', () => {
    const guard = 'now > entry.due_at and entry.kind == solo and entry.kind == duo';
    const findings = run(modelWith(guard, [row('now', 'entry.due_at', [false, false, true])]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'unreachable' } });
  });

  it('and の相手が真・or の相手が偽にできる式は届く', () => {
    expect(run(modelWith('now > entry.due_at and entry.kind == solo', [row('now', 'entry.due_at', [false, false, true])]))).toEqual([]);
    expect(run(modelWith('now > entry.due_at or entry.kind == solo', [row('now', 'entry.due_at', [false, false, true])]))).toEqual([]);
  });

  it('判定器が答えないときは「届かない」と言わず、決められなかったことを別の文面で止める', () => {
    const silent: GuardServices = { ...createGuardServices(), satisfiability: () => ({ verdict: 'unknown' }) };
    const findings = run(modelWith('now > entry.due_at and entry.kind == solo', [row('now', 'entry.due_at', [false, false, true])]), silent);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ severity: 'error', counterexample: { check: 'undecided' } });
  });

  it('両辺をほかの比較が参照する式(窓)は、判定器を通していないと決められなかったことを別の文面で止める', () => {
    const guard = 'now >= entry.due_at and now < entry.closes_at';
    const findings = run(modelWith(guard, [row('now', 'entry.due_at', [false, true, true]), row('now', 'entry.closes_at', [true, false, false])]));
    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['undecided', 'undecided']);
  });

  it('点を動かす問いは、窓の両方の比較を決め手にする割り当ての有無として判定器に渡る', () => {
    const asked: string[] = [];
    const reachable: GuardServices = {
      ...createGuardServices(),
      shiftedSatisfiability: (query) => {
        asked.push(`${query.left}|${query.right.kind}|${query.offsets.join(',')}`);
        return { verdict: 'satisfiable' };
      },
    };
    const guard = 'now >= entry.due_at and now < entry.closes_at';
    const rows = [row('now', 'entry.due_at', [false, true, true]), row('now', 'entry.closes_at', [true, false, false])];
    expect(run(modelWith(guard, rows), reachable)).toEqual([]);
    expect(asked).toEqual(['now|path|-1,0,1', 'now|path|-1,0,1']);
    const blocked: GuardServices = { ...reachable, shiftedSatisfiability: () => ({ verdict: 'unsatisfiable' }) };
    expect(run(modelWith(guard, rows), blocked).map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable', 'unreachable']);
  });

  it('値域の中の点だけが問いに渡る(下限で断たれる点は渡さない)', () => {
    const asked: string[] = [];
    const guards: GuardServices = {
      ...createGuardServices(),
      shiftedSatisfiability: (query) => {
        asked.push(query.offsets.join(','));
        return { verdict: 'satisfiable' };
      },
    };
    const rows = [row('entry.amount', '0', ['out_of_range', false, true]), row('entry.amount', '100', [true, false, 'out_of_range'])];
    expect(run(modelWith('entry.amount > 0 and entry.amount < 100', rows), guards)).toEqual([]);
    expect(asked).toEqual(['0,1', '-1,0']);
  });

  it('両辺を参照するほかの原子が contains のときは、点を写せず決められない形として止まる(唯一の unsupported)', () => {
    const guard = 'now >= entry.due_at and entry.title contains entry.due_at';
    const findings = run(modelWith(guard, [row('now', 'entry.due_at', [false, true, true])]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'unsupported' } });
  });
});

describe('V27: 両辺が同じパスの比較は動かない比較として止まる(ADR-0020 D4-8)', () => {
  /** 比較の向きごとの、点での素直な結果(row の並びは before / at / after)。 */
  const NAIVE: Readonly<Record<string, Outcomes>> = { '>': [false, false, true], '>=': [false, true, true], '<': [true, false, false], '<=': [true, true, false] };
  const checksOf = (guard: string, rows: readonly BoundaryRow[]): readonly (string | undefined)[] => run(modelWith(guard, rows)).map((finding) => finding.counterexample?.['check'] as string | undefined);

  it('a > a・a >= a・a < a・a <= a は、素直に合う行を書いても動かない比較として止まる(範囲のある欄・無い欄)', () => {
    const checks: Record<string, readonly (string | undefined)[]> = {};
    for (const [op, outcomes] of Object.entries(NAIVE)) {
      checks[`amount ${op}`] = checksOf(`entry.amount ${op} entry.amount`, [row('entry.amount', 'entry.amount', outcomes)]);
      checks[`wide ${op}`] = checksOf(`entry.wide ${op} entry.wide`, [row('entry.wide', 'entry.wide', outcomes)]);
    }

    expect(checks).toEqual(Object.fromEntries(Object.keys(NAIVE).flatMap((op) => [[`amount ${op}`, ['immovable']], [`wide ${op}`, ['immovable']]])));
  });

  it('now との比較も、同じ綴りの両辺なら動かない比較として止まる', () => {
    expect(checksOf('now >= now', [row('now', 'now', NAIVE['>='] ?? [false, true, true])])).toEqual(['immovable']);
  });

  it('文面は両辺のパスと点を名指し、演算子も式の字面も引用しない', () => {
    const findings = run(modelWith('entry.amount >= entry.amount', [row('entry.amount', 'entry.amount', [false, true, true])]));

    expect(findings[0]?.message).toContain('entry.amount と entry.amount の比較');
    expect(findings[0]?.message).not.toContain('>=');
  });

  it('複合の式の中でも止まる(and の相手の比較は、いつも偽の比較があるので決め手になれず別の理由で止まる)', () => {
    const other = row('now', 'entry.due_at', [false, false, true]);
    const same = row('entry.amount', 'entry.amount', [false, false, true]);
    const results = {
      and: checksOf('entry.amount > entry.amount and now > entry.due_at', [same, other]),
      or: checksOf('entry.amount > entry.amount or now > entry.due_at', [same, other]),
      not: checksOf('not entry.amount > entry.amount and now > entry.due_at', [row('entry.amount', 'entry.amount', [true, true, false]), other]),
      withOtherAtom: checksOf('entry.amount > entry.amount or entry.kind == solo', [same]),
    };

    // and だけは、同じ式の now の比較が 'unreachable' にもなる: a > a はいつも偽なので、and の相手の比較は決め手になれない(別の理由の正しい指摘)。
    expect(results).toEqual({ and: ['immovable', 'unreachable'], or: ['immovable'], not: ['immovable'], withOtherAtom: ['immovable'] });
  });

  it('行が無いときは不足として止まる(行を足したあとに動かない比較として止まる)', () => {
    expect(checksOf('entry.amount > entry.amount', [])).toEqual(['missing']);
  });
});

describe('V27: 範囲のぶつからない欄どうしの比較', () => {
  it('動く側と固定の側の範囲が離れていて 3 つの点がすべて値域の外なら、動かない比較として止まる(届かない点とは言わない)', () => {
    // narrow(0..1) と limit(5..10): どの点でも交わらない。
    const findings = run(modelWith('entry.narrow > entry.limit', [row('entry.narrow', 'entry.limit', ['out_of_range', 'out_of_range', 'out_of_range'])]));

    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['immovable']);
  });
});

describe('V27: ほかの原子が両辺を参照しないときも、式が読むすべての欄の範囲を守る', () => {
  const amountRow = row('entry.amount', '3', [false, false, true]);
  const checksOf = (guard: string, guards?: GuardServices): readonly (string | undefined)[] =>
    run(modelWith(guard, [amountRow]), guards).map((finding) => finding.counterexample?.['check'] as string | undefined);

  it('範囲の外でしか成り立たない原子が決め手の条件を塞ぐ式は、届かない点として止まる(and)', () => {
    expect(checksOf('entry.amount > 3 and entry.score == 500')).toEqual(['unreachable']);
  });

  it('その原子が範囲の中で成り立つなら通る。or は、その原子が偽の割り当てで決め手になれるので通る', () => {
    const results = {
      inside: checksOf('entry.amount > 3 and entry.score == 50'),
      or: checksOf('entry.amount > 3 or entry.score == 500'),
      andNot: checksOf('entry.amount > 3 and not entry.score == 500'),
    };

    expect(results).toEqual({ inside: [], or: [], andNot: [] });
  });

  it('判定器に渡す問いは、式が読む欄の宣言された範囲(下限・上限)を含む', () => {
    const asked: string[] = [];
    const guards: GuardServices = {
      ...createGuardServices(),
      satisfiability: (expr) => {
        asked.push(JSON.stringify(expr));
        return { verdict: 'satisfiable' };
      },
    };

    expect(checksOf('entry.amount > 3 and entry.score == 50', guards)).toEqual([]);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toContain('{"kind":"compare","path":{"segments":["entry","score"]},"op":">=","rhs":{"kind":"number","value":0}}');
    expect(asked[0]).toContain('{"kind":"compare","path":{"segments":["entry","score"]},"op":"<=","rhs":{"kind":"number","value":100}}');
  });
});

describe('V27: 実行者の属性(actor.{欄})を片側に持つ比較', () => {
  it('行が無いと不足で止まり、結果を取り違えると不一致で止まり、合う行は通る', () => {
    const missing = run(modelWith('actor.level > 3', []));
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({ counterexample: { check: 'missing' } });
    expect(missing[0]?.message).toContain('actor.level と 3 の比較');
    expect(run(modelWith('actor.level > 3', [row('actor.level', '3', [false, false, true])]))).toEqual([]);
    const wrong = run(modelWith('actor.level > 3', [row('actor.level', '3', [false, true, true])]));
    expect(wrong).toHaveLength(1);
    expect(wrong[0]?.message).toContain('at の結果が式と合いません');
  });

  it('欄の範囲(0..10)は値域の外の点を決める', () => {
    expect(run(modelWith('actor.level > 0', [row('actor.level', '0', ['out_of_range', false, true])]))).toEqual([]);
    expect(run(modelWith('actor.level > 0', [row('actor.level', '0', [false, false, true])]))[0]).toMatchObject({ counterexample: { check: 'range' } });
  });

  it('右辺が actor.{欄} のときは、その欄の本当の範囲で固定の側の区間を決める', () => {
    // limit(5..10)を reach(0..3)と比べると、どの点も limit の範囲に届かない(範囲を知らなければ「動かない比較」と気づけない)。
    const findings = run(modelWith('entry.limit > actor.reach', [row('entry.limit', 'actor.reach', ['out_of_range', 'out_of_range', 'out_of_range'])]));
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ counterexample: { check: 'immovable' } });
  });

  it('actor.id は順序で比べる値ではないので、行を書くと止まる(順序の比較に行は要らない)', () => {
    expect(run(modelWith('actor.id > entry.title', []))).toEqual([]);
    expect(run(modelWith('actor.id > entry.title', [row('actor.id', 'entry.title', [false, false, true])]))[0]?.message).toContain('順序で比べられない');
  });
});

describe('V27: 4 つの置き場(creates・writes・deletes・reads)', () => {
  const kinds: readonly RuleKind[] = ['creates', 'writes', 'deletes', 'reads'];
  const when = 'now > entry.due_at';

  it.each(kinds)('%s の when: 合う行は通り、取り違えた行は不一致で止まり、行が無ければ不足で止まる', (kind) => {
    expect(run(ruleModelWith(kind, when, [row('now', 'entry.due_at', [false, false, true])]))).toEqual([]);
    const wrong = run(ruleModelWith(kind, when, [row('now', 'entry.due_at', [false, true, true])]));
    expect(wrong).toHaveLength(1);
    expect(wrong[0]).toMatchObject({ counterexample: { check: 'mismatch' } });
    expect(wrong[0]?.message).toContain(`entry の ${kind}(by: member)の when`);
    const missing = run(ruleModelWith(kind, when, []));
    expect(missing.map((finding) => finding.counterexample?.['check'])).toEqual(['missing']);
  });

  it.each(kinds)('%s: when の無い規則に書いた行は余りで止まる', (kind) => {
    const findings = run(ruleModelWith(kind, '', [row('now', 'entry.due_at', [false, false, true])]));
    expect(findings.map((finding) => finding.counterexample?.['check'])).toContain('extra');
  });
});

describe('V27: 文面は演算子・式・評価した値を引用しない', () => {
  it('どの下位の検査の文面にも、演算子の記号も式の字面も入らない', () => {
    const cases = [
      run(modelWith('now > entry.due_at', [])),
      run(modelWith('now > entry.due_at', [row('now', 'entry.due_at', [false, true, true])])),
      run(modelWith('entry.amount > 0', [row('entry.amount', '0', [false, false, true])])),
      run(modelWith('entry.amount > 500', [row('entry.amount', '500', ['out_of_range', 'out_of_range', 'out_of_range'])])),
      run(modelWith('now > entry.due_at', [incompleteRow('now', 'entry.due_at', {})])),
      run(modelWith(undefined, [row('now', 'entry.due_at', [false, false, true])])),
    ];
    for (const findings of cases) {
      expect(findings.length).toBeGreaterThan(0);
      for (const finding of findings) {
        expect(finding.message).not.toMatch(/[<>=]/u);
        expect(finding.suggestion).not.toMatch(/[<>]=?\s/u);
        expect(JSON.stringify(finding.counterexample)).not.toMatch(/[<>=]/u);
      }
    }
  });

  it('演算子を変えても同じ点が同じように外れていれば、文面は 1 字も変わらない(指紋が動かない)', () => {
    // at の結果が、> でも >= でも宣言と食い違う行(> では at=true が誤り・>= では at=false が誤り)。
    const strict = run(modelWith('now > entry.due_at', [row('now', 'entry.due_at', [false, true, true])]));
    const loose = run(modelWith('now >= entry.due_at', [row('now', 'entry.due_at', [false, false, true])]));
    expect(strict).toHaveLength(1);
    expect(loose).toHaveLength(1);
    expect(loose[0]?.message).toBe(strict[0]?.message);
    expect(loose[0]?.suggestion).toBe(strict[0]?.suggestion);
    expect(loose[0]?.counterexample).toEqual(strict[0]?.counterexample);
  });
});
