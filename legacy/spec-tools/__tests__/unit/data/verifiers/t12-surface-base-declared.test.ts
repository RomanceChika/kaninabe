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
 *     連番が生成 migration のどれよりも前・本文が**最上位の文として**公開スキーマと土台の関数(名前の正は `apiBaseFunctions`)を作る
 *     (文字列・ドル引用の本体・コメントの中は数えない。`'--'` の文字列が後ろの本物の文を飲み込まない)
 *   - surface_spec の入力が阻害のとき(読めなかった)は、宣言が無いと読まない
 */

import { describe, expect, it } from 'vitest';
import { verifyDdlMigration, type MigrationTextReader } from '../../../../lib/data/verifiers/t12-ddl-migration.js';
import type { HandWrittenBaseDecl, SurfaceSpecModel } from '../../../../lib/model/surface/types.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { aggregate, entitySpec, field, specModel } from '../../../helpers/model-builder.js';
import { accessSpec, fieldHiddenRule } from '../../../helpers/model-builder-v8plus.js';
import type { DataTableSpec } from '../../../../lib/model/data/types.js';
import type { SpecModel } from '../../../../lib/model/types.js';
import { apiBaseFunctions } from '../../../../lib/sql/api-base.js';
import { FOREIGN_PLATFORM, TEST_PLATFORM, surfacePlatform } from '../../../helpers/platform.js';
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
    init.hand === undefined ? undefined : { migrations: ['20260901000000_api_schema.sql'], reason: '適用済みの DB がある', location: AT, ...init.hand };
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

/** 生成 migration が呼ぶ土台の関数の名前(正は `apiBaseFunctions` の 1 か所。ここに綴りを書き写さない)。 */
const BASE_FUNCTIONS: readonly string[] = apiBaseFunctions(TEST_PLATFORM).map((fn) => fn.name);

/** 手書きの土台の本文: スキーマを作り、`omit` 以外の土台の関数を最上位の文で作る。 */
function baseText(options: { readonly schema?: string; readonly omit?: readonly string[] } = {}): string {
  const schema = options.schema ?? 'api';
  const functions = BASE_FUNCTIONS.filter((name) => !(options.omit ?? []).includes(name)).map(
    (name) => `create or replace function ${schema}.${name}() returns text language sql as $$ select 'x' $$;`,
  );
  return [`create schema if not exists ${schema};`, `grant usage on schema ${schema} to anon;`, ...functions, ''].join('\n');
}

const SCHEMA_FILE = { '20260901000000_api_schema.sql': baseText() };

