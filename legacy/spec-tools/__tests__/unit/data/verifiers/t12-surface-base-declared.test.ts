/**
 * T12 のうち**公開スキーマの土台の宣言**(閉世界)のユニットテスト。
 *
 * 規約網羅(surface-spec-writing.md / ARCH-SP-BE-0001 §テーブル仕様):
 *   - 公開スキーマに関数・ビューを作る生成 migration が 1 本でもある系は、土台の宣言を**ちょうど 1 つ**持つ:
 *     (a) `surface_base_migration`(生成する)か、(b) `hand_written_base`(土台を手書きの migration が持つ)
 *   - どちらも無いのは error で、スキーマを必要とする**一番早い**生成 migration を名指し、(a) と (b) の 2 つを直し方として示す。
 *     そういう migration が 1 本も無ければ何も言わない。surface_spec のファイルそのものが無い系も同じ(黙って何も見ないことをしない)
 *   - 両方の宣言は error(どちらが土台か読めない)
 *   - (b) は読める範囲で接地する: 名指したファイルが migration の置き場に実在する・生成 migration の名前でない・
 *     連番が生成 migration のどれよりも前・本文が公開スキーマを作る(コメントの中は数えない)
 *   - surface_spec の入力が阻害のとき(読めなかった)は、宣言が無いと読まない
 */

import { describe, expect, it } from 'vitest';
import { verifyDdlMigration, type MigrationTextReader } from '../../../../lib/data/verifiers/t12-ddl-migration.js';
import type { HandWrittenBaseDecl, SurfaceSpecModel } from '../../../../lib/model/surface/types.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { aggregate, entitySpec, field, specModel } from '../../../helpers/model-builder.js';
import { accessSpec } from '../../../helpers/model-builder-v8plus.js';
import type { DataTableSpec } from '../../../../lib/model/data/types.js';
import type { SpecModel } from '../../../../lib/model/types.js';
import { FOREIGN_PLATFORM, surfacePlatform } from '../../../helpers/platform.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';

const AT = { file: 'docs/specs/backend/surface.md' } as const;

/** 題材: 予約(booking)。surface に出る表なので、ビューの生成 migration が公開スキーマにスキーマを要る。 */
const domain: SpecModel = specModel([
  aggregate('booking', {
    entity: entitySpec('booking', { fields: [field('id', { kind: 'uuid' })] }),
    access: accessSpec('booking'),
  }),
]);

const VIEW = '20260912120301_api_view_bookings.sql';
const RPC = '20260912100002_rpc_insert_booking.sql';

/** 公開スキーマに生成のビューを作る表(スキーマを要る生成 migration は VIEW の 1 本)。 */
function table(overrides: Partial<DataTableSpec> = {}): DataTableSpec {
  return dataTable('bookings', {
    entity: 'booking',
    ddlMigration: '20260912120201_ddl_bookings.sql',
    surfaceMigration: VIEW,
    ...overrides,
  });
}

/** 公開スキーマに関数を作る生成 migration(RPC)も持つ表(スキーマを要る生成 migration は 2 本。RPC のほうが早い)。 */
function tableWithRpc(): DataTableSpec {
  return table({
    functions: [{ name: 'insert_booking', args: ['jsonb'], params: ['p_values'], kind: 'rpc', shape: 'create', migration: RPC, alsoWrites: [] }],
  });
}

/** スキーマを要る生成 migration を 1 本も持たない表(内部テーブル。DDL の宣言も無い)。 */
function quietTable(): DataTableSpec {
  return dataTable('audit_notes', { internal: true });
}

interface BaseInit {
  readonly base?: string;
  readonly hand?: Partial<HandWrittenBaseDecl>;
}

