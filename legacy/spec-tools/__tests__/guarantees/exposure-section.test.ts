/**
 * 権限の migration の**公開面の閉世界の節**(`lib/sql/exposure-section.ts`)のユニットテスト(実 DB に当てる側は
 * `exposure-closed.integration.test.ts`)。
 *
 * 規約網羅(surface-spec-writing.md §いまの後段では / enforcement-matrix D20):
 *   - 節は「別の API の拡張を外す → 接続ロールの設定を公開スキーマだけにする → API に読み直させる」を、この順に出す
 *   - 公開スキーマ・接続ロール・設定名・拡張・読み直しの文は**設定から引く**(別の設定では綴りが全部変わり、Supabase の綴りが残らない)
 *   - 公開面を API として外へ出す能力が無い構成では何も出さない
 *   - 節は接続ロールの**この DB だけの設定の行**も消す(`do` ブロック 1 本。名前は設定から引き、DB の名前は実行時に引く)
 *   - **例外の処理も存在ガードも `cascade` も出さない**(接続ロールが無い・書き換えられないときは migration が止まる。依存する物があれば止める)
 *   - 値はリテラルとして閉じる(引用符を含む名前でも文が崩れない)
 *   - 権限の migration の末尾に 1 回だけ載る。公開面を外へ出さない構成と、節を付けないと明示した呼び出し(`NO_EXPOSURE_SECTION`。表だけの確認)には載らない
 *   - 設定の契約: 空・識別子でない名前・文を連ねる読み直しは `platformProfileProblems` が止める
 */

import { describe, expect, it } from 'vitest';
import type { PlatformProfile } from '../../lib/model/product/platform-profile.js';
import { exposureSection } from '../../lib/sql/exposure-section.js';
import { functionAclPlan } from '../../lib/sql/function-acl.js';
import { buildGrantsMigration, grantPlans, NO_EXPOSURE_SECTION } from '../../lib/sql/grants-migration.js';
import { platformProfileProblems } from '../../lib/sql/platform-sql.js';
import { FOREIGN_PLATFORM, leaksSupabaseSpelling, TEST_PLATFORM } from '../helpers/platform.js';
import { specModel } from '../helpers/model-builder-v8plus.js';

/** 節の中の文(コメントと空行を除く)。 */
function statements(lines: readonly string[]): readonly string[] {
  return lines.filter((line) => line.trim() !== '' && !line.startsWith('--'));
}

/** 公開面の節を持つ設定の、節の部分だけを差し替える。 */
function withExposure(overrides: Partial<Extract<PlatformProfile['surfaceExposure'], { kind: 'sql-is-api' }>>, base: PlatformProfile = TEST_PLATFORM): PlatformProfile {
  if (base.surfaceExposure.kind !== 'sql-is-api') throw new Error('テストの書き間違い: 公開面を外へ出す設定が要る');
  return { ...base, surfaceExposure: { ...base.surfaceExposure, ...overrides } };
}

