/**
 * world の行を入れる単位(`@kaninabe/runtime/testing/pg/insert-order` の束)の単体テスト(保証 `fw_fk_cycle_one_statement`)。実 DB は使わない。
 *
 * 必須で互いを指す外部キー(遅延できない)の循環は、1 つの文(データを変更する CTE)で入れる。見るのは 3 点である。
 *   1. 遅延できない辺の循環は 1 つの束になり、遅延できる辺は束を割らず辺にも数えない
 *   2. 3 行の循環も 1 束・自分自身への参照は 1 行の束・循環に関わらない行は 1 行ずつ元の順のまま(無関係な行を束に巻き込まない)
 *   3. 束 1 つは 1 つの文で、値はすべて束縛変数(文字列に埋め込まない)
 *   4. 2 つの world の作り手(RLS・一致の証明)が、同じ入口(`insertWorld`)で begin → 遅延 → 循環の 1 文 → commit を流す
 *
 * 表名・列名は仮の語である。
 */

import { describe, expect, it } from 'vitest';
import { createEqWorld, resetEqWorld } from '@kaninabe/runtime/testing/equivalence/world';
import type { EqBuildableWorld } from '@kaninabe/runtime/testing/equivalence/world';
import type { HarnessPorts } from '@kaninabe/runtime/testing/harness/ports';
import { createRlsWorld } from '@kaninabe/runtime/testing/rls/world';
import type { RlsWorld } from '@kaninabe/runtime/testing/rls/types';
import { batchesForInsert, batchStatement, insertInOrder } from '@kaninabe/runtime/testing/pg/insert-order';
import type { CatalogQueryable, InsertRunner, InsertSpec, OrderableRow } from '@kaninabe/runtime/testing/pg/insert-order';

/** 遅延できない外部キーの列を答えるカタログ。 */
function catalog(...immediate: readonly string[]): CatalogQueryable {
  return {
    query: <R extends Record<string, unknown>>() =>
      Promise.resolve({
        rows: immediate.map((entry) => {
          const [table_name, column_name] = entry.split('.');
          return { table_name, column_name } as unknown as R;
        }),
      }),
  };
}

const row = (key: string, table: string, refs: Readonly<Record<string, string>> = {}): OrderableRow => ({ key, table, refs });
const keysOf = (batches: readonly (readonly OrderableRow[])[]): readonly (readonly string[])[] => batches.map((batch) => batch.map((entry) => entry.key));

describe('batchesForInsert: 循環は 1 つの束', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-FKCYCLE-001
  it('遅延できない外部キーで互いを指す 2 行は 1 つの束になり、遅延できる辺は束を割らず辺にも数えない', async () => {
    const rows = [row('b1', 'branch', { founding_card_id: 'c1' }), row('c1', 'card', { branch_id: 'b1' })];
    const cycle = await batchesForInsert(catalog('branch.founding_card_id', 'card.branch_id'), rows);
    // 片方の辺だけが遅延できる(遅延できる辺は順序にも数えない): 束は割れ、遅延できない辺の参照先(b1)が先に来る。
    const oneDeferrable = await batchesForInsert(catalog('card.branch_id'), rows);
    const bothDeferrable = await batchesForInsert(catalog(), rows);

    expect(keysOf(cycle)).toEqual([['b1', 'c1']]);
    expect(keysOf(oneDeferrable)).toEqual([['b1'], ['c1']]);
    expect(keysOf(bothDeferrable)).toEqual([['b1'], ['c1']]);
  });
});

describe('batchesForInsert: 束にするのは循環の行だけ', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-FKCYCLE-002
  it('3 行の循環は 1 つの束・自分自身への参照は 1 行の束・循環に関わらない行は 1 行ずつ元の順で束に巻き込まれない', async () => {
    const edges = catalog('x1.next_id', 'x2.next_id', 'x3.next_id', 'node.parent_id', 'leaf.owner_id');
    const rows = [
      row('leaf', 'leaf', { owner_id: 'owner' }),
      row('x1', 'x1', { next_id: 'x2' }),
      row('free', 'free'),
      row('x2', 'x2', { next_id: 'x3' }),
      row('node', 'node', { parent_id: 'node' }),
      row('x3', 'x3', { next_id: 'x1' }),
      row('owner', 'owner'),
    ];
    const batches = await batchesForInsert(edges, rows);

    // leaf は owner を指す(owner が先)。循環 x1→x2→x3→x1 は 1 つの束で、先頭の x1 の次は、参照先(x1)が揃った x3(束の中でも参照先が先に来る行を優先)。その他は元の順のまま 1 行ずつ。
    expect(keysOf(batches)).toEqual([['x1', 'x3', 'x2'], ['free'], ['node'], ['owner'], ['leaf']]);
  });
});