/** surface_spec のモデル(権限の宣言は付ける。土台の宣言は `base` / `hand` で足す)。 */
function surfaceModel(init: BaseInit = {}): SurfaceSpecModel {
  const hand: HandWrittenBaseDecl | undefined =
    init.hand === undefined ? undefined : { migration: '20260901000000_api_schema.sql', reason: '適用済みの DB がある', location: AT, ...init.hand };
  return {
    available: true,
    spec: {
      id: 'surface',
      ...(init.base === undefined ? {} : { surfaceBaseMigration: init.base }),
      ...(hand === undefined ? {} : { handWrittenBase: hand }),
      grantsMigration: '20260912129999_grants.sql',
      handWrittenViews: [],
      location: AT,
    },
  };
}

/** 置き場の中身を決めたメモリ上の読み手(無いファイルは null)。 */
function files(entries: Readonly<Record<string, string>>): MigrationTextReader {
  return (name) => entries[name] ?? null;
}

const SCHEMA_FILE = { '20260901000000_api_schema.sql': 'create schema if not exists api;\ngrant usage on schema api to anon;\n' };

function run(
  tables: readonly DataTableSpec[],
  surface: SurfaceSpecModel | undefined,
  options: { readonly blocked?: boolean; readonly read?: MigrationTextReader; readonly platform?: ReturnType<typeof surfacePlatform> } = {},
) {
  return verifyDdlMigration(
    domain,
    dataTableModel(tables),
    TEST_ROOTS,
    options.platform ?? surfacePlatform(),
    undefined,
    undefined,
    surface,
    options.blocked ?? false,
    options.read,
  );
}

const messages = (findings: readonly { readonly message: string }[]): readonly string[] => findings.map((finding) => finding.message);

describe('T12 公開スキーマの土台: どちらの宣言も無い', () => {
  it('スキーマを要る生成 migration があるのに宣言が無ければ error。一番早い 1 本を名指し、2 つの直し方を示す', () => {
    const found = run([tableWithRpc()], surfaceModel());
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({
      verifier: 'T12',
      severity: 'error',
      message:
        `公開スキーマ api に関数・ビューを作る生成 migration が 2 本あるのに、土台の宣言がありません` +
        `(一番早いのは ${RPC}(function insert_booking))`,
      location: { file: 'docs/specs/backend/surface.md', pointer: 'surface_base_migration' },
    });
    const suggestion = (found[0] as { suggestion?: string }).suggestion ?? '';
    expect(suggestion).toContain('surface_base_migration');
    expect(suggestion).toContain('hand_written_base');
    expect(suggestion).toContain(`${RPC} より小さく`);
  });

  it('公開スキーマの名前は exposedSchema から読む(固定の api を持たない)', () => {
    const edge = surfacePlatform(FOREIGN_PLATFORM);
    const edgeView = table({ surfaceMigration: '20260912120301_edge_view_bookings.sql' });
    const found = run([edgeView], surfaceModel(), { platform: edge });
    expect(messages(found)).toEqual([
      '公開スキーマ edge に関数・ビューを作る生成 migration が 1 本あるのに、土台の宣言がありません' +
        '(一番早いのは 20260912120301_edge_view_bookings.sql(table bookings の surface_migration))',
    ]);
  });

  it('スキーマを要る生成 migration が 1 本も無ければ、どちらの宣言も要らない(何も言わない)', () => {
    expect(run([quietTable()], surfaceModel())).toEqual([]);
  });

  it('surface_spec のファイルそのものが無い系でも、スキーマを要る生成 migration があれば error(spec が無いことで黙らない)', () => {
    const absent: SurfaceSpecModel = { available: false, spec: null };
    for (const surface of [absent, undefined]) {
      const found = run([table()], surface);
      expect(messages(found)).toContain(
        `公開スキーマ api に関数・ビューを作る生成 migration が 1 本あるのに、土台の宣言がありません(一番早いのは ${VIEW}(table bookings の surface_migration))`,
      );
      expect(found.find((finding) => finding.message.startsWith('公開スキーマ'))?.location.file).toBe('docs/specs/backend/surface.md');
    }
  });

  it('surface_spec が無くても、スキーマを要る生成 migration が無ければ何も言わない', () => {
    expect(messages(run([quietTable()], { available: false, spec: null })).some((message) => message.includes('土台の宣言'))).toBe(false);
  });

  it('surface_spec の入力が阻害(読めなかった)のときは、宣言が無いと読まない', () => {
    const unreadable: SurfaceSpecModel = { available: true, spec: null };
    expect(messages(run([table()], unreadable, { blocked: true }))).toEqual([]);
  });
});

