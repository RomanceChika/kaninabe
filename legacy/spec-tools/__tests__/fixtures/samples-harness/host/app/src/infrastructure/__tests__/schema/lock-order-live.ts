/**
 * 掴む順の走査(`lock-order.ts`)が読む**ライブ DB のカタログ**(`api` の全関数の本文と、トリガ・外部キーの連鎖・一意の索引・宣言の鍵)を引く。
 * 呼び手は掴む順の閉世界 `lock-order-parity.test.ts` と、トリガの advisory lock の受け入れの条件 `trigger-advisory-parity.test.ts`
 * (点検 D25s4-1。受け入れの条件を同じ閉包で確かめるので、カタログの引き方を 1 つにした)。
 */

import 'server-only';
import { advisoryLockKeys, fixedReferenceColumns, triggerCopySources } from '@/domain/generated/lock-expectations';
import { operationPlans } from '@/domain/generated/operation-plans';
import { rpcExpectationsByName } from '@/domain/generated/rpc-expectations';
import { sendLimitExpectations } from '@/domain/generated/send-limit-expectations';
import { usecasePlans } from '@/domain/generated/usecase-plans';
import { withPg } from '../seed';
import { triggerEvents, type CatalogCascade, type CatalogForeignKey, type CatalogTrigger, type LockCatalog } from './lock-order';

/** data_table の `rpc` の `calls` が名指す呼ばれる側(宣言の写し rpc-expectations から引く。手で並べない)。 */
export const DECLARED_CALLS: readonly string[] = [...new Set(Object.values(rpcExpectationsByName).flatMap((rpc) => rpc.calls))].filter((name) => !(name in sendLimitExpectations)).sort();

/**
 * 複合の usecase の RPC が手順ごとに呼ぶ単発の RPC(保存点の実行計画の手順の操作 → 単発の実行計画の RPC。生成物から引く。手で並べない。
 * 点検 fix26 8 回目 D26h-6 —— 以前は差し込まず、呼び手の先掴みと呼ばれる側の掴みの順を見ていなかった)。
 */
export const USECASE_STEP_RPCS: readonly string[] = [
  ...new Set(Object.values(usecasePlans).flatMap((plan) => plan.steps.map((step): string => (operationPlans as Readonly<Record<string, { readonly rpc: string }>>)[step.op]?.rpc ?? ''))),
]
  .filter((name) => name !== '')
  .sort();

/** ライブ DB の 1 関数。 */
export interface DbFunction {
  readonly name: string;
  readonly body: string;
}

