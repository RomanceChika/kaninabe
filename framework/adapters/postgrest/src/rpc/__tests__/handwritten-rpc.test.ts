/**
 * 手書きのリポジトリの口(`createHandwrittenRpc`)のテスト(点検 27 回目 B27-1)。
 *
 * 確かめるのは 3 つ —— ①書けたら戻りの値をそのまま返す ②DB の業務の拒否(UC403 / UC412 / UC409)と制約の違反は戻り値の拒否になり、
 * 投げない(それまで並べ忘れたリポジトリは HTTP 500 にしていた) ③通信の失敗・想定外の失敗・呼び出しの例外はコミットの状態つきで投げる。
 * 拒否を持たない約束の `rpcOrThrow` は、拒否も `not_committed` の失敗として投げる。
 *
 * 末尾の 2 つの `describe` は識別の口(`callWithIdentity` / `callWithIdentityOrThrow`)を見る: 引数の表を渡したときだけ使え、
 * 表が識別の引数を載せている関数は識別なしの口(`rpc` / `rpcOrThrow`)では呼べない(送る前に `WireIdentityError`)。
 */

import { describe, expect, it } from 'vitest';
import { WireIdentityError } from '@kaninabe/runtime/actor';
import { DbInfrastructureError } from '@kaninabe/runtime/ports';
import type { WireIdentity } from '@kaninabe/runtime/ports';
import { testIdentity } from '@kaninabe/runtime/testing/identity';
import { createHandwrittenRpc, invariantResolverOf, unexpectedRefusal } from '../handwritten-rpc';
import type { HandwrittenRpc } from '../handwritten-rpc';
import type { IdentitySignatures } from '../identity-args';
import { HOSTILE_PATCHES, underHostileGlobals } from '../../__tests__/fakes/hostile-globals';
import { pgError, sourceOf } from '../../__tests__/fakes/rpc-source';
import type { RpcSource } from '../rpc-outcome';

// 製品の DB の型と同じく型の別名で書く(interface は添字の署名を持たないので口の制約に合わない)。
type WidgetFunctions = {
  readonly erase_widget: { readonly Args: { readonly p_id: string }; readonly Returns: readonly { readonly id: string }[] };
};

const resolver = invariantResolverOf({ widgets_title_key: 'INV-WIDGET-001' });

/** 投げたものを取り出す(投げなければ失敗)。 */
async function rejection(promise: Promise<unknown>): Promise<DbInfrastructureError> {
  try {
    await promise;
  } catch (cause) {
    if (cause instanceof DbInfrastructureError) return cause;
    throw cause;
  }
  throw new Error('投げなかった');
}

