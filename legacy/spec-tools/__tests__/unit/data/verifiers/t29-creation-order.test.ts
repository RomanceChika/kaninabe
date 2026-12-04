/**
 * T29(表は、その表を名指す生成 migration より前に作られる)のテスト。
 *
 * 見るのは宣言した名前の辞書順だけである。負例には、すり抜けそうな形(コメントの中の `create table`・同じ連番の接尾辞だけの違い・
 * 表を名指す側が複数の表を持つ権限の migration・手書きの歴史のある migration が表を先に作る製品)を入れる。
 */

import { describe, expect, it } from 'vitest';
import { NO_MIGRATION_FILES, verifyCreationOrder, type CreationOrderInput, type MigrationFile } from '../../../../lib/data/verifiers/t29-creation-order.js';
import type { ExternalSpecModel } from '../../../../lib/model/external/types.js';
import type { DataFunctionDecl } from '../../../../lib/model/data/types.js';
import type { SurfaceSpecModel } from '../../../../lib/model/surface/types.js';
import type { UsecaseSpecModel } from '../../../../lib/model/usecase/types.js';
import { aggregate, entitySpec, event, field, loc, machine, specModel } from '../../../helpers/model-builder-v8plus.js';
import { TEST_PLATFORM } from '../../../helpers/platform.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';

/** 本番と同じプラットフォームの設定で回す(設定は検査の入力であり、各ケースの関心事ではない)。 */
function verify(input: Omit<CreationOrderInput, 'platform'>) {
  return verifyCreationOrder({ platform: TEST_PLATFORM, ...input });
}

const DOMAIN = specModel({
  aggregates: [
    aggregate({ name: 'loan', entity: entitySpec('loan', [field('id', { kind: 'uuid' })]), stateMachines: [machine({ machine: 'loan', states: ['open', 'closed'], events: [event({ id: 'close', from: ['open'], to: 'closed' })] })] }),
    aggregate({ name: 'item', entity: entitySpec('item', [field('id', { kind: 'uuid' })]) }),
  ],
});

const DDL_LOANS = '20260911080001_ddl_loans.sql';
const DDL_ITEMS = '20260911080002_ddl_items.sql';

function rpc(name: string, migration: string): DataFunctionDecl {
  return { name, kind: 'rpc', migration } as unknown as DataFunctionDecl;
}

/** loans と items の 2 表。dependents は loans の宣言に足す。 */
function tables(loans: Parameters<typeof dataTable>[1] = {}) {
  return dataTableModel([
    dataTable('loans', { entity: 'loan', ddlMigration: DDL_LOANS, ...loans }),
    dataTable('items', { entity: 'item', ddlMigration: DDL_ITEMS }),
  ]);
}

function files(...list: readonly (readonly [string, string])[]): () => readonly MigrationFile[] {
  return () => list.map(([name, text]) => ({ name, text }));
}

