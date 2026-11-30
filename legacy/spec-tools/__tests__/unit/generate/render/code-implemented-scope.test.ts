/**
 * code-implemented-scope(実装の範囲の表 `implemented-scope.ts`)のユニットテスト。
 *
 * 表は「範囲の決定の写し」で、構造の突合のテストが範囲を `product.md` から読み直さずに済むための正である。ここでは小さな
 * モデルの上で、キー無し・空の一覧・一部の範囲、期待スキーマ表との鍵の一致、本文の出どころの分類、並びの決定性、空の型が
 * lint を通ることを固定する。
 */

import { describe, expect, it } from 'vitest';
import { dataTableExpectationsGenerator } from '../../../../lib/generate/render/code-data-table-expectations.js';
import { implementedScopeGenerator, implementedScopeOf } from '../../../../lib/generate/render/code-implemented-scope.js';
import { bodyOf, canonicalTypeName, functionKey } from '../../../../lib/generate/render/code-data-table-functions.js';
import { frozenFileOf, unfrozenConstantRefusals } from '../../../../lib/gen-kit/frozen-constants.js';
import type { GenerateContext } from '../../../../lib/gen-kit/generator.js';
import type { ScopeOwner } from '../../../../lib/kernel/scope-owner.js';
import type { DataFunctionDecl, DataTableSpec } from '../../../../lib/model/data/types.js';
import type { ProductImplemented } from '../../../../lib/model/product/implemented.js';
import { aggregate, entitySpec, field, specModel, stubGuards } from '../../../helpers/model-builder.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { TEST_PLATFORM, TEST_LAYOUT } from '../../../helpers/platform.js';
import { NO_GATES } from '../../../helpers/generate-context.js';
import { emptyObjectTypesIn } from '../../../helpers/empty-object-types.js';
import { expectationsOf, scopeOf } from '../../../helpers/implemented-scope-eval.js';

const SEND_LIMIT = {
  event: 'thing.update',
  types: ['notify_a'],
  keys: [{ name: 'actor_id' }],
  payload: ['text'],
  limits: [{ word: 'actor_daily', key: 'actor_id', max: 10, per: '24 hours' }],
};

/** 種別ごとの本文の出どころを 1 本ずつ持つ関数(帰属は表 `entries`)。 */
const FUNCTIONS: readonly DataFunctionDecl[] = [
  { name: 'rpc_generated', args: ['uuid', 'jsonb'], params: ['p_id', 'p_input'], kind: 'rpc', shape: 'update', migration: '20260101000001_rpc_rpc_generated.sql', alsoWrites: [] },
  { name: 'rpc_by_hand', args: ['uuid'], params: ['p_id'], kind: 'rpc', shape: 'composite', returns: 'scalar', handwritten: '手順が仕様から導けない', alsoWrites: [] },
  { name: 'helper_generated', args: ['uuid'], params: ['p_id'], kind: 'helper', role: 'member', migration: '20260101000002_helper_helper_generated.sql', alsoWrites: [] },
  { name: 'helper_by_hand', args: [], params: [], kind: 'helper', alsoWrites: [] },
  { name: 'limit_thing', args: ['text', 'uuid', 'text'], params: ['p_type', 'p_actor_id', 'p_text'], kind: 'send_limit', migration: '20260101000003_send_limit_limit_thing.sql', alsoWrites: [], sendLimit: SEND_LIMIT },
  { name: 'trigger_by_hand', args: [], params: [], kind: 'trigger', handwritten: '手書きの migration にある', alsoWrites: [] },
];

/** 手書きの本文のトリガ関数を実行するトリガ 2 本(同じ関数に 2 本)。 */
const TRIGGERS = [
  { name: 'z_trigger', functionName: 'trigger_by_hand', deferred: false, supplies: [], params: {} },
  { name: 'a_trigger', functionName: 'trigger_by_hand', deferred: false, supplies: [], params: {} },
];