function run(
  tables: readonly DataTableSpec[],
  surface: SurfaceSpecModel | undefined,
  options: {
    readonly blocked?: boolean;
    readonly read?: MigrationTextReader;
    readonly platform?: ReturnType<typeof surfacePlatform>;
    readonly domain?: SpecModel;
  } = {},
) {
  return verifyDdlMigration(
    options.domain ?? domain,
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
    // (b) の宣言の形は migrations のリスト(旧い単数の migration キーを勧めない)。
    expect(suggestion).toContain('hand_written_base: { migrations: [<ファイル名>, …], reason: <根拠> }');
    expect(suggestion).not.toContain('hand_written_base に migration(');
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

  it('`public` に作る関数(trigger / helper / send_limit)の生成 migration は、公開スキーマを要らないので数えない', () => {
    for (const kind of ['trigger', 'helper', 'send_limit'] as const) {
      const publicOnly = dataTable('bookings', {
        entity: 'booking',
        ddlMigration: '20260912120201_ddl_bookings.sql',
        functions: [{ name: 'in_public', args: [], params: [], kind, shape: 'create', migration: '20260912100003_public_fn.sql', alsoWrites: [] }],
      });
      expect(messages(run([publicOnly], surfaceModel())).filter((message) => message.includes('土台の宣言')), kind).toEqual([]);
    }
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
    const functionsOnly = baseText().split('\n').filter((line) => !line.startsWith('create schema') && !line.startsWith('grant')).join('\n');
    for (const text of ['CREATE SCHEMA API;', 'create schema "api" authorization postgres;', 'create\n  schema  if  not  exists api;']) {
      expect(run([table()], surfaceModel({ hand: {} }), { read: files({ '20260901000000_api_schema.sql': `${text}\n${functionsOnly}` }) })).toEqual([]);
    }
  });

  it('名指したファイルが migration の置き場に無ければ error', () => {
    const found = run([table()], surfaceModel({ hand: {} }), { read: files({}) });
    expect(messages(found)).toEqual(['hand_written_base の migration 20260901000000_api_schema.sql が migration の置き場(supabase/migrations)にありません']);
    expect(found[0]).toMatchObject({ location: { file: 'docs/specs/backend/surface.md', pointer: 'hand_written_base.migrations[0]' } });
  });

  it('読み手を渡さない呼び方は「どのファイルも無い」になる(読めないことで緑にしない)', () => {
    expect(messages(run([table()], surfaceModel({ hand: {} })))).toEqual([
      'hand_written_base の migration 20260901000000_api_schema.sql が migration の置き場(supabase/migrations)にありません',
    ]);
  });

  it('スキーマを作るファイルが生成 migration より後なら error。相手は一番早い 1 本だけを名指し、件数を添える', () => {
    const found = run([tableWithRpc()], surfaceModel({ hand: { migrations: ['20260913000000_api_schema.sql'] } }), {
      read: files({ '20260913000000_api_schema.sql': baseText() }),
    });
    expect(messages(found)).toEqual([
      `hand_written_base の migration 20260913000000_api_schema.sql が ${RPC}(function insert_booking)より後に当たります` +
        '(このファイルは公開スキーマ api を作る。公開スキーマを要る生成 migration 2 本より前でなければならない)',
    ]);
  });

  it('生成 migration の名前を名指したら error 1 件だけ(1 つの原因は 1 つの指摘。順序の指摘も、ビューの重複の指摘も重ねない)', () => {
    const found = run([table()], surfaceModel({ hand: { migrations: [VIEW] } }), { read: files({ [VIEW]: baseText() }) });
    expect(messages(found)).toEqual([`hand_written_base の migration ${VIEW} は生成 migration(table bookings の surface_migration)の名前です`]);
  });

  it('表の DDL・権限など、公開スキーマに作らない生成 migration の名前を名指しても error 1 件だけ(生成物の名前は全部だめ)', () => {
    const found = run([table()], surfaceModel({ hand: { migrations: ['20260912120201_ddl_bookings.sql'] } }), {
      read: files({ '20260912120201_ddl_bookings.sql': baseText() }),
    });
    expect(messages(found)).toEqual(['hand_written_base の migration 20260912120201_ddl_bookings.sql は生成 migration(table bookings)の名前です']);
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
        'hand_written_base の migrations が公開スキーマ api を作っていません(create schema … api がありません)',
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
    expect(run([edgeView], surfaceModel({ hand: {} }), { platform: edge, read: files({ '20260901000000_api_schema.sql': baseText({ schema: 'edge' }) }) })).toEqual([]);
  });
});