describe('公開面の閉世界の節', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EXPOSURE-001
  it('公開面の節は、別の API の拡張を外し・接続ロールの公開スキーマの設定を exposedSchema だけにし・API に読み直させる文を、この順に出す', () => {
    expect(statements(exposureSection(TEST_PLATFORM))).toEqual([
      'drop extension if exists pg_graphql;',
      "alter role authenticator set pgrst.db_schemas = 'api';",
      `do $$ begin execute format('alter role %I in database %I reset %s', 'authenticator', current_database(), 'pgrst.db_schemas'); end $$;`,
      "notify pgrst, 'reload config';",
      "notify pgrst, 'reload schema';",
    ]);
  });

  it('節の先頭は空行と、何の節かを言うコメントで、コメントは SQL の行コメントだけ', () => {
    const lines = exposureSection(TEST_PLATFORM);
    expect(lines[0]).toBe('');
    expect(lines[1]?.startsWith('-- ')).toBe(true);
    expect(lines.filter((line) => line.startsWith('--')).length).toBeGreaterThan(1);
  });

  it('スキーマの一覧は設定の exposedSchema そのもの(直書きの `api` ではない)', () => {
    const edge = statements(exposureSection(withExposure({}, { ...TEST_PLATFORM, exposedSchema: 'edge' })));
    expect(edge).toContain("alter role authenticator set pgrst.db_schemas = 'edge';");
    expect(edge.join('\n')).not.toContain("'api'");
  });

  it('別の設定では、接続ロール・設定名・拡張・読み直しの文が全部設定から引かれ、Supabase の綴りが 1 つも残らない', () => {
    const sql = statements(exposureSection(FOREIGN_PLATFORM));
    expect(sql).toEqual([
      'drop extension if exists gql_ext;',
      'drop extension if exists rest_ext;',
      "alter role gateway set gw.schemas = 'edge';",
      `do $$ begin execute format('alter role %I in database %I reset %s', 'gateway', current_database(), 'gw.schemas'); end $$;`,
      'select gw_reload_settings();',
      'select gw_reload_catalog();',
    ]);
    const joined = exposureSection(FOREIGN_PLATFORM).join('\n');
    expect(leaksSupabaseSpelling(joined)).toBe(false);
    expect(joined).not.toMatch(/authenticator|pgrst|pg_graphql|notify/u);
    expect(joined).toContain("'gateway', current_database(), 'gw.schemas'");
  });

  it('別の API の拡張が無い設定では、拡張を外す文は出ない(設定の接続ロールの文と読み直しだけ)', () => {
    expect(statements(exposureSection(withExposure({ otherApiExtensions: [] })))).toEqual([
      "alter role authenticator set pgrst.db_schemas = 'api';",
      `do $$ begin execute format('alter role %I in database %I reset %s', 'authenticator', current_database(), 'pgrst.db_schemas'); end $$;`,
      "notify pgrst, 'reload config';",
      "notify pgrst, 'reload schema';",
    ]);
  });

  it('公開面を API として外へ出す能力が無い構成では、何も出さない', () => {
    const unsupported: PlatformProfile = { ...TEST_PLATFORM, surfaceExposure: { kind: 'unsupported', reason: '権限が SQL の外にある API 層' } };
    expect(exposureSection(unsupported)).toEqual([]);
  });

  it('例外を握りつぶさない: 例外の処理(exception)も cascade も存在ガードも無く、`do` ブロックは名前を引く `execute format(...)` の 1 本だけ(拒まれれば migration が止まる)', () => {
    // 理由: `do` ブロックは、この DB だけの設定の行を消すためにだけ要る(名前を実行時に引く)。握りつぶすと「権限が無くて消せなかった」が緑で通り、
    // 閉じたはずの一覧を上書きする行が残る。だから `exception` の節・`if exists (select …)` の存在ガード・`cascade` は 1 つも出さない。
    for (const platform of [TEST_PLATFORM, FOREIGN_PLATFORM]) {
      const lines = exposureSection(platform);
      const joined = lines.join('\n').toLowerCase();
      expect(joined).not.toContain('exception');
      expect(joined).not.toContain('cascade');
      expect(joined).not.toContain('if exists (select');
      expect(joined).not.toContain('pg_roles');
      expect(joined).not.toContain('pg_db_role_setting');
      const blocks = statements(lines).filter((line) => line.includes('$$'));
      expect(blocks).toHaveLength(1);
      expect(blocks[0]).toMatch(/^do \$\$ begin execute format\('alter role %I in database %I reset %s', '[a-z_]+', current_database\(\), '[a-z_.]+'\); end \$\$;$/u);
    }
  });

  it('スキーマの値は SQL のリテラルとして閉じる(引用符を含む名前でも文が崩れない。名前の形そのものは設定の契約が止める)', () => {
    const odd = statements(exposureSection({ ...TEST_PLATFORM, exposedSchema: "o'neil" }));
    expect(odd).toContain("alter role authenticator set pgrst.db_schemas = 'o''neil';");
  });
});

