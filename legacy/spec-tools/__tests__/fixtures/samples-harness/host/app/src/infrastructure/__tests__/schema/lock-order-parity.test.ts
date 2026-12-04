/**
 * **生成の RPC の掴む順**(生成物の形の照らし) —— ライブ DB の `api` 関数のうち**本文が生成物の単発の RPC** が、触る行を表名のバイト順で掴むこと。
 *
 * 仕様: docs/specs/backend/guarantees.md(`rpc_enforces_spec` の「交錯したときの守り」)
 *       docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md §書き込み RPC の形
 *
 * **点検 27 回目の決めで、掴む順の約束を守る場所を移した**。デッドロック(40P01)で中止された取引は何も書いていないので、RPC を呼ぶ唯一の口
 * (`@kaninabe/adapter-postgrest` の `retryRollbacks`)が上限つきでやり直す —— 手書きの RPC(`runner: manual` の操作と複合の手順)はこのやり直しに頼ってよく、
 * 本文の字面を読んで逆順の無いことを証明する走査はもう持たない(手書きのための受け入れの閉じた表 TABLE_LEVEL_COVERS・CALL_STAGE_ACCEPTS・
 * FRESH_ARGUMENT_SKIPS・CALLEE_PRELOCK_STAGE と、その裏付けの交錯の筋書きは消した)。**生成物は表名の順で掴む**ことは、生成器の性質の試験が
 * 全題材の計画で守る(legacy/spec-tools の rpc-fk-check-order.test.ts・dev-repo の同名の製品の試験)。ここは、実 DB に居る生成の本文が
 * その性質どおりであることを、書き込みが発火させるトリガと外部キーの連鎖まで含めて読む(読み方の本体と、読めないものを赤にする規則は `lock-order.ts`)。
 *
 * 母集合は生成物 `rpc-expectations.ts` のうち本文が生成物のもの(`migration` がある)の全部で、製品の名前を 1 つも持たないので題材の通し実行でも回る。
 * 複数の手順を 1 取引で呼ぶ保存点(`usecase_*`)は、手順ごとに先掴みを持つので取引の全体では表名の順にならない(後の手順が先の手順の掴んだ行を
 * 掴み直す)。保存点もやり直しの口に頼る。
 */

import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { rpcExpectationsByName } from '@/domain/generated/rpc-expectations';
import { withPg } from '../seed';
import { inversion, inversions, readLocks, type LockCatalog } from './lock-order';
import { FIXED_COLUMNS, liveCatalog } from './lock-order-live';
import { CATALOG_FUNCTIONS_SQL, readFunction, updatesColumnOf, VIEW_BASES_SQL, viewBaseMap, type CatalogFunction } from './catalog-writes';
import { premiseProblems } from './lock-order-judge';

/**
 * 基盤のスキーマ(api・public の外。Supabase の realtime・storage ほか)の関数で、前提の照らしの読みが表の列の書き換えと読み違えるものの閉じた表
 * (名前・本文の指紋 = `pg_get_functiondef` の sha256 の頭 12 桁・理由)。本文が変わったら指紋が外れて赤になるので、読み直してから載せ替える。
 */
const BASE_SCHEMA_READS: readonly { readonly fn: string; readonly fingerprint: string; readonly reason: string }[] = [
  {
    fn: 'realtime.apply_rls',
    fingerprint: 'b455782c3c10',
    reason: 'Supabase の realtime の基盤の関数(持ち主 supabase_realtime_admin)。本文の変数 claims(jsonb)を、同じ名前の製品の表(題材 expenses の claims)と読み違える。製品の表を書かない',
  },
];

/** 本文の指紋。 */
const fingerprintOf = (definition: string): string => createHash('sha256').update(definition).digest('hex').slice(0, 12);

/** トリガも外部キーの連鎖も無いカタログ(本文だけを読む単体の確かめ)。 */
const BODY_ONLY: LockCatalog = { triggers: [], cascades: [] };

/** 本文が生成物の RPC(名前順)。 */
const GENERATED_RPCS: readonly string[] = Object.entries(rpcExpectationsByName)
  .filter(([, expectation]) => expectation.migration !== undefined)
  .map(([name]) => name)
  .sort();

/** 本文だけを読んだときの逆順(下の 2 つの単体の確かめが使う)。 */
function bodyInversion(body: string): string | null {
  return inversion(readLocks(body, BODY_ONLY));
}