describe('createHandwrittenRpc', () => {
  it('書けたら戻りの値をそのまま返し、引数はそのまま渡す', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'w1' }], error: null, status: 200 });
    const rpc = createHandwrittenRpc<WidgetFunctions>(source, resolver);
    expect(await rpc.rpc('erase_widget', { p_id: 'w1' })).toEqual({ refused: null, reason: null, error: null, data: [{ id: 'w1' }] });
    expect(calls).toStrictEqual([{ name: 'erase_widget', args: { p_id: 'w1' } }]);
  });

  it.each([
    ['UC403', 'forbidden'],
    ['UC412', 'guard_unsatisfied'],
    ['UC409', 'conflict'],
  ] as const)('業務の拒否 %s は投げずに conflict の拒否になる(元の分類 %s を残す)', async (code, reason) => {
    const error = pgError({ code, message: 'usecase_forbidden:membership.erase' });
    const rpc = createHandwrittenRpc<WidgetFunctions>(sourceOf({ data: null, error, status: 400 }).source, resolver);
    expect(await rpc.rpc('erase_widget', { p_id: 'w1' })).toEqual({ refused: { kind: 'conflict' }, reason, error, data: null });
  });

  it('制約の違反は不変条件の拒否になる(制約名の表で引く)', async () => {
    const error = pgError({ code: '23505', message: 'duplicate key value violates unique constraint "widgets_title_key"' });
    const rpc = createHandwrittenRpc<WidgetFunctions>(sourceOf({ data: null, error, status: 409 }).source, resolver);
    expect((await rpc.rpc('erase_widget', { p_id: 'w1' })).refused).toEqual({ kind: 'invariant_violated', invariant: 'INV-WIDGET-001' });
  });

  it('想定外の失敗と呼び出しの例外は、コミットの状態つきで投げる', async () => {
    const internal = createHandwrittenRpc<WidgetFunctions>(sourceOf({ data: null, error: pgError({ code: 'XX000' }), status: 500 }).source, resolver);
    expect(await rejection(internal.rpc('erase_widget', { p_id: 'w1' }))).toMatchObject({ where: 'erase_widget', kind: 'unknown_failure', commit: 'unknown' });
    const thrown = createHandwrittenRpc<WidgetFunctions>(sourceOf(new Error('socket hang up')).source, resolver);
    expect(await rejection(thrown.rpc('erase_widget', { p_id: 'w1' }))).toMatchObject({ kind: 'transport_failed', commit: 'unknown' });
  });

  it('rpcOrThrow は書けたら値を返し、業務の拒否は not_committed の失敗として投げる', async () => {
    const ok = createHandwrittenRpc<WidgetFunctions>(sourceOf({ data: [{ id: 'w1' }], error: null }).source, resolver);
    expect(await ok.rpcOrThrow('erase_widget', { p_id: 'w1' })).toEqual([{ id: 'w1' }]);
    const refused = createHandwrittenRpc<WidgetFunctions>(sourceOf({ data: null, error: pgError({ code: 'UC409' }), status: 400 }).source, resolver);
    expect(await rejection(refused.rpcOrThrow('erase_widget', { p_id: 'w1' }))).toMatchObject({ kind: 'unknown_failure', commit: 'not_committed', sqlstate: 'UC409' });
  });

  it('予期しない拒否を、手書きのリポジトリが公開の入口の `unexpectedRefusal` で not_committed の失敗にできる(`dbFailure` の unknown に倒さない)', async () => {
    const refused = createHandwrittenRpc<WidgetFunctions>(sourceOf({ data: null, error: pgError({ code: 'UC409' }), status: 400 }).source, resolver);
    const result = await refused.rpc('erase_widget', { p_id: 'w1' });
    if (result.refused === null) throw new Error('refused expected');
    const failure = unexpectedRefusal('erase_widget', result);
    expect(failure).toBeInstanceOf(DbInfrastructureError);
    expect(failure).toMatchObject({ where: 'erase_widget', kind: 'unknown_failure', commit: 'not_committed', sqlstate: 'UC409' });
  });

  it('invariantResolverOf は表に無い字面なら undefined', () => {
    expect(resolver('nothing here')).toBeUndefined();
    expect(resolver('violates "widgets_title_key"')).toBe('INV-WIDGET-001');
  });
});

// 識別の口の試験で使う、製品の DB の型(図書館の題材。識別の引数を持つ関数・実行者 ID だけの関数・持たない関数・表に載らない関数)。
type LoanFunctions = {
  readonly check_out_loan: {
    readonly Args: { readonly p_loan_id: string; readonly p_actor_id: string | null; readonly p_actor_roles: string[] };
    readonly Returns: readonly { readonly id: string }[];
  };
  readonly mark_item_lost: { readonly Args: { readonly p_item_id: string; readonly p_actor_id: string | null }; readonly Returns: number };
  readonly list_overdue: { readonly Args: { readonly p_as_of: string }; readonly Returns: number };
  readonly renew_loan: { readonly Args: { readonly p_loan_id: string; readonly p_actor_roles: string[] }; readonly Returns: number };
  readonly claim_next_job: { readonly Args: { readonly p_batch: number }; readonly Returns: number };
};

/** 引数の表(`claim_next_job` は載せない。ジョブの取り出しのように、データ表の宣言の外にある関数)。 */
const signatures = {
  check_out_loan: { params: ['p_loan_id', 'p_actor_id', 'p_actor_roles'] },
  mark_item_lost: { params: ['p_item_id', 'p_actor_id'] },
  list_overdue: { params: ['p_as_of'] },
  renew_loan: { params: ['p_loan_id', 'p_actor_roles'] },
} satisfies IdentitySignatures;

const librarian = testIdentity({ actorId: 'u1', roles: ['patron', 'librarian'] });

/**
 * 断りは**拒否された Promise** で返ることを確かめ、その誤りを返す(同期に投げたら失敗。送らずに `WireIdentityError` で止まること)。
 *
 * @param act - 口を呼ぶ関数(返した Promise が拒否される)
 * @returns 拒否の理由
 */