describe('T12 公開スキーマの土台: (b) の本文は土台の関数の全部を作る', () => {
  const NAME = '20260901000000_api_schema.sql';

  it('土台の関数の名前は apiBaseFunctions の 1 か所から来る(3 本。空にならない)', () => {
    expect([...BASE_FUNCTIONS].sort()).toEqual(['actor_id', 'is_end_user', 'session_alive']);
  });

  it.each(BASE_FUNCTIONS)('土台の関数 %s だけが無ければ、その関数名を挙げた error 1 件', (missing) => {
    const found = run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: baseText({ omit: [missing] }) }) });
    expect(messages(found)).toEqual([`hand_written_base の migrations が土台の関数 api.${missing}() を作っていません`]);
    expect(found[0]).toMatchObject({ severity: 'error', location: { pointer: 'hand_written_base.migrations' } });
  });

  it('関数が全部無ければ、無い関数ごとに 1 件(スキーマはあるので、スキーマの指摘は出ない)', () => {
    const found = run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: 'create schema api;' }) });
    expect(messages(found)).toEqual(BASE_FUNCTIONS.map((name) => `hand_written_base の migrations が土台の関数 api.${name}() を作っていません`));
  });

  it('関数の綴り(大文字・引用符・or replace の有無・空白)は問わない', () => {
    const text = [
      'create schema api;',
      'CREATE FUNCTION API.actor_id() returns text language sql as $$ select 1 $$;',
      'create or replace function "api"."is_end_user"() returns boolean language sql as $$ select true $$;',
      'create\n  or  replace\n  function  api.session_alive  () returns boolean language sql as $$ select true $$;',
    ].join('\n');
    expect(run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: text }) })).toEqual([]);
  });

  it('別のスキーマに作った同名の関数・名前の一部だけが同じ関数は数えない', () => {
    const text = [
      'create schema api;',
      'create function public.actor_id() returns text language sql as $$ select 1 $$;',
      'create function api.actor_id_of() returns text language sql as $$ select 1 $$;',
      'create function api.is_end_user() returns boolean language sql as $$ select true $$;',
      'create function api.session_alive() returns boolean language sql as $$ select true $$;',
    ].join('\n');
    const found = run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: text }) });
    expect(messages(found)).toEqual([`hand_written_base の migrations が土台の関数 api.actor_id() を作っていません`]);
  });

  it('exposedSchema が違えば、関数を求めるスキーマも変わる', () => {
    const edge = surfacePlatform(FOREIGN_PLATFORM);
    const edgeView = table({ surfaceMigration: '20260912120301_edge_view_bookings.sql' });
    const found = run([edgeView], surfaceModel({ hand: {} }), { platform: edge, read: files({ [NAME]: baseText({ schema: 'edge', omit: ['session_alive'] }) }) });
    expect(messages(found)).toEqual([`hand_written_base の migrations が土台の関数 edge.session_alive() を作っていません`]);
  });

  it('スキーマを要る生成 migration が無い系でも、名指したファイルが関数を作らなければ error(宣言は事実でなければならない)', () => {
    expect(messages(run([quietTable()], surfaceModel({ hand: {} }), { read: files({ [NAME]: 'create schema api;' }) }))).toHaveLength(BASE_FUNCTIONS.length);
  });
});

describe('T12 公開スキーマの土台: (b) は最上位の SQL の文だけを数える', () => {
  const NAME = '20260901000000_api_schema.sql';
  const SCHEMA_MISSING = `hand_written_base の migrations が公開スキーマ api を作っていません(create schema … api がありません)`;
  const functionsOnly = baseText().split('\n').filter((line) => !line.startsWith('create schema')).join('\n');

  it('do ブロック(ドル引用)の中の execute の create schema だけでは error(本体の文字列は数えない)', () => {
    const text = `do $$ begin if false then execute 'create schema api'; end if; end $$;\n${functionsOnly}`;
    expect(messages(run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: text }) }))).toEqual([SCHEMA_MISSING]);
  });

  it('タグつきのドル引用・文字列リテラル・コメントの中の create schema は数えない', () => {
    const wrong = [
      `do $body$ begin execute 'create schema api'; end $body$;`,
      `select 'create schema api';`,
      `select 'it''s create schema api';`,
      `/* create schema api; */ select 1;`,
      `-- create schema api;\nselect 1;`,
      `create function f() returns text language sql as $$ create schema api $$;`,
    ];
    for (const text of wrong) {
      expect(messages(run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: `${text}\n${functionsOnly}` }) })), text).toEqual([SCHEMA_MISSING]);
    }
  });

  it("文字列の '--' が後ろの本物の文を飲み込まない(select '--'; create schema api; は受け入れる)", () => {
    const text = `select '--'; create schema api;\n${functionsOnly}`;
    expect(run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: text }) })).toEqual([]);
  });

  it('関数の create も最上位の文だけ数える(ドル引用・コメント・文字列の中の create function は数えない)', () => {
    const wrapped = BASE_FUNCTIONS.map((name) => `do $$ begin execute 'create function api.${name}() returns text language sql as $x$ select 1 $x$'; end $$;`).join('\n');
    const found = run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: `create schema api;\n${wrapped}` }) });
    expect(messages(found)).toEqual(BASE_FUNCTIONS.map((name) => `hand_written_base の migrations が土台の関数 api.${name}() を作っていません`));
    const commented = BASE_FUNCTIONS.map((name) => `-- create function api.${name}() returns text;\nselect 'create function api.${name}()';`).join('\n');
    expect(run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: `create schema api;\n${commented}` }) })).toHaveLength(BASE_FUNCTIONS.length);
  });
});

