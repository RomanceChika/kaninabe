/**
 * 書き込みが発火させるトリガの `new` / `old` の値(掴む順の走査 `lock-order.ts` が使う。点検 21 回目の後に `lock-order-values.ts` から分けた ——
 * 値の揃えの本体は `lock-order-values.ts` の `statementValues` で、ここはそれを書き込みの形に当てるだけ)。
 */

import 'server-only';
import type { CatalogCopiedColumn } from './lock-order-catalog';
import type { SchemaFacts } from './lock-order-catalog';
import type { LockForm, TableRef } from './lock-order-forms';
import { singleRow, whereEqualities } from './lock-order-rowsets';
import { insertedValues, setAssignments } from './lock-order-sql';
import { UNKNOWN_ROW, type Fact, type RowValue, type StatementValues } from './lock-order-values';

/**
 * 書き込みが発火させるトリガの `new` / `old` の値(呼び出しの言葉。言えなければ null)。
 *
 * @param form - 書き込みの形
 * @param statement - その文
 * @param values - 文の等式
 * @returns 書いた行
 */
export function writtenRow(form: Extract<LockForm, { kind: 'write' }>, statement: string, values: StatementValues): RowValue {
  if (form.event === 'insert') {
    const inserted = insertedValues(statement.slice(form.index));
    if (inserted === null) return UNKNOWN_ROW;
    return (column) => {
      const value = inserted.values[inserted.columns.indexOf(column)];
      return value === undefined ? null : values.canon(value);
    };
  }
  const pins = values.needsOf(form.ref);
  const pinned = (column: string): string | undefined => pins.find((pin) => pin.startsWith(`${column}=`))?.slice(column.length + 1);
  const id = pinned('id');
  const assigned = form.event === 'update' ? setAssignments(statement.slice(form.index)) : new Map<string, string>();
  return (column) => {
    if (assigned === null) return null;
    const set = assigned.get(column);
    if (set !== undefined) return values.canon(set);
    // 書き換えない列は、その列を名指す等式があればその値(行はその等式を満たす)。
    const fixed = pinned(column) ?? values.variableOf(form.ref)?.(column) ?? undefined;
    // ただし、その値が結合の先の表を**別の条件で選んだ集合の形**(`{表}{{列}={値}}.id`。`update … from {親} g where g.id = t.{列} and g.state = …`
    // の親の id)で、書いた行を id で名指せるなら、id で引いた行の列(`{表}[{id}].{列}` = 先掴みの文が同じ結合で掴んだ親と同じ言葉)にする
    // (集合の形は 1 行を言い切らないので、同じ親を掴んだ先掴みの覆いと照らせなかった。fix25s の生成した条件のトリガが名指した)。
    if (fixed !== undefined && !(fixed.includes('{') && id !== undefined)) return fixed;
    if (id !== undefined) return `${form.ref.table}[${id}].${column}`;
    const only = pins.length === 1 ? pins[0] : undefined;
    return only !== undefined && column === 'id' ? `${form.ref.table}{${only}}.id` : null;
  };
}

/**
 * insert が発火させるトリガ `trigger` から見た `new` の値(点検 24 回目 B24-1)。作成が入れない列でも、**名前の順で先に発火する**写しのトリガが
 * 写し元の行の列を入れるなら、その値(`{写し元}[{id}].{列}` / `{写し元}{{列}={値}}.{列}`)に揃える。写し元の選び方が 1 つの等式でない・
 * 自表の側の値が言えないなら揃えない(null)。
 *
 * @param row - 書いた行(作成が入れた値)
 * @param table - 書いた表
 * @param trigger - 読むトリガの名前
 * @param copied - 写しのトリガが入れる列(カタログ)
 * @returns そのトリガから見た行
 */
export function insertedRowFor(row: RowValue, table: string, trigger: string, copied: readonly CatalogCopiedColumn[]): RowValue {
  return (column) => {
    const given = row(column);
    if (given !== null) return given;
    const copy = copied.find((candidate) => candidate.table === table && candidate.column === column && candidate.trigger < trigger);
    const pairs = Object.entries(copy?.match ?? {});
    const [source, own] = pairs[0] ?? [];
    if (copy === undefined || pairs.length !== 1 || source === undefined || own === undefined) return null;
    const value = row(own);
    if (value === null) return null;
    return source === 'id' ? `${copy.fromTable}[${value}].${copy.fromColumn}` : `${copy.fromTable}{${source}=${value}}.${copy.fromColumn}`;
  };
}