describe('生成の RPC の掴む順(ライブ DB の api 関数。生成物の形の照らし)', () => {
  it('本文が生成物の単発の RPC は、逆順に掴まない(トリガと連鎖の中の掴みも含めて表名のバイト順)', async () => {
    // 照らす相手が無いまま緑にしない。
    expect(GENERATED_RPCS, '本文が生成物の RPC が 1 本もありません(照らす相手が無い)').not.toEqual([]);
    const { functions, catalog } = await liveCatalog();
    // トリガの閉包を読んでいること(0 本なら閉包の問い合わせが空振りしている)。
    expect(catalog.triggers.length).toBeGreaterThan(0);
    const live = new Map(functions.map((fn) => [fn.name.replace(/^api\./u, ''), fn] as const));
    expect(GENERATED_RPCS.filter((name) => !live.has(name)), '実 DB に無い生成の RPC').toEqual([]);
    const violations = GENERATED_RPCS.flatMap((name) => {
      const fn = live.get(name);
      return fn === undefined ? [] : inversions(readLocks(fn.body, catalog)).map((problem) => `${name}: ${problem}`);
    });
    expect(violations, `生成の RPC は触る行を表名のバイト順で掴む(ARCH-SP-BE-0001 §書き込み RPC の形):\n${violations.join('\n')}`).toEqual([]);
  });

  it('判定の前提(作成の後に書き換わらない参照の列)を、カタログのどの関数も作成の後に書き換えない', async () => {
    // 先掴みが後の行を覆うと読む推論は、参照の列が作成の後に書き換わらないことを前提にする(宣言から読む。前提の列が無い製品では照らす相手が無い)。
    const writers = await withPg(async (pg) => {
      const functions = (await pg.query<CatalogFunction>(CATALOG_FUNCTIONS_SQL)).rows;
      const views = viewBaseMap((await pg.query<{ view: string; base: string }>(VIEW_BASES_SQL)).rows);
      // 母集合はカタログの全部の関数(基盤のスキーマも外さない。点検 27 回目の決め 20:31Z)。基盤のスキーマの関数が引っかかったら、名前と本文の指紋の
      // 閉じた表 BASE_SCHEMA_READS の行だけを読み違いとして外す(本文が 1 字でも変われば外れずに赤。60556985e と同じ作法)。
      return functions.map((fn) => {
        const reading = readFunction(fn, views);
        return { name: `${fn.schema}.${fn.name}`, fingerprint: fingerprintOf(fn.definition), base: fn.schema !== 'api' && fn.schema !== 'public', updates: (table: string, column: string) => updatesColumnOf(reading, table, column) };
      });
    });
    expect(writers.length).toBeGreaterThan(0);
    const accepted = (writer: (typeof writers)[number]): boolean => writer.base && BASE_SCHEMA_READS.some((row) => row.fn === writer.name && row.fingerprint === writer.fingerprint);
    const problems = premiseProblems(FIXED_COLUMNS, writers.filter((writer) => !accepted(writer)));
    expect(problems, writers.filter((writer) => writer.base && problems.some((problem) => problem.startsWith(`${writer.name}:`))).map((writer) => `${writer.name} の本文の指紋 ${writer.fingerprint}`).join('\n')).toEqual([]);
  });

  it('走査そのものが効いている（逆順の本文を作れば検出する）', () => {
    const reversed = `
      create or replace function api.probe(p_id uuid, p_a uuid, p_b uuid, p_c uuid, p_e uuid, p_m uuid) returns void as $$
      begin
          update public.tags set state = 'left' where id = p_id;
          perform 1 from public.books e where e.id = p_e for update of e;
      end;
      $$ language plpgsql;`;
    expect(bodyInversion(reversed)).toContain('tags');
    const ordered = `
      create or replace function api.probe(p_id uuid, p_a uuid, p_b uuid, p_c uuid, p_e uuid, p_m uuid) returns void as $$
      begin
          perform 1 from public.books e where e.id = p_e for update of e;
          update public.tags set state = 'left' where id = p_id;
      end;
      $$ language plpgsql;`;
    expect(bodyInversion(ordered)).toBeNull();
  });

  it('先掴みに無い表を「後ろの名前を掴んでから」掴み直す形も検出する', () => {
    // 最初の 1 回だけを見る軸はこれを素通りさせる（pages が先に現れているため）。
    const relocked = `
      create or replace function api.probe(p_id uuid, p_a uuid, p_b uuid, p_c uuid, p_e uuid, p_m uuid) returns void as $$
      begin
          update public.pages set author_label = 'x' where id = p_a;
          update public.pages_public set author_label = 'x' where id = p_b;
          update public.pages set comment = 'y' where id = p_c;
      end;
      $$ language plpgsql;`;
    expect(bodyInversion(relocked)).toContain('新しく掴んでいます');

    // 同じ 3 文でも、pages の書き込みを先に寄せれば順序どおりである。
    const ordered = `
      create or replace function api.probe(p_id uuid, p_a uuid, p_b uuid, p_c uuid, p_e uuid, p_m uuid) returns void as $$
      begin
          update public.pages set author_label = 'x' where id = p_a;
          update public.pages set comment = 'y' where id = p_c;
          update public.pages_public set author_label = 'x' where id = p_b;
      end;
      $$ language plpgsql;`;
    expect(bodyInversion(ordered)).toBeNull();

    // 先掴みで掴んだ表は 2 軸目の対象外（掴んだ行をあとで書くのは順序の話ではない）。
    const preAcquired = `
      create or replace function api.probe(p_id uuid, p_a uuid, p_b uuid, p_c uuid, p_e uuid, p_m uuid) returns void as $$
      begin
          perform 1 from public.books e where e.id = p_e for update of e;
          perform 1 from public.tags m where m.id = p_m for update of m;
          update public.tags set state = 'left' where id = p_m;
          update public.books set note = null where id = p_e;
      end;
      $$ language plpgsql;`;
    expect(bodyInversion(preAcquired)).toBeNull();
  });
});
