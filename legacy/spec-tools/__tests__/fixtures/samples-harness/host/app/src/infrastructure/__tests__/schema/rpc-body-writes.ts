/**
 * RPC 本文(plpgsql / sql)から**書き込み・呼び出し・動的 SQL** を読む純関数(rpc-parity の目)。
 *
 * 仕様: docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md
 *       (`also_writes` / `self_writes` / `calls` / `dynamic_sql` / 外部キーの閉包 = T21)
 *
 * 字面の読み方の約束(どれも「読み落とした書き込みが緑で通る」を防ぐため):
 *
 *   - **大文字小文字を区別しない**(文字列リテラルの中身だけは書かれたまま残す)
 *   - **コメントを落とす**(`--` と `/* … *\/`。コメントの中の `delete from x` を書き込みと読まない)
 *   - **引用符つきの識別子を外す**(`public."t"` は `public.t`。小文字の単純な名前でないものは別の名前として、どの表とも一致しない字面にする)
 *   - 書き込みの形は `insert into` / `update [only]` / `delete from [only]` / `merge into` / `truncate [table] [only]`。
 *     CTE(`with x as (delete from …)`)の中も同じ字面なので拾う。`on conflict … do update` は直前の `insert` の表への更新
 *   - 行ロック(`for update`)は書き込みではない
 *   - 他の関数の呼び出し(`api.f(…)` / `public.f(…)`)と動的 SQL(`execute`)は、本文からは書き込み先が読めない。
 *     宣言(`calls` / `dynamic_sql`)と突き合わせ、宣言の無いものは「読めない」で赤にする
 *
 * DB にもファイルにも触れない(単体テスト: rpc-body-writes.unit.test.ts)。
 */

import 'server-only';
import { readLiteral } from './sql-literals';

/** 本文の書き込みの種類(scrub は本文では update)。 */
export type BodyWriteKind = 'insert' | 'update' | 'delete';

/** 本文を読める形にしたもの。 */
export interface ReadableBody {
  /** コメントを落とし、文字列リテラルの外を小文字にした本文(リテラルの中身は残す)。 */
  readonly code: string;
  /** さらに文字列リテラルの中身を空にした本文(キーワードと識別子だけを読む)。 */
  readonly bare: string;
}

/**
 * ドル引用符(`$$` / `$function$` / `$body$` …)の中身(関数本体)を取り出す。
 *
 * @param definition `pg_get_functiondef` の結果、または migration の `create function` 文
 * @returns 本体(引用符が見つからなければ空文字)
 */
export function functionBody(definition: string): string {
  const open = /\$([a-z_]*)\$/i.exec(definition);
  if (open === null) return '';
  const marker = open[0];
  const end = definition.lastIndexOf(marker);
  return end <= open.index ? '' : definition.slice(open.index + marker.length, end);
}

/**
 * コメントを落とし、文字列リテラルの外を小文字にする(リテラルの中は残し、`bare` では空にする)。
 * 文字列は `'…'` / `E'…'`(`\'`)/ 入れ子のドル引用符(`$tag$ … $tag$`。中身も同じ読み方)を 1 つの塊として読む(`./sql-literals`。点検 18 回目 A18-3)。
 *
 * @param body 関数本体
 * @returns 読める形の本文
 */
export function readableBody(body: string): ReadableBody {
  let code = '';
  let bare = '';
  let index = 0;
  while (index < body.length) {
    const char = body[index] ?? '';
    const next = body[index + 1] ?? '';
    if (char === '-' && next === '-') {
      const end = body.indexOf('\n', index);
      index = end === -1 ? body.length : end;
      continue;
    }
    if (char === '/' && next === '*') {
      const end = body.indexOf('*/', index + 2);
      index = end === -1 ? body.length : end + 2;
      code += ' ';
      bare += ' ';
      continue;
    }
    const literal = readLiteral(body, index, readableBody);
    if (literal !== null) {
      code += literal.code;
      bare += literal.bare;
      index = literal.end;
      continue;
    }
    code += char.toLowerCase();
    bare += char.toLowerCase();
    index += 1;
  }
  return { code, bare };
}

/** 表名の字面(`public.` は任意。直後が `.` なら別スキーマの名前の頭なので表と読まない)。 */
const TABLE = String.raw`(?:only\s+)?(?:public\.)?([a-z_][a-z_0-9]*)(?![a-z_0-9.])`;

/**
 * 行ロック・UPSERT の `update` を、表を名指す字面と取り違えないよう畳む
 * (`for update` は読み取りの行ロック、`do update` は直前の insert の表への書き込み)。merge の分岐の
 * `then update set` は表名を持たない(`set` を表名と読まない)。plpgsql の `if … then delete from t` は普通の書き込みである。
 */
