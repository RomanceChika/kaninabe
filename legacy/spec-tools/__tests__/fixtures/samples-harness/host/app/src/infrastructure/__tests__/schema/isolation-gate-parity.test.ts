/**
 * 実 DB の**全部のトリガ関数**に、生成物でないトリガ関数の隔離の門の照らし(`isolation-gate.ts`)を当てる統合テスト(観察 O2-1 → 点検 D25s3-2)。
 *
 * 仕様: docs/specs/backend/data/tables/{table}.md(triggers の宣言)
 *       docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md §別の集約の列との一致(隔離の水準)
 *
 * 生成物かどうかは期待スキーマ表の `bodyMd5`(本文の md5 を data-table-parity が実 DB と照らす)で決める。生成物でないものは全部、
 * 門を持つか、本文が NEW / OLD しか読まない受け入れの行に載る。宣言ではなく実 DB の定義(`pg_get_functiondef`)を閉世界として読む
 * (新しく足した手書きのトリガも、宣言に無いトリガ関数も自動で母集合に入る)。
 */

import { describe, expect, it } from 'vitest';
import { dataTableExpectationsByTable, dataTableInvariantTestCaseIds, dataTableOwnInvariants, isolationGateHead } from '@/domain/generated/data-table-expectations';
import { withPg } from '../seed';
import { ISOLATION_GATE_ACCEPTS, isolationGateProblems } from './isolation-gate';

/** 本文が生成物のトリガ関数(期待スキーマ表で本文の md5 を持つもの)。 */
const GENERATED = new Set(
  Object.values(dataTableExpectationsByTable).flatMap((table) => table.functions.filter((fn) => fn.kind === 'trigger' && fn.bodyMd5 !== null).map((fn) => fn.name)),
);

describe('生成物でないトリガ関数の隔離の門(実 DB)', () => {
  it('生成物でないトリガ関数は全部、read committed 以外を断る門を持つ(受け入れは NEW / OLD しか読まない本文の、理由つきの名指しだけ)', async () => {
    const functions = await withPg(async (pg) =>
      (
        // 関数を付けた表(受け入れの行の表を照らす。点検 D25s4-4)。
        await pg.query<{ name: string; body: string; tables: string[] }>(
          `select p.proname as name, pg_get_functiondef(p.oid) as body,
                  array(select c.relname::text from pg_trigger t join pg_class c on c.oid = t.tgrelid where t.tgfoid = p.oid and not t.tgisinternal order by 1) as tables
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prorettype = 'trigger'::regtype
           order by p.proname`,
        )
      ).rows,
    );
    // 母集合が空でないこと(どの製品にも仕組みの側の監査ログの書き換えを断るトリガがある。題材の 6 製品には 1 本しかない製品もある)。
    expect(functions.length).toBeGreaterThan(0);
    const problems = isolationGateProblems(functions, isolationGateHead, GENERATED, ISOLATION_GATE_ACCEPTS, { tests: dataTableInvariantTestCaseIds, own: dataTableOwnInvariants });
    expect(problems, `隔離の門が足りません:\n${problems.join('\n')}`).toEqual([]);
  });
});
