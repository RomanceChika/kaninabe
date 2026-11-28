/**
 * 編集(バルク形)の定型(`updateOperation`)が、`persist` に識別(`WireIdentity`)を渡すことのテスト。
 *
 * バルク形のロールは対象ごとに解決される(文脈ロールが対象の行で決まる)。1 つの RPC に運ぶ識別のロールは、
 * **全対象の解決結果の共通部分**(並びは最初の対象のもの)である。グローバルロールと claim のロールは対象に依らないので全対象に含まれ、
 * 文脈ロールは DB が行から立て直す。対象が 0 件でも `persist` に届くことがあるので、その識別はロール `[]` になる
 * (ロールを要する関数は、口の側で止まる)。
 */

import { describe, expect, it } from 'vitest';
import type { OpenedIdentity, WireIdentity } from '@kaninabe/runtime/actor';
import { openIdentity } from '@kaninabe/runtime/actor/wire';
import type { WriteTable } from '@kaninabe/runtime/engine/types';
import type { WireIdentity as SealedIdentity } from '../../actor/wire-identity';
import type { ActorCommand, ActorRoles } from '../../_template/actor';
import { updateOperation } from '../../_template/update';
import type { BulkTargets } from '../../_template/update';

/** 貸出の備考を、利用者・司書・system が直せる編集規則(図書館の題材)。 */
const rules: WriteTable = {
  entity: 'loan',
  rules: [
    { by: 'patron', fields: ['note'] },
    { by: 'librarian', fields: ['note'] },
    { by: 'system', fields: ['note'] },
  ],
};

/** 対象の貸出。 */
interface Target {
  readonly id: string;
  readonly roles: ActorRoles;
}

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
  readonly targets: readonly string[];
  readonly actorId: string | null;
  readonly opened: OpenedIdentity;
}

/** 操作を組み、`persist` が受け取ったものを記録する(対象ごとのロールは対象が持つ)。 */
function build(targets: readonly Target[]): {
  readonly run: (command: ActorCommand) => Promise<unknown>;
  readonly seen: Seen[];
} {
  const seen: Seen[] = [];
  const operation = updateOperation({
    field: 'note',
    rules,
    conflictReason: 'conflict: loan changed after the decision',
    loadTargets: (): Promise<BulkTargets<Target>> => Promise.resolve({ kind: 'loaded', targets }),
    contextKey: (target: Target) => target.id,
    readContext: () => Promise.resolve(null),
    actorRoles: (_actorId, target) => target.roles,
    guardEnv: () => ({}),
    persist: (_deps: null, written, actorId, identity) => {
      seen.push({ targets: written.map((target) => target.id), actorId, opened: opened(identity) });
      return Promise.resolve({ kind: 'updated' as const, count: written.length });
    },
    toResult: (outcome) => outcome.count,
  });
  return { run: (command) => operation(null, command), seen };
}

describe('updateOperation: persist に渡す識別', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-005
  it('識別のロールは全対象の解決結果の共通部分で、並びは最初の対象のもの(実行者 ID は command.actorId)', async () => {
    const { run, seen } = build([
      { id: 'L1', roles: ['patron', 'owner', 'holder'] },
      { id: 'L2', roles: ['patron', 'holder'] },
    ]);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.targets).toEqual(['L1', 'L2']);
    expect(seen[0]?.opened).toStrictEqual({ actorId: 'u1', roles: ['patron', 'holder'], assurance: null });
  });

  it('共通部分の並びは最初の対象のもの(最後の対象の並びではない)', async () => {
    const { run, seen } = build([
      { id: 'L1', roles: ['holder', 'patron', 'owner'] },
      { id: 'L2', roles: ['patron', 'holder'] },
    ]);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen[0]?.opened.roles).toStrictEqual(['holder', 'patron']);
  });

  it('ロールの解決は対象ごとに 1 回で、識別は 1 回目の結果の共通部分を運ぶ(2 回目以降に別の答えを返す解決でも変わらない)', async () => {
    const calls = new Map<string, number>();
    const operation = updateOperation({
      field: 'note',
      rules,
      conflictReason: 'conflict: loan changed after the decision',
      loadTargets: (): Promise<BulkTargets<Target>> =>
        Promise.resolve({ kind: 'loaded', targets: [{ id: 'L1', roles: ['patron'] }, { id: 'L2', roles: ['patron'] }] }),
      contextKey: (target: Target) => target.id,
      readContext: () => Promise.resolve(null),
      actorRoles: (_actorId, target): ActorRoles => {
        const count = (calls.get(target.id) ?? 0) + 1;
        calls.set(target.id, count);
        return count === 1 ? ['patron'] : ['system'];
      },
      guardEnv: () => ({}),
      persist: (_deps: null, written, actorId, identity) => {
        seen.push({ targets: written.map((target) => target.id), actorId, opened: opened(identity) });
        return Promise.resolve({ kind: 'updated' as const, count: written.length });
      },
      toResult: (outcome) => outcome.count,
    });
    const seen: Seen[] = [];

    await operation(null, { actorId: 'u1', actorClaims: null });

    expect([...calls.entries()]).toStrictEqual([['L1', 1], ['L2', 1]]);
    expect(seen[0]?.opened.roles).toStrictEqual(['patron']);
  });

  it('実行者 ID が null でも、ロールが system でなければそのロールを運ぶ(system を作り足さない)', async () => {
    const { run, seen } = build([{ id: 'L1', roles: ['librarian'] }]);

    await run({ actorId: null, actorClaims: null });

    expect(seen[0]?.opened).toStrictEqual({ actorId: null, roles: ['librarian'], assurance: null });
  });

  it('対象が 1 件なら、その対象の解決結果がそのまま識別のロールになる', async () => {
    const { run, seen } = build([{ id: 'L1', roles: ['patron', 'owner'] }]);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen[0]?.opened).toStrictEqual({ actorId: 'u1', roles: ['patron', 'owner'], assurance: null });
  });

  it('共通のロールが 1 つも無ければ、識別のロールは空になる', async () => {
    const { run, seen } = build([
      { id: 'L1', roles: ['patron'] },
      { id: 'L2', roles: ['librarian'] },
    ]);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen[0]?.opened).toStrictEqual({ actorId: 'u1', roles: [], assurance: null });
  });

  it('system 起点(実行者 ID なし・ロールは system)は、実行者 ID null・ロール [system] の識別になる', async () => {
    const { run, seen } = build([
      { id: 'L1', roles: ['system'] },
      { id: 'L2', roles: ['system'] },
    ]);

    await run({ actorId: null, actorClaims: null });

    expect(seen[0]?.actorId).toBeNull();
    expect(seen[0]?.opened).toStrictEqual({ actorId: null, roles: ['system'], assurance: null });
  });

  it('対象が 0 件でも persist に届き、識別は command.actorId とロール [] を運ぶ', async () => {
    const { run, seen } = build([]);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.targets).toEqual([]);
    expect(seen[0]?.opened).toStrictEqual({ actorId: 'u1', roles: [], assurance: null });
  });

  it('編集が拒否された呼び出しは persist を呼ばず、識別も作らない', async () => {
    const { run, seen } = build([{ id: 'L1', roles: ['guest'] }]);

    await run({ actorId: 'u1', actorClaims: null });

    expect(seen).toEqual([]);
  });
});
