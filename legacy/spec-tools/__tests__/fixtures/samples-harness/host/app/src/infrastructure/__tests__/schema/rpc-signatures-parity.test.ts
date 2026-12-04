/**
 * RPC の署名の表(`rpc-signatures.ts`)⇔ 実 DB(`pg_proc`)の突合(束 ⑯b)。
 *
 * 仕様: docs/specs/backend/data/tables/{table}.md(functions[].args が正)
 *       生成物: app/src/domain/generated/rpc-signatures.ts
 *       方式の正: docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md
 *         §書き込み RPC の形(shape)と本文の突合
 *
 * `rpc-signatures.ts` は data_table の `functions[].args` / `params` の**写し**である。
 * 型の並びの正しさ自体は data-table-parity(pg_catalog の関数の引数型との閉世界突合)がすでに
 * 見ているが、**引数名(`params`)を突き合わせるのはここだけ**である(束 ⑯c)。名前は複合 RPC の
 * 生成が「その引数に何を渡すか」を決める唯一の手がかりであり、SQL 側の実引数名とずれたまま
 * 生成が進むと、名前付き呼び出しが別の引数に値を渡す(あるいは実行時エラーになる)。
 * 仕様と実 DB の双方向の突合にしておくことで、名前は二重管理ではなく**突合された単一の正**になる。
 *
 * **同名の多重定義もここが落とす**(束 ⑳-2)。署名を変えると `create or replace` は置き換えでは
 * なくもう 1 本を作るので、権限の付いた旧署名が呼べるまま残る。生成 migration の先頭の
 * do ブロックがそれを落とすが、**落ちたことを見る目**がこの「1 本だけ」の主張である。
 *
 * pg_catalog は supabase-js(PostgREST)からは読めないため、ローカル Postgres に直接つないで
 * 読む(data-table-parity / rpc-parity と同じ選択)。
 */

import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import { rpcSignatures } from '@/domain/generated/rpc-signatures';
import { specArgTypes } from './pg-type-names';

/** 実 DB から読んだ関数 1 本の署名(引数型の並びと引数名の並び)。 */
interface DbSignature {
  /** `oidvectortypes` の表記(例: "uuid, text, jsonb")。 */
  readonly args: string;
  /** `pg_proc.proargnames`(引数名の並び。名前が 1 つも無ければ空配列)。 */
  readonly params: readonly string[];
}

/** 関数名 → 実 DB の署名の**全部**(同名多重定義があれば 2 つ以上入る)。 */
type DbArgsByName = ReadonlyMap<string, readonly DbSignature[]>;

/** ローカル Postgres から `api` スキーマの関数の引数型を全部読む。 */
async function fetchApiFunctionArgs(): Promise<DbArgsByName> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません(@kaninabe/runtime/testing/local/local-supabase.mts)。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    const result = await client.query<{ name: string; args: string; params: string[] | null }>(
      `select p.proname as "name", oidvectortypes(p.proargtypes) as "args", p.proargnames as "params"
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'api' and p.prokind = 'f'`,
    );
    // 同名の行を**上書きしない** —— `new Map(rows.map(...))` だと 2 行目が 1 行目を黙って
    // 消し、署名を変えたときに残った旧オーバーロードの有無で緑にも赤にもなる(束 ⑳-2 の
    // 独立レビュー 8-B)。全部を持ったうえで「1 本だけ」を下の it が見る。
    const byName = new Map<string, DbSignature[]>();
    for (const row of result.rows) {
      const list = byName.get(row.name) ?? [];
      list.push({ args: row.args, params: row.params ?? [] });
      byName.set(row.name, list);
    }
    return byName;
  } finally {
    await client.end();
  }
}

let dbArgs: DbArgsByName;

beforeAll(async () => {
  dbArgs = await fetchApiFunctionArgs();
});

/** 1 本ぶんの署名を pg_proc の実測と突き合わせる(動的な it 群と、下の固定 1 本が共有する)。 */
function expectSignatureMatches(name: string): void {
  const signature = rpcSignatures[name as keyof typeof rpcSignatures];
  const found = dbArgs.get(name) ?? [];
  expect(found.length, `api.${name} が実 DB に見つかりません`).toBeGreaterThan(0);
  // 多重定義は「どちらが残るか」で結果が変わるので、突合の前に 1 本であることを固定する。
  expect(
    found.length,
    `api.${name} が実 DB に ${found.length} 本あります(署名を変えたときの旧い定義が残っている` +
      `。生成 migration の先頭の do ブロックが落とすはずのもの)`,
  ).toBe(1);
  const actual = found[0];
  // 型名は Postgres の印字を仕様の書き方へ寄せてから比べる(`timestamptz` の別名)。
  expect(specArgTypes(actual?.args ?? '')).toEqual(signature.args);
  // 引数名(束 ⑯c)。名前がずれると複合 RPC の名前付き呼び出しが別の引数に値を渡す。
  expect(actual?.params, `api.${name} の引数名が宣言(params)とずれています`).toEqual(signature.params);
}

describe('rpc-signatures.ts(RPC の署名の表)⇔ 実 DB の pg_proc', () => {
  // **代表の 1 本を手で名指さない。** 名指すとこのファイルがアプリの関数名を持つことになり、
  // 別題材の通し実行(`npm run samples:db` の 3 段目)が実行できなくなる。回すのは署名の表のキー
  // 全部であり、注釈は data_table の `test_cases` が持つ —— ひな形(`tc-each`)が台帳の
  // テスト名に当たって 1 件ずつの注釈に展開される(legacy/spec-tools/lib/trace/expand-each.ts)。
  // tc-each {name} の引数の順と型と名前が宣言どおりである
  for (const name of Object.keys(rpcSignatures)) {
    it(`${name} の引数の順と型と名前が宣言どおりである`, () => {
      expectSignatureMatches(name);
    });
  }

  // 突合の対象そのものが 0 件だと全 it が黙って通ってしまうので、閉世界の非空をここで固定する。
  it('署名の表が空でない(生成が壊れて 0 件になっていないことの保険)', () => {
    expect(Object.keys(rpcSignatures).length).toBeGreaterThan(0);
  });
});