async function wireRefusal(act: () => Promise<unknown>): Promise<unknown> {
  let promise: Promise<unknown> | null = null;
  let thrownSynchronously: unknown = null;
  try {
    promise = act();
  } catch (cause) {
    thrownSynchronously = cause;
  }
  expect(thrownSynchronously).toBeNull();
  expect(promise).toBeInstanceOf(Promise);
  let rejected: unknown = null;
  try {
    await promise;
  } catch (cause) {
    rejected = cause;
  }
  expect(rejected).toBeInstanceOf(WireIdentityError);
  return rejected;
}

describe('createHandwrittenRpc: 識別の口(callWithIdentity)', () => {
  it('表が識別の引数を載せる関数には、識別から足した引数で呼び、結末の読みは rpc と同じ', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null, status: 200 });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });

    expect(await rpc.callWithIdentity('check_out_loan', { p_loan_id: 'L1' }, librarian)).toEqual({
      refused: null,
      reason: null,
      error: null,
      data: [{ id: 'L1' }],
    });
    expect(calls).toStrictEqual([{ name: 'check_out_loan', args: { p_loan_id: 'L1', p_actor_id: 'u1', p_actor_roles: ['patron', 'librarian'] } }]);
  });

  it('業務の拒否は投げずに拒否の読みで返し、通信の失敗は投げる(rpc と同じ)', async () => {
    const error = pgError({ code: 'UC403', message: 'usecase_forbidden:loan.check_out' });
    const refused = createHandwrittenRpc<LoanFunctions>(sourceOf({ data: null, error, status: 400 }).source, resolver, { signatures });
    expect(await refused.callWithIdentity('check_out_loan', { p_loan_id: 'L1' }, librarian)).toEqual({ refused: { kind: 'conflict' }, reason: 'forbidden', error, data: null });

    const broken = createHandwrittenRpc<LoanFunctions>(sourceOf(new Error('socket hang up')).source, resolver, { signatures });
    expect(await rejection(broken.callWithIdentity('check_out_loan', { p_loan_id: 'L1' }, librarian))).toMatchObject({ kind: 'transport_failed', commit: 'unknown' });
  });

  it('callWithIdentityOrThrow は値を返し、業務の拒否は not_committed の失敗として投げる', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
    const ok = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });
    expect(await ok.callWithIdentityOrThrow('check_out_loan', { p_loan_id: 'L1' }, librarian)).toEqual([{ id: 'L1' }]);
    expect(calls).toStrictEqual([{ name: 'check_out_loan', args: { p_loan_id: 'L1', p_actor_id: 'u1', p_actor_roles: ['patron', 'librarian'] } }]);

    const refused = createHandwrittenRpc<LoanFunctions>(sourceOf({ data: null, error: pgError({ code: 'UC409' }), status: 400 }).source, resolver, { signatures });
    expect(await rejection(refused.callWithIdentityOrThrow('check_out_loan', { p_loan_id: 'L1' }, librarian))).toMatchObject({
      kind: 'unknown_failure',
      commit: 'not_committed',
      sqlstate: 'UC409',
    });
  });

  it('識別の引数を持たない関数も呼べる(足すものが無いだけ)', async () => {
    const { source, calls } = sourceOf({ data: 3, error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });

    expect(await rpc.callWithIdentityOrThrow('list_overdue', { p_as_of: '2026-11-28T00:00:00Z' }, librarian)).toBe(3);
    expect(calls).toStrictEqual([{ name: 'list_overdue', args: { p_as_of: '2026-11-28T00:00:00Z' } }]);
  });

  it('引数の表を渡していない口は、callWithIdentity も callWithIdentityOrThrow も送らずに断る', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver);

    await wireRefusal(() => rpc.callWithIdentity('check_out_loan', { p_loan_id: 'L1' }, librarian));
    await wireRefusal(() => rpc.callWithIdentityOrThrow('check_out_loan', { p_loan_id: 'L1' }, librarian));
    expect(calls).toStrictEqual([]);
  });

  it('表に載らない関数と、呼び出し側が書いた識別の引数は、送らずに断る', async () => {
    const { source, calls } = sourceOf({ data: 1, error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });

    await wireRefusal(() => rpc.callWithIdentity('claim_next_job', { p_batch: 5 }, librarian));
    await wireRefusal(() =>
      rpc.callWithIdentity(
        'check_out_loan',
        // @ts-expect-error p_actor_id は識別の口が足す。呼び出し側の引数の型には載らない
        { p_loan_id: 'L1', p_actor_id: 'attacker' },
        librarian,
      ),
    );
    expect(calls).toStrictEqual([]);
  });
});