describe('T12 公開スキーマの土台: (a) surface_base_migration と (b) hand_written_base は同時に宣言できない', () => {
  it('両方宣言したら error(どちらが土台か読めない)。土台が生成か手書きかを 1 つに決める直し方を示す', () => {
    const found = run([table()], surfaceModel({ base: '20260901000000_api_base.sql', hand: {} }), { read: files(SCHEMA_FILE) });
    expect(messages(found)).toEqual(['surface_base_migration と hand_written_base が両方宣言されています']);
    const suggestion = (found[0] as { suggestion?: string }).suggestion ?? '';
    expect(suggestion).toContain('hand_written_base を消す');
    expect(suggestion).toContain('surface_base_migration を消す');
  });

  it('スキーマを要る生成 migration が無くても、両方の宣言は error', () => {
    const found = run([quietTable()], surfaceModel({ base: '20260901000000_api_base.sql', hand: {} }), { read: files(SCHEMA_FILE) });
    expect(messages(found)).toEqual(['surface_base_migration と hand_written_base が両方宣言されています']);
  });
});

describe('T12 公開スキーマの土台: (b) hand_written_base を読める範囲で接地する', () => {
  it('実在して・生成 migration の名前でなく・連番が全部より前で・本文がスキーマを作るなら健全', () => {
    expect(run([tableWithRpc()], surfaceModel({ hand: {} }), { read: files(SCHEMA_FILE) })).toEqual([]);
  });

  it('create schema の綴り(大文字・引用符・if not exists の有無)は問わない', () => {
    for (const text of ['CREATE SCHEMA API;', 'create schema "api" authorization postgres;', 'create\n  schema  if  not  exists api;']) {
      expect(run([table()], surfaceModel({ hand: {} }), { read: files({ '20260901000000_api_schema.sql': text }) })).toEqual([]);
    }
  });

  it('名指したファイルが migration の置き場に無ければ error', () => {
    const found = run([table()], surfaceModel({ hand: {} }), { read: files({}) });
    expect(messages(found)).toEqual(['hand_written_base の migration 20260901000000_api_schema.sql が migration の置き場(supabase/migrations)にありません']);
    expect(found[0]).toMatchObject({ location: { file: 'docs/specs/backend/surface.md', pointer: 'hand_written_base.migration' } });
  });

  it('読み手を渡さない呼び方は「どのファイルも無い」になる(読めないことで緑にしない)', () => {
    expect(messages(run([table()], surfaceModel({ hand: {} })))).toEqual([
      'hand_written_base の migration 20260901000000_api_schema.sql が migration の置き場(supabase/migrations)にありません',
    ]);
  });

  it('連番が生成 migration より後なら error。相手は一番早い 1 本だけを名指し、件数を添える', () => {
    const found = run([tableWithRpc()], surfaceModel({ hand: { migration: '20260913000000_api_schema.sql' } }), {
      read: files({ '20260913000000_api_schema.sql': 'create schema api;' }),
    });
    expect(messages(found)).toEqual([
      `hand_written_base の migration 20260913000000_api_schema.sql が ${RPC}(function insert_booking)より後に当たります` +
        '(公開スキーマに関数・ビューを作る生成 migration 2 本より後)',
    ]);
  });

  it('生成 migration の名前を名指したら error(同じファイルを生成物と手書きの両方にできない)', () => {
    const found = run([table()], surfaceModel({ hand: { migration: VIEW } }), { read: files({ [VIEW]: 'create schema api;' }) });
    expect(messages(found)[0]).toBe(`hand_written_base の migration ${VIEW} は生成 migration(table bookings の surface_migration)の名前です`);
  });

  it('表の DDL・権限など、公開スキーマに作らない生成 migration の名前を名指しても error(生成物の名前は全部だめ)', () => {
    const found = run([table()], surfaceModel({ hand: { migration: '20260912120201_ddl_bookings.sql' } }), {
      read: files({ '20260912120201_ddl_bookings.sql': 'create schema api;' }),
    });
    expect(messages(found)).toContain('hand_written_base の migration 20260912120201_ddl_bookings.sql は生成 migration(table bookings)の名前です');
  });

  it('本文が公開スキーマを作らなければ error(別のスキーマ・コメントの中・表の名前に schema を含むだけの文は数えない)', () => {
    const wrong = [
      'create schema other;',
      '-- create schema api;\nselect 1;',
      '/* create schema api; */ select 1;',
      'create table api_schema (id int);',
      '',
    ];
    for (const text of wrong) {
      const found = run([table()], surfaceModel({ hand: {} }), { read: files({ '20260901000000_api_schema.sql': text }) });
      expect(messages(found), text).toEqual([
        'hand_written_base の migration 20260901000000_api_schema.sql が公開スキーマ api を作っていません(create schema … api がありません)',
      ]);
    }
  });

  it('スキーマを要る生成 migration が無い系でも、名指したファイルの実在と本文は見る(宣言は事実でなければならない)', () => {
    expect(messages(run([quietTable()], surfaceModel({ hand: {} }), { read: files({}) }))).toEqual([
      'hand_written_base の migration 20260901000000_api_schema.sql が migration の置き場(supabase/migrations)にありません',
    ]);
    expect(run([quietTable()], surfaceModel({ hand: {} }), { read: files(SCHEMA_FILE) })).toEqual([]);
  });

  it('exposedSchema が違えば、本文に求めるスキーマの名前も変わる', () => {
    const edge = surfacePlatform(FOREIGN_PLATFORM);
    const edgeView = table({ surfaceMigration: '20260912120301_edge_view_bookings.sql' });
    expect(run([edgeView], surfaceModel({ hand: {} }), { platform: edge, read: files(SCHEMA_FILE) })).toHaveLength(1);
    expect(run([edgeView], surfaceModel({ hand: {} }), { platform: edge, read: files({ '20260901000000_api_schema.sql': 'create schema edge;' }) })).toEqual([]);
  });
});

