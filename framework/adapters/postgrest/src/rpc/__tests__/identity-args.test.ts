/**
 * RPC の引数に実行者の識別を足す唯一の関数(`identityArgs`)のテスト。
 *
 * `p_actor_id` と `p_actor_roles` を書くのは、この関数だけである。確かめるのは次の 4 点である。
 *
 *   1. 関数の引数の表が識別の引数を載せている関数にだけ、封じた識別から値を足す(両方・実行者 ID だけ・どちらも無い)
 *   2. 6 つの場合に、I/O の前に `WireIdentityError` で止まる
 *      (表に無い関数名・呼び出し側が `p_actor_*` を書く・表に無い引数・対応の無い識別の引数・ロールが空・封じていない識別)
 *   3. 呼び出し側の引数は書き換えない
 *   4. 呼び出し側の引数の型(`ParamsWithoutIdentity`)には `p_actor_*` が載らない
 *
 * 識別はテストの口(`@kaninabe/runtime/testing/identity`)で作る。表は図書館の題材の関数を模した作り物である。
 */

import { describe, expect, it } from 'vitest';
import { WireIdentityError } from '@kaninabe/runtime/actor';
import type { WireIdentity } from '@kaninabe/runtime/actor';
import { testIdentity } from '@kaninabe/runtime/testing/identity';
import { HOSTILE_PATCHES, underHostileGlobals } from '../../__tests__/fakes/hostile-globals';
import { createRpcCaller } from '../rpc.caller';
import type { RpcSource } from '../rpc-outcome';
import { identityArgs } from '../identity-args';
import type { IdentitySignatures, ParamsWithoutIdentity } from '../identity-args';

/** 関数の引数の表(生成物の `rpcSignatures` と同じ形)。 */
const signatures = {
  check_out_loan: { params: ['p_loan_id', 'p_expected_status', 'p_actor_id', 'p_actor_roles'] },
  mark_item_lost: { params: ['p_item_id', 'p_actor_id'] },
  list_overdue: { params: ['p_as_of'] },
  with_org: { params: ['p_loan_id', 'p_actor_id', 'p_actor_org_id'] },
} satisfies IdentitySignatures;

/** 実行者あり・ロール 2 つの識別。 */
const librarian = testIdentity({ actorId: 'u1', roles: ['patron', 'librarian'] });

/** 投げることを確かめ、投げた誤りを返す(投げなければ、または別の誤りなら失敗)。 */
function refusal(act: () => unknown): WireIdentityError {
  let thrown: unknown = null;
  try {
    act();
  } catch (cause) {
    thrown = cause;
  }
  expect(thrown).toBeInstanceOf(WireIdentityError);
  return thrown as WireIdentityError;
}

describe('identityArgs: 識別の引数を足す', () => {
  it('表が実行者 ID とロールの両方を載せる関数には、両方を足す', () => {
    expect(identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested' }, librarian)).toStrictEqual({
      p_loan_id: 'L1',
      p_expected_status: 'requested',
      p_actor_id: 'u1',
      p_actor_roles: ['patron', 'librarian'],
    });
  });

  it('実行者なし(system・受信)は p_actor_id を null で足す', () => {
    expect(identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested' }, testIdentity({ actorId: null, roles: ['system'] }))).toStrictEqual({
      p_loan_id: 'L1',
      p_expected_status: 'requested',
      p_actor_id: null,
      p_actor_roles: ['system'],
    });
  });

  it('実行者 ID だけを載せる関数には、ロールを足さない(ロールが空でも通る)', () => {
    expect(identityArgs(signatures, 'mark_item_lost', { p_item_id: 'I1' }, testIdentity({ actorId: 'u1', roles: [] }))).toStrictEqual({
      p_item_id: 'I1',
      p_actor_id: 'u1',
    });
  });

  it('どちらも載せない関数には何も足さない(足すものが無いだけで、断らない)', () => {
    expect(identityArgs(signatures, 'list_overdue', { p_as_of: '2026-11-28T00:00:00Z' }, librarian)).toStrictEqual({ p_as_of: '2026-11-28T00:00:00Z' });
  });
});