describe('T29: 表の最初の作成より前に当たる生成 migration', () => {
  it('ポリシーが表の DDL より前に並べば、ファイル・表・表を作るファイルを挙げて error にする', () => {
    const found = verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911070000_policies_loans.sql' }) });
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ verifier: 'T29', severity: 'error', counterexample: { table: 'loans', migration: '20260911070000_policies_loans.sql', first_creation: DDL_LOANS } });
    expect(found[0]?.message).toContain('20260911070000_policies_loans.sql');
    expect(found[0]?.suggestion).toContain(DDL_LOANS);
    expect(found[0]?.location.pointer).toBe('policies_migration');
  });

  it('名指す側と作成が同じファイルなら通る(境界は同じ名前を許す)', () => {
    expect(verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: DDL_LOANS }) })).toEqual([]);
  });

  it('ポリシーが DDL より後ろなら通る', () => {
    expect(verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911090000_policies_loans.sql' }) })).toEqual([]);
  });

  it('関数(RPC・補助関数)と surface のビューも、表より前なら error', () => {
    const found = verify({
      domain: DOMAIN,
      dataTables: tables({ functions: [rpc('insert_loan', '20260911000009_rpc_insert_loan.sql')], surfaceMigration: '20260911000010_api_view_loans.sql' }),
    });
    expect(found.map((f) => f.counterexample?.migration).sort()).toEqual(['20260911000009_rpc_insert_loan.sql', '20260911000010_api_view_loans.sql']);
  });

  it('同じ連番で接尾辞だけが前なら error、後ろなら通る(辞書順で見る)', () => {
    expect(verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911080001_a_policies_loans.sql' }) })).toHaveLength(1);
    expect(verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911080001_ddl_loans_policies.sql' }) })).toEqual([]);
  });

  it('手書きの migration が表を先に作っていれば、生成 migration の番号は自由である', () => {
    const input = { domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911070000_policies_loans.sql' }) };
    const early = files(['20260901000000_create_loans.sql', 'create table if not exists public.loans (id uuid primary key);']);
    expect(verify({ ...input, files: early })).toEqual([]);
  });

  it('手書きの作成が生成 migration より後ろなら、その作成が最初の作成として error になる', () => {
    const late = files(['20260911075000_create_loans.sql', 'create table public.loans (id uuid);']);
    const found = verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911070000_policies_loans.sql' }), files: late });
    expect(found).toHaveLength(1);
    expect(found[0]?.counterexample?.first_creation).toBe('20260911075000_create_loans.sql');
  });

  it('コメントの中の create table と、別の表を作る create table は数えない', () => {
    const decoys = files(
      ['20260901000000_notes.sql', '-- create table public.loans (id uuid);\n/* create table public.loans (id uuid) */'],
      ['20260901000001_other.sql', 'create table public.loans_archive (id uuid);'],
    );
    const found = verify({ domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911070000_policies_loans.sql' }), files: decoys });
    expect(found).toHaveLength(1);
    expect(found[0]?.counterexample?.first_creation).toBe(DDL_LOANS);
  });

  describe('実際に表を作る SQL だけが最初の作成の根拠になる', () => {
    const lateInput = { domain: DOMAIN, dataTables: tables({ policiesMigration: '20260911070000_policies_loans.sql' }) };
    const stillLate = (text: string) => {
      const found = verify({ ...lateInput, files: files(['20260901000000_hand.sql', text]) });
      expect(found).toHaveLength(1);
      expect(found[0]?.counterexample?.first_creation).toBe(DDL_LOANS);
    };

    it('文字列の中の create table は作成ではない', () => {
      stillLate("comment on table public.items is 'create table public.loans (id uuid)';");
      stillLate("insert into notes (body) values ('create table public.loans (id uuid);');");
    });

    it('関数の本文(ドル引用)の中の create table は、実行時まで表を作らないので作成ではない', () => {
      stillLate('create function f() returns void language plpgsql as $$ begin create table public.loans (id uuid); end $$;');
      stillLate("create function g() returns void language plpgsql as $body$ begin execute 'create table public.loans (id uuid)'; end $body$;");
    });

    it('do ブロックの中にしか無い create table は、無条件でも作成に数えない(block の中の文が実行されるかは静的には決められない)', () => {
      stillLate('do $$ begin create table public.loans (id uuid); end $$;');
      stillLate('do language plpgsql $x$ begin create table public.loans (id uuid); end $x$;');
    });

    it('do ブロックの中の分岐の中にしか無い create table も、作成に数えない', () => {
      stillLate('do $$ begin if not exists (select 1 from pg_class where relname = \'loans\') then create table public.loans (id uuid); end if; end $$;');
    });

    it('最上位の create table は数える(陽性対照。逃げ道は create table を最上位に書くこと)', () => {
      const early = files(['20260901000000_hand.sql', 'do $$ begin perform 1; end $$;\ncreate table public.loans (id uuid);']);
      expect(verify({ ...lateInput, files: early })).toEqual([]);
    });

    it('閉じていない dollar-quote が do の本体でも、後ろを読まない', () => {
      stillLate('do $$ begin perform 1; create table public.loans (id uuid);');
    });

    it('文字列の中の `--` が、同じ行の本物の create table を消さない', () => {
      const early = files(['20260901000000_hand.sql', "select 'a -- b'; create table public.loans (id uuid);"]);
      expect(verify({ ...lateInput, files: early })).toEqual([]);
    });

    it('引用した識別子は大文字小文字を区別する(`"Loans"` は `loans` とは別の表なので作成に数えない)', () => {
      stillLate('create table public."Loans" (id uuid);');
      stillLate('create table "public"."Loans" (id uuid);');
      stillLate('create table "PUBLIC".loans (id uuid);');
    });

    it('引用した識別子の中身に create table という字面があるだけでは、作成に数えない(`""` のエスケープを含む中身でも)', () => {
      stillLate('create table "create table public.loans (" (id int);');
      stillLate('comment on column items."create table loans (" is \'x\';');
      stillLate('alter table items rename column a to "create table loans (";');
      stillLate('create table "a""create table public.loans (" (id int);');
    });

    it('文の途中の create table は作成に数えない(`create schema … create table` の複合文は別の schema に作れる)', () => {
      stillLate('create schema app create table loans (id uuid);');
      stillLate('create schema app create table public.loans (id uuid);');
    });

    it('引用した小文字の名と、引用しない大文字の名は数える(陽性対照。引用しない名は小文字に畳まれる)', () => {
      for (const text of ['create table "loans" (id uuid);', 'create table LOANS (id uuid);', 'create table PUBLIC.Loans (id uuid);', 'create table if not exists "public"."loans" (id uuid);']) {
        expect(verify({ ...lateInput, files: files(['20260901000000_hand.sql', text]) })).toEqual([]);
      }
    });

    it('最上位の文の先頭からの create table は数える(前の文に引用した名の `;` があっても。陽性対照)', () => {
      for (const text of [
        'comment on column items."a;b" is \'x\'; create table loans (id uuid);',
        'begin;\ncreate table "my ""t""" (id int);\ncreate table if not exists "public"."loans" (id uuid);\ncommit;',
      ]) {
        expect(verify({ ...lateInput, files: files(['20260901000000_hand.sql', text]) })).toEqual([]);
      }
    });

    it('引用した識別子の create table は作成である', () => {
      const early = files(['20260901000000_hand.sql', 'create table "public"."loans" (id uuid);']);
      expect(verify({ ...lateInput, files: early })).toEqual([]);
    });
  });

  it('作成が宣言にも本文にも見つからない表は判定しない', () => {
    const model = dataTableModel([dataTable('loans', { entity: 'loan', policiesMigration: '20260911070000_policies_loans.sql' })]);
    expect(verify({ domain: DOMAIN, dataTables: model, files: NO_MIGRATION_FILES })).toEqual([]);
  });

  it('表の権限は、全表のうち最初の作成が後ろにある表を表ごとに挙げる', () => {
    const surface = { available: true, spec: { grantsMigration: '20260911000009_grants.sql', location: loc('docs/specs/backend/surface.md') } } as unknown as SurfaceSpecModel;
    const found = verify({ domain: DOMAIN, dataTables: tables(), surface });
    expect(found.map((f) => f.counterexample?.table)).toEqual(['loans', 'items']);
    expect(found[0]?.location.pointer).toBe('grants_migration');
    expect(verify({ domain: DOMAIN, dataTables: tables(), surface: { ...surface, spec: { ...(surface.spec as object), grantsMigration: '20260911080009_grants.sql' } } as unknown as SurfaceSpecModel })).toEqual([]);
  });

  it('保存点の複合 RPC は、手順が書く集約の表(状態機械のイベントも集約へ引く)より前なら error', () => {
    const usecases = {
      available: true,
      usecases: [{ name: 'close_loan', location: loc('docs/specs/frontend/usecases/close_loan.md'), saves: [{ id: 'close', migration: '20260911000005_usecase_close_loan_close.sql', steps: [{ op: 'loan.close' }, { op: 'item.update' }] }] }],
    } as unknown as UsecaseSpecModel;
    const found = verify({ domain: DOMAIN, dataTables: tables(), usecases });
    expect(found.map((f) => f.counterexample?.table).sort()).toEqual(['items', 'loans']);
    expect(found.map((f) => f.location.pointer)).toEqual(['saves.close.migration', 'saves.close.migration']);
  });

  it('受信の RPC は、event_id_table と emits の集約の表より前なら error', () => {
    const external = {
      available: true,
      catalog: { location: loc('docs/specs/backend/external.md'), integrations: [{ id: 'notice', direction: 'inbound', eventIdTable: 'items', emits: 'loan.close', migration: '20260911000007_inbound_notice.sql' }] },
    } as unknown as ExternalSpecModel;
    const found = verify({ domain: DOMAIN, dataTables: tables(), external });
    expect(found.map((f) => f.counterexample?.table).sort()).toEqual(['items', 'loans']);
    expect(found.map((f) => f.location.pointer)).toEqual(['integrations.notice.migration', 'integrations.notice.migration']);
  });

  it('表の仕様が読めていなければ何も言わない', () => {
    expect(verify({ domain: DOMAIN, dataTables: dataTableModel([], false) })).toEqual([]);
  });
});