function withoutLockClauses(bare: string): string {
  return bare.replace(/\bfor\s+(?:no\s+key\s+)?update\b/g, ' ').replace(/\bdo\s+update\b/g, ' do_update ');
}

/** merge の分岐(`when [not] matched … then insert / update / delete`)が行う書き込み。 */
const MERGE_BRANCH = /\bwhen\s+(?:not\s+)?matched\b[^;]*?\bthen\s+(insert|update|delete)\b/g;

/** 文の終わり(`;` か本文の終わり)までを切り出す。 */
function statementFrom(bare: string, start: number): string {
  const end = bare.indexOf(';', start);
  return bare.slice(start, end === -1 ? bare.length : end);
}

/** 表 → 種類の写像に 1 件足す。 */
function add(written: Map<string, Set<BodyWriteKind>>, table: string, kind: BodyWriteKind): void {
  written.set(table, (written.get(table) ?? new Set<BodyWriteKind>()).add(kind));
}

/**
 * 本文が書き込む public の表と、表ごとの書き込みの種類。
 *
 * @param body 読める形の本文
 * @returns 表 → 種類(`truncate … cascade` を見たら `truncateCascade` が立つ)
 */
export function writtenKinds(body: ReadableBody): { readonly written: ReadonlyMap<string, ReadonlySet<BodyWriteKind>>; readonly truncateCascade: boolean } {
  const text = withoutLockClauses(body.bare);
  const written = new Map<string, Set<BodyWriteKind>>();
  for (const match of text.matchAll(new RegExp(String.raw`\binsert\s+into\s+${TABLE}`, 'g'))) {
    const table = match[1];
    if (table === undefined) continue;
    add(written, table, 'insert');
    if (/\bon\s+conflict\b[\s\S]*\bdo_update\b/.test(statementFrom(text, match.index))) add(written, table, 'update');
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bupdate\s+${TABLE}`, 'g'))) {
    if (match[1] !== undefined && match[1] !== 'set') add(written, match[1], 'update');
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bdelete\s+from\s+${TABLE}`, 'g'))) {
    if (match[1] !== undefined) add(written, match[1], 'delete');
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bmerge\s+into\s+${TABLE}`, 'g'))) {
    const table = match[1];
    if (table === undefined) continue;
    const statement = statementFrom(text, match.index);
    const kinds = [...statement.matchAll(MERGE_BRANCH)].map((branch) => branch[1] as BodyWriteKind);
    for (const kind of kinds.length === 0 ? (['insert', 'update', 'delete'] as const) : kinds) add(written, table, kind);
  }
  let truncateCascade = false;
  for (const match of text.matchAll(/\btruncate\s+(?:table\s+)?([^;]*)/g)) {
    const clause = match[1] ?? '';
    if (/\bcascade\b/.test(clause)) truncateCascade = true;
    const names = clause.split(/\b(?:restart|continue|cascade|restrict)\b/)[0] ?? '';
    for (const part of names.split(',')) {
      const name = /^\s*(?:only\s+)?(?:public\.)?([a-z_][a-z_0-9]*)\s*$/.exec(part)?.[1];
      if (name !== undefined) add(written, name, 'delete');
    }
  }
  return { written, truncateCascade };
}

/** `set` 句の列を、括弧の深さ 0 の `,` で割って左辺の識別子を集める。 */
export function assignedIdentifiers(clause: string): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of clause) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts.flatMap((part) => {
    const lhs = part.split('=')[0] ?? '';
    return [...lhs.matchAll(/[a-z_][a-z_0-9]*/g)].map((match) => match[0]);
  });
}

/** `set` から句の終わり(深さ 0 の where / from / returning / `;`)までを切り出す。 */
export function setClause(text: string, start: number): string {
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (char === '(') depth += 1;
    if (char === ')') {
      if (depth === 0) return text.slice(start, index);
      depth -= 1;
    }
    if (char === ';' && depth === 0) return text.slice(start, index);
    if (depth === 0 && /^\s(?:where|from|returning)\b/.test(text.slice(index, index + 11))) return text.slice(start, index);
  }
  return text.slice(start);
}

/**
 * 表ごとに、`update … set` で書き換える列(UPSERT の `do update set` は直前の `insert` の表)。
 *
 * @param body 読める形の本文
 * @returns 表 → 列
 */
export function assignedColumns(body: ReadableBody): ReadonlyMap<string, ReadonlySet<string>> {
  const text = withoutLockClauses(body.bare);
  const result = new Map<string, Set<string>>();
  const put = (table: string, columns: readonly string[]): void => {
    const set = result.get(table) ?? new Set<string>();
    for (const column of columns) set.add(column);
    result.set(table, set);
  };
  for (const match of text.matchAll(new RegExp(String.raw`\bupdate\s+${TABLE}(?:\s+(?:as\s+)?(?!set\b)[a-z_][a-z_0-9]*)?\s+set\s`, 'g'))) {
    if (match[1] !== undefined) put(match[1], assignedIdentifiers(setClause(text, match.index + match[0].length)));
  }
  for (const match of text.matchAll(new RegExp(String.raw`\binsert\s+into\s+${TABLE}`, 'g'))) {
    const statement = statementFrom(text, match.index);
    const upsert = /\bdo_update\s+set\s/.exec(statement);
    if (match[1] !== undefined && upsert !== null) put(match[1], assignedIdentifiers(setClause(statement, upsert.index + upsert[0].length)));
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bmerge\s+into\s+${TABLE}`, 'g'))) {
    const statement = statementFrom(text, match.index);
    for (const branch of statement.matchAll(/\bthen\s+update\s+set\s/g)) {
      if (match[1] !== undefined) put(match[1], assignedIdentifiers(setClause(statement, branch.index + branch[0].length)));
    }
  }
  return result;
}

