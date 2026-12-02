/**
 * V9 / V10 の充足性判定を Z3 に差し替える配線(先読み → 判定 → 本走)の単体テスト。
 *
 * 仕様: legacy/spec-tools/lib/verify/z3-satisfiability.ts の冒頭
 *       BACKLOG「形式手法の導入」(b) Z3 を前倒し(束 ⑳-5c)
 *
 * ここで一番大事なのは **「充足性を問う検証器は V9 / V10 だけ」という事実そのものを実測する**
 * 目である(`SATISFIABILITY_VERIFIER_IDS`)。将来、別の検証器が充足性を問い始めたとき、
 * 先読みの範囲に入っていなければ**その検証器だけ黙って自作の列挙器に落ちる** ——
 * 落ちても答えは出るので、検査の範囲が縮んだことが誰にも見えない。
 */

import { afterAll, describe, expect, it } from 'vitest';
import { createGuardServices } from '../../../lib/guard/services.js';
import { shutdownZ3 } from '../../../lib/guard/z3.js';
import {
  SATISFIABILITY_VERIFIER_IDS,
  collectSatQueries,
  recordSatisfiability,
  withZ3Satisfiability,
  z3Satisfiability,
} from '../../../lib/verify/z3-satisfiability.js';
import { ALL_VERIFIERS } from '../../../lib/verify/verifiers/index.js';
import type { BoundaryRow } from '../../../lib/model/types.js';
import type { VerifyContext } from '../../../lib/check-api/contract.js';
import type { SpecModel } from '../../../lib/model/types.js';
import {
  accessSpec,
  aggregate,
  createRule,
  entitySpec,
  event,
  field,
  invariant,
  invariantSpec,
  machine,
  role,
  specModel,
} from '../../helpers/model-builder-v8plus.js';
import { TEST_ROOTS } from '../../helpers/product-roots.js';
import { NO_DOMAIN_INPUTS } from '../../helpers/verify-inputs.js';

afterAll(async () => {
  await shutdownZ3();
});

/** guard(V9)と kind: check の不変条件(V10)を 1 つずつ持つモデル。 */
function model(): SpecModel {
  return specModel({
    roles: [role('member'), role('system')],
    aggregates: [
      aggregate({
        name: 'entry',
        entity: entitySpec('entry', [
          field('state', { kind: 'state', machine: 'entry' }),
          field('duration_min', { kind: 'integer' }),
        ]),
        stateMachines: [
          machine({
            machine: 'entry',
            states: ['draft', 'submitted'],
            events: [
              event({ id: 'submit', from: ['draft'], to: 'submitted', by: ['member'], guard: 'state == draft' }),
            ],
          }),
        ],
        access: accessSpec('entry', { creates: [createRule('member', 'state == draft')] }),
        invariants: invariantSpec([
          invariant({
            id: 'INV-ENTRY-001',
            formal: { kind: 'check', expr: 'duration_min > 30 and duration_min < 10' },
            enforcedBy: [
              { kind: 'db_constraint', ref: 'entries_duration_check', location: { file: 'docs/specs/domain/entry/invariants.md' } },
            ],
          }),
        ]),
      }),
    ],
  });
}

/** 列挙器を配線した文脈。 */
function baseContext(): VerifyContext {
  return { guards: createGuardServices(), roots: TEST_ROOTS, ...NO_DOMAIN_INPUTS };
}

describe('recordSatisfiability', () => {
  it('問いを記録しながら、答えは委譲先(列挙器)のものを返す', () => {
    const base = createGuardServices();
    const recorder = recordSatisfiability(base);
    const parsed = recorder.services.parse('state == draft and state == submitted');
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const env = new Map([['state', { kind: 'finite' as const, values: ['draft', 'submitted'] }]]);

    expect(recorder.services.satisfiability(parsed.expr, env).verdict).toBe('unsatisfiable');
    expect(recorder.queries).toHaveLength(1);
    expect(recorder.queries[0]?.env).toBe(env);
  });
});

