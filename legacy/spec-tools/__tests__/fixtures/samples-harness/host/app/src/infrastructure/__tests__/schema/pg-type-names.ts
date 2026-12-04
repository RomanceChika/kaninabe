/**
 * Postgres が印字する型名を、仕様の書き方(`sql-types.ts` の `columnType`)に寄せる。
 *
 * Postgres は別名で書いた型を**正式名で印字する**(`timestamptz` → `timestamp with time zone`)。
 * 同じ型が 2 つの字面を持つだけなので、突合の前にここで 1 つへ寄せる。
 *
 * **3 つの突合が同じ写しを要る**(列の型は `ddl-parity`、関数の引数の型は `data-table-parity` と
 * `rpc-signatures-parity`)。それぞれが自前の表を持つと、片方だけが新しい別名を知らない状態が
 * 起きる —— 実測: fixture の `timestamptz` の引数を持つ RPC が、列の突合では緑・関数の突合では
 * 赤になった(ある題材には時刻の引数を取る RPC が 1 本も無く、一生見えない穴だった)。
 */

import 'server-only';

/** Postgres の印字 → 仕様の型名。 */
const TYPE_ALIASES: Readonly<Record<string, string>> = {
  'timestamp with time zone': 'timestamptz',
  'timestamp without time zone': 'timestamp',
  'character varying': 'varchar',
};

/**
 * 型名 1 つを仕様の書き方へ寄せる。
 *
 * 配列は要素の型に `[]` が付いた形で印字される(`timestamp with time zone[]`)ので、
 * 括弧を外してから寄せ直す。
 *
 * @param type Postgres が印字した型名
 * @returns 仕様の書き方の型名(知らない型はそのまま)
 */
export function specTypeName(type: string): string {
  const trimmed = type.trim();
  const array = trimmed.endsWith('[]');
  const base = array ? trimmed.slice(0, -2) : trimmed;
  return `${TYPE_ALIASES[base] ?? base}${array ? '[]' : ''}`;
}

/**
 * `oidvectortypes` が返す引数型の並びを、仕様の書き方の配列にする。
 *
 * @param args `"uuid, timestamp with time zone, text[]"` の形(空文字は引数なし)
 * @returns 仕様の書き方に寄せた型の並び
 */
export function specArgTypes(args: string): readonly string[] {
  return args
    .split(', ')
    .filter((part) => part !== '')
    .map(specTypeName);
}
