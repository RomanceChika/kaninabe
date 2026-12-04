/**
 * **生成した全部の作成 RPC** の実 DB の本文が、挿入の前の再送の枝の前にその表の冪等キー `p_id` の行を掴むこと(強さは問わない。fix26 2 回目 D26b-1)の突合(点検 26 回目 D26-1)。
 *
 * 仕様: docs/specs/backend/guarantees.md の `create_rpc_idempotent`
 *       生成器: legacy/spec-tools/lib/sql/rpc-body-lock.ts(掴みの列)・rpc-body-refusal.ts(挿入の前の枝)
 *
 * 母集合は生成物 `rpc-expectations.ts` の `shape: create` で本文が生成物のもの(`migration` がある)の全部 —— 形の閉じた照らしである
 * (どの表の・どのトリガの組かで絞らない)。本文の性質の読み方は `create-key-lock.ts`(掴みの文の字面を 1 つに決め打ちせず、表・行・強さで読む)。
 * 前の見張り create-resend-before-trigger は他の行を書く・断る before insert のトリガがある表の組だけを数え、作る表が実行者の表と同じ作成で
 * 掴みが欠けても(実行者の行だけを共有で掴む形)母集合に入らなかった。製品の名前を 1 つも持たないので、題材の通し実行でも回る。
 */

import { describe, expect, it } from 'vitest';
import { rpcExpectationsByName } from '@/domain/generated/rpc-expectations';
import { withPg } from '../seed';
import { createKeyLockProblems } from './create-key-lock';

/** 本文が生成物の作成 RPC の名前(名前順)。 */
const GENERATED_CREATES = Object.entries(rpcExpectationsByName)
  .filter(([, expectation]) => expectation.shape === 'create' && expectation.migration !== undefined)
  .map(([name]) => name)
  .sort();

describe('生成した作成 RPC の冪等キーの行の掴み(実 DB。点検 26 回目 D26-1)', () => {
  it('本文が生成物の全部の作成 RPC で、挿入の前の再送の枝の前にその表の p_id の行を掴む', async () => {
    // 照らす相手が無いまま緑にしない(作成 RPC を 1 本も生成しない製品はこの性質を持たないので、名指して赤にする)。
    expect(GENERATED_CREATES, '生成した作成 RPC が 1 本もありません(照らす相手が無い)').not.toEqual([]);
    const bodies = await withPg(async (pg) =>
      (
        await pg.query<{ name: string; body: string }>(
          `select p.proname as name, p.prosrc as body
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'api' and p.proname = any($1::text[])`,
          [GENERATED_CREATES],
        )
      ).rows,
    );
    const found = new Map(bodies.map((row) => [row.name, row.body]));
    expect(GENERATED_CREATES.filter((name) => !found.has(name)), '実 DB に無い生成の作成 RPC').toEqual([]);
    expect(GENERATED_CREATES.flatMap((name) => createKeyLockProblems(`api.${name}`, found.get(name) ?? ''))).toEqual([]);
  });
});
