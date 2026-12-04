/**
 * 宣言した関数(`functionExecutors` の鍵 = `{スキーマ}.{名前}({引数の型})`)を、実 DB の oid に引く。
 *
 * **識別は署名まで含める。** 名前だけで宣言の内か外かを決めると、同じ名前の別の overload が
 * 宣言の内に紛れる(引数の型が違えば別の関数である)。DB に引かせるので、型名の綴り
 * (`public.items` / `items`)の違いも DB が吸収する。
 */

import 'server-only';
import type { Client } from 'pg';
import { functionExecutors } from '@/domain/generated/acl-expectations';

/** 宣言 1 件の引き当て(DB に無ければ `oid` は null)。 */
export interface DeclaredFunction {
  readonly identity: string;
  readonly grantees: readonly string[];
  readonly oid: string | null;
}

/**
 * 宣言した関数を全部引く。
 *
 * @param pg 接続(特権ロール)
 * @returns 宣言順の引き当て
 */
export async function resolveDeclaredFunctions(pg: Client): Promise<readonly DeclaredFunction[]> {
  const resolved: DeclaredFunction[] = [];
  for (const [identity, grantees] of Object.entries(functionExecutors)) {
    const result = await pg.query<{ oid: string | null }>('select to_regprocedure($1)::oid::text as oid', [identity]);
    resolved.push({ identity, grantees, oid: result.rows[0]?.oid ?? null });
  }
  return resolved;
}