describe('collectSatQueries', () => {
  it('V9 と V10 が問う式を集める', () => {
    const queries = collectSatQueries(model(), baseContext());
    expect(queries.length).toBeGreaterThanOrEqual(3);
  });

  it('充足性を問う検証器は SATISFIABILITY_VERIFIER_IDS に挙がったものだけである(検査の漏れの見張り)', () => {
    // V27 は複合の式の順序のある比較(行つき)だけで問うので、その形のモデルも見る。
    const targets = [model(), boundaryModel('now > entry.due_at and entry.kind == solo')];
    const askers = ALL_VERIFIERS.filter((verifier) =>
      targets.some((target) => {
        const recorder = recordSatisfiability(createGuardServices());
        verifier.verify(target, { roots: TEST_ROOTS, guards: recorder.services, ...NO_DOMAIN_INPUTS });
        return recorder.queries.length > 0;
      }),
    ).map((verifier) => verifier.id);

    expect(askers).toEqual([...SATISFIABILITY_VERIFIER_IDS]);
  });
});

/** 行 1 つ(結果は before / at / after の順)。 */
function windowRow(left: string, right: string, [before, at, after]: readonly [boolean | 'out_of_range', boolean | 'out_of_range', boolean | 'out_of_range']): BoundaryRow {
  return { left, right, before, at, after, note: '意図の説明', location: { file: 'docs/specs/domain/entry/states.md' } };
}

/** 複合の式の順序のある比較に行を持つモデル(V27 が「その比較を決め手にする割り当て」を問う)。 */
function boundaryModel(guard: string, rows: readonly BoundaryRow[] = [windowRow('now', 'entry.due_at', [false, false, true])]): SpecModel {
  return specModel({
    roles: [role('member'), role('system')],
    aggregates: [
      aggregate({
        name: 'entry',
        entity: entitySpec('entry', [
          field('state', { kind: 'state', machine: 'entry' }),
          field('due_at', { kind: 'datetime' }),
          field('closes_at', { kind: 'datetime' }),
          field('amount', { kind: 'integer' }, { min: 0, max: 100 }),
          field('wide', { kind: 'integer' }),
          field('score', { kind: 'integer' }, { min: 0, max: 100 }),
          field('ratio', { kind: 'decimal' }),
          field('ratio2', { kind: 'decimal' }),
          field('kind', { kind: 'enum', values: ['solo', 'duo'] }),
        ]),
        stateMachines: [
          machine({
            machine: 'entry',
            states: ['draft', 'submitted'],
            events: [{ ...event({ id: 'submit', from: ['draft'], to: 'submitted', by: ['member'], guard }), boundaries: rows }],
          }),
        ],
      }),
    ],
  });
}