describe('権限の migration への載り方', () => {
  const plan = functionAclPlan({ model: specModel({ aggregates: [] }), tables: [], platform: TEST_PLATFORM });
  const plans = grantPlans([], TEST_PLATFORM);

  it('設定を渡すと、関数と sequence の節の後ろ(末尾)に 1 回だけ載り、改行で終わる', () => {
    const sql = buildGrantsMigration(plans, plan, TEST_PLATFORM);
    const at = sql.indexOf('drop extension if exists pg_graphql;');
    expect(at).toBeGreaterThan(sql.indexOf('sequence の権限の閉世界'));
    expect(sql.split('drop extension if exists pg_graphql;')).toHaveLength(2);
    expect(sql.split("alter role authenticator set pgrst.db_schemas = 'api';")).toHaveLength(2);
    expect(sql.endsWith('\n')).toBe(true);
    expect(sql.slice(at)).toContain("notify pgrst, 'reload schema';");
  });

  it('関数の計画が無くても、設定を渡せば載る(表が 1 枚も無い系でも閉世界は要る)', () => {
    expect(buildGrantsMigration(plans, undefined, TEST_PLATFORM)).toContain("alter role authenticator set pgrst.db_schemas = 'api';");
  });

  it('公開面を外へ出さない構成と、節を付けないと明示した呼び出しには載らない', () => {
    const unsupported: PlatformProfile = { ...TEST_PLATFORM, surfaceExposure: { kind: 'unsupported', reason: 'x' } };
    expect(buildGrantsMigration(plans, plan, unsupported)).not.toContain('pg_graphql');
    expect(buildGrantsMigration(plans, plan, unsupported)).not.toContain('末尾に、データ API が出すスキーマの閉世界');
    expect(buildGrantsMigration(plans, plan, NO_EXPOSURE_SECTION)).not.toContain('pg_graphql');
    expect(buildGrantsMigration(plans, plan, NO_EXPOSURE_SECTION)).not.toContain('末尾に、データ API が出すスキーマの閉世界');
  });

  it('生成ヘッダが、末尾に公開面の節があることを言う', () => {
    expect(buildGrantsMigration(plans, plan, TEST_PLATFORM)).toContain('-- 末尾に、データ API が出すスキーマの閉世界');
  });
});

describe('設定の契約: 公開面の節の値', () => {
  it('本番の設定と別の設定は契約を満たす', () => {
    expect(platformProfileProblems(TEST_PLATFORM)).toEqual([]);
    expect(platformProfileProblems(FOREIGN_PLATFORM)).toEqual([]);
  });

  it('接続ロール・設定名・公開スキーマが空か識別子の形でなければ、1 つごとに理由を返す(文に連ねられない)', () => {
    expect(platformProfileProblems(withExposure({ apiRole: '' }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('apiRole')]);
    expect(platformProfileProblems(withExposure({ apiRole: 'a b; drop role x' }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('apiRole')]);
    expect(platformProfileProblems(withExposure({ schemasSetting: '' }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('schemasSetting')]);
    expect(platformProfileProblems(withExposure({ schemasSetting: "x'y" }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('schemasSetting')]);
    expect(platformProfileProblems({ ...FOREIGN_PLATFORM, exposedSchema: "o'neil" })).toEqual([expect.stringContaining('exposedSchema')]);
    expect(platformProfileProblems({ ...FOREIGN_PLATFORM, exposedSchema: 'two,schemas' })).toEqual([expect.stringContaining('exposedSchema')]);
  });

  it('読み直しの文が空・空白だけ・文を連ねる形なら理由を返し、1 つも無い設定も止める(読み直さない公開面の節は意味が無い)', () => {
    expect(platformProfileProblems(withExposure({ reloadStatements: [] }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('reloadStatements')]);
    expect(platformProfileProblems(withExposure({ reloadStatements: ['  '] }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('reloadStatements')]);
    expect(platformProfileProblems(withExposure({ reloadStatements: ['select 1; drop table x'] }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('reloadStatements')]);
  });

  it('別の API の拡張の名前が識別子の形でなければ理由を返す(空の一覧は正当: 外す拡張が無い)', () => {
    expect(platformProfileProblems(withExposure({ otherApiExtensions: [] }, FOREIGN_PLATFORM))).toEqual([]);
    expect(platformProfileProblems(withExposure({ otherApiExtensions: ['ok_ext', 'bad ext'] }, FOREIGN_PLATFORM))).toEqual([expect.stringContaining('otherApiExtensions')]);
  });

  it('公開面を外へ出さない構成では、節の値の契約は見ない(値を持たない)', () => {
    expect(platformProfileProblems({ ...FOREIGN_PLATFORM, exposedSchema: "o'neil", surfaceExposure: { kind: 'unsupported', reason: '理由' } })).toEqual([]);
  });
});
