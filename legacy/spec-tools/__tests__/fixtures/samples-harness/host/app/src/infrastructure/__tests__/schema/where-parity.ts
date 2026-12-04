/**
 * **部分索引・排他制約の `where` の中身を、宣言と実 DB の印字で比べる**(点検 14 回目 A14-3。data-table-parity の目)。
 *
 * 宣言は SQL 断片、実 DB は Postgres の正準の印字(`pg_get_expr` / `pg_get_constraintdef`)で綴りが違うので、どちらも `@kaninabe/runtime/sql/sql-condition` の閉じた原子に読んで比べる。
 * 読めない形は同じ条件だと言えないので赤にする(推測で通さない)。宣言どうしの比較(T5・T23)だけでは、`if not exists` で届かなかった変更が見えない。
 *
 * DB にもファイルにも触れない(単体テスト: where-parity.unit.test.ts)。
 */

import 'server-only';
import { atomsOfSql, sameAtoms } from '@kaninabe/runtime/sql/sql-condition';

/**
 * `pg_get_constraintdef` の定義文から `WHERE` の述語を取り出す。
 *
 * @param definition 定義文
 * @returns 述語(無ければ null)
 */
export function exclusionPredicate(definition: string): string | null {
  const at = definition.search(/\sWHERE\s/);
  return at === -1 ? null : definition.slice(at).replace(/^\s*WHERE\s+/, '').trim();
}

/**
 * 宣言の `where` と実 DB の述語の食い違いを言葉にする。
 *
 * @param label 対象の名前
 * @param declared 宣言の `where`
 * @param printed 実 DB の印字
 * @returns 食い違い(無ければ空)
 */
export function whereProblems(label: string, declared: string | null, printed: string | null): string[] {
  if (declared === null && printed === null) return [];
  if (declared === null || printed === null) return [`[相違] ${label} の where が宣言(${declared ?? 'なし'})と DB(${printed ?? 'なし'})で食い違います`];
  const left = atomsOfSql(declared);
  const right = atomsOfSql(printed);
  if (left === null || right === null) return [`[読めない] ${label} の where を比べられません(宣言: ${declared} / DB: ${printed})`];
  if (sameAtoms(left, right)) return [];
  return [
    `[相違] ${label} の where が宣言(${declared})と DB(${printed})で食い違います(同じ名前のまま条件を変えた DDL が適用済みの DB に届いていない。npm run generate のあと migration を適用したか確認する)`,
  ];
}
