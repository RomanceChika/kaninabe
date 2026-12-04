/**
 * 関数の実行権限の閉世界(`pg_proc.proacl`)⇔ 実 DB の突合。
 *
 * 仕様: docs/specs/backend/surface.md の `grants_migration`(関数の実行権限の節を持つ)
 *       生成物: app/src/domain/generated/acl-expectations.ts(`functionExecutors` ほか)
 *               app/src/domain/generated/api-expectations.ts(`apiRpcFunctions`)
 *       生成 migration: supabase/migrations/{14 桁}_grants.sql
 *
 * ## なぜ要るのか
 *
 * 関数は作った瞬間に `PUBLIC` へ実行権限が開き、Supabase は `public` に作る関数に
 * `anon` / `authenticated` / `service_role` を既定で名指しに付ける。生成 SQL の
 * `revoke all on function … from public` は前者だけを閉じるので、名指しの付与が残る。
 * 書き込みの RPC は実行者を引数(`p_actor_id` / `p_actor_roles`)で信じるため、
 * 面のロールから呼べることは「偽の実行者で何でもできる」ことと同じである。
 * 従来の ACL の突合は表・ビューと土台の 2 本だけで、RPC の実行権限は閉世界の外にいた。
 *
 * ## 見ること
 *
 *   (a) 読んだ関数が空でない(`api` と `public` の両方)—— 空の突合で緑になる形を塞ぐ
 *   (b) 宣言した関数(`functionExecutors`: 土台の 2 本・隠し列の述語・RLS 補助関数)は
 *       実在し、実行できるロールの集合が宣言と**一致**する
 *   (c) 宣言の外の関数は、面のロールにも `PUBLIC` にも実行権限を持たない(全関数・両方向)
 *   (d) 書き込みの RPC(`apiRpcFunctions`)は特権ロールだけが実行できる(集合が `[特権ロール]` に一致)
 *
 * 母集合は `api` と `public` の**種別を問わない関数**(通常の関数・手続き・集約・ウィンドウ関数。
 * 既定の権限の文の `functions` が手続きと集約も含むのに揃える)のうち、拡張が持つもの(`pg_depend` の `'e'`)を
 * 除いた全部である。`proacl` が NULL の関数は**既定の権限(PUBLIC に実行可)**であり、空ではない —— 
 * `acldefault` で開くので、`revoke` が一度も無い関数は PUBLIC として落ちる。
 *
 * pg_catalog は supabase-js(PostgREST)からは読めないため、ローカル Postgres に直接つなぐ
 * (api-parity / ddl-parity と同じ選択)。
 */

import { Client } from 'pg';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  functionAclEndUserRoles,
  functionAclExposedSchema,
  functionAclPrivilegedRole,
  functionAclSchemas,
  functionExecutors,
} from '@/domain/generated/acl-expectations';
import { apiRpcFunctions } from '@/domain/generated/api-expectations';
import { resolveDeclaredFunctions } from './function-identity';
import type { DeclaredFunction } from './function-identity';

/** ドライバが返した実行できる役の一覧を、実行時にも配列と文字列の要素だと確かめる(型の宣言だけで信じない)。 */
function executorsOf(value: unknown, signature: string): readonly string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`${signature} の実行できる役の一覧が文字列の配列ではありません: ${JSON.stringify(value)}`);
  }
  return value;
}

/** 実 DB の関数 1 本(オーバーロードごと)。 */
interface DbFunction {
  readonly oid: string;
  readonly qualified: string;
  readonly signature: string;
  /** 実行できるロール(所有者を除く。`PUBLIC` はそのまま `PUBLIC`)。名前順。 */
  readonly executors: readonly string[];
}

let functions: readonly DbFunction[] = [];

/** 宣言した関数の引き当て(署名まで含めて DB に引かせた oid。名前だけの一致で宣言の内にしない)。 */
let declared: readonly DeclaredFunction[] = [];

/** 宣言した関数の oid の集合。 */
function declaredOids(): ReadonlySet<string> {
  return new Set(declared.flatMap((fn) => (fn.oid === null ? [] : [fn.oid])));
}

/** 計画のスキーマにある関数(手続き・集約を含む)を、実行権限つきで全部読む。 */
async function fetchFunctions(): Promise<readonly DbFunction[]> {
  const connectionString = process.env['SUPABASE_DB_URL'];
  if (connectionString === undefined || connectionString === '') {
    throw new Error('環境変数 SUPABASE_DB_URL が設定されていません(@kaninabe/runtime/testing/local/local-supabase.mts)。');
  }
  const client = new Client({ connectionString });
  await client.connect();
  try {
    // 役の名前は name 型で、name[] を node-postgres は配列に読まない(文字列のまま返る)ので text[] にして返す。
    declared = await resolveDeclaredFunctions(client);
    const result = await client.query<{ oid: string; qualified: string; signature: string; executors: string[] }>(
      `select p.oid::text as oid,
              n.nspname || '.' || p.proname as qualified,
              p.oid::regprocedure::text as signature,
              array(
                select (case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee)::text end)::text
                  from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                 where a.privilege_type = 'EXECUTE'
                   and a.grantee <> p.proowner
                 order by 1
              )::text[] as executors
         from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = any($1)
          and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
        order by 1, 2`,
      [[...functionAclSchemas]],
    );
    return result.rows.map((row) => ({
      oid: row.oid,
      qualified: row.qualified,
      signature: row.signature,
      executors: executorsOf(row.executors, row.signature),
    }));
  } finally {
    await client.end();
  }
}

