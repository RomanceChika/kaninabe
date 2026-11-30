/**
 * T12 の手書きの土台(`hand_written_base`)の接地の指摘の組み立て(`t12-surface-base-declared.ts` が呼ぶ)。
 *
 * 判定そのものはそちら。ここは指摘の文言(名前・直し方・反例)と、ファイルが作るものごとの連番の指摘を持つ。
 */

import type { Finding } from '../../kernel/finding.js';
import type { SourceLocation } from '../../model/types.js';
import { migrationsNotAfter } from './t12-surface-base.js';
import type { SchemaMigration } from './t12-surface-schema-migrations.js';
import { t12Finding } from './t12-surface-views.js';

/** 一覧の 1 ファイル(名前と、指摘の位置)。 */
export interface ListedFile {
  readonly migration: string;
  readonly at: SourceLocation;
}

/** 一覧の 1 ファイルが作るもの(スキーマか・土台の関数のどれか)。 */
export interface Creation {
  readonly file: ListedFile;
  readonly schema: boolean;
  readonly functions: readonly string[];
}

/**
 * ファイルが作るものごとに連番を見る: スキーマは、スキーマを要るどの生成 migration よりも前。土台の関数は、**作成時にそれを要る**生成 migration
 * (`needs`。ビルダーの隣の宣言が正)より前 —— `create policy` と `language sql` は作成時に名前を解決するが、plpgsql の本体は実行時なので、
 * 適用済みの RPC を採番し直さずに、後から足りない関数を新しいファイルで足せる。作るものごとに 1 件(遅れている相手は一番早い 1 本を名指す)。
 */
export function lateFindings(entry: Creation, schema: string, needing: readonly SchemaMigration[]): Finding[] {
  const pieces = [
    ...(entry.schema ? [{ phrase: `公開スキーマ ${schema} `, entries: needing, need: '公開スキーマを要る生成 migration' }] : []),
    ...entry.functions.map((name) => ({
      phrase: ` ${schema}.${name}() `,
      entries: needing.filter((candidate) => candidate.needs.includes(name)),
      need: '作成時にそれを呼ぶ生成 migration',
    })),
  ];
  return pieces.flatMap((piece) => {
    const earlier = migrationsNotAfter(entry.file.migration, piece.entries);
    const first = earlier[0];
    if (first === undefined) return [];
    return [
      t12Finding({
        message:
          `hand_written_base の migration ${entry.file.migration} が ${first.migration}(${first.origin})より後に当たります` +
          `(このファイルは${piece.phrase}を作る。${piece.need} ${earlier.length} 本より前でなければならない)`,
        location: entry.file.at,
        suggestion:
          `${entry.file.migration} の連番を ${first.migration} より小さくする。適用済みの migration の名前は動かせないので、` +
          '未適用の足りない関数のファイルなら連番を前に採り直し、適用済みなら、遅れている生成 migration(未適用のもの)を後ろへ採り直す',
        counterexample: { migration: entry.file.migration, after: first.migration, origin: first.origin, count: String(earlier.length) },
      }),
    ];
  });
}

/** 一覧のファイルが生成 migration の名前。 */
export function clashing(file: ListedFile, generated: string): Finding {
  return t12Finding({
    message: `hand_written_base の migration ${file.migration} は生成 migration(${generated})の名前です`,
    location: file.at,
    suggestion:
      '手書きの土台は、生成物とは別のファイルである(同じファイルを生成物と手書きの両方にはできない)。' +
      'スキーマや土台の関数を作る手書きの migration の名前を書く',
    counterexample: { migration: file.migration, generated },
  });
}

/** 一覧のファイルが置き場に無い。 */
export function absent(file: ListedFile, dir: string): Finding {
  return t12Finding({
    message: `hand_written_base の migration ${file.migration} が migration の置き場(${dir})にありません`,
    location: file.at,
    suggestion:
      `${dir} に ${file.migration} を置く(綴り違いなら宣言を直す)。` +
      '手書きの土台が本当に無いなら、surface_base_migration を宣言して土台を生成物にする',
    counterexample: { migration: file.migration, dir },
  });
}

/** 和集合に土台の関数が足りない。 */
export function missingFunction(schema: string, name: string, at: SourceLocation): Finding {
  return t12Finding({
    message: `hand_written_base の migrations が土台の関数 ${schema}.${name}() を作っていません`,
    location: at,
    suggestion:
      `migrations のどれかの最上位に \`create [or replace] function ${schema}.${name}()\` を書く(スキーマ修飾した名前が要る。` +
      `生成 migration は ${schema}.actor_id() / ${schema}.is_end_user() / ${schema}.session_alive() を呼ぶ。無いと空の DB に当てた時点で落ちる)。` +
      '適用済みのファイルは書き換えず、足りない関数を新しい手書きの migration で足して migrations に並べる。' +
      'ドル引用・文字列・コメントの中の create function は数えない',
    counterexample: { function: `${schema}.${name}` },
  });
}

/** 一覧のファイルがスキーマも土台の関数も作らない。 */
export function idle(file: ListedFile, schema: string): Finding {
  return t12Finding({
    message: `hand_written_base の migration ${file.migration} は公開スキーマも土台の関数も作っていません`,
    location: file.at,
    suggestion:
      `一覧は土台を成すファイルだけを並べる場所である。このファイルが ${schema} のスキーマか土台の関数を(最上位の文として)作るなら、` +
      'スキーマ修飾した create を確かめる。作らないなら一覧から外す',
    counterexample: { migration: file.migration, schema },
  });
}

/** 和集合が公開スキーマを作っていない。 */
export function missingSchema(schema: string, at: SourceLocation): Finding {
  return t12Finding({
    message: `hand_written_base の migrations が公開スキーマ ${schema} を作っていません(create schema … ${schema} がありません)`,
    location: at,
    suggestion:
      `migrations のどれかの最上位に \`create schema … ${schema}\` が無いと、土台は実際には無い。` +
      'スキーマを作る手書きの migration を並べるか、surface_base_migration を宣言して土台を生成物にする' +
      '(最上位の文だけ数える: コメント・文字列・ドル引用の中の create schema は数えない)',
    counterexample: { schema },
  });
}
