/**
 * 生成 migration の種類ごとの「**作成時に要る土台の関数**」の宣言(ビルダーの隣に置く)のユニットテスト。
 *
 * 作成時に名前が解決されるのは `create policy` と、`language sql` の本体・ビューの本体。plpgsql の本体は実行時に解決されるので、
 * スキーマだけを要る(基になる宣言は `rpc-body` / `rls-session-alive` / `api-migration` / 保存点・受信の RPC のビルダーにある)。
 * 宣言が生成 SQL と食い違わないことは、6 題材の通し実行を見る `__tests__/samples/creation-needs-parity.test.ts` が固定する。
 */

import { describe, expect, it } from 'vitest';
import { ACTOR_ID_FUNCTION, IS_END_USER_FUNCTION, SESSION_ALIVE_FUNCTION, apiBaseFunctions, creationNeedsOf } from '../../../lib/sql/api-base.js';
import { viewCreationNeeds } from '../../../lib/sql/api-migration.js';
import { POLICY_CREATION_NEEDS } from '../../../lib/sql/rls-session-alive.js';
import { RPC_CREATION_NEEDS } from '../../../lib/sql/rpc-body.js';
import { INBOUND_CREATION_NEEDS } from '../../../lib/generate/render/code-inbound-rpc.js';
import { SAVE_POINT_CREATION_NEEDS } from '../../../lib/generate/render/code-usecase-rpc.js';
import { TEST_PLATFORM } from '../../helpers/platform.js';

describe('作成時に要る土台の関数の宣言', () => {
  const baseNames = apiBaseFunctions(TEST_PLATFORM).map((fn) => fn.name);

  it('土台の関数の名前の定数は apiBaseFunctions の名前と一致する(綴りの正は 1 か所)', () => {
    expect([ACTOR_ID_FUNCTION, IS_END_USER_FUNCTION, SESSION_ALIVE_FUNCTION].sort()).toEqual([...baseNames].sort());
  });

  it('plpgsql の本体(RPC・保存点・受信)は、作成時には土台の関数を要らない(スキーマだけ)', () => {
    for (const needs of [RPC_CREATION_NEEDS, SAVE_POINT_CREATION_NEEDS, INBOUND_CREATION_NEEDS]) expect(creationNeedsOf(needs)).toEqual([]);
  });

  it('ポリシーは、作成時に session_alive を要る(無条件)', () => {
    expect(POLICY_CREATION_NEEDS).toEqual({ always: [SESSION_ALIVE_FUNCTION], conditional: [] });
  });

  it('ビューは、隠し列があるときだけ is_end_user を要る(無条件)。実行者 id の述語を持つなら actor_id も要りうる(仕様次第)', () => {
    expect(viewCreationNeeds(false)).toEqual({ always: [], conditional: [] });
    expect(viewCreationNeeds(true)).toEqual({ always: [IS_END_USER_FUNCTION], conditional: [ACTOR_ID_FUNCTION] });
    expect(creationNeedsOf(viewCreationNeeds(true))).toEqual([IS_END_USER_FUNCTION, ACTOR_ID_FUNCTION]);
  });

  it('宣言する名前は土台の関数だけ(綴りの違う名前を宣言できない)', () => {
    const all = [POLICY_CREATION_NEEDS, viewCreationNeeds(true), RPC_CREATION_NEEDS].flatMap(creationNeedsOf);
    expect(all.every((name) => baseNames.includes(name))).toBe(true);
  });
});
