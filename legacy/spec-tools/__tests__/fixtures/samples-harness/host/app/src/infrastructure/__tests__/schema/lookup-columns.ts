/**
 * 関数の宣言(`functions[].lookup`)が名指す列が、実 DB の関数の本文に現れるかを見る純粋関数。
 *
 * `lookup` は「この関数の本文が自表を絞り込み・並べるのに使う列」の宣言で、T2 が索引の要求として
 * 数える。宣言だけ書いて本文が引かなければ、索引は根拠の無いまま守られてしまうので、
 * data-table-parity が実 DB の本文(`pg_proc.prosrc`)に列名が現れることを突き合わせる。
 *
 * 見るのは**識別子としての出現**である(`created_at` が `deleted_created_at_x` の一部に当たらない)。
 * 本文を構文解析はしない —— 「列の名前が本文のどこにも無い」宣言のずれを止める下限の突合であり、
 * 絞り込みの形(等値か範囲か)までは見ない。
 */

import 'server-only';

/** 列名を正規表現に埋め込めるよう、メタ文字を打ち消す(宣言の列名は snake_case だが、防御として)。 */
function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * 宣言した列のうち、本文に識別子として現れないものを返す。
 *
 * @param body 関数の本文(`pg_proc.prosrc`)
 * @param lookup `functions[].lookup` の列(宣言順)
 * @returns 本文に現れない列(宣言順。全部現れていれば空)
 */
export function lookupColumnsMissingFromBody(body: string, lookup: readonly string[]): string[] {
  return lookup.filter((column) => !new RegExp(`(?<![A-Za-z0-9_])${escapeRegExp(column)}(?![A-Za-z0-9_])`).test(body));
}
