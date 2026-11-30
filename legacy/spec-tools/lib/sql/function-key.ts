/**
 * 関数の鍵(`name(正準な引数の型)`)と、型名の正準化。
 *
 * 期待スキーマ表・RPC の署名表・関数の実行権限の表・実装の範囲の表は、**同じこの 1 本**から鍵を作る
 * (製品は仕組みを import できないので、消費側は生成物の `key` で結合し、型名を自分で正規化しない)。
 * DB の側の層(`lib/sql`)に置くのは、実行権限の計画(`function-acl.ts`)も同じ綴りを使うからである。
 * 純関数であり throw しない。
 */

import type { DataFunctionDecl } from '../model/data/types.js';

/** 型名の別名 → `oidvectortypes`(`format_type`)が印字する正準名。DSL の型名は小文字の自由文なので、閉じた一覧ではなく**別名の表 + 素通し**である。 */
const TYPE_ALIASES: Readonly<Record<string, string>> = {
  int: 'integer',
  int4: 'integer',
  integer: 'integer',
  int8: 'bigint',
  bigint: 'bigint',
  int2: 'smallint',
  smallint: 'smallint',
  bool: 'boolean',
  boolean: 'boolean',
  float8: 'double precision',
  'double precision': 'double precision',
  float4: 'real',
  real: 'real',
  decimal: 'numeric',
  numeric: 'numeric',
  timestamptz: 'timestamp with time zone',
  'timestamp with time zone': 'timestamp with time zone',
  timestamp: 'timestamp without time zone',
  'timestamp without time zone': 'timestamp without time zone',
  timetz: 'time with time zone',
  'time with time zone': 'time with time zone',
  time: 'time without time zone',
  'time without time zone': 'time without time zone',
  varchar: 'character varying',
  'character varying': 'character varying',
  char: 'character',
  character: 'character',
  bpchar: 'character',
  float: 'double precision',
  varbit: 'bit varying',
  'bit varying': 'bit varying',
};

/**
 * 引数の型名 1 つを、PostgreSQL の正準名(`oidvectortypes` が印字する綴り)に直す。
 *
 * 全域である(DSL の型名の文法 `typeNameProblem` に合う綴りは全部通る): 空白は 1 つに畳み、小文字にし、`(n)` / `(p,s)` の修飾は
 * 落とし(関数の識別には効かない)、`[]` は保つ。別名の表に無い綴り(`text` / `uuid` / `jsonb` / `date` / `interval` など、別名を持たない型)は
 * そのまま素通しにする。**DSL は型名の閉じた一覧を持たないので、別名の表に無い別名を書いた製品は鍵が合わない** —— 表に足すのが直し方である。
 *
 * @param raw 仕様に書かれた型名
 */
export function canonicalTypeName(raw: string): string {
  const flat = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  const array = flat.endsWith('[]') ? '[]' : '';
  const unarrayed = array === '' ? flat : flat.slice(0, -2);
  // `float(p)` は精度で型が決まる(1〜24 は real、25 以上は double precision)。修飾を落とす前に読む。
  const precision = /^float\s*\((\d+)\)$/u.exec(unarrayed);
  if (precision !== null) return `${Number(precision[1]) <= 24 ? 'real' : 'double precision'}${array}`;
  const base = unarrayed.replace(/\s*\([^)]*\)/g, '').trim();
  // `interval day to second` などの区間の指定は、型としては `interval`。
  if (base.startsWith('interval ')) return `interval${array}`;
  return `${TYPE_ALIASES[base] ?? base}${array}`;
}

/** 引数の型の並びの正準形(`canonicalTypeName` を 1 つずつ)。 */
export function canonicalArgs(args: readonly string[]): readonly string[] {
  return args.map(canonicalTypeName);
}

/**
 * 関数の鍵(`name(引数の型の並び)`。引数の型は**正準名**(`oidvectortypes` と同じ綴り)で、`, ` でつなぐ)。
 * 期待スキーマ表・RPC の署名表の `key`・関数の実行権限の識別・実装の範囲の表の鍵は、どれもこの 1 本から作る。
 * 仕様の `args` は書かれた綴りのままなので、実 DB と照らす・生成物どうしを結合するのは `key` で行う(消費側は型名を正規化しない)。
 *
 * @param fn 関数の宣言(名前と引数の型だけを読む)
 */
export function functionKey(fn: Pick<DataFunctionDecl, 'name' | 'args'>): string {
  return `${fn.name}(${canonicalArgs(fn.args).join(', ')})`;
}
