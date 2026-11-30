/**
 * 生成した SQL が**他の表が在るときだけ**流す文の、条件にする表(存在ガードの対象)。
 *
 * 存在ガード(`ddl-guards.ts` の `whenTablesPresent`)は、migration の前後関係に寄りかからないために、表をまたぐ文
 * (外部キー・権限)を「相手の表が在るときだけ」流す。ガードが待つ相手の表が**手書きの DDL の表**(設計図を持たない表)で、
 * その表が木に無ければ、文は黙って流れない。実装の範囲の表(`implemented-scope.ts`)の `conditionalObjects` は、
 * この**同じ関数**から導く —— SQL を書く側と範囲の表が、ガードの対象を別々に持たない。
 *
 * 純関数であり throw しない。
 */

import type { DdlForeignKey } from './ddl-plan.js';

/**
 * 外部キー 1 本の存在ガードの対象(**制約を張る表と参照先**。重複は 1 つにまとめる)。
 * 参照先が public 以外のときはスキーマ修飾された名前のまま返す(data_table の表ではない)。
 *
 * @param fk 外部キーの計画(表と参照先だけを読む)
 */
export function foreignKeyGuardTables(fk: Pick<DdlForeignKey, 'table' | 'references'>): readonly string[] {
  return [...new Set([fk.table, fk.references])];
}

/**
 * 表の権限の存在ガードの対象(**その表自身**)。
 *
 * @param table 物理テーブル名
 */
export function grantGuardTables(table: string): readonly string[] {
  return [table];
}
