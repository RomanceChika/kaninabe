/**
 * 必須で互いを指す外部キーの循環(遅延できない普通の外部キー)の world を、実 DB に 1 つの文で入れる統合テスト(保証 `fw_fk_cycle_one_statement`)。
 *
 * world の作り手(`@kaninabe/runtime/testing/pg/insert-order` の `insertInOrder`)は、遅延できない外部キーの循環を
 * データを変更する CTE の 1 つの文で入れる。外部キーを遅延できる形にしなくても入ること(対照: 同じ 2 行を 2 つの文で入れると落ちる)と、
 * コミット時に効く制約トリガ(不変条件)が循環の world にも効くことを、実 DB の判定で確かめる。
 * 題材 `library` の `branches` / `cards` が同じ形で、生成した RLS・一致の証明の world は `samples:db` が同じ作り手で実行する。
 *
 * 使う表は専用の名前で作り、終わりに必ず落とす(製品の表は 1 つも使わない)。
 */

import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { batchesForInsert, insertInOrder } from '@kaninabe/runtime/testing/pg/insert-order';
import type { InsertSpec, OrderableRow } from '@kaninabe/runtime/testing/pg/insert-order';

let client: Client;

beforeAll(async () => {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('SUPABASE_DB_URL がありません(統合テストの土台が接続情報を配っていません)');
  }
  client = new Client({ connectionString });
  await client.connect();
  await dropTables();
  await client.query(`
    create table public.fkc_branch (id uuid primary key, name text not null, founding_card_id uuid not null);
    create table public.fkc_card (id uuid primary key, branch_id uuid not null, label text not null);
    alter table public.fkc_branch add constraint fkc_branch_founding_card_fk foreign key (founding_card_id) references public.fkc_card (id);
    alter table public.fkc_card add constraint fkc_card_branch_fk foreign key (branch_id) references public.fkc_branch (id);
    create function public.fkc_card_invariant() returns trigger language plpgsql as $$
    begin
      if new.label = 'bad' then raise exception 'fkc invariant: bad label'; end if;
      return null;
    end $$;
    create constraint trigger fkc_card_invariant after insert on public.fkc_card
      deferrable initially deferred for each row execute function public.fkc_card_invariant();
  `);
});

afterAll(async () => {
  await dropTables();
  await client.end();
});

/** 専用の表と関数を落とす(あれば)。 */
async function dropTables(): Promise<void> {
  await client.query('drop table if exists public.fkc_branch, public.fkc_card cascade; drop function if exists public.fkc_card_invariant() cascade;');
}

interface CycleRow extends OrderableRow {
  readonly spec: InsertSpec;
}

/** 分館と開館時のカードが互いを必須で指す world の行(id は先に決めてある)。 */
function world(label: string): readonly CycleRow[] {
  return [
    { key: 'branch', table: 'fkc_branch', refs: { founding_card_id: 'card' }, spec: { table: 'fkc_branch', columns: ['id', 'name', 'founding_card_id'], values: ['00000000-0000-0000-0000-0000000000b1', 'main', '00000000-0000-0000-0000-0000000000c1'] } },
    { key: 'card', table: 'fkc_card', refs: { branch_id: 'branch' }, spec: { table: 'fkc_card', columns: ['id', 'branch_id', 'label'], values: ['00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000b1', label] } },
  ];
}

/** world の作り手と同じ段取り(1 トランザクション・`set constraints all deferred`・束ごとに挿入・コミット)。 */
async function build(rows: readonly CycleRow[]): Promise<void> {
  await client.query('begin');
  try {
    await client.query('set constraints all deferred');
    await insertInOrder(client, rows, (row) => row.spec);
    await client.query('commit');
  } catch (cause) {
    await client.query('rollback');
    throw cause;
  }
}

describe('必須の循環の world(遅延できない外部キー・実 DB)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-FKCYCLE-004
  it('2 つの外部キーが遅延できない(普通の)ままで、循環の 2 行が 1 つの文で入る。2 つの文に分けると同じ 2 行は落ちる', async () => {
    const flags = await client.query<{ conname: string; condeferrable: boolean }>(
      `select conname, condeferrable from pg_constraint where conname in ('fkc_branch_founding_card_fk', 'fkc_card_branch_fk') order by conname`,
    );
    await build(world('ok'));
    const built = await client.query<{ n: string }>('select (select count(*) from public.fkc_branch) + (select count(*) from public.fkc_card) as n');
    await client.query('truncate public.fkc_branch, public.fkc_card');
    await client.query('begin');
    await client.query('set constraints all deferred');
    const [first, second] = world('ok').map((row) => [...row.spec.values]);
    const failure = await (async () => {
      try {
        await client.query('insert into public.fkc_branch (id, name, founding_card_id) values ($1, $2, $3)', first);
        await client.query('insert into public.fkc_card (id, branch_id, label) values ($1, $2, $3)', second);
        await client.query('commit');
        return '';
      } catch (cause) {
        return cause instanceof Error ? cause.message : String(cause);
      } finally {
        await client.query('rollback');
      }
    })();

    // 対照: 片方を遅延できる外部キーにすると、その辺は束を割る(カタログの `condeferrable` を実際に引いている)。
    await client.query('alter table public.fkc_card alter constraint fkc_card_branch_fk deferrable initially immediate');
    const split = await batchesForInsert(client, world('ok'));
    await client.query('alter table public.fkc_card alter constraint fkc_card_branch_fk not deferrable');
    const joined = await batchesForInsert(client, world('ok'));

    expect(split.map((batch) => batch.map((row) => row.key))).toEqual([['card'], ['branch']]);
    expect(joined.map((batch) => batch.map((row) => row.key))).toEqual([['branch', 'card']]);
    expect(flags.rows).toEqual([
      { conname: 'fkc_branch_founding_card_fk', condeferrable: false },
      { conname: 'fkc_card_branch_fk', condeferrable: false },
    ]);
    expect(built.rows[0]?.n).toBe('2');
    expect(failure).toContain('foreign key constraint');
  });

  // @spec framework-guarantee-catalog @tc TC-FW-FKCYCLE-005
  it('コミット時に効く制約トリガ(不変条件)は、1 つの文で入れた循環の world にも効いて、悪い world はコミットで落ちる', async () => {
    await client.query('truncate public.fkc_branch, public.fkc_card');
    let message = '';
    try {
      await build(world('bad'));
    } catch (cause) {
      message = cause instanceof Error ? cause.message : String(cause);
    }
    const left = await client.query<{ n: string }>('select count(*) as n from public.fkc_branch');

    expect(message).toContain('fkc invariant: bad label');
    // 落ちたのは文の中(循環の束の挿入)ではなく、コミットの時である。
    expect(message).not.toContain('1 つの文で入れました');
    expect(left.rows[0]?.n).toBe('0');
  });
});
