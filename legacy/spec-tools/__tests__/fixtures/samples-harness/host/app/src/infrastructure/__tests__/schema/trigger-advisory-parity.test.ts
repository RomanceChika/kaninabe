/**
 * 実 DB の**全部のトリガ関数**(生成物も手書きも)に、トリガの中の advisory lock の照らし(`trigger-advisory.ts`)を当てる統合テスト
 * (点検 D25s3-4・調整役の決め 11-09 02:53Z)。
 *
 * 仕様: docs/specs/backend/data/tables/{table}.md(triggers の宣言)
 *
 * 掴む順の見張り lock-order-parity の軸 8(行ごとの鍵)を外した後、トリガの中の鍵を止める見張りが無かった。宣言ではなく実 DB の定義
 * (`pg_get_functiondef`)を閉世界として読む(新しく足したトリガも自動で母集合に入る)。呼んだ関数の中の鍵も見る(点検 D25s4-3)ので、
 * 組み込みでない関数の全部の定義を呼び出しの先として渡す。
 */

import { describe, expect, it } from 'vitest';
import { apiRpcFunctions } from '@/domain/generated/api-expectations';
import { dataTableInvariantTestCaseIds, dataTableOwnInvariants } from '@/domain/generated/data-table-expectations';
import { withPg } from '../seed';
import { readLocks } from './lock-order';
import { liveCatalog } from './lock-order-live';
import { ADVISORY_TRIGGER_ACCEPTS, acceptedKeyProblems, advisoryTriggerProblems } from './trigger-advisory';

describe('トリガの中の advisory lock(実 DB)', () => {
  it('トリガの本文は advisory lock を取らない(受け入れは理由と試験の ID のある名指しだけ)', async () => {
    const { functions, callees } = await withPg(async (pg) => {
      // 関数を付けた表(受け入れの行の表を照らす。点検 D25s4-4)。
      const triggers = await pg.query<{ name: string; body: string; tables: string[] }>(
        `select p.proname as name, pg_get_functiondef(p.oid) as body,
                array(select c.relname::text from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgfoid = p.oid and not t.tgisinternal order by 1) as tables
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
         order by p.proname`,
      );
      // 呼び出しの先(組み込みでない関数の全部。点検 D25s4-3)。`{スキーマ}.{名前}` と、修飾の無い呼び出しの `{名前}` の両方で引く。
      const all = await pg.query<{ schema: string; name: string; body: string }>(
        `select n.nspname as schema, p.proname as name, pg_get_functiondef(p.oid) as body
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
         where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg\\_%' and p.prokind in ('f', 'p')
         order by n.nspname, p.proname, p.oid`,
      );
      const map = new Map<string, string[]>();
      for (const row of all.rows) for (const key of [`${row.schema}.${row.name}`, row.name]) map.set(key, [...(map.get(key) ?? []), row.body]);
      return { functions: triggers.rows, callees: map };
    });
    expect(functions.length).toBeGreaterThan(0);
    // 呼び出しの先を引けていること(public の関数が 1 本も無ければ問い合わせが空振りしている)。
    expect([...callees.keys()].some((key) => key.startsWith('public.'))).toBe(true);
    const problems = advisoryTriggerProblems(functions, ADVISORY_TRIGGER_ACCEPTS, { tests: dataTableInvariantTestCaseIds, own: dataTableOwnInvariants }, callees);
    expect(problems, `トリガの中の advisory lock:\n${problems.join('\n')}`).toEqual([]);
  });

  it('受け入れた鍵を持った取引は、api の関数のどの閉包でも、鍵の後に新しい行も別の鍵も掴まない(点検 D25s4-1)', async () => {
    const triggers = await withPg(async (pg) =>
      (
        await pg.query<{ name: string; body: string; tables: string[] }>(
          `select p.proname as name, pg_get_functiondef(p.oid) as body,
                  array(select c.relname::text from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgfoid = p.oid and not t.tgisinternal order by 1) as tables
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
           order by p.proname`,
        )
      ).rows,
    );
    const { functions, catalog } = await liveCatalog();
    // 閉包の母集合が api の関数の全部であること(生成物 apiRpcFunctions の全部を含む)。以前は「50 本より多い」で見ていたが、それは
    // この製品の本数で、題材の通し実行(8〜40 本)では成り立たなかった(点検 26 回目 A26-1。受け入れを宣言へ移してこの突合が題材でも回り始めた)。
    expect(functions.length).toBeGreaterThan(0);
    const live = new Set(functions.map((fn) => fn.name));
    expect(apiRpcFunctions.filter((name) => !live.has(name))).toEqual([]);
    const readings = functions.map((fn) => ({ name: fn.name, reading: readLocks(fn.body, catalog) }));
    const problems = acceptedKeyProblems(ADVISORY_TRIGGER_ACCEPTS, triggers, readings, catalog.advisory ?? new Set());
    expect(problems, `受け入れた鍵の条件:\n${problems.join('\n')}`).toEqual([]);
  });
});