describe('T12 公開スキーマの土台: (b) は土台を複数の手書き migration に分けて宣言できる', () => {
  const FIRST = '20260901000000_api_schema.sql';
  const SECOND = '20260902000000_api_session_alive.sql';
  const fn = (name: string, schema = 'api'): string => `create function ${schema}.${name}() returns text language sql as $$ select 1 $$;`;
  const [ACTOR, END_USER, ALIVE] = BASE_FUNCTIONS as [string, string, string];
  const firstFile = ['create schema api;', fn(ACTOR), fn(END_USER)].join('\n');
  const secondFile = fn(ALIVE);
  const split = (second: string = SECOND) => surfaceModel({ hand: { migrations: [FIRST, second] } });
  const missingFunction = (name: string): string => `hand_written_base の migrations が土台の関数 api.${name}() を作っていません`;

  it('スキーマと関数 2 本が 1 つ目、残りの関数が 2 つ目: 和集合が全部を作るので健全', () => {
    expect(run([tableWithRpc()], split(), { read: files({ [FIRST]: firstFile, [SECOND]: secondFile }) })).toEqual([]);
  });

  it('何も作らない(スキーマも土台の関数も)ファイルが混ざっていたら、そのファイルを名指した error 1 件(一覧は無関係なファイルの置き場ではない)', () => {
    const found = run([table()], split(), { read: files({ [FIRST]: baseText(), [SECOND]: 'select 1;' }) });
    expect(messages(found)).toEqual([`hand_written_base の migration ${SECOND} は公開スキーマも土台の関数も作っていません`]);
    expect(found[0]).toMatchObject({ location: { pointer: 'hand_written_base.migrations[1]' } });
  });

  it('和集合に土台の関数が足りなければ、足りない関数ごとに 1 件(どのファイルも作っていない関数を名指す)', () => {
    const found = run([table()], split(), { read: files({ [FIRST]: firstFile, [SECOND]: fn(END_USER) }) });
    expect(messages(found)).toEqual([missingFunction(ALIVE)]);
  });

  it('和集合にスキーマが無ければ、その指摘だけを出す(関数・寄与の指摘は重ねない)', () => {
    const found = run([table()], split(), { read: files({ [FIRST]: [fn(ACTOR), fn(END_USER)].join('\n'), [SECOND]: secondFile }) });
    expect(messages(found)).toEqual(['hand_written_base の migrations が公開スキーマ api を作っていません(create schema … api がありません)']);
  });

  it('一覧のファイルが置き場に無ければ、そのファイルを名指した error 1 件(和集合の指摘は重ねない)', () => {
    const found = run([table()], split(), { read: files({ [FIRST]: baseText() }) });
    expect(messages(found)).toEqual([`hand_written_base の migration ${SECOND} が migration の置き場(supabase/migrations)にありません`]);
  });

  it('一覧のファイルが生成 migration の名前なら、そのファイルを名指した error 1 件', () => {
    const found = run([table()], surfaceModel({ hand: { migrations: [FIRST, VIEW] } }), { read: files({ [FIRST]: baseText(), [VIEW]: baseText() }) });
    expect(messages(found)).toEqual([`hand_written_base の migration ${VIEW} は生成 migration(table bookings の surface_migration)の名前です`]);
  });
});