beforeAll(async () => {
  functions = await fetchFunctions();
});

/** ロール名の集合を順序に依らず比べる形にする。 */
function sorted(roles: readonly string[]): readonly string[] {
  return [...roles].sort();
}

describe('関数の実行権限の閉世界(api / public の全関数 × 実行できるロール)', () => {
  it('関数を読めている(空の突合で緑になる形を塞ぐ)', () => {
    expect(functions.length).toBeGreaterThan(0);
    for (const schema of functionAclSchemas) {
      const inSchema = functions.filter((fn) => fn.qualified.startsWith(`${schema}.`));
      expect(inSchema.length, `スキーマ ${schema} の関数を 1 本も読めていません`).toBeGreaterThan(0);
    }
    expect(Object.keys(functionExecutors).length).toBeGreaterThan(0);
    expect(apiRpcFunctions.length).toBeGreaterThan(0);
  });

  it('宣言した関数(土台・隠し列の述語・補助関数)は署名まで含めて実在し、実行できるロールが宣言と一致する', () => {
    const problems = declared.flatMap((expected) => {
      const found = functions.find((fn) => fn.oid === expected.oid);
      if (expected.oid === null || found === undefined) return [`[不足] ${expected.identity} が DB にありません`];
      return JSON.stringify(sorted(found.executors)) === JSON.stringify(sorted(expected.grantees))
        ? []
        : [
            `[食い違い] ${found.signature}: 実行できるロールは ${sorted(found.executors).join(' / ') || '(なし)'}` +
              `、宣言は ${sorted(expected.grantees).join(' / ')}`,
          ];
    });
    expect(problems, `宣言した関数の実行権限がずれています:\n${problems.join('\n')}`).toEqual([]);
  });

  it('宣言の外の関数は、面のロールにも PUBLIC にも実行権限を持たない', () => {
    const forbidden = new Set([...functionAclEndUserRoles, 'PUBLIC']);
    const problems = functions
      .filter((fn) => !declaredOids().has(fn.oid))
      .flatMap((fn) =>
        fn.executors
          .filter((role) => forbidden.has(role))
          .map(
            (role) =>
              `[余分] ${fn.signature}: ${role} が実行できます(宣言に無い呼び出し主体。` +
              `実行者を引数で信じる関数なら、偽の実行者で呼ばれる)`,
          ),
      );
    expect(problems, `宣言の外の関数が面のロールに開いています:\n${problems.join('\n')}`).toEqual([]);
  });

  it('宣言と同じ名前の別の overload は宣言の外であり、面のロールにも PUBLIC にも実行権限を持たない', () => {
    const names = new Set(declared.map((fn) => fn.identity.slice(0, fn.identity.indexOf('('))));
    const forbidden = new Set([...functionAclEndUserRoles, 'PUBLIC']);
    const overloads = functions.filter((fn) => names.has(fn.qualified) && !declaredOids().has(fn.oid));
    const problems = overloads.flatMap((fn) =>
      fn.executors.filter((role) => forbidden.has(role)).map((role) => `[余分] ${fn.signature}: ${role} が実行できます`),
    );
    expect(problems, `宣言と同名の別 overload が面のロールに開いています:\n${problems.join('\n')}`).toEqual([]);
  });

  it('宣言の外の関数が実行権限を持つとしても、持てるのは特権ロールだけである', () => {
    const problems = functions
      .filter((fn) => !declaredOids().has(fn.oid))
      .flatMap((fn) =>
        fn.executors
          .filter((role) => role !== functionAclPrivilegedRole)
          .map((role) => `[余分] ${fn.signature}: ${role} が実行できます(特権ロール ${functionAclPrivilegedRole} 以外)`),
      );
    expect(problems, `宣言の外の関数の実行権限がずれています:\n${problems.join('\n')}`).toEqual([]);
  });

  it('書き込みの RPC は特権ロールだけが実行できる(実在し、集合が特権ロール 1 つに一致する)', () => {
    const problems = apiRpcFunctions.flatMap((name) => {
      const found = functions.filter((fn) => fn.qualified === `${functionAclExposedSchema}.${name}`);
      if (found.length === 0) return [`[不足] RPC ${name} が DB にありません`];
      return found
        .filter((fn) => JSON.stringify(fn.executors) !== JSON.stringify([functionAclPrivilegedRole]))
        .map(
          (fn) =>
            `[食い違い] ${fn.signature}: 実行できるロールは ${fn.executors.join(' / ') || '(なし)'}` +
            `、期待は ${functionAclPrivilegedRole} だけ`,
        );
    });
    expect(problems, `RPC の実行権限がずれています:\n${problems.join('\n')}`).toEqual([]);
  });
});
