/**
 * ACL(`relacl`)を `aclexplode` で開いて読むときの SQL 断片。
 *
 * **2 つの突合が同じ読み方を要る** —— 基表の ACL は `ddl-parity`、`api` のビューの ACL は
 * `api-parity` が見る。それぞれが自前の断片を持つと、片方だけが誤りを抱えたまま緑になる
 * (`pg-type-names.ts` が型名の写しを 1 か所に寄せているのと同じ理由)。
 *
 * ## `PUBLIC` をどう表すか(束 ㉔ の独立レビュー 2)
 *
 * `aclexplode` は **`PUBLIC` への付与を `grantee = 0` で返す**。ここを
 * `coalesce(pg_get_userbyid(a.grantee), 'PUBLIC')` と書くのは**誤り**である ——
 * `pg_get_userbyid(0)` は NULL を返さず、**`unknown (OID=0)` という文字列**を返す
 * (見つからない OID に対する既定の印字)。したがって `coalesce` は決して発火せず、
 * 「`PUBLIC` を名指しで落とす」枝は**真になりえない死んだ守り**になる。
 *
 * 閉世界の突合(宣言に無いロールを落とす)だけなら `unknown (OID=0)` でも余分として落ちるので
 * 安全側は保たれるが、**名指しの検査が嘘をつく**。`grantee = 0` を明示的に見て `PUBLIC` と
 * 表すのが正しい。
 *
 * `grant … to public` はロールを名指さずに anon / authenticated へ届く経路なので、この 1 行が
 * 「surface から閉じている」の突合の要である。
 */

import 'server-only';

/**
 * `aclexplode` の 1 行が指すロールの名前を返す SQL 式。
 *
 * 別名 `a` の `aclexplode(...)` を横に置いたクエリの中で使う。
 */
export const ACL_GRANTEE_ROLE =
  "case when a.grantee = 0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end";

/**
 * 1 つのスキーマの関係の ACL を、**所有者への付与だけを外して**全部開くクエリ。
 *
 * 権限の名前で絞らないのが要点である —— 名前の一覧を持つと、Postgres が足した新しい権限
 * (17 の `MAINTAIN` がそれだった)が閉世界の外に落ちる。
 *
 * @param schema 読むスキーマ(`public` / `api`)
 * @param relkind `pg_class.relkind`(`r` = テーブル / `v` = ビュー)
 * @param nameColumn 返す列の別名(呼び手の型に合わせる)
 * @param filter 追加の絞り込み(省略可。`$1` を使える)
 * @returns SQL 1 本
 */
export function aclRowsSql(
  schema: string,
  relkind: string,
  nameColumn: string,
  filter = '',
): string {
  return `select c.relname as "${nameColumn}", ${ACL_GRANTEE_ROLE} as "role",
              a.privilege_type as "privilege"
         from pg_class c
         join pg_namespace n on n.oid = c.relnamespace and n.nspname = '${schema}'
         cross join lateral aclexplode(coalesce(c.relacl, '{}'::aclitem[])) a
        where c.relkind = '${relkind}'${filter === '' ? '' : ` and ${filter}`} and a.grantee <> c.relowner
        order by 1, 2, 3`;
}