const TABLES: readonly DataTableSpec[] = [
  dataTable('entries', { entity: 'entry', functions: FUNCTIONS, triggers: TRIGGERS }),
  dataTable('rooms', { entity: 'room', functions: [{ name: 'room_touch', args: [], params: [], kind: 'trigger', handwritten: '手書き', alsoWrites: [] }] }),
];

/** 表の持ち主の一覧(検査の持ち主の一覧と同じ形)。 */
const OWNERS: readonly ScopeOwner[] = TABLES.map((table) => ({ kind: 'table', id: table.id }));

function contextOf(tables: readonly DataTableSpec[], implemented?: ProductImplemented, available = true): GenerateContext {
  return {
    roots: TEST_ROOTS,
    platform: TEST_PLATFORM,
    layout: TEST_LAYOUT,
    gates: NO_GATES,
    guards: stubGuards(),
    dataTables: dataTableModel(tables, available),
    implementedScope: { implemented: implemented ?? { declared: false }, owners: OWNERS },
  };
}

/** 範囲の表の本文を 1 つだけ取り出す。 */
function renderScope(tables: readonly DataTableSpec[], implemented?: ProductImplemented): string {
  const sections = implementedScopeGenerator.generate(specModel([]), contextOf(tables, implemented));
  expect(sections).toHaveLength(1);
  expect(sections[0]?.file).toMatch(/implemented-scope\.ts$/u);
  expect(sections[0]?.wholeFile).toBe(true);
  return sections[0]?.content ?? '';
}

describe('code-implemented-scope — 範囲の宣言', () => {
  it('キーが無い(文脈に範囲が無い): declared は false で、全部の表と全部の関数が範囲の中', () => {
    const table = scopeOf(renderScope(TABLES));

    expect(table.declared).toBe(false);
    expect(table.inScopeTables).toEqual(['entries', 'rooms']);
    expect(Object.values(table.functions).length).toBe(FUNCTIONS.length + 1);
    expect(Object.values(table.functions).every((fn) => fn.inScope)).toBe(true);
  });

  it('宣言が無い範囲(declared: false)に持ち主の一覧があっても、キーが無いのと同じ', () => {
    expect(renderScope(TABLES, { declared: false })).toBe(renderScope(TABLES));
  });

  it('implemented: [] — declared は true で、範囲の中の表は無く、全部の関数が範囲の外(本文の出どころは変わらない)', () => {
    const table = scopeOf(renderScope(TABLES, { declared: true, ids: [] }));
    const keyless = scopeOf(renderScope(TABLES));

    expect(table.declared).toBe(true);
    expect(table.inScopeTables).toEqual([]);
    expect(Object.values(table.functions).every((fn) => !fn.inScope)).toBe(true);
    expect(Object.keys(table.functions)).toEqual(Object.keys(keyless.functions));
    expect(Object.values(table.functions).map((fn) => fn.body)).toEqual(Object.values(keyless.functions).map((fn) => fn.body));
  });

  it('一部の範囲: その表と、その表に帰属する関数だけが範囲の中', () => {
    const table = scopeOf(renderScope(TABLES, { declared: true, ids: ['table-rooms'] }));

    expect(table.inScopeTables).toEqual(['rooms']);
    expect(Object.values(table.functions).filter((fn) => fn.inScope).map((fn) => fn.name)).toEqual(['room_touch']);
    expect(Object.values(table.functions).filter((fn) => fn.table === 'entries').every((fn) => !fn.inScope)).toBe(true);
  });

  it('持ち主の一覧に無い表は、範囲の中として扱う(file を落とす判断と同じ規則)', () => {
    const sections = implementedScopeGenerator.generate(specModel([]), {
      ...contextOf(TABLES),
      implementedScope: { implemented: { declared: true, ids: [] }, owners: [] },
    });

    expect(scopeOf(sections[0]?.content ?? '').inScopeTables).toEqual(['entries', 'rooms']);
  });
});

