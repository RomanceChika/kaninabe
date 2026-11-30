/**
 * 生成 migration の種類ごとの「作成時に要る土台の関数」の宣言(ビルダーの隣)と、**実際に生成された SQL** の突合(6 題材)。
 *
 * 宣言は T12 の連番の判定の唯一の正である(手書きの土台のファイルを、作る関数ごとに、それを作成時に要る生成 migration より前に置く)。
 * 宣言が小さすぎれば穴が開き(要る関数より後のファイルを通す)、大きすぎれば製品を締め出す(要らない関数のために採番し直させる)。
 * そこで、生成 SQL から **plpgsql の本体を除いた**(作成時に名前が解決される)部分に `{スキーマ}.{土台の関数}(` が現れる集合を実測し、
 * 種類ごとの宣言と突き合わせる。
 *   - 部分集合(宣言が実測を含む): 全ての種類。under-declaration を許さない。
 *   - 一致(宣言も実測を超えない): 無条件の宣言(ポリシーの session_alive・ビューの is_end_user)と、何も要らない種類(plpgsql の本体)。
 *   - 例外: ビューの actor_id は実行者 id の述語を持つ仕様のときだけ現れる(仕様次第)ので、上限としてだけ宣言する(部分集合のみ)。
 */

import { describe, expect, it } from 'vitest';
import { INBOUND_CREATION_NEEDS, SAVE_POINT_CREATION_NEEDS, apiBaseFunctions, creationNeedsOf } from '../../lib/sql/api-base.js';
import { viewCreationNeeds } from '../../lib/sql/api-migration.js';
import { POLICY_CREATION_NEEDS } from '../../lib/sql/rls-session-alive.js';
import { RPC_CREATION_NEEDS } from '../../lib/sql/rpc-body.js';
import { normalize } from '../../lib/sql/sql-code-view.js';
import { TEST_PLATFORM } from '../helpers/platform.js';
import { runSampleSystem } from './harness.js';

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
const SCHEMA = TEST_PLATFORM.exposedSchema;
const BASE_NAMES = apiBaseFunctions(TEST_PLATFORM).map((fn) => fn.name);

/** 生成 migration の種類(ファイル名の形で決まる)。 */
type Kind = 'rpc' | 'policies' | 'savePoint' | 'inbound' | 'view';

/** migration のファイル名から種類を引く(生成 migration 以外は null)。 */
function kindOf(file: string): Kind | null {
  const name = file.split('/').pop() ?? '';
  if (!file.includes('migrations/')) return null;
  if (new RegExp(`^\\d{14}_${SCHEMA}_view_`).test(name)) return 'view';
  const prefix = /^\d{14}_(rpc|policies|usecase|inbound)_/.exec(name)?.[1];
  return prefix === 'rpc' ? 'rpc' : prefix === 'policies' ? 'policies' : prefix === 'usecase' ? 'savePoint' : prefix === 'inbound' ? 'inbound' : null;
}

/**
 * 作成時に名前が解決される部分だけを残す: plpgsql の本体は除き(実行時に解決される)、`language sql` の本体は残す。
 * そのうえでコメント・文字列を除き(`normalize`)、土台の関数への参照 `{スキーマ}.{名前}(` の名前の集合を返す。
 */
function creationTimeReferences(sql: string): readonly string[] {
  const withoutPlpgsql = sql.replace(/language\s+plpgsql[\s\S]*?\bas\s+(\$\w*\$)[\s\S]*?\1/gi, ' ');
  // 残りのドル引用は `language sql` の本体なので、区切りだけを外して本体を読む対象に戻す。
  const code = normalize(withoutPlpgsql.replace(/\$\w*\$/g, ' ')).toLowerCase();
  return BASE_NAMES.filter((name) => new RegExp(`\\b${SCHEMA}\\.${name}\\s*\\(`).test(code));
}

describe('参照の読み取り(仕組み自身)', () => {
  it('plpgsql の本体の中は数えず、language sql の本体・ポリシー・ビューは数える', () => {
    const plpgsql = `create function ${SCHEMA}.f() returns void language plpgsql as $$ begin perform ${SCHEMA}.actor_id(); end $$;`;
    expect(creationTimeReferences(plpgsql)).toEqual([]);
    const sqlBody = `create function ${SCHEMA}.p(r public.t) returns boolean language sql as $$ select ${SCHEMA}.actor_id() = r.id $$;`;
    expect(creationTimeReferences(sqlBody)).toEqual(['actor_id']);
    expect(creationTimeReferences(`create policy p on public.t using ((select ${SCHEMA}.session_alive()));`)).toEqual(['session_alive']);
    expect(creationTimeReferences(`-- ${SCHEMA}.actor_id()\ncreate view ${SCHEMA}.v as select 1;`)).toEqual([]);
  });
});

describe('作成時に要る土台の関数の宣言は、6 題材の生成 SQL と合っている', () => {
  it.each(SAMPLES)(
    '題材 %s',
    async (name) => {
      const run = await runSampleSystem(name, { skipTypecheck: true });
      const mismatches: string[] = [];
      for (const [file, sql] of run.generatedFiles) {
        const kind = kindOf(file);
        if (kind === null) continue;
        const refs = creationTimeReferences(sql);
        const masked = /\bcan_see_/.test(sql);
        const declared =
          kind === 'rpc'
            ? creationNeedsOf(RPC_CREATION_NEEDS)
            : kind === 'savePoint'
              ? creationNeedsOf(SAVE_POINT_CREATION_NEEDS)
              : kind === 'inbound'
                ? creationNeedsOf(INBOUND_CREATION_NEEDS)
                : kind === 'policies'
                  ? creationNeedsOf(POLICY_CREATION_NEEDS)
                  : creationNeedsOf(viewCreationNeeds(masked));
        // 部分集合: 実測が宣言に含まれる(含まれなければ under-declaration。要る関数より後のファイルを通す穴になる)。
        for (const ref of refs) if (!declared.includes(ref)) mismatches.push(`${file}: ${ref} を参照するが宣言に無い`);
        // 一致: 無条件の宣言は実測を超えない(超えれば over-declaration。要らない関数のために採番し直させる)。ビューは is_end_user だけが無条件。
        const unconditional = kind === 'view' ? (masked ? ['is_end_user'] : []) : declared;
        for (const name of unconditional) if (!refs.includes(name)) mismatches.push(`${file}: ${name} を宣言するが参照しない`);
      }
      expect(mismatches).toEqual([]);
    },
    600_000,
  );

  it('6 題材を合わせて、5 種類の生成 migration が全部実測されている(種類の走査が空の種類で緑にならない)', async () => {
    const seen = new Set<Kind>();
    for (const name of SAMPLES) {
      const run = await runSampleSystem(name, { skipTypecheck: true });
      for (const file of run.generatedFiles.keys()) {
        const kind = kindOf(file);
        if (kind !== null) seen.add(kind);
      }
    }
    expect([...seen].sort()).toEqual(['inbound', 'policies', 'rpc', 'savePoint', 'view']);
  }, 900_000);
});
