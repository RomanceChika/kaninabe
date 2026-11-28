/**
 * 編集(単行 form)の定型(`updateFieldsOperation`)が、`persist` に識別(`WireIdentity`)を渡すことのテスト。
 *
 * 識別は `persist` の 7 番目の引数である。運ぶのは `command.actorId` と、編集の可否の判断に使った解決済みロールの集合そのもの
 * (判断のあとで別の集合を作らない)。system 起点は実行者 ID `null`・ロール `[system]` になる。識別の引数を足しても、
 * 従来の `persist`(引数が少ない)は型が通って動く。
 */

import { describe, expect, it } from 'vitest';
import type { OpenedIdentity, WireIdentity } from '@kaninabe/runtime/actor';
import { openIdentity } from '@kaninabe/runtime/actor/wire';
import type { WriteTable } from '@kaninabe/runtime/engine/types';
import type { WireIdentity as SealedIdentity } from '../../actor/wire-identity';
import type { ActorCommand, ActorRoles } from '../../_template/actor';
import { found } from '../../_template/facts';
import { updateFieldsOperation } from '../../_template/update-fields';

/** 貸出の備考を、司書か system が直せる編集規則(図書館の題材)。 */
const rules: WriteTable = {
  entity: 'loan',
  rules: [
    { by: 'librarian', fields: ['note'] },
    { by: 'system', fields: ['note'] },
  ],
};

/** 入力(実行者 + 直す備考)。 */
interface NoteCommand extends ActorCommand {
  readonly note: string;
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
  readonly actorId: string | null;
  readonly effects: readonly string[];
  readonly opened: OpenedIdentity;
}

/** 操作を組み、`persist` が受け取ったものを記録する。 */
function build(resolve: () => ActorRoles): {
  readonly run: (command: NoteCommand) => Promise<unknown>;
  readonly seen: Seen[];
  readonly resolved: () => number;
} {
  const seen: Seen[] = [];
  let calls = 0;
  const operation = updateFieldsOperation({
    rules,
    conflictReason: 'conflict: loan changed after the decision',
    loadFacts: () => Promise.resolve(found({ loanId: 'L1' })),
    changes: (command: NoteCommand) => ({ note: command.note }),
    actorRoles: () => {
      calls += 1;
      return resolve();
    },
    guardEnv: () => ({}),
    persist: (_deps: null, _facts, _changes, actorId, _command, effects, identity) => {
      seen.push({ actorId, effects, opened: opened(identity) });
      return Promise.resolve({ kind: 'updated' as const });
    },
    toResult: (facts) => facts.loanId,
  });
  return { run: (command) => operation(null, command), seen, resolved: () => calls };
}

describe('updateFieldsOperation: persist に渡す識別', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-004
  it('persist が受け取る識別は、command.actorId と編集の判断に使った解決済みロールを運ぶ(認証の強さは null)', async () => {
    const { run, seen } = build(() => ['librarian', 'patron']);

    await run({ actorId: 'u1', actorClaims: null, note: '延長した' });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.opened).toStrictEqual({ actorId: 'u1', roles: ['librarian', 'patron'], assurance: null });
    expect(seen[0]?.actorId).toBe('u1');
    expect(seen[0]?.effects).toEqual([]);
  });

  it('system 起点(実行者 ID なし・ロールは system)は、実行者 ID null・ロール [system] の識別になる', async () => {
    const { run, seen } = build(() => ['system']);

    await run({ actorId: null, actorClaims: null, note: '自動で直した' });

    expect(seen).toHaveLength(1);
    expect(seen[0]?.opened).toStrictEqual({ actorId: null, roles: ['system'], assurance: null });
  });

  it('ロールの解決は 1 回で、識別も同じ結果を運ぶ(2 回目に別の答えを返す解決でも、識別は 1 回目のまま)', async () => {
    const answers: readonly ActorRoles[] = [['librarian'], ['system']];
    let index = 0;
    const { run, seen, resolved } = build(() => answers[Math.min(index++, answers.length - 1)] as ActorRoles);

    await run({ actorId: 'u1', actorClaims: null, note: '直した' });

    expect(resolved()).toBe(1);
    expect(seen[0]?.opened.roles).toStrictEqual(['librarian']);
  });

  it('実行者 ID が null でも、ロールが system でなければそのロールを運ぶ(system を作り足さない)', async () => {
    const { run, seen } = build(() => ['librarian']);

    await run({ actorId: null, actorClaims: null, note: '直した' });

    expect(seen[0]?.opened).toStrictEqual({ actorId: null, roles: ['librarian'], assurance: null });
  });

  it('編集が拒否された呼び出しは persist を呼ばず、識別も作らない', async () => {
    const { run, seen } = build(() => ['patron']);

    await run({ actorId: 'u1', actorClaims: null, note: '直したい' });

    expect(seen).toEqual([]);
  });

  it('識別の引数を持たない従来の persist も、型が通って動く(引数を足しただけで互換)', async () => {
    const operation = updateFieldsOperation({
      rules,
      conflictReason: 'conflict: loan changed after the decision',
      loadFacts: () => Promise.resolve(found({ loanId: 'L1' })),
      changes: (command: NoteCommand) => ({ note: command.note }),
      actorRoles: (): ActorRoles => ['librarian'],
      guardEnv: () => ({}),
      persist: () => Promise.resolve({ kind: 'updated' as const }),
      toResult: (facts) => facts.loanId,
    });

    expect(await operation(null, { actorId: 'u1', actorClaims: null, note: 'x' })).toEqual({ ok: true, value: 'L1' });
  });
});