describe('code-implemented-scope — 関数の鍵と本文の出どころ', () => {
  it('鍵は name(引数の型を ", " でつなぐ)で、期待スキーマ表の関数と同じ集合になる(同じ関数を呼ぶ)', () => {
    const context = contextOf(TABLES);
    const scope = scopeOf(implementedScopeGenerator.generate(specModel([]), context)[0]?.content ?? '');
    const expectations = expectationsOf(dataTableExpectationsGenerator.generate(specModel([]), context)[0]?.content ?? '');
    const expected = Object.values(expectations).flatMap((entry) => entry.functions.map((fn) => functionKey(fn)));

    expect(Object.keys(scope.functions)).toEqual([...expected].sort());
    // 1 つの実例(字面)
    expect(Object.keys(scope.functions)).toContain('rpc_generated(uuid, jsonb)');
    expect(Object.keys(scope.functions)).toContain('helper_by_hand()');
    expect(functionKey({ name: 'f', args: ['uuid', 'text[]'] })).toBe('f(uuid, text[])');
  });

  it('鍵は PostgreSQL の正準名で書く(`oidvectortypes` と同じ綴り): 別名・修飾・大小文字・空白・配列', () => {
    expect(functionKey({ name: 'f', args: ['uuid', 'timestamptz', 'int', 'bool', 'varchar(20)', 'numeric(10,2)'] })).toBe(
      'f(uuid, timestamp with time zone, integer, boolean, character varying, numeric)',
    );
    expect(Object.keys(scopeOf(renderScope([dataTable('entries', { entity: 'entry', functions: [{ name: 'g', args: ['uuid', 'timestamptz', 'numeric(10,2)'], params: ['a', 'b', 'c'], kind: 'rpc', shape: 'composite', returns: 'scalar', handwritten: '手書き', alsoWrites: [] }] })])).functions)).toEqual([
      'g(uuid, timestamp with time zone, numeric)',
    ]);
    const cases: readonly (readonly [string, string])[] = [
      ['timestamptz', 'timestamp with time zone'],
      ['TIMESTAMPTZ', 'timestamp with time zone'],
      ['timestamp with time zone', 'timestamp with time zone'],
      ['timestamp', 'timestamp without time zone'],
      ['numeric(10,2)', 'numeric'],
      ['numeric', 'numeric'],
      ['decimal(5)', 'numeric'],
      ['int', 'integer'],
      ['int4', 'integer'],
      ['int8', 'bigint'],
      ['int2', 'smallint'],
      ['bool', 'boolean'],
      ['float8', 'double precision'],
      ['float4', 'real'],
      ['varchar(20)', 'character varying'],
      ['char(3)', 'character'],
      ['text[]', 'text[]'],
      ['timestamptz[]', 'timestamp with time zone[]'],
      ['int[]', 'integer[]'],
      ['numeric(10,2)[]', 'numeric[]'],
      ['double  precision', 'double precision'],
      ['  Text ', 'text'],
      ['uuid', 'uuid'],
      ['jsonb', 'jsonb'],
      ['interval', 'interval'],
    ];
    for (const [raw, canonical] of cases) expect(canonicalTypeName(raw), raw).toBe(canonical);
    // 正準名は不動点(正準名を入れても変わらない)
    for (const [, canonical] of cases) expect(canonicalTypeName(canonical)).toBe(canonical);
  });

  it('args は正準名で載り、鍵の括弧の中と同じ。期待スキーマ表の args は仕様の綴りのまま(鍵は functionKey を通す)', () => {
    const typed = dataTable('entries', { entity: 'entry', functions: [{ name: 'g', args: ['uuid', 'timestamptz'], params: ['a', 'b'], kind: 'rpc', shape: 'composite', returns: 'scalar', handwritten: '手書き', alsoWrites: [] }] });
    const scope = scopeOf(renderScope([typed]));
    const expectations = expectationsOf(dataTableExpectationsGenerator.generate(specModel([]), contextOf([typed]))[0]?.content ?? '');

    expect(scope.functions['g(uuid, timestamp with time zone)']?.args).toEqual(['uuid', 'timestamp with time zone']);
    expect(expectations['entries']?.functions[0]?.args).toEqual(['uuid', 'timestamptz']);
  });

  it('同じ鍵が 2 表にあれば、先に宣言した表が残る(黙って後勝ちにしない)', () => {
    const twin = (table: string): DataTableSpec => dataTable(table, { functions: [{ name: 'same', args: ['uuid'], params: ['p'], kind: 'rpc', shape: 'composite', returns: 'scalar', handwritten: '手書き', alsoWrites: [] }] });
    const forward = scopeOf(renderScope([twin('entries'), twin('rooms')]));
    const backward = scopeOf(renderScope([twin('rooms'), twin('entries')]));

    expect(forward.functions['same(uuid)']?.table).toBe('entries');
    expect(backward.functions['same(uuid)']?.table).toBe('rooms');
    expect(Object.keys(forward.functions)).toEqual(['same(uuid)']);
  });

  it('範囲の決定が文脈に無ければ、黙って全部を範囲の中にせず、生成を止める(前提の失敗)', () => {
    const { implementedScope: _scope, ...withoutScope } = contextOf(TABLES);

    expect(() => implementedScopeGenerator.generate(specModel([]), withoutScope)).toThrow(/implementedScope/u);
  });

  it('種別ごとの本文の出どころ(rpc / helper は migration の宣言・send_limit は生成・トリガは生成器が本文を書くか)', () => {
    const table = scopeOf(renderScope(TABLES));
    const bodyOfName = (name: string): string | undefined => Object.values(table.functions).find((fn) => fn.name === name)?.body;

    expect(bodyOfName('rpc_generated')).toBe('generated');
    expect(bodyOfName('rpc_by_hand')).toBe('hand-written');
    expect(bodyOfName('helper_generated')).toBe('generated');
    expect(bodyOfName('helper_by_hand')).toBe('hand-written');
    expect(bodyOfName('limit_thing')).toBe('generated');
    expect(bodyOfName('trigger_by_hand')).toBe('hand-written');
  });

  it('本文の出どころの判断は 1 本: 生成器が書くトリガは本文の md5 を持つ関数だけ。保存点・受信の複合 RPC は常に生成物', () => {
    const trigger: DataFunctionDecl = { name: 't', args: [], params: [], kind: 'trigger', alsoWrites: [] };
    const composite: DataFunctionDecl = { name: 'c', args: ['uuid'], params: ['p_id'], kind: 'rpc', shape: 'composite', alsoWrites: [] };

    expect(bodyOf(trigger, new Map([['t', 'abc']]), false)).toBe('generated');
    expect(bodyOf(trigger, new Map(), false)).toBe('hand-written');
    expect(bodyOf({ ...trigger, kind: 'send_limit' }, new Map([['t', 'abc']]), false)).toBe('generated');
    expect(bodyOf({ ...trigger, kind: 'send_limit' }, new Map(), false)).toBe('hand-written');
    // migration の無い複合 RPC の宣言は手書き。導かれた複合 RPC は migration を持たなくても生成物
    expect(bodyOf(composite, new Map(), false)).toBe('hand-written');
    expect(bodyOf(composite, new Map(), true)).toBe('generated');
  });

  it('期待スキーマ表の bodyMd5 を持つ関数は、本文の出どころが生成物(トリガと送信の上限)', () => {
    const context = contextOf(TABLES);
    const scope = scopeOf(implementedScopeGenerator.generate(specModel([]), context)[0]?.content ?? '');
    const expectations = expectationsOf(dataTableExpectationsGenerator.generate(specModel([]), context)[0]?.content ?? '');
    const mismatches = Object.values(expectations)
      .flatMap((entry) => entry.functions)
      .filter((fn) => (fn.kind === 'trigger' || fn.kind === 'send_limit') && (fn.bodyMd5 !== null) !== (scope.functions[functionKey(fn)]?.body === 'generated'))
      .map((fn) => functionKey(fn));

    expect(mismatches).toEqual([]);
  });

  it('トリガは、その関数を実行するものの名前を昇順で載せる(関数の無いトリガは載らず、無ければ空)', () => {
    const table = scopeOf(renderScope(TABLES));

    expect(table.functions['trigger_by_hand()']?.triggers).toEqual(['a_trigger', 'z_trigger']);
    expect(table.functions['room_touch()']?.triggers).toEqual([]);
    // 期待スキーマ表のトリガの名前の部分集合(同じ導出)
    const expectations = expectationsOf(dataTableExpectationsGenerator.generate(specModel([]), contextOf(TABLES))[0]?.content ?? '');
    const known = new Set(Object.values(expectations).flatMap((entry) => entry.triggers.map((trigger) => trigger.name)));
    for (const fn of Object.values(table.functions)) for (const name of fn.triggers) expect(known.has(name)).toBe(true);
  });
});