describe('T12 公開スキーマの土台: (a) は今までどおり', () => {
  it('surface_base_migration が正しい名前・前の連番なら健全(置き場のファイルは読まない)', () => {
    expect(run([tableWithRpc()], surfaceModel({ base: '20260901000000_api_base.sql' }), { read: files({}) })).toEqual([]);
  });

  it('(a) の連番が生成 migration より後なら、従来の指摘を出し、直し方に hand_written_base を示す', () => {
    const found = run([tableWithRpc()], surfaceModel({ base: '20260912120210_api_base.sql' }));
    expect(messages(found)).toEqual([
      `surface_base_migration 20260912120210_api_base.sql が ${RPC}(function insert_booking)より後に当たります` +
        '(公開スキーマに関数・ビューを作る生成 migration 1 本より後)',
    ]);
    const suggestion = (found[0] as { suggestion?: string }).suggestion ?? '';
    expect(suggestion).toContain('hand_written_base');
    expect(suggestion).not.toContain('宣言しない');
  });
});

describe('T12 公開スキーマの土台: 後段が SQL の公開面を外へ出さない構成では見ない', () => {
  it('surfaceExposure が unsupported なら、宣言が無くても何も言わない(未対応の報告は実行口が言う)', () => {
    const unsupported = surfacePlatform({ ...FOREIGN_PLATFORM, surfaceExposure: { kind: 'unsupported', reason: '権限が SQL の外にある API 層' } });
    expect(run([table({ surfaceMigration: VIEW })], surfaceModel(), { platform: unsupported })).toEqual([]);
  });
});
