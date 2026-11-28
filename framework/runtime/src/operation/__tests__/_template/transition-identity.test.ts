/**
 * 状態遷移の定型(`transitionOperation`)が、`persist` に識別(`WireIdentity`)を渡すことのテスト。
 *
 * 定型は、判断に使った実行者 ID(`command.actorId`)と解決済みロールを封じて `persist` の最後の引数に渡す。リポジトリはそれを
 * RPC の口(`callWithIdentity`)へそのまま渡し、`p_actor_*` を自分では書かない。確かめるのは次の 3 点である。
 *
 *   1. 識別は、`command.actorId` と判断に使ったロールの集合そのものを運び、認証の強さはまだ運ばない(`null`)
 *   2. system 起点(実行者 ID なし・ロールは system)は、実行者 ID `null`・ロール `[system]` の識別になる
 *   3. 識別の引数を持たない従来の `persist`(引数が少ない)も、そのまま型が通り、動く
 */

import { describe, expect, it } from 'vitest';
import type { OpenedIdentity, WireIdentity } from '@kaninabe/runtime/actor';
import { openIdentity } from '@kaninabe/runtime/actor/wire';
import type { MachineTable } from '@kaninabe/runtime/engine/types';
import type { WireIdentity as SealedIdentity } from '../../actor/wire-identity';
import type { ActorRoles } from '../../_template/actor';
import type { ActorCommand } from '../../_template/actor';
import { found } from '../../_template/facts';
import { transitionOperation } from '../../_template/transition';

/** 貸出の状態機械(図書館の題材。司書か system が貸し出せる)。 */
const machine: MachineTable = {
  machine: 'loan',
  states: ['requested', 'checked_out'],
  initial: 'requested',
  final: ['checked_out'],
  transitions: [{ event: 'check_out', from: ['requested'], to: 'checked_out', by: ['librarian', 'system'], effects: [] }],
};

/**
 * 受け取った識別を開く。引数はソースの `WireIdentity`(定型が渡す型)に絞る —— 識別でない値を渡したら型の誤りになる。
 * 開ける口の型はパッケージの口(配布物の宣言)のもので、封の記号が別の宣言になるので、型の写しはここの 1 回の断言で足りる
 * (実行時に別のインスタンスなら、開ける口が `WireIdentityError` で止まる)。
 */
function opened(identity: SealedIdentity): OpenedIdentity {
  return openIdentity(identity as unknown as WireIdentity);
}

/** `persist` が受け取ったもの。 */
interface Seen {
  readonly actorId: string | null;
  readonly roles: readonly string[];
  readonly opened: OpenedIdentity;
}

/** 操作を組み、`persist` が受け取ったものを記録する。 */
function build(resolve: (actorId: string | null) => ActorRoles): {
  readonly run: (command: ActorCommand) => Promise<unknown>;
  readonly seen: Seen[];
  readonly resolved: () => number;
} {
  const seen: Seen[] = [];
  let calls = 0;
  const operation = transitionOperation({
    event: 'check_out',
    machine,
    loadFacts: () => Promise.resolve(found({ state: 'requested' })),
    stateOf: (facts: { readonly state: string }) => facts.state,
    actorRoles: (actorId) => {
      calls += 1;
      return resolve(actorId);
    },
    guardEnv: () => ({}),
    persist: (_deps: null, _facts, _decision, actorId, roles, identity) => {
      seen.push({ actorId, roles, opened: opened(identity) });
      return Promise.resolve({ kind: 'applied' as const, loanId: 'L1' });
    },
    toResult: (applied) => applied.loanId,
  });
  return { run: (command) => operation(null, command), seen, resolved: () => calls };
}

describe('transitionOperation: persist に渡す識別', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-003
  it('persist が受け取る識別は、command.actorId と判断に使った解決済みロールを運ぶ(認証の強さは null)', async () => {
    const { run, seen } = build(() => ['librarian', 'patron']);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.opened).toStrictEqual({ actorId: 'u1', roles: ['librarian', 'patron'], assurance: null });
    // 識別のロールは、判断に使って `persist` の引数にも渡した集合と同じ(別の集合を作らない)。
    expect(seen[0]?.opened.roles).toEqual(seen[0]?.roles);
    expect(seen[0]?.actorId).toBe('u1');
  });

  it('system 起点(実行者 ID なし・ロールは system)は、実行者 ID null・ロール [system] の識別になる', async () => {
    const { run, seen } = build(() => ['system']);

    await run({ actorId: null, actorClaims: null });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.opened).toStrictEqual({ actorId: null, roles: ['system'], assurance: null });
  });

  it('ロールの解決は 1 回で、識別も同じ結果を運ぶ(2 回目に別の答えを返す解決でも、識別は 1 回目のまま)', async () => {
    const answers: readonly ActorRoles[] = [['librarian'], ['system']];
    let index = 0;
    const { run, seen, resolved } = build(() => answers[Math.min(index++, answers.length - 1)] as ActorRoles);

    await run({ actorId: 'u1', actorClaims: null });

    expect(resolved()).toBe(1);
    expect(seen[0]?.opened.roles).toStrictEqual(['librarian']);
    expect(seen[0]?.roles).toStrictEqual(['librarian']);
  });

  it('実行者 ID が null でも、ロールが system でなければそのロールを運ぶ(system を作り足さない)', async () => {
    const { run, seen } = build(() => ['librarian']);

    await run({ actorId: null, actorClaims: null });

    expect(seen[0]?.opened).toStrictEqual({ actorId: null, roles: ['librarian'], assurance: null });
  });

  it('判断を通らなかった呼び出しは persist を呼ばず、識別も作らない', async () => {
    const { run, seen } = build(() => ['patron']);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen).toEqual([]);
  });

  it('識別の引数を持たない従来の persist も、型が通って動く(引数を足しただけで互換)', async () => {
    const operation = transitionOperation({
      event: 'check_out',
      machine,
      loadFacts: () => Promise.resolve(found({ state: 'requested' })),
      stateOf: (facts: { readonly state: string }) => facts.state,
      actorRoles: (): ActorRoles => ['librarian'],
      guardEnv: () => ({}),
      persist: (_deps: null, _facts, _decision, actorId, roles) =>
        Promise.resolve({ kind: 'applied' as const, label: `${actorId ?? 'none'}:${roles.join(',')}` }),
      toResult: (applied) => applied.label,
    });

    expect(await operation(null, { actorId: 'u1', actorClaims: null })).toEqual({ ok: true, value: 'u1:librarian' });
  });
});