describe('T12 公開スキーマの土台: (b) の連番は、各ファイルが作るものと、生成 migration が作成時に要るものとで見る', () => {
  // 作成時に解決されるのは `create policy`(session_alive)と `language sql` の述語・ビュー(is_end_user / actor_id)。plpgsql の本体
  // (rpc・保存点・受信)は実行時に解決されるので、スキーマだけを要る。
  const FIRST = '20260901000000_api_schema.sql';
  const POLICIES = '20261202000000_policies_bookings.sql';
  const fn = (name: string): string => `create function api.${name}() returns text language sql as $$ select 1 $$;`;
  const [ACTOR, END_USER, ALIVE] = BASE_FUNCTIONS as [string, string, string];
  /** 旧い土台: スキーマと 2 本の関数(session_alive はまだ無い)。 */
  const oldBase = ['create schema api;', fn(ACTOR), fn(END_USER)].join('\n');
  /** 公開スキーマの RPC(plpgsql。スキーマだけを要る)と、ポリシー(session_alive を作成時に要る)を持つ表。 */
  const withPolicies = (): DataTableSpec => ({ ...tableWithRpc(), policiesMigration: POLICIES });
  const late = (fileName: string, text: string, tables: readonly DataTableSpec[] = [withPolicies()]) =>
    run(tables, surfaceModel({ hand: { migrations: [FIRST, fileName] } }), { read: files({ [FIRST]: oldBase, [fileName]: text }) });
  const lateMessage = (file: string, first: string, origin: string, piece: string, count: number, need: string): string =>
    `hand_written_base の migration ${file} が ${first}(${origin})より後に当たります(このファイルは${piece}を作る。${need} ${count} 本より前でなければならない)`;
  const FN_NEED = '作成時にそれを呼ぶ生成 migration';
  const fnPiece = (name: string): string => ` ${'api'}.${name}() `;

  it('関数のファイルが RPC より後でポリシーより前なら健全(適用済みの RPC を採番し直さずに、足りない関数を足せる)', () => {
    expect(late('20261201000000_api_session_alive.sql', fn(ALIVE))).toEqual([]);
  });

  it('session_alive のファイルがポリシーより後なら、ファイル・関数・ポリシーの migration を名指した error 1 件', () => {
    const file = '20261203000000_api_session_alive.sql';
    const found = late(file, fn(ALIVE));
    expect(messages(found)).toEqual([
      lateMessage(file, POLICIES, 'table bookings の policies_migration', fnPiece(ALIVE), 1, FN_NEED),
    ]);
    expect(found[0]).toMatchObject({ location: { pointer: 'hand_written_base.migrations[1]' } });
  });

  it('スキーマのファイルが RPC より後なら error(スキーマは、スキーマを要る生成 migration の全部より前)', () => {
    const schemaLate = '20260913000000_api_schema.sql';
    const found = run([tableWithRpc()], surfaceModel({ hand: { migrations: [schemaLate] } }), { read: files({ [schemaLate]: baseText() }) });
    expect(messages(found)).toEqual([lateMessage(schemaLate, RPC, 'function insert_booking', '公開スキーマ api ', 2, '公開スキーマを要る生成 migration')]);
  });

  it('関数を 2 本作るファイルは、1 本ずつ見る(両方が遅れれば 2 件。片方だけなら 1 件)', () => {
    const maskedDomain = specModel([
      aggregate('booking', {
        entity: entitySpec('booking', { fields: [field('id', { kind: 'uuid' }), field('note', { kind: 'string' })] }),
        access: accessSpec('booking', { fieldsHidden: [fieldHiddenRule('note', ['guest'])] }),
      }),
    ]);
    const viewsAndPolicies = (): DataTableSpec => ({ ...withPolicies(), surfaceMigration: '20261100000000_api_view_bookings.sql' });
    const two = '20261203000000_api_more.sql';
    const base = ['create schema api;', fn(ACTOR)].join('\n');
    const both = run([viewsAndPolicies()], surfaceModel({ hand: { migrations: [FIRST, two] } }), {
      domain: maskedDomain,
      read: files({ [FIRST]: base, [two]: [fn(END_USER), fn(ALIVE)].join('\n') }),
    });
    expect(messages(both)).toEqual([
      lateMessage(two, '20261100000000_api_view_bookings.sql', 'table bookings の surface_migration', fnPiece(END_USER), 1, FN_NEED),
      lateMessage(two, POLICIES, 'table bookings の policies_migration', fnPiece(ALIVE), 1, FN_NEED),
    ]);
    const onlyOne = '20261150000000_api_more.sql';
    const partial = run([viewsAndPolicies()], surfaceModel({ hand: { migrations: [FIRST, onlyOne] } }), {
      domain: maskedDomain,
      read: files({ [FIRST]: base, [onlyOne]: [fn(END_USER), fn(ALIVE)].join('\n') }),
    });
    expect(messages(partial)).toEqual([
      lateMessage(onlyOne, '20261100000000_api_view_bookings.sql', 'table bookings の surface_migration', fnPiece(END_USER), 1, FN_NEED),
    ]);
  });

  it('後のファイルが先のスキーマ・関数を言い直しても(if not exists / or replace)、最初の作成ではないので順序を縛らない', () => {
    const maskedDomain = specModel([
      aggregate('booking', {
        entity: entitySpec('booking', { fields: [field('id', { kind: 'uuid' }), field('note', { kind: 'string' })] }),
        access: accessSpec('booking', { fieldsHidden: [fieldHiddenRule('note', ['guest'])] }),
      }),
    ]);
    const table = (): DataTableSpec => ({ ...withPolicies(), surfaceMigration: '20261100000000_api_view_bookings.sql' });
    const restating = '20261201000000_api_session_alive.sql';
    const text = [fn(ALIVE), 'create or replace function api.is_end_user() returns boolean language sql as $$ select true $$;', 'create schema if not exists api;'].join('\n');
    const found = run([table()], surfaceModel({ hand: { migrations: [FIRST, restating] } }), { domain: maskedDomain, read: files({ [FIRST]: oldBase, [restating]: text }) });
    expect(found).toEqual([]);
  });

  it('最初に作るファイルが遅れていれば、言い直しがあっても error(関数を最初に作った遅いファイルを名指す 1 件)', () => {
    const maskedDomain = specModel([
      aggregate('booking', {
        entity: entitySpec('booking', { fields: [field('id', { kind: 'uuid' }), field('note', { kind: 'string' })] }),
        access: accessSpec('booking', { fieldsHidden: [fieldHiddenRule('note', ['guest'])] }),
      }),
    ]);
    const table = (): DataTableSpec => ({ ...withPolicies(), surfaceMigration: '20261100000000_api_view_bookings.sql' });
    const firstOnly = ['create schema api;', fn(ACTOR)].join('\n');
    const lateFile = '20261201000000_api_more.sql';
    const text = [fn(END_USER), fn(ALIVE), 'create schema if not exists api;'].join('\n');
    const found = run([table()], surfaceModel({ hand: { migrations: [FIRST, lateFile] } }), { domain: maskedDomain, read: files({ [FIRST]: firstOnly, [lateFile]: text }) });
    expect(messages(found)).toEqual([
      lateMessage(lateFile, '20261100000000_api_view_bookings.sql', 'table bookings の surface_migration', fnPiece(END_USER), 1, FN_NEED),
    ]);
  });

  it('隠し列の無い表のビューは土台の関数を作成時に要らないので、関数のファイルがビューより後でも健全', () => {
    const viewFirst = withPolicies();
    expect(late('20261201000000_api_session_alive.sql', fn(ALIVE), [viewFirst])).toEqual([]);
  });
});

