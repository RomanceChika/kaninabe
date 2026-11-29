/**
 * 受信口(`runInbound`)が、`apply` に識別(`WireIdentity`)を渡すことのテスト。
 *
 * 受信口に人のセッションは無い。署名の検証を通った本文だけが記録と遷移を起こせるので、受信口は検証が通ったあとに
 * **実行者なし・ロールなし・認証の強さなし**の識別を封じて `apply` の 3 番目の引数に渡す(`p_actor_id` を `null` に固定して
 * 書くのは、この識別を受けた RPC の口である)。検証が通らなかった要求・読めない本文・上限を超える本文では、`apply` を呼ばない。
 */

import { describe, expect, it } from 'vitest';
import type { OpenedIdentity, WireIdentity } from '@kaninabe/runtime/actor';
import { openIdentity } from '@kaninabe/runtime/actor/wire';
import type { CommitOutcome, RpcReturn } from '@kaninabe/runtime/ports';
import type { WireIdentity as SealedIdentity } from '../../operation/actor/wire-identity';
import type { InboundRoute } from '../run-inbound';
import { runInbound } from '../run-inbound';

/** 記録と遷移が起きた結果。 */
const SAVED: CommitOutcome<RpcReturn> = {
  kind: 'saved',
  receipt: { returned: { shape: 'document', document: { status: 'applied' } }, requestedEffects: [], outbox: 'unknown' },
};

/** `apply` が受け取ったもの。 */
interface Call {
  readonly eventId: string;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly identity: SealedIdentity;
}

/** 署名は `ok` だけが通り、本文は `bad` 以外が読める受信口(`apply` の呼ばれ方を記録する)。 */
function route(calls: Call[], maxBodyBytes = 65_536): InboundRoute {
  return {
    integration: 'billing_hook',
    emits: 'invoice.settle',
    onConflict: 'retry',
    maxBodyBytes,
    verify: (_raw, presented) => presented === 'ok',
    receiver: { signatureHeader: 'x-sig', read: (raw) => (raw === 'bad' ? null : { eventId: 'evt_1', payload: { target_id: 't1' } }) },
    apply: (eventId, payload, identity) => {
      calls.push({ eventId, payload, identity });
      return Promise.resolve(SAVED);
    },
  };
}

/** リクエストを作る。 */
function request(body = '{}', signature = 'ok'): Request {
  return new Request('https://example.test/hook', { method: 'POST', body, headers: { 'x-sig': signature } });
}

/** 受け取った識別を開く(引数はソースの `WireIdentity` に絞り、開ける口の型(配布物の宣言)への写しはここの 1 回の断言で足りる)。 */
function opened(call: Call | undefined): OpenedIdentity | undefined {
  return call === undefined ? undefined : openIdentity(call.identity as unknown as WireIdentity);
}

describe('runInbound: apply に渡す識別', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-WIREID-006
  it('署名の検証が通ったあと、apply は実行者なし・ロールなし・認証の強さなしの識別を受け取る', async () => {
    const calls: Call[] = [];

    const response = await runInbound(request(), route(calls));

    expect(response.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.eventId).toBe('evt_1');
    expect(calls[0]?.payload).toEqual({ target_id: 't1' });
    expect(opened(calls[0])).toStrictEqual({ actorId: null, roles: [], assurance: null });
  });

  it('署名が合わない(401)・本文を読めない(400)・上限を超える(413)要求では、apply を呼ばない', async () => {
    const calls: Call[] = [];

    const unsigned = await runInbound(request('{}', 'ng'), route(calls));
    const unreadable = await runInbound(request('bad'), route(calls));
    const tooLarge = await runInbound(request('x'.repeat(32)), route(calls, 8));

    expect([unsigned.status, unreadable.status, tooLarge.status]).toEqual([401, 400, 413]);
    expect(calls).toEqual([]);
  });

  it('識別を文字列にしても中身が出ない(ログに識別が漏れない)', async () => {
    const calls: Call[] = [];

    await runInbound(request(), route(calls));

    expect(JSON.stringify(calls[0]?.identity)).toBe('{}');
  });

  it('識別の引数を持たない従来の apply(引数が 2 つ)も、型が通って動く', async () => {
    const legacy: InboundRoute = { ...route([]), apply: () => Promise.resolve(SAVED) };

    expect((await runInbound(request(), legacy)).status).toBe(200);
  });
});