/** 手書きの per-table オブジェクト用: 実体のある表(`entity` の設計図が引ける)と、設計図の無い内部の表。 */
const HAND_MODEL = specModel([aggregate('entry', { entity: entitySpec('entry', { fields: [field('id', { kind: 'uuid' }), field('title', { kind: 'text' })] }) })]);
const HAND_TABLES: readonly DataTableSpec[] = [
  dataTable('entries', {
    entity: 'entry',
    ddlMigration: '20260101000000_entries.sql',
    checks: [
      { name: 'entries_title_rule', rule: "title <> ''" },
      { name: 'entries_by_hand', handwritten: '手書きの migration が持つ' },
      { name: 'entries_no_source' },
    ],
  }),
  dataTable('ledger', { internal: true, checks: [{ name: 'ledger_positive', rule: 'amount > 0' }] }),
];

describe('code-implemented-scope — 手書きの per-table オブジェクト(関数以外)', () => {
  const handOf = (implemented?: ProductImplemented, views: readonly string[] = []) =>
    (implementedScopeOf(HAND_TABLES, [], HAND_MODEL, implemented ?? { declared: false }, HAND_TABLES.map((t) => ({ kind: 'table', id: t.id })), views).handWrittenObjects);

  it('DDL が作らないものだけが載る: 設計図の無い表の表・全部の CHECK、式の無い CHECK(手書き宣言・写せない宣言)。生成される CHECK は載らない', () => {
    const objects = handOf();

    expect(Object.keys(objects)).toEqual(['check:entries.entries_by_hand', 'check:entries.entries_no_source', 'check:ledger.ledger_positive', 'table:ledger']);
    expect(objects['table:ledger']).toEqual({ kind: 'table', table: 'ledger', name: 'ledger', inScope: true });
    expect(objects['check:entries.entries_by_hand']).toEqual({ kind: 'check', table: 'entries', name: 'entries_by_hand', inScope: true });
  });

  it('手書きのビュー(surface の handWrittenViews)は view:{表} で載る', () => {
    expect(handOf(undefined, ['ledger'])['view:ledger']).toEqual({ kind: 'view', table: 'ledger', name: 'ledger', inScope: true });
  });

  it('inScope は帰属する表に従う(関数と同じ持ち主)。範囲の外の表の手書きオブジェクトは inScope が偽で、載ること自体は変わらない', () => {
    const keyless = handOf();
    const scoped = handOf({ declared: true, ids: ['table-entries'] }, ['ledger']);

    expect(Object.keys(scoped).filter((key) => key !== 'view:ledger')).toEqual(Object.keys(keyless));
    expect(Object.entries(scoped).filter(([, o]) => o.inScope).map(([key]) => key)).toEqual(['check:entries.entries_by_hand', 'check:entries.entries_no_source']);
    expect(scoped['view:ledger']?.inScope).toBe(false);
  });

  it('生成器の出力にも載り、型は lint を通り、凍っている', () => {
    const sections = implementedScopeGenerator.generate(HAND_MODEL, {
      ...contextOf(HAND_TABLES),
      implementedScope: { implemented: { declared: true, ids: [] }, owners: HAND_TABLES.map((t) => ({ kind: 'table', id: t.id })) },
    });
    const content = sections[0]?.content ?? '';
    const table = scopeOf(content);

    expect(Object.values(table.handWrittenObjects).every((o) => !o.inScope)).toBe(true);
    expect(Object.isFrozen(table.handWrittenObjects)).toBe(true);
    expect(emptyObjectTypesIn('implemented-scope.ts', content)).toEqual([]);
  });
});