describe('T12 公開スキーマの土台: (b) の綴りの読み方', () => {
  const NAME = '20260901000000_api_schema.sql';
  const SCHEMA_MISSING = 'hand_written_base の migrations が公開スキーマ api を作っていません(create schema … api がありません)';
  const functionsOnly = baseText().split('\n').filter((line) => line.startsWith('create or replace function')).join('\n');
  const verdict = (text: string) => messages(run([table()], surfaceModel({ hand: {} }), { read: files({ [NAME]: text }) }));

  it('`set search_path = api; create function actor_id()` のようにスキーマ修飾の無い作り方は数えない(修飾した名前だけが接地になる)', () => {
    const unqualified = BASE_FUNCTIONS.map((name) => `create function ${name}() returns text language sql as $$ select 1 $$;`).join('\n');
    expect(verdict(`create schema api;\nset search_path = api;\n${unqualified}`)).toEqual(
      BASE_FUNCTIONS.map((name) => `hand_written_base の migrations が土台の関数 api.${name}() を作っていません`),
    );
  });

  it('引用符つきの名前は大文字小文字を区別する: "API" は api ではない(引用符なしは小文字に畳まれる)', () => {
    const upperFunctions = BASE_FUNCTIONS.map((name) => `create function "API".${name}() returns text language sql as $$ select 1 $$;`).join('\n');
    expect(verdict(`create schema "API";\n${upperFunctions}`)).toEqual([SCHEMA_MISSING]);
    expect(verdict(`create schema "api";\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`CREATE SCHEMA Api;\n${functionsOnly}`)).toEqual([]);
    const quotedUpperFn = functionsOnly.replace('api.actor_id', '"API".actor_id');
    expect(verdict(`create schema api;\n${quotedUpperFn}`)).toEqual(['hand_written_base の migrations が土台の関数 api.actor_id() を作っていません']);
  });

  it('引用符つき識別子の中身は文ではない: "create schema api" / "create function api.actor_id(" はスキーマ・関数の作成に数えない', () => {
    const noSchema = [
      `select 1 as "create schema api";`,
      `select 'x' as c, 1 as "create schema api";`,
      `create table "create schema api" (id int);`,
      `select "create schema api" from t;`,
      `select 1 as "a""create schema api";`,
    ];
    for (const text of noSchema) expect(verdict(`${text}\n${functionsOnly}`), text).toEqual([SCHEMA_MISSING]);
    const withoutActor = functionsOnly.split('\n').filter((line) => !line.includes('api.actor_id')).join('\n');
    for (const junk of [`select 1 as "create function api.actor_id(";`, `create table "create or replace function api.actor_id(" (id int);`]) {
      expect(verdict(`create schema api;\n${withoutActor}\n${junk}`), junk).toEqual(['hand_written_base の migrations が土台の関数 api.actor_id() を作っていません']);
    }
  });

  it('引用符つきの名前を対象にした本物の create は数える。"a""b" のような引用符の重ね書きで識別子が早く閉じない', () => {
    expect(verdict(`create schema "api";\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`create schema api;\nCREATE OR REPLACE FUNCTION "api"."actor_id"() returns text language sql as $$ select 1 $$;\n${functionsOnly.split('\n').filter((line) => !line.includes('api.actor_id')).join('\n')}`)).toEqual([]);
    expect(verdict(`select 1 as "a""b"; create schema api;\n${functionsOnly}`)).toEqual([]);
  });

  it('作成は文の先頭の語で決まる: 文の途中の create は数えず、先頭の空白・改行・コメント・同じ行の複数の文は読む', () => {
    for (const junk of [`comment on schema public is $$x$$; select create_schema_api();`, `select 1, create schema api;`, `explain create schema api;`]) {
      expect(verdict(`${junk}\n${functionsOnly}`), junk).toEqual([SCHEMA_MISSING]);
    }
    for (const lead of [`\n\n   create schema api;`, `-- 土台\n/* x */ create schema api;`, `select 1; create schema api;`, `select 1;create schema api ;`]) {
      expect(verdict(`${lead}\n${functionsOnly}`), lead).toEqual([]);
    }
  });

  it('文を区切る ; は、文字列・ドル引用・コメント・引用符つき識別子の外のものだけ', () => {
    const quotedSemicolon = `select 1 as "a;b"; create schema api;`;
    expect(verdict(`${quotedSemicolon}\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`select 'a;create schema api' as x;\n${functionsOnly}`)).toEqual([SCHEMA_MISSING]);
    expect(verdict(`select 1 as "x;create schema api";\n${functionsOnly}`)).toEqual([SCHEMA_MISSING]);
  });

  it('識別子は名前の全体で比べる: apié・api$x・api_2・api2 は api ではない(英数字・_・$・非 ASCII の文字が続けば別の名前)', () => {
    for (const other of ['apié', 'api$x', 'api_2', 'api2', 'apiñ']) {
      expect(verdict(`create schema ${other};\n${functionsOnly}`), other).toEqual([SCHEMA_MISSING]);
      const asFunctionSchema = functionsOnly.replace(/api\./g, `${other}.`);
      expect(verdict(`create schema api;\n${asFunctionSchema}`), `function schema ${other}`).toEqual(
        BASE_FUNCTIONS.map((name) => `hand_written_base の migrations が土台の関数 api.${name}() を作っていません`),
      );
    }
  });

  it('関数の名前も全体で比べる: actor_idé・actor_id$・actor_id2 は actor_id ではない', () => {
    for (const other of ['actor_idé', 'actor_id$', 'actor_id2', 'actor_id_x']) {
      const renamed = functionsOnly.replace('api.actor_id(', `api.${other}(`);
      expect(verdict(`create schema api;\n${renamed}`), other).toEqual(['hand_written_base の migrations が土台の関数 api.actor_id() を作っていません']);
    }
  });

  it('名前の直後が空白・( ・;・本文の終わり・authorization なら、その名前として読む', () => {
    expect(verdict(`create schema api ;\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`${functionsOnly}\ncreate schema api`)).toEqual([]);
    expect(verdict(`create schema api\nauthorization postgres;\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`create schema api;\n${functionsOnly.replace('api.actor_id(', 'api.actor_id (')}`)).toEqual([]);
    expect(verdict(`create schema api;\n${functionsOnly.replace('api.actor_id(', 'api . actor_id(')}`)).toEqual([]);
  });

  it('空白は PostgreSQL の空白だけ(space・\\t・\\n・\\r・\\f・\\v): U+00A0・U+3000 などは識別子の文字で、別の名前になる', () => {
    const NBSP = '\u00A0';
    const IDEOGRAPHIC = '\u3000';
    expect(verdict(`create schema api${NBSP};\n${functionsOnly}`)).toEqual([SCHEMA_MISSING]);
    expect(verdict(`create schema api${IDEOGRAPHIC};\n${functionsOnly}`)).toEqual([SCHEMA_MISSING]);
    expect(verdict(`${functionsOnly}\ncreate schema api${NBSP}`)).toEqual([SCHEMA_MISSING]);
    expect(verdict(`create${NBSP}schema api;\n${functionsOnly}`)).toEqual([SCHEMA_MISSING]);
    const spaced = functionsOnly.replace('api.actor_id(', `api.actor_id${IDEOGRAPHIC}(`);
    expect(verdict(`create schema api;\n${spaced}`)).toEqual(['hand_written_base の migrations が土台の関数 api.actor_id() を作っていません']);
  });

  it('先頭の U+FEFF(BOM)は空白ではない: 作成として読まず、数えない側に倒す', () => {
    expect(verdict(`\uFEFFcreate schema api;\n${functionsOnly}`)).toEqual([SCHEMA_MISSING]);
  });

  it('PostgreSQL の空白(タブ・改ページ・垂直タブ・CRLF の行末)は空白として読む', () => {
    expect(verdict(`create\tschema\tapi;\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`create\fschema\vapi\f;\n${functionsOnly}`)).toEqual([]);
    expect(verdict(`create schema api;\n${functionsOnly}`.replace(/\n/g, '\r\n'))).toEqual([]);
    expect(verdict(`create schema api;\n${functionsOnly.replace('api.actor_id(', 'api\t.\tactor_id\f(')}`)).toEqual([]);
  });

  it('数字を含むタグのドル引用($f1$ … $f1$)の中の create schema は数えない', () => {
    const text = `create function f() returns void language sql as $f1$ create schema api $f1$;\n${functionsOnly}`;
    expect(verdict(text)).toEqual([SCHEMA_MISSING]);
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