describe('z3Satisfiability', () => {
  it('記録した問いには Z3 の答えを返し、記録に無い問いは列挙器に落ちる', async () => {
    const base = createGuardServices();
    const env = new Map([['doc.cnt', { kind: 'ordered' as const, discrete: true }]]);
    const recorded = base.parse('doc.cnt > 1 and doc.cnt < 2');
    const unrecorded = base.parse('doc.cnt > 1');
    expect(recorded.ok && unrecorded.ok).toBe(true);
    if (!recorded.ok || !unrecorded.ok) return;

    const guards = await z3Satisfiability(base, [{ expr: recorded.expr, env }]);

    expect(guards.satisfiability(recorded.expr, env).verdict).toBe('unsatisfiable');
    expect(guards.satisfiability(unrecorded.expr, env).verdict).toBe('satisfiable');
  });

  it('列挙器の上限を超える式にも答える(前倒しの実測)', async () => {
    const base = createGuardServices();
    const env = new Map([['doc.cnt', { kind: 'ordered' as const, discrete: true }]]);
    const source = `${Array.from({ length: 14 }, (_, i) => `doc.cnt > ${i}`).join(' and ')} and doc.cnt < 0`;
    const parsed = base.parse(source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(base.satisfiability(parsed.expr, env).verdict).toBe('unknown');
    const guards = await z3Satisfiability(base, [{ expr: parsed.expr, env }]);
    expect(guards.satisfiability(parsed.expr, env).verdict).toBe('unsatisfiable');
  });
});

describe('答えの表の鍵(keyOf)', () => {
  it('値域だけが違う同じ字面の問いは別の問いとして解く(他の集約の綴りを反例に出さない)', async () => {
    const base = createGuardServices();
    // finite の値は SMT-LIB では採番した整数に潰れるので、declarations も formula も
    // 一字一句同じになる。鍵に綴りを混ぜないと、**後から解いた側に先の綴りの反例が返る**。
    const a = new Map([['state', { kind: 'finite' as const, values: ['draft', 'accepting', 'closed'] }]]);
    const b = new Map([['state', { kind: 'finite' as const, values: ['pending', 'confirmed', 'cancelled'] }]]);
    const parsedA = base.parse('state in [draft, accepting, closed]');
    const parsedB = base.parse('state in [pending, confirmed, cancelled]');
    expect(parsedA.ok && parsedB.ok).toBe(true);
    if (!parsedA.ok || !parsedB.ok) return;

    const guards = await z3Satisfiability(base, [
      { expr: parsedA.expr, env: a },
      { expr: parsedB.expr, env: b },
    ]);

    expect(guards.satisfiability(parsedA.expr, a).witness?.state).toBe('draft');
    expect(guards.satisfiability(parsedB.expr, b).witness?.state).toBe('pending');
  });
});

describe('withZ3Satisfiability', () => {
  it('V9 の判定が Z3 の答えになる(恒偽を Z3 が見つける)', async () => {
    const target = model();
    const { ctx, solved } = await withZ3Satisfiability(target, baseContext());
    // guard と creates.when が同じ字面なら同じ SMT-LIB になり、解くのは 1 回で済む。
    expect(solved).toBe(2);

    const v10 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V10');
    const findings = v10?.verify(target, ctx) ?? [];
    expect(findings.map((finding) => finding.message).join('\n')).toContain('恒偽');
  });

  it('V27 の「決め手にする割り当てが無い」判定も Z3 の答えになる(先読みに載る)', async () => {
    const target = boundaryModel('now > entry.due_at and entry.kind == solo and entry.kind == duo');
    const { ctx, solved } = await withZ3Satisfiability(target, baseContext());
    expect(solved).toBeGreaterThanOrEqual(1);

    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const findings = v27?.verify(target, ctx) ?? [];
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ verifier: 'V27', counterexample: { check: 'unreachable' } });
  });

  it('窓(両側から区切る範囲)は、比較ごとの行で通り、片方を取り違えるとその比較だけが止まる', async () => {
    const guard = 'now >= entry.due_at and now < entry.closes_at';
    const open = windowRow('now', 'entry.due_at', [false, true, true]);
    const close = windowRow('now', 'entry.closes_at', [true, false, false]);
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const solve = async (rows: readonly BoundaryRow[]) => {
      const target = boundaryModel(guard, rows);
      const { ctx } = await withZ3Satisfiability(target, baseContext());
      return v27?.verify(target, ctx) ?? [];
    };

    expect(await solve([open, close])).toEqual([]);
    const wrongClose = await solve([open, windowRow('now', 'entry.closes_at', [true, true, false])]);
    expect(wrongClose).toHaveLength(1);
    expect(wrongClose.map((finding) => finding.message).join('\n')).toContain('now と entry.closes_at の比較の at の結果が式と合いません');
    expect(wrongClose.map((finding) => finding.counterexample?.['check'])).toEqual(['mismatch']);
    const wrongOpen = await solve([windowRow('now', 'entry.due_at', [false, false, true]), close]);
    expect(wrongOpen).toHaveLength(1);
    expect(wrongOpen[0]?.message).toContain('now と entry.due_at の比較');
  });

  it('整数の窓: 下限・上限で断たれる点は渡さず、動く側を right + k * 刻みに置いて共通の割り当てを探す', async () => {
    const target = boundaryModel('entry.amount > 0 and entry.amount < 100', [
      windowRow('entry.amount', '0', ['out_of_range', false, true]),
      windowRow('entry.amount', '100', [true, false, 'out_of_range']),
    ]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    expect(v27?.verify(target, ctx)).toEqual([]);
  });

  it('もう一方の比較が点のどれかを塞ぐ窓は、届かない点として止まる(幅 1 の窓)', async () => {
    // wide > 0 and wide < 1: 0 より大きい整数で 1 より小さいものは無い。点 1(after)で wide < 1 が偽になる。
    const target = boundaryModel('entry.wide > 0 and entry.wide < 1', [
      windowRow('entry.wide', '0', [false, false, true]),
      windowRow('entry.wide', '1', [true, false, false]),
    ]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const findings = v27?.verify(target, ctx) ?? [];
    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable', 'unreachable']);
    expect(findings[0]?.message).toContain('entry.wide と 0 の比較');
  });

  it('固定の側は刻みの格子の上にある: 実数なら届くが格子の上には解が無い窓は、届かない点として止まる', async () => {
    // ratio2 は 0 と 0.5 のあいだ。step 0.5 の格子(0.5 の倍数)の上に、その開区間の値は無い。
    const guard = 'entry.ratio > entry.ratio2 and entry.ratio2 > 0 and entry.ratio2 < 0.5';
    const target = boundaryModel(guard, [{ ...windowRow('entry.ratio', 'entry.ratio2', [false, false, true]), step: 0.5 }]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const findings = (v27?.verify(target, ctx) ?? []).filter((finding) => finding.message.includes('entry.ratio と entry.ratio2 の比較'));
    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable']);
  });

  it('動く側の宣言された範囲は、点ごとに守られる(範囲の外に出る点を要する窓は届かない)', async () => {
    // amount(0..100)が wide + k に置かれる。wide < 1 のもとでは before(wide - 1)が 0 を割るので、3 つの点に共通の割り当ては無い。
    const target = boundaryModel('entry.amount > entry.wide and entry.wide < 1', [windowRow('entry.amount', 'entry.wide', [false, false, true])]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const findings = (v27?.verify(target, ctx) ?? []).filter((finding) => finding.message.includes('entry.amount と entry.wide の比較'));
    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable']);
  });

  it('固定の側の宣言された範囲も守られる(右辺の欄が範囲の外の値を要する窓は届かない)', async () => {
    // 右辺 amount(0..100)の範囲を守ると、wide < 1 のもとで amount = 0 しか残らず、after(wide = 1)が wide < 1 を破る。範囲を忘れると amount = -5 で届いてしまう。
    const target = boundaryModel('entry.wide > entry.amount and entry.wide < 1', [windowRow('entry.wide', 'entry.amount', [false, false, true])]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const findings = (v27?.verify(target, ctx) ?? []).filter((finding) => finding.message.includes('entry.wide と entry.amount の比較'));
    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable']);
  });

  it('式に現れるほかの欄の範囲も守られる(動かない側でも範囲の外の値は選べない)', async () => {
    // wide > 100 and wide < amount: wide は 101 以上だが amount ≤ 100。範囲を守らなければ amount = 200 で届いてしまう。
    const target = boundaryModel('entry.wide > 100 and entry.wide < entry.amount', [windowRow('entry.wide', '100', [false, false, true])]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const findings = (v27?.verify(target, ctx) ?? []).filter((finding) => finding.message.includes('entry.wide と 100 の比較'));
    expect(findings.map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable']);
  });
  it('ほかの原子が両辺を参照しなくても、式が読む欄の宣言された範囲は守られる(範囲の外でしか成り立たない原子が決め手を塞ぐ)', async () => {
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');
    const solve = async (guard: string) => {
      const target = boundaryModel(guard, [windowRow('entry.amount', '3', [false, false, true])]);
      const { ctx } = await withZ3Satisfiability(target, baseContext());
      return (v27?.verify(target, ctx) ?? []).map((finding) => finding.counterexample?.['check']);
    };

    // score は 0..100。`score == 500` は範囲を忘れれば成り立つが、範囲の中では偽。
    expect(await solve('entry.amount > 3 and entry.score == 500 and entry.score == 600')).toEqual(['unreachable']);
    expect(await solve('entry.amount > 3 and entry.score == 500')).toEqual(['unreachable']);
    expect(await solve('entry.amount > 3 and entry.score == 50')).toEqual([]);
    expect(await solve('entry.amount > 3 or entry.score == 500')).toEqual([]);
  });

  it('両辺を参照するほかの原子がある式でも、読むすべての欄の範囲を守る(範囲の外でしか成り立たない第 3 の原子)', async () => {
    const target = boundaryModel('entry.amount > 3 and entry.amount < 50 and entry.score == 500', [
      windowRow('entry.amount', '3', [false, false, true]),
      windowRow('entry.amount', '50', [true, false, false]),
    ]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');

    expect((v27?.verify(target, ctx) ?? []).map((finding) => finding.counterexample?.['check'])).toEqual(['unreachable', 'unreachable']);
  });

  it('両辺が同じパスの比較は、点の問いにも行く前に動かない比較として止まる(Z3 を通しても通らない)', async () => {
    const target = boundaryModel('entry.amount > entry.amount and entry.score == 50', [windowRow('entry.amount', 'entry.amount', [false, false, true])]);
    const { ctx } = await withZ3Satisfiability(target, baseContext());
    const v27 = ALL_VERIFIERS.find((verifier) => verifier.id === 'V27');

    expect((v27?.verify(target, ctx) ?? []).map((finding) => finding.counterexample?.['check'])).toEqual(['immovable']);
  });
});