describe('code-implemented-scope — 並びと形', () => {
  it('表の並びに依らず同じ表(鍵・関数名・表は昇順。見出しの出どころの並びだけが入力順)', () => {
    const reversed = [...TABLES].reverse();
    const body = (content: string): string => content.slice(content.indexOf('function deepFreeze'));

    expect(body(renderScope(reversed))).toBe(body(renderScope(TABLES)));
    const table = scopeOf(renderScope(TABLES));
    expect(Object.keys(table.functions)).toEqual([...Object.keys(table.functions)].sort());
    expect(Object.keys(table.functionsByName)).toEqual([...Object.keys(table.functionsByName)].sort());
  });

  it('同じ名前で引数の型が違う関数は、鍵が 2 つで、関数名の表に昇順で並ぶ', () => {
    const overloaded = dataTable('entries', {
      entity: 'entry',
      functions: [
        { name: 'touch', args: ['uuid', 'text'], params: ['p_a', 'p_b'], kind: 'rpc', shape: 'composite', returns: 'scalar', handwritten: '手書き', alsoWrites: [] },
        { name: 'touch', args: ['uuid'], params: ['p_a'], kind: 'rpc', shape: 'composite', returns: 'scalar', handwritten: '手書き', alsoWrites: [] },
      ],
    });
    const table = scopeOf(renderScope([overloaded]));

    expect(table.functionsByName['touch']).toEqual(['touch(uuid)', 'touch(uuid, text)']);
    expect(Object.keys(table.functions)).toEqual(['touch(uuid)', 'touch(uuid, text)']);
  });

  it('関数も範囲の中の表も無い製品でも、空の表の型は lint を通り、値は凍っている', () => {
    const content = renderScope([dataTable('entries', { entity: 'entry' })], { declared: true, ids: [] });
    const table = scopeOf(content);

    expect(table).toEqual({ declared: true, inScopeTables: [], functions: {}, functionsByName: {}, handWrittenObjects: { 'table:entries': { kind: 'table', table: 'entries', name: 'entries', inScope: false } } });
    expect(Object.isFrozen(table)).toBe(true);
    expect(Object.isFrozen(table.functions)).toBe(true);
    // 製品の lint の規則(空のオブジェクト型の禁止)を、出力にそのまま当てて 0 件であること。
    expect(emptyObjectTypesIn('implemented-scope.ts', content)).toEqual([]);
    expect(emptyObjectTypesIn('implemented-scope.ts', renderScope(TABLES))).toEqual([]);
  });

  it('安全の表のファイルとして凍結の関所に載り、関所を通る', () => {
    const content = renderScope(TABLES, { declared: true, ids: ['table-rooms'] });

    expect(frozenFileOf('app/src/domain/generated/implemented-scope.ts')).toBeDefined();
    expect(unfrozenConstantRefusals(new Map([['app/src/domain/generated/implemented-scope.ts', [{ content }]]]))).toEqual([]);
  });

  it('アプリの語彙もテスト ID も持たない(出力に TC- の字面が無い)', () => {
    expect(renderScope(TABLES)).not.toMatch(/TC-/u);
  });

  it('data_table が無い製品にも出す(宣言の有無だけが載り、表と関数は空)', () => {
    const unavailable = implementedScopeGenerator.generate(specModel([]), contextOf(TABLES, { declared: true, ids: [] }, false));
    const { dataTables: _tables, ...withoutTables } = contextOf([]);
    const none = implementedScopeGenerator.generate(specModel([]), withoutTables);

    expect(unavailable).toHaveLength(1);
    expect(scopeOf(unavailable[0]?.content ?? '')).toEqual({ declared: true, inScopeTables: [], functions: {}, functionsByName: {}, handWrittenObjects: {} });
    expect(scopeOf(none[0]?.content ?? '')).toEqual({ declared: false, inScopeTables: [], functions: {}, functionsByName: {}, handWrittenObjects: {} });
    expect(emptyObjectTypesIn('implemented-scope.ts', none[0]?.content ?? '')).toEqual([]);
  });
});