describe('createHandwrittenRpc: 表を渡した口の rpc / rpcOrThrow', () => {
  it('表が識別の引数を載せる関数は、識別なしでは呼べない(送る前に断る。ロールだけでも実行者 ID だけでも)', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });

    await wireRefusal(() => rpc.rpc('check_out_loan', { p_loan_id: 'L1', p_actor_id: 'attacker', p_actor_roles: ['system'] }));
    await wireRefusal(() => rpc.rpcOrThrow('check_out_loan', { p_loan_id: 'L1', p_actor_id: null, p_actor_roles: ['system'] }));
    await wireRefusal(() => rpc.rpc('mark_item_lost', { p_item_id: 'I1', p_actor_id: 'attacker' }));
    expect(calls).toStrictEqual([]);
  });

  it('断るかどうかは引数ではなく表で決まる(識別の引数を書いていない呼び出しも、表が載せる関数なら断る。ロールだけを載せる関数も同じ)', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });

    // 型は識別の引数を要求するので、断言で通す(実行時に引数を見て断る実装は、ここを素通りさせる)
    await wireRefusal(() => rpc.rpc('check_out_loan', { p_loan_id: 'L1' } as never));
    await wireRefusal(() => rpc.rpcOrThrow('check_out_loan', { p_loan_id: 'L1' } as never));
    await wireRefusal(() => rpc.rpc('mark_item_lost', { p_item_id: 'I1' } as never));
    await wireRefusal(() => rpc.rpc('renew_loan', { p_loan_id: 'L1' } as never));
    await wireRefusal(() => rpc.rpcOrThrow('renew_loan', { p_loan_id: 'L1' } as never));
    expect(calls).toStrictEqual([]);
  });

  it('識別の引数を持たない関数と、表に載らない関数(ジョブの取り出しなど)は、そのまま通る', async () => {
    const { source, calls } = sourceOf({ data: 2, error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });

    expect(await rpc.rpcOrThrow('list_overdue', { p_as_of: 'x' })).toBe(2);
    expect(await rpc.rpcOrThrow('claim_next_job', { p_batch: 5 })).toBe(2);
    expect(calls).toStrictEqual([
      { name: 'list_overdue', args: { p_as_of: 'x' } },
      { name: 'claim_next_job', args: { p_batch: 5 } },
    ]);
  });

  it('表を渡していない口の rpc は従来どおり(識別の引数を持つ関数もそのまま送る)', async () => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver);

    await rpc.rpc('check_out_loan', { p_loan_id: 'L1', p_actor_id: 'u1', p_actor_roles: ['patron'] });

    expect(calls).toStrictEqual([{ name: 'check_out_loan', args: { p_loan_id: 'L1', p_actor_id: 'u1', p_actor_roles: ['patron'] } }]);
  });
});

describe('createHandwrittenRpc: 送る引数の組み立てが、配列の反復と組み込みの差し替えに頼らない', () => {
  const wireKeys = ['p_loan_id', 'p_actor_id', 'p_actor_roles'];

  /** 差し替えの下で口を呼び、送る関数が受け取った引数と断りを返す(送る関数の呼び出しは、差し替えの下の同期の段で起きる)。 */
  async function viaTransport(
    call: (rpc: HandwrittenRpc<LoanFunctions>, identity: WireIdentity) => Promise<unknown>,
  ): Promise<{ readonly received: Readonly<Record<string, unknown>> | null; readonly refusedBy: unknown }> {
    let received: Readonly<Record<string, unknown>> | null = null;
    const source = {
      rpc: (_name: string, args: Readonly<Record<string, unknown>>) => {
        received = args;
        return Promise.resolve({ data: [{ id: 'L1' }], error: null });
      },
    } as unknown as RpcSource;
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures });
    let pending: Promise<unknown> | null = null;
    let refusedBy: unknown = null;
    underHostileGlobals(() => {
      try {
        pending = call(rpc, testIdentity({ actorId: 'u1', roles: ['patron', 'librarian'] }));
      } catch (cause) {
        refusedBy = cause;
      }
    });
    try {
      await pending;
    } catch (cause) {
      refusedBy = cause;
    }
    return { received, refusedBy };
  }

  it.each([
    ['callWithIdentity', (rpc: HandwrittenRpc<LoanFunctions>, identity: WireIdentity) => rpc.callWithIdentity('check_out_loan', { p_loan_id: 'L1' }, identity)],
    ['callWithIdentityOrThrow', (rpc: HandwrittenRpc<LoanFunctions>, identity: WireIdentity) => rpc.callWithIdentityOrThrow('check_out_loan', { p_loan_id: 'L1' }, identity)],
  ])(`%s: 差し替え(${HOSTILE_PATCHES.join('・')})の下でも、送る関数が受け取る引数は欄も順序も値も同じである`, async (_name, call) => {
    const { received, refusedBy } = await viaTransport(call);

    expect(refusedBy).toBeNull();
    expect(Object.keys(received as unknown as object)).toStrictEqual(wireKeys);
    expect(received).toStrictEqual({ p_loan_id: 'L1', p_actor_id: 'u1', p_actor_roles: ['patron', 'librarian'] });
  });
});