/** `api` スキーマの全関数の本文と、走査が読むカタログ(利用者のトリガと外部キーの削除の動作)。 */
export async function liveCatalog(): Promise<{ readonly functions: readonly DbFunction[]; readonly catalog: LockCatalog }> {
  return withPg(async (pg) => {
    const functions = await pg.query<DbFunction>(
      `select p.proname as name, pg_get_functiondef(p.oid) as body
       from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'api'
       order by p.proname, p.oid`,
    );
    // public の表の利用者のトリガの全部(順序の対象は public の表。外のスキーマは lock-order.ts の「見ないもの」)。
    const triggers = await pg.query<{
      table: string;
      name: string;
      language: string;
      body: string;
      tgtype: number;
      updateOf: string[] | null;
      deferred: boolean;
    }>(
      `select c.relname as table, t.tgname as name, l.lanname as language, p.prosrc as body, t.tgtype::int as tgtype,
              (select array_agg(a.attname::text order by a.attnum) from pg_attribute a
                where a.attrelid = t.tgrelid and a.attnum = any (t.tgattr::int2[])) as "updateOf",
              (t.tgdeferrable and t.tginitdeferred) as deferred
       from pg_trigger t
       join pg_class c on c.oid = t.tgrelid
       join pg_proc p on p.oid = t.tgfoid
       join pg_language l on l.oid = p.prolang
       join pg_namespace tn on tn.oid = c.relnamespace
       where not t.tgisinternal and tn.nspname = 'public'
       order by c.relname, t.tgname`,
    );
    // 削除の動作が子の行を掴む外部キー(cascade = 削除・set null / set default = 更新)。並びは実行の順(親の側の内部トリガの名前の順)。
    const cascades = await pg.query<{ parent: string; child: string; action: string; columns: string[] }>(
      `select pc.relname as parent, cc.relname as child, f.confdeltype as action,
              (select array_agg(a.attname::text order by a.attnum) from pg_attribute a
                where a.attrelid = f.conrelid and a.attnum = any (f.conkey)) as columns
       from pg_constraint f
       join pg_class pc on pc.oid = f.confrelid
       join pg_class cc on cc.oid = f.conrelid
       where f.contype = 'f' and f.confdeltype in ('c', 'n', 'd')
         and pc.relnamespace = 'public'::regnamespace and cc.relnamespace = 'public'::regnamespace
       order by (select min(t.tgname) from pg_trigger t where t.tgconstraint = f.oid and t.tgrelid = f.confrelid), 1, 2`,
    );
    // 外部キーの全部(子の表の列 → 親。書き込みの確かめが親の行を key share で掴む。点検 fix26 7 回目の後の決め)。
    const foreignKeys = await pg.query<{ parent: string; child: string; columns: string[] }>(
      `select pc.relname as parent, cc.relname as child,
              (select array_agg(a.attname::text order by a.attnum) from pg_attribute a
                where a.attrelid = f.conrelid and a.attnum = any (f.conkey)) as columns
       from pg_constraint f
       join pg_class pc on pc.oid = f.confrelid
       join pg_class cc on cc.oid = f.conrelid
       where f.contype = 'f' and pc.relnamespace = 'public'::regnamespace and cc.relnamespace = 'public'::regnamespace
       order by 2, 1, 3`,
    );
    // 呼び出しの位置に本文を差し込む関数(lock-order.ts の `callees`)。送信の上限の関数(public。名前は生成物の期待から引く)と、data_table の
    // `rpc` の `calls` が名指す呼ばれる側(api。宣言の写し rpc-expectations から引く。手で並べない)。本文は定義ごと引く(1 つの値の名前は
    // 引数の宣言から読む。点検 24 回目 A24-1)。`exposed` = 利用者のロール(anon / authenticated)が直に呼べるか。
    const callees = await pg.query<{ name: string; body: string; exposed: boolean }>(
      `select n.nspname || '.' || p.proname as name, pg_get_functiondef(p.oid) as body,
              has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute') as exposed
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where (n.nspname = 'public' and p.proname = any ($1)) or (n.nspname = 'api' and p.proname = any ($2))
       order by 1`,
      [Object.keys(sendLimitExpectations), [...new Set([...DECLARED_CALLS, ...USECASE_STEP_RPCS])]],
    );
    // 一意の索引(部分索引でないもの。主キーを含む)の列の組と、NOT NULL の 1 列の外部キー(参照先の id を指す)。行の数え方の材料(点検 20 回目 A20-2 / A20-3)。
    const unique = await pg.query<{ table: string; columns: string[] }>(
      `select c.relname as table, array_agg(a.attname::text order by k.ord) as columns
       from pg_index i
       join pg_class c on c.oid = i.indrelid
       cross join lateral unnest(i.indkey::int2[]) with ordinality as k(attnum, ord)
       join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
       where i.indisunique and i.indpred is null and c.relnamespace = 'public'::regnamespace
       group by c.relname, i.indexrelid
       having bool_and(k.attnum > 0)`,
    );
    const references = await pg.query<{ table: string; column: string; parent: string }>(
      `select cc.relname as table, a.attname as column, pc.relname as parent
       from pg_constraint f
       join pg_class cc on cc.oid = f.conrelid
       join pg_class pc on pc.oid = f.confrelid
       join pg_attribute a on a.attrelid = f.conrelid and a.attnum = f.conkey[1]
       join pg_attribute pa on pa.attrelid = f.confrelid and pa.attnum = f.confkey[1]
       where f.contype = 'f' and cardinality(f.conkey) = 1 and a.attnotnull and pa.attname = 'id'
         and cc.relnamespace = 'public'::regnamespace and pc.relnamespace = 'public'::regnamespace`,
    );
    const uniqueKeys = new Map<string, string[][]>();
    for (const row of unique.rows) uniqueKeys.set(row.table, [...(uniqueKeys.get(row.table) ?? []), row.columns]);
    const catalog: LockCatalog = {
      uniqueKeys,
      requiredReferences: new Map(references.rows.map((row) => [`${row.table}.${row.column}`, row.parent])),
      callees: new Map(callees.rows.map((row) => [row.name, row.body])),
      // 呼び手の中でだけ読む(単独の判定から外す)のは宣言の calls の呼ばれる側だけ。usecase の手順の RPC は単発の操作としても呼ばれるので、単独でも判定する。
      idempotentComposites: new Set(Object.values(usecasePlans).filter((plan) => plan.result.idFrom.kind === 'idempotency').map((plan) => `api.${plan.rpc}`)),
      createRpcs: new Set(Object.entries(rpcExpectationsByName).filter(([, rpc]) => rpc.shape === 'create' && rpc.migration !== undefined).map(([name]) => `api.${name}`)),
      callerOnly: new Set(callees.rows.filter((row) => row.name.startsWith('api.') && !row.exposed && DECLARED_CALLS.includes(row.name.slice('api.'.length))).map((row) => row.name.slice('api.'.length))),
      // 宣言された advisory lock の鍵と、個人列の写し元(生成物から引く。手で並べない)。
      advisory: new Set(advisoryLockKeys),
      copies: triggerCopySources.filter((copy) => copy.personal),
      // 写しのトリガが作成の入れない列に入れる値(insert の後のトリガの new.{列} を揃える。点検 24 回目 B24-1)。
      copiedColumns: triggerCopySources,
      // 作成の後に書き換わらない参照の列(判定の前提。宣言から決めた生成物。点検 20 回目の後 11-06 01:37Z)。
      fixedColumns: FIXED_COLUMNS,
      triggers: triggers.rows.map(
        (row): CatalogTrigger => ({
          table: row.table,
          name: row.name,
          language: row.language,
          body: row.body,
          events: triggerEvents(row.tgtype),
          updateOf: row.updateOf ?? [],
          deferred: row.deferred,
        }),
      ),
      foreignKeys: foreignKeys.rows.map((row): CatalogForeignKey => ({ child: row.child, columns: row.columns, parent: row.parent })),
      cascades: cascades.rows.map(
        (row): CatalogCascade => ({
          parent: row.parent,
          child: row.child,
          childEvent: row.action === 'c' ? 'delete' : 'update',
          columns: row.columns,
          nulls: row.action === 'n',
        }),
      ),
    };
    return { functions: functions.rows, catalog };
  });
}

/** 判定の前提: 作成の後に書き換わらない参照の列(生成物から引く。手で並べない)。 */
export const FIXED_COLUMNS: ReadonlyMap<string, ReadonlySet<string>> = new Map(fixedReferenceColumns.map((entry) => [entry.table, new Set(entry.columns)]));