/**
 * 本文が呼ぶ他の関数を `{スキーマ}.{名前}` で返す(重複なし・辞書順。括弧の前の空白も呼び出し。`insert into public.t (…)` の列の並び・定義の頭
 * `function api.f(`・注釈と文字列の中は数えない)。**呼び出しの見つけ方の持ち主はここ**(掴む順の走査の差し込みと呼ばれていることの確かめも呼ぶ。D26h-5)。
 */
export function calledQualified(body: ReadableBody): readonly string[] {
  const calls = [...body.bare.matchAll(/(\binto\s+|\bfunction\s+)?\b(api|public)\.([a-z_][a-z_0-9]*)\s*\(/g)].filter((match) => match[1] === undefined);
  return [...new Set(calls.map((match) => `${match[2] ?? ''}.${match[3] ?? ''}`))].sort();
}

/** 本文が呼ぶ他の関数の名前(スキーマを落とす。重複なし・辞書順。見つけ方は {@link calledQualified})。 */
export function calledFunctions(body: ReadableBody): readonly string[] {
  return [...new Set(calledQualified(body).map((name) => name.slice(name.indexOf('.') + 1)))].sort();
}

/**
 * 本文が動的 SQL(`execute`)を使うか(トリガの `execute function` の字面は除く)。
 *
 * @param body 読める形の本文
 * @returns 使うなら true
 */
export function usesDynamicSql(body: ReadableBody): boolean {
  return /\bexecute\b(?!\s+(?:function|procedure)\b)/.test(body.bare);
}

/**
 * 本文に文字列リテラル `'{text}'` があるか(効果 ID の目印。コメントの中は数えない)。
 *
 * @param body 読める形の本文
 * @param text 探す字面
 * @returns あれば true
 */
export function hasLiteral(body: ReadableBody, text: string): boolean {
  return body.code.includes(`'${text}'`);
}

/** 外部キー 1 本(参照する側 → 参照される側と、on delete の挙動。`pg_constraint.confdeltype` の 1 文字)。 */
export interface ForeignKeyEdge {
  readonly child: string;
  readonly parent: string;
  /** `a` = no action / `r` = restrict / `c` = cascade / `n` = set null / `d` = set default。 */
  readonly onDelete: string;
}

/**
 * 削除から外部キーを辿って、暗黙に起きる書き込み(cascade = delete・set null / default = update)を求める。
 *
 * @param deleted 本文が消す表
 * @param edges 実 DB の外部キー
 * @param truncateCascade `truncate … cascade` があるか(on delete に依らず参照する表を全部消す)
 * @returns 表 → 種類
 */
export function impliedWrites(
  deleted: readonly string[],
  edges: readonly ForeignKeyEdge[],
  truncateCascade = false,
): ReadonlyMap<string, ReadonlySet<BodyWriteKind>> {
  const result = new Map<string, Set<BodyWriteKind>>();
  const visited = new Set(deleted);
  const queue = [...deleted];
  while (queue.length > 0) {
    const parent = queue.shift();
    if (parent === undefined) break;
    for (const edge of edges.filter((candidate) => candidate.parent === parent)) {
      const kind: BodyWriteKind | null = truncateCascade || edge.onDelete === 'c' ? 'delete' : edge.onDelete === 'n' || edge.onDelete === 'd' ? 'update' : null;
      if (kind === null) continue;
      add(result, edge.child, kind);
      if (kind === 'delete' && !visited.has(edge.child)) {
        visited.add(edge.child);
        queue.push(edge.child);
      }
    }
  }
  return result;
}