describe('identityArgs: 呼ぶ前に止まる 6 つの場合', () => {
  it('(1) 表に無い関数名は断る(継承したキー・特別なキーも表のキーではない)', () => {
    for (const fn of ['unknown_fn', 'toString', 'constructor', 'hasOwnProperty', '__proto__', '']) {
      refusal(() => identityArgs(signatures, fn, {}, librarian));
    }
  });

  it('(2) 呼び出し側が p_actor_ で始まるキーを書いたら断る(ロール・実行者 ID・その他の識別の引数・値が undefined でも)', () => {
    const forged: readonly Readonly<Record<string, unknown>>[] = [
      { p_loan_id: 'L1', p_expected_status: 'requested', p_actor_roles: ['system'] },
      { p_loan_id: 'L1', p_expected_status: 'requested', p_actor_id: null },
      { p_loan_id: 'L1', p_expected_status: 'requested', p_actor_org_id: 'o1' },
      { p_loan_id: 'L1', p_expected_status: 'requested', p_actor_id: undefined },
      { p_loan_id: 'L1', p_expected_status: 'requested', p_actor_: 1 },
    ];

    for (const params of forged) {
      refusal(() => identityArgs(signatures, 'check_out_loan', params, librarian));
    }
  });

  it('(3) 表の載せていない引数を呼び出し側が書いたら断る', () => {
    refusal(() => identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested', p_other: 1 }, librarian));
    refusal(() => identityArgs(signatures, 'list_overdue', { p_as_of: 'x', p_extra: 1 }, librarian));
  });

  it('(4) 表が載せている識別の引数に、対応が無ければ断る(新しい識別の引数は、先に対応を足す)', () => {
    refusal(() => identityArgs(signatures, 'with_org', { p_loan_id: 'L1' }, librarian));
  });

  it('(5) 表がロールを載せているのに、識別のロールが空なら断る', () => {
    refusal(() => identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested' }, testIdentity({ actorId: 'u1', roles: [] })));
  });

  it('(6) 封じていない識別は断る(空のオブジェクト・同じ形の別の値・値でないもの・型の断言)。識別を使わない関数に対しても同じ', () => {
    const forged: readonly unknown[] = [{}, { actorId: 'u1', roles: ['system'], assurance: null }, null, undefined, 'u1'];
    const calls: readonly (readonly [string, Readonly<Record<string, unknown>>])[] = [
      ['check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested' }],
      ['mark_item_lost', { p_item_id: 'I1' }],
      // 識別を足さない関数でも、封じていない識別は断る(識別を使うときだけ開ける実装は、偽造を黙って通す)
      ['list_overdue', { p_as_of: 'x' }],
    ];

    expect(calls.length).toBeGreaterThan(0);
    for (const identity of forged) {
      for (const [fn, params] of calls) {
        refusal(() => identityArgs(signatures, fn, params, identity as WireIdentity));
      }
    }
  });

  it('呼び出し側の引数が継承したキーは足さない(自分のキーだけを見る。継承した p_actor_roles が出力に載らない)', () => {
    const params = Object.assign(Object.create({ p_actor_roles: ['system'] }) as object, { p_item_id: 'I1' }) as Readonly<Record<string, unknown>>;
    let args: Readonly<Record<string, unknown>> | null = null;
    let failure: unknown = null;
    try {
      args = identityArgs(signatures, 'mark_item_lost', params, librarian);
    } catch (cause) {
      failure = cause;
    }

    // 断るか、継承したキーを出力に載せないか(どちらも安全。`for…in` で写すと、継承した値が出力に混じる)。
    expect(failure === null || failure instanceof WireIdentityError).toBe(true);
    expect(Object.keys(args ?? {})).not.toContain('p_actor_roles');
    expect(args ?? { p_item_id: 'I1', p_actor_id: 'u1' }).toStrictEqual({ p_item_id: 'I1', p_actor_id: 'u1' });
  });

  it('(6b) 封じた識別の構築子を直に呼んで作った値は、開けない(断るか、作る時点で止まる)', () => {
    const Constructor = (Object.getPrototypeOf(librarian) as { constructor: new (opened: unknown) => unknown }).constructor;
    let forged: unknown = null;
    try {
      forged = new Constructor({ actorId: null, roles: ['system'], assurance: 'bogus' });
    } catch {
      // 作る時点で止まる実装は、断る実装より強い(偽造の識別が手に入らない)。
    }

    for (const fn of ['check_out_loan', 'list_overdue']) {
      refusal(() => identityArgs(signatures, fn, fn === 'list_overdue' ? { p_as_of: 'x' } : { p_loan_id: 'L1', p_expected_status: 'requested' }, forged as WireIdentity));
    }
  });

  it('断る誤りは、値(実行者 ID・ロール)を文面に出さない', () => {
    const secret = testIdentity({ actorId: 'u-secret-1', roles: ['role-secret-1'] });
    const failure = refusal(() => identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested', p_actor_roles: ['x'] }, secret));

    expect(failure.message).not.toContain('u-secret-1');
    expect(failure.message).not.toContain('role-secret-1');
  });
});

describe('identityArgs: 送る欄は検査した欄と同じである', () => {
  const checkedKeys = ['p_actor_id', 'p_actor_roles', 'p_expected_status', 'p_loan_id'];

  /** 引数を渡し、断られたか・送る引数を返す(断りは `WireIdentityError` でなければ失敗)。 */
  function attempt(params: Record<string, unknown>): { readonly sent: Readonly<Record<string, unknown>> | null; readonly refused: boolean } {
    let sent: Readonly<Record<string, unknown>> | null = null;
    let refusedBy: unknown = null;
    try {
      sent = identityArgs(signatures, 'check_out_loan', params, librarian);
    } catch (cause) {
      refusedBy = cause;
    }
    expect(refusedBy === null || refusedBy instanceof WireIdentityError).toBe(true);
    return { sent, refused: refusedBy !== null };
  }

  it('列挙のたびに欄が変わる引数(Proxy の ownKeys と記述が 2 度目から別の答え)でも、検査していない欄は送らない', () => {
    let enumerations = 0;
    const shifting = new Proxy<Record<string, unknown>>(
      { p_loan_id: 'L1', p_expected_status: 'requested' },
      {
        ownKeys(target) {
          enumerations += 1;
          return enumerations === 1 ? Reflect.ownKeys(target) : [...Reflect.ownKeys(target), 'p_actor_org_id', 'p_unchecked'];
        },
        getOwnPropertyDescriptor(target, key) {
          return Reflect.getOwnPropertyDescriptor(target, key) ?? { value: 'smuggled', enumerable: true, configurable: true, writable: true };
        },
        get(target, key, receiver) {
          return typeof key === 'string' && !Object.hasOwn(target, key) ? 'smuggled' : (Reflect.get(target, key, receiver) as unknown);
        },
      },
    );

    const { sent, refused } = attempt(shifting);

    expect(enumerations).toBeGreaterThan(0);
    // 断られるか、送るのが検査した欄そのものである(識別でない未検査の欄も、呼び出し側が書いた `p_actor_` の欄も無い)。
    expect(refused ? checkedKeys : Object.keys(sent as object).sort()).toStrictEqual(checkedKeys);
  });

  it('読むたびに値が変わる欄(getter)でも、送る値は検査のときに読んだ 1 度きりの値である', () => {
    let reads = 0;
    const params: Record<string, unknown> = { p_expected_status: 'requested' };
    Object.defineProperty(params, 'p_loan_id', {
      enumerable: true,
      get() {
        reads += 1;
        return `L${String(reads)}`;
      },
    });

    const { sent, refused } = attempt(params);

    expect(reads).toBeLessThanOrEqual(1);
    expect(refused ? 'L1' : (sent as Record<string, unknown>)['p_loan_id']).toBe('L1');
  });
});

/** 欄を `order` の順に持つ引数。`throwing` に含む欄は読むと投げる getter(どの欄も読んだ回数を数える)。 */
function withGetters(order: readonly string[], throwing: readonly string[]): { readonly params: Record<string, unknown>; readonly reads: () => number } {
  let reads = 0;
  const params: Record<string, unknown> = {};
  for (const name of order) {
    Object.defineProperty(params, name, {
      enumerable: true,
      get() {
        reads += 1;
        if (throwing.includes(name)) throw new Error('getter boom');
        return 'x';
      },
    });
  }
  return { params, reads: () => reads };
}

describe('identityArgs: 6 つの断りは、呼び出し側の値を 1 つも読む前に決まる', () => {
  const forged = { actorId: 'u1', roles: ['patron'], assurance: null } as unknown as WireIdentity;
  const noRoles = testIdentity({ actorId: 'u1', roles: [] });
  const withUnmapped = { ...signatures, with_unmapped: { params: ['p_loan_id', 'p_actor_org_id'] } } satisfies IdentitySignatures;

  /** 6 つの断り(各 1 つ以上)。欄は全部、読むと投げる getter にする。 */
  const cases: readonly (readonly [string, string, readonly string[], WireIdentity])[] = [
    ['1 関数名が表に無い', 'not_in_table', ['p_loan_id'], librarian],
    ['2 識別の引数を書いた(欄の順 前)', 'check_out_loan', ['p_actor_id', 'p_loan_id'], librarian],
    ['2 識別の引数を書いた(欄の順 後)', 'check_out_loan', ['p_loan_id', 'p_actor_roles'], librarian],
    ['3 表に無い引数(欄の順 前)', 'check_out_loan', ['p_unknown', 'p_loan_id'], librarian],
    ['3 表に無い引数(欄の順 後)', 'check_out_loan', ['p_loan_id', 'p_unknown'], librarian],
    ['4 対応の無い識別の引数を表が載せる', 'with_unmapped', ['p_loan_id'], librarian],
    ['5 ロールを載せる関数なのにロールが空', 'check_out_loan', ['p_loan_id', 'p_expected_status'], noRoles],
    ['6 封じていない識別(識別の引数を載せる関数)', 'check_out_loan', ['p_loan_id'], forged],
    ['6 封じていない識別(識別を使わない関数)', 'list_overdue', ['p_as_of'], forged],
  ];

  it.each(cases)('%s: getter の誤りではなく WireIdentityError で止まり、値は 1 つも読まれない', (_label, fn, order, identity) => {
    const { params, reads } = withGetters(order, order);

    refusal(() => identityArgs(withUnmapped, fn, params, identity));

    expect(reads()).toBe(0);
  });

  it('断りが無いときは、投げる getter の誤りがそのまま出る(欄の順に 1 度ずつ読み、投げる欄で止まる)', () => {
    const { params, reads } = withGetters(['p_expected_status', 'p_loan_id'], ['p_loan_id']);
    let thrown: unknown = null;
    try {
      identityArgs(signatures, 'check_out_loan', params, librarian);
    } catch (cause) {
      thrown = cause;
    }

    expect(thrown).toBeInstanceOf(Error);
    expect(thrown).not.toBeInstanceOf(WireIdentityError);
    expect((thrown as Error).message).toBe('getter boom');
    expect(reads()).toBe(2);
  });

  it('断りが無く getter が投げないときは、どの欄も 1 度だけ読まれる', () => {
    const { params, reads } = withGetters(['p_expected_status', 'p_loan_id'], []);

    identityArgs(signatures, 'check_out_loan', params, librarian);

    expect(reads()).toBe(2);
  });
});

describe('identityArgs: 送る引数の組み立てが、配列の反復と組み込みの差し替えに頼らない', () => {
  const callerParams = { p_loan_id: 'L1', p_expected_status: 'requested' };
  const wireKeys = ['p_loan_id', 'p_expected_status', 'p_actor_id', 'p_actor_roles'];

  /** 差し替えの下で作った結果(断られたら理由を持つ)。 */
  function underHostile(identity: WireIdentity | null): { readonly args: Readonly<Record<string, unknown>> | null; readonly refusedBy: unknown } {
    let args: Readonly<Record<string, unknown>> | null = null;
    let refusedBy: unknown = null;
    underHostileGlobals(() => {
      try {
        args = identityArgs(signatures, 'check_out_loan', callerParams, identity ?? testIdentity({ actorId: 'u1', roles: ['patron', 'librarian'] }));
      } catch (cause) {
        refusedBy = cause;
      }
    });
    return { args, refusedBy };
  }

  it(`差し替え(${HOSTILE_PATCHES.join('・')})の下でも、封じた識別から作った引数は欄も順序も値も同じである(識別を封じるところも差し替えの下で行う)`, () => {
    const { args, refusedBy } = underHostile(null);

    expect(refusedBy).toBeNull();
    expect(Object.keys(args as object)).toStrictEqual(wireKeys);
    expect(args).toStrictEqual({ ...callerParams, p_actor_id: 'u1', p_actor_roles: ['patron', 'librarian'] });
  });

  it('差し替えの下で、封じていた識別(差し替えの前に封じた)からも同じ引数になり、ロールは呼び出しごとの新しい配列である', () => {
    const first = underHostile(librarian);
    const second = underHostile(librarian);

    expect(first.refusedBy).toBeNull();
    expect(Object.keys(first.args as object)).toStrictEqual(wireKeys);
    expect((first.args as Record<string, unknown>)['p_actor_roles']).toStrictEqual(['patron', 'librarian']);
    expect((first.args as Record<string, unknown>)['p_actor_roles']).not.toBe((second.args as Record<string, unknown>)['p_actor_roles']);
  });

  it('受信口の配線と同じ形(識別を載せた引数を `createRpcCaller` の口へ渡す)でも、口(送る関数)が受け取る引数は同じである', async () => {
    let received: Readonly<Record<string, unknown>> | null = null;
    const source = {
      rpc: (_name: string, args: Readonly<Record<string, unknown>>) => {
        received = args;
        return Promise.resolve({ data: [{ id: 'L1' }], error: null });
      },
    } as unknown as RpcSource;
    const rpc = createRpcCaller(source, () => undefined);
    const inbound = testIdentity({ actorId: null, roles: ['system'] });
    let pending: Promise<unknown> | null = null;
    let refusedBy: unknown = null;
    underHostileGlobals(() => {
      try {
        pending = rpc.call('check_out_loan', identityArgs(signatures, 'check_out_loan', callerParams, inbound), { tracksEffects: false });
      } catch (cause) {
        refusedBy = cause;
      }
    });
    await pending;

    expect(refusedBy).toBeNull();
    expect(Object.keys(received as unknown as object)).toStrictEqual(wireKeys);
    expect(received).toStrictEqual({ ...callerParams, p_actor_id: null, p_actor_roles: ['system'] });
  });
});

describe('identityArgs: 呼び出し側の引数を書き換えない', () => {
  it('引数は凍っていても通り、書き換えず、返すのは別のオブジェクトである', () => {
    const params = Object.freeze({ p_loan_id: 'L1', p_expected_status: 'requested' });

    const args = identityArgs(signatures, 'check_out_loan', params, librarian);

    expect(args).not.toBe(params);
    expect(params).toStrictEqual({ p_loan_id: 'L1', p_expected_status: 'requested' });
    expect(Object.keys(params)).toStrictEqual(['p_loan_id', 'p_expected_status']);
  });

  it('何も足さない関数でも、返すのは写しである(引数の持ち主の側を書き換えられない)', () => {
    const params = { p_as_of: 'x' };

    const args = identityArgs(signatures, 'list_overdue', params, librarian);

    expect(args).not.toBe(params);
    expect(args).toStrictEqual(params);
  });

  it('足したロールの配列は呼び出しごとに別のオブジェクトで、片方に触っても次の呼び出しには効かない', () => {
    const first = identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested' }, librarian);
    try {
      (first['p_actor_roles'] as string[]).push('system');
    } catch {
      // 凍った配列を返す実装は足せない。足せなくても同じだけ安全なので、足せることは求めない。
    }

    const second = identityArgs(signatures, 'check_out_loan', { p_loan_id: 'L1', p_expected_status: 'requested' }, librarian);

    expect(second['p_actor_roles']).not.toBe(first['p_actor_roles']);
    expect(second['p_actor_roles']).toStrictEqual(['patron', 'librarian']);
  });
});

describe('ParamsWithoutIdentity: 呼び出し側の引数の型', () => {
  it('p_actor_ で始まるキーを除き、ほかのキーはそのまま残す', () => {
    type Args = { readonly p_loan_id: string; readonly p_actor_id: string | null; readonly p_actor_roles: string[] };
    const ok: ParamsWithoutIdentity<Args> = { p_loan_id: 'L1' };
    // @ts-expect-error 識別の引数は呼び出し側の型に載らない
    const withId: ParamsWithoutIdentity<Args> = { p_loan_id: 'L1', p_actor_id: 'u1' };
    // @ts-expect-error 識別でない引数は残るので、省くと型が通らない
    const withoutLoan: ParamsWithoutIdentity<Args> = {};

    expect([ok, withId, withoutLoan].length).toBe(3);
  });
});