describe('createHandwrittenRpc: 識別の 6 つの断りは、値を読む前・送る前に決まる(callWithIdentity)', () => {
  const sigs = { ...signatures, with_unmapped: { params: ['p_loan_id', 'p_actor_org_id'] } } satisfies IdentitySignatures;
  const forged = { actorId: 'u1', roles: ['patron'], assurance: null } as unknown as WireIdentity;
  const noRoles = testIdentity({ actorId: 'u1', roles: [] });

  /** 読むと投げる getter を持つ引数(読んだ回数を数える)。 */
  function throwingParams(order: readonly string[]): { readonly params: Record<string, unknown>; readonly reads: () => number } {
    let reads = 0;
    const params: Record<string, unknown> = {};
    for (const name of order) {
      Object.defineProperty(params, name, {
        enumerable: true,
        get() {
          reads += 1;
          throw new Error('getter boom');
        },
      });
    }
    return { params, reads: () => reads };
  }

  const cases: readonly (readonly [string, string, readonly string[], WireIdentity])[] = [
    ['1 関数名が表に無い', 'not_in_table', ['p_loan_id'], librarian],
    ['2 識別の引数を書いた', 'check_out_loan', ['p_loan_id', 'p_actor_id'], librarian],
    ['3 表に無い引数', 'check_out_loan', ['p_loan_id', 'p_unknown'], librarian],
    ['4 対応の無い識別の引数を表が載せる', 'with_unmapped', ['p_loan_id'], librarian],
    ['5 ロールが空', 'check_out_loan', ['p_loan_id'], noRoles],
    ['6 封じていない識別', 'check_out_loan', ['p_loan_id'], forged],
  ];

  it.each(cases.flatMap((row) => [[...row, 'callWithIdentity'] as const, [...row, 'callWithIdentityOrThrow'] as const]))(
    '%s(%#): WireIdentityError の拒否された Promise で止まり、値は読まれず、送られない [%s 側]',
    async (_label, fn, order, identity, method) => {
      const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
      const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures: sigs });
      const { params, reads } = throwingParams(order);

      await wireRefusal(() => rpc[method](fn as 'check_out_loan', params as { p_loan_id: string }, identity));

      expect(reads()).toBe(0);
      expect(calls).toStrictEqual([]);
    },
  );

  it.each(['callWithIdentity', 'callWithIdentityOrThrow'] as const)('%s: 断りが無いときは、getter 自身の誤りが拒否として出る(送らない)', async (method) => {
    const { source, calls } = sourceOf({ data: [{ id: 'L1' }], error: null });
    const rpc = createHandwrittenRpc<LoanFunctions>(source, resolver, { signatures: sigs });
    const { params } = throwingParams(['p_loan_id']);
    let rejected: unknown = null;
    try {
      await rpc[method]('check_out_loan', params as { p_loan_id: string }, librarian);
    } catch (cause) {
      rejected = cause;
    }

    expect(rejected).toBeInstanceOf(Error);
    expect(rejected).not.toBeInstanceOf(WireIdentityError);
    expect((rejected as Error).message).toBe('getter boom');
    expect(calls).toStrictEqual([]);
  });
});