/** `update {表} {別名} set … from {並び} where` の `from` の並び(括弧の外。無ければ null)。 */
const UPDATE_FROM = /^update\s+[\s\S]*?\bset\b[\s\S]*?\bfrom\s+([\s\S]*?)\s+where\b/;

/**
 * `update … from {親} g where …` の**結合した親の行**が満たす等式(行の手がかり。`lock-order-values.ts` の `guardFacts` の `exists` と同じ読み。fix25s)。
 *
 * update が行を書いたなら、その `where` の結合で選んだ親の行は、結合の等式の全部を満たしていた(`exists (select …)` で確かめたのと同じ)。
 * 残すのは id と、作成の後に書き換わらない列(`fixedColumns`)の等式だけである。発火させたトリガの中で同じ親を id で掴むとき、その行の手がかりに
 * 足す —— 先掴みが親を「書いた行の参照の欄」と「別の表の同じ値の列」の 2 つの等式で絞って掴んでいても、update の結合がその 2 つを確かめたので
 * 覆いと言える(生成した条件のトリガが親の行を共有で読む形。以前は 1 つ目の等式しか言えず、覆いと照らせなかった)。
 *
 * @param form - 書き込みの形
 * @param statement - その文
 * @param refs - 文の表の参照の全部
 * @param values - 文の等式
 * @param schema - 表の形の事実(書き換わらない列)
 * @returns 行の手がかり
 */
export function joinFacts(form: Extract<LockForm, { kind: 'write' }>, statement: string, refs: readonly TableRef[], values: StatementValues, schema: SchemaFacts): readonly Fact[] {
  if (form.event !== 'update') return [];
  const listed = UPDATE_FROM.exec(statement.slice(form.index))?.[1];
  if (listed === undefined || listed.includes('(')) return [];
  const aliases = new Set(listed.split(',').map((item) => item.trim().split(/\s+/).pop() ?? ''));
  const equalities = whereEqualities(statement.slice(form.index));
  // 別の別名の列は、その別名を id の等式で名指した行の列(`{表}[{id}].{列}`)に揃える(id の右辺は呼び出しの言葉に揃える)。
  const resolve = (expression: string): string | null => {
    const direct = values.canon(expression);
    if (direct !== null) return direct;
    const [alias, column] = expression.split('.');
    const other = refs.find((candidate) => candidate.alias === alias);
    const id = equalities.find((equality) => equality.left === `${alias ?? ''}.id` && equality.right.length === 1);
    const value = id === undefined ? null : values.canon(id.right[0] ?? '');
    return other === undefined || column === undefined || value === null ? null : `${other.table}[${value}].${column}`;
  };
  return refs
    .filter((ref) => ref !== form.ref && ref.alias !== null && aliases.has(ref.alias))
    .flatMap((ref): Fact[] => {
      // 結合の等式(`{別名}.{列} = {別の別名}.{列}`)も、相手の別名の行の言葉に揃えて足す(`needsOf` は互いを指し合う結合の等式を手がかりにしない)。
      const joined = equalities.flatMap((equality) => {
        const [owner, column] = equality.left.split('.');
        const value = equality.right.length === 1 && owner === ref.alias && column !== undefined ? resolve(equality.right[0] ?? '') : null;
        return value === null ? [] : [`${column}=${value}`];
      });
      const holds = [...new Set([...values.needsOf(ref), ...joined])];
      const id = holds.find((need) => need.startsWith('id=') && singleRow([need]))?.slice('id='.length);
      const fixed = schema.fixedColumns?.get(ref.table) ?? new Set<string>();
      const kept = holds.filter((need) => need.startsWith('id=') || fixed.has(need.slice(0, need.indexOf('='))));
      return id === undefined ? [] : [{ table: ref.table, id, holds: kept }];
    });
}