/** 流した文を記録する口(カタログの問いは先頭の答えを返す)。 */
function recorder(immediate: readonly string[]): { readonly runner: InsertRunner; readonly sent: { text: string; values: unknown[] }[] } {
  const sent: { text: string; values: unknown[] }[] = [];
  const base = catalog(...immediate);
  const runner = {
    query: (text: string, values?: unknown[]) => {
      if (values === undefined) return base.query(text);
      sent.push({ text, values });
      return Promise.resolve({ rows: [] });
    },
  } as unknown as InsertRunner;
  return { runner, sent };
}

describe('束 1 つは 1 つの文', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-FKCYCLE-003
  it('循環の 2 行は 1 つの文(データを変更する CTE)で、値はすべて束縛変数であり文字列に埋め込まれない', async () => {
    const hostile = "x'); drop table branch; --";
    const specs: Readonly<Record<string, InsertSpec>> = {
      b1: { table: 'branch', columns: ['id', 'name', 'founding_card_id'], values: ['i1', hostile, 'i2'] },
      c1: { table: 'card', columns: ['id', 'branch_id'], values: ['i2', 'i1'] },
      solo: { table: 'solo', columns: ['id'], values: ['i3'] },
    };
    const rows = [row('b1', 'branch', { founding_card_id: 'c1' }), row('c1', 'card', { branch_id: 'b1' }), row('solo', 'solo')];
    const { runner, sent } = recorder(['branch.founding_card_id', 'card.branch_id']);
    await insertInOrder(runner, rows, (entry) => specs[entry.key] as InsertSpec);

    expect(sent).toHaveLength(2);
    expect(sent[0]?.text).toBe(
      'with r0 as (insert into public.branch (id, name, founding_card_id) values ($1, $2, $3)) insert into public.card (id, branch_id) values ($4, $5)',
    );
    expect(sent[0]?.values).toEqual(['i1', hostile, 'i2', 'i2', 'i1']);
    expect(sent[0]?.text).not.toContain('drop table');
    expect(sent[1]).toEqual({ text: 'insert into public.solo (id) values ($1)', values: ['i3'] });
    expect(batchStatement([specs['solo'] as InsertSpec]).text).toBe('insert into public.solo (id) values ($1)');
  });
});

describe('2 つの world の作り手は同じ入口で入れる', () => {
  /** 流れた文を記録する pg の代役。カタログの問いにだけ循環の 2 表を答える。 */
  function recorder(): { readonly pg: unknown; readonly texts: string[] } {
    const texts: string[] = [];
    const pg = {
      query: (text: string): Promise<{ rows: unknown[] }> => {
        if (text.includes('pg_constraint')) return Promise.resolve({ rows: [{ table_name: 'pa', column_name: 'pb_id' }, { table_name: 'pb', column_name: 'pa_id' }] });
        texts.push(text.trim());
        return Promise.resolve({ rows: [] });
      },
      end: (): Promise<void> => Promise.resolve(),
    };
    return { pg, texts };
  }
  const portsOf = (pg: unknown): HarnessPorts =>
    ({ resetDatabase: () => Promise.resolve(), withPg: (run: (client: unknown) => Promise<unknown>) => run(pg), connectPg: () => Promise.resolve(pg) }) as unknown as HarnessPorts;
  const statementsOf = (texts: readonly string[]): readonly string[] => texts.filter((text) => !text.startsWith('select')).map((text) => (text.startsWith('with r0 as (insert into public') ? 'with r0 as (insert into public' : text));
  const expected = ['begin', 'set constraints all deferred', 'with r0 as (insert into public', 'commit'];
  const rowOf = (key: string, table: string, ref: string, column: string): { key: string; table: string; entity: string; values: Record<string, never>; refs: Record<string, string>; actor: null; ancestry: Record<string, never> } =>
    ({ key, table, entity: table, values: {}, refs: { [column]: ref }, actor: null, ancestry: {} });

  // @spec framework-guarantee-catalog @tc TC-FW-FKCYCLE-007
  it('RLS の world の作り手も一致の証明の world の作り手も、begin・遅延・循環の 1 文・commit の順に同じ入口で流す', async () => {
    const rls = recorder();
    const eq = recorder();
    const rows = [rowOf('a', 'pa', 'b', 'pb_id'), rowOf('b', 'pb', 'a', 'pa_id')];
    await createRlsWorld({ table: 'pa', entity: 'pa', actorTable: 'actor_t', actors: [], rows, targets: [], reads: [] } as unknown as RlsWorld, portsOf(rls.pg));
    const eqWorld = { actorTable: 'actor_t', actors: [], rows } as unknown as EqBuildableWorld;
    await createEqWorld(eqWorld, portsOf(eq.pg));
    await resetEqWorld(portsOf(eq.pg));

    expect(statementsOf(rls.texts)).toEqual(expected);
    expect(statementsOf(eq.texts)).toEqual(expected);
  });
});
