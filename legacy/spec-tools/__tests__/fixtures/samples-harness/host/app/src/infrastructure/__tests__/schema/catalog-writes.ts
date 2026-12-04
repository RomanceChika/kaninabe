/**
 * **カタログの全部の関数が、どの表のどの列を書くか**を読む純関数(点検 17 回目 A17-2・A17-3。2 つの閉じた表の共通の読み方)。
 *
 * 使うのは公開面の閉じた表と、書き込みの道の閉じた表である。
 * 以前は 2 つが別々に `pg_proc` を引き、公開面は `public` / `api` だけ・受諾の道は全スキーマを読んでいた。ここは母集合と読み方を 1 つにする:
 *
 *   - **母集合** = `CATALOG_FUNCTIONS_SQL`(システムのスキーマを除く全部のスキーマの関数と手続き。拡張の持ち物だけを除く。カタログの事実で決める)
 *   - **表の名前** = スキーマ付きで読む。引用符つきの識別子(`"public"."t"`)は外して読み、修飾の無い名前は関数の `search_path` の全部(無ければ `public`)に当てる。
 *     ビューへの書き込みは、カタログのビューの基表(`view_table_usage`)へ読み替える(更新できるビュー経由の書き込み)
 *   - **列** = `update … set`・`insert into t [as x] (列…)`(列の並びが無い insert は全部の列)・UPSERT と merge の分岐・
 *     トリガの `new.{列} :=` / `new.{列} =` / `into new.{列}`(`new` 全体への代入は全部の列)
 *
 * **読めないものは赤にする(黙って飛ばさない)**:
 *
 *   - 言語が plpgsql / sql でない関数・本文を取り出せない関数(`begin atomic` など) → `unreadable`
 *   - 小文字の単純な名前でない引用符つきの識別子は別の名前(Postgres は引用符の中の大文字小文字を区別する)なので、どの表とも一致しない字面に置き換える
 *   - 本文の中の入れ子のドル引用符(`$q$ … $q$`)は文字列なので、書き込みとしても識別子としても読まない。`execute` で実行すれば下の動的 SQL に入る
 *   - 動的 SQL(`execute`)は書き込み先が読めないので、本文(文字列の中を含む)に名前が出る表の全部の列を書くと読む
 *
 * DB にもファイルにも触れない(単体テスト: catalog-writes.unit.test.ts)。
 *
 * @oversize 1 つの読み方(関数の本文 → 表と列ごとの書き込み)を、問い合わせ・本文の読み・3 つの問い(書くか・列を書くか・作成の後に
 *   書き換えるか)で共有する 1 つの写像である(点検 20 回目の後 11-06 に「作成の後に書き換える列」の問いを足した)。
 * @split-review 問いを別ファイルへ出す案を検討したが、問いは読みの内部(`Writes` の欄・動的 SQL の言及)に依るので、読みと問いを
 *   割ると読みの形が 2 か所に漏れる。1 本のままにした。
 */

import 'server-only';
import { QUOTED_OTHER, quotedEnd, startsEString } from './sql-literals';
import { assignedIdentifiers, readableBody, setClause, usesDynamicSql, type BodyWriteKind } from './rpc-body-writes';

/**
 * 母集合の問い合わせ(2 つの閉じた表が同じものを使う)。システムのスキーマ(`pg_catalog` / `information_schema` / `pg_*`)と拡張の持ち物だけを除く。
 * 行の形は {@link CatalogFunction} と同じ名前の列。
 */
export const CATALOG_FUNCTIONS_SQL = `
  select n.nspname as schema, p.proname as name, l.lanname as language, pg_get_functiondef(p.oid) as definition,
         (select array_agg(distinct tn.nspname || '.' || c.relname order by tn.nspname || '.' || c.relname)
            from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace tn on tn.oid = c.relnamespace
           where t.tgfoid = p.oid and not t.tgisinternal) as "triggerTables",
         (select bool_or((t.tgtype & 16) <> 0) from pg_trigger t where t.tgfoid = p.oid and not t.tgisinternal) as "triggerOnUpdate",
         (select substr(cfg, 13) from unnest(p.proconfig) as cfg where cfg like 'search_path=%' limit 1) as "searchPath"
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    join pg_language l on l.oid = p.prolang
   where p.prokind in ('f', 'p')
     and n.nspname not in ('pg_catalog', 'information_schema')
     and n.nspname !~ '^pg_'
     and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
   order by n.nspname, p.proname, p.oid`;

/** ビュー → 基表の問い合わせ(システムのスキーマを除く全部)。 */
export const VIEW_BASES_SQL = `
  select view_schema || '.' || view_name as view, table_schema || '.' || table_name as base
    from information_schema.view_table_usage
   where view_schema not in ('pg_catalog', 'information_schema') and view_schema !~ '^pg_'`;

/** カタログの関数 1 本(`CATALOG_FUNCTIONS_SQL` の 1 行)。 */
export interface CatalogFunction {
  readonly schema: string;
  readonly name: string;
  readonly language: string;
  /** `pg_get_functiondef` の結果。 */
  readonly definition: string;
  /** この関数を発火するトリガの表(スキーマ付き)。 */
  readonly triggerTables: readonly string[] | null;
  /** この関数を発火するトリガのどれかが更新で発火するか(`tgtype` の UPDATE の桁。トリガでなければ null。省略は発火する側に倒す)。 */
  readonly triggerOnUpdate?: boolean | null;
  /** `proconfig` の `search_path`(無ければ null)。 */
  readonly searchPath: string | null;
}

/** 表 1 つへの書き込み(列は名前の集合か、全部)。 */
export interface TableWrite {
  readonly kinds: ReadonlySet<BodyWriteKind>;
  readonly columns: ReadonlySet<string> | 'all';
  /** 作成の後に書き換える列(`update … set`・UPSERT と merge の更新の分岐・更新で発火するトリガの `new.{列}` への代入)。 */
  readonly updated: ReadonlySet<string> | 'all';
}

/** 関数 1 本を読んだ結果。 */
export type FunctionReading =
  | { readonly readable: true; readonly full: string; readonly writes: ReadonlyMap<string, TableWrite>; readonly dynamic: boolean; readonly code: string; readonly bare: string }
  | { readonly readable: false; readonly full: string; readonly reason: string };

/** ドル引用符の本体(`functionBody` と同じ。無ければ null)。 */
function dollarBody(definition: string): string | null {
  const open = /\$([a-z_]*)\$/i.exec(definition);
  if (open === null) return null;
  const end = definition.lastIndexOf(open[0]);
  return end <= open.index ? null : definition.slice(open.index + open[0].length, end);
}

/** 小文字の単純な名前でない引用符つきの識別子の置き換え(どの表の名前とも一致しない字面)。 */
export const OTHER_QUOTED_NAME = QUOTED_OTHER;

/**
 * 引用符つきの識別子を外す(文字列・コメント・入れ子のドル引用符の中は触らない)。
 *
 * 小文字の単純な名前(`"public"` / `"items"`)は引用符を外して普通の名前として読む。それ以外(`"Items"`・`"it ems"`)は
 * Postgres では**別の名前**(引用符の中は大文字小文字を区別する)なので、どの小文字の表の名前とも一致しない字面 {@link OTHER_QUOTED_NAME} に置き換える。
 *
 * @param body 関数本体(書かれたまま)
 * @returns 置き換えた本体
 */
export function unquoteIdentifiers(body: string): string {
  let out = '';
  let index = 0;
  while (index < body.length) {
    const char = body[index] ?? '';
    const next = body[index + 1] ?? '';
    let end = index + 1;
    if (char === '-' && next === '-') {
      end = body.indexOf('\n', index);
      if (end === -1) end = body.length;
    } else if (char === '/' && next === '*') {
      end = body.indexOf('*/', index + 2);
      end = end === -1 ? body.length : end + 2;
    } else if (char === "'" || startsEString(body, index)) {
      end = quotedEnd(body, char === "'" ? index : index + 1, char !== "'");
    } else if (char === '$' && /^\$[a-zA-Z_]*\$/.test(body.slice(index))) {
      const tag = /^\$[a-zA-Z_]*\$/.exec(body.slice(index))?.[0] ?? '$$';
      end = body.indexOf(tag, index + tag.length);
      end = end === -1 ? body.length : end + tag.length;
    } else if (char === '"') {
      const close = body.indexOf('"', index + 1);
      const name = body.slice(index + 1, close === -1 ? body.length : close);
      out += /^[a-z_][a-z_0-9]*$/.test(name) ? name : OTHER_QUOTED_NAME;
      index = close === -1 ? body.length : close + 1;
      continue;
    }
    out += body.slice(index, end);
    index = end;
  }
  return out;
}

/** 修飾の無い名前を当てるスキーマ(`search_path` の全部。`$user` と pg_catalog / pg_temp は除く。空なら public)。 */
export function searchSchemas(searchPath: string | null): readonly string[] {
  const listed = (searchPath ?? '"$user", public')
    .split(',')
    .map((part) => part.trim().replace(/^"|"$/g, ''))
    .filter((part) => part !== '' && part !== '$user' && part !== 'pg_catalog' && part !== 'pg_temp');
  return listed.length === 0 ? ['public'] : listed;
}

/** 表の字面(スキーマは任意。直後が名前の続きか `.` なら読まない)。 */
const REF = String.raw`(?:only\s+)?(?:([a-z_][a-z_0-9]*)\.)?([a-z_][a-z_0-9]*)(?![a-z_0-9.])`;

/** plpgsql の文の頭(ここに続く `new.{列} =` は比較でなく代入)。 */
const STATEMENT_HEAD = String.raw`(?:^|;|\bbegin\b|\bthen\b|\belse\b|\bloop\b)\s*`;

/** 行ロックと UPSERT の `update` を畳む(`rpc-body-writes.ts` と同じ)。 */
function folded(bare: string): string {
  return bare.replace(/\bfor\s+(?:no\s+key\s+)?update\b/g, ' ').replace(/\bdo\s+update\b/g, ' do_update ');
}

/** 文の終わりまで。 */
function statementFrom(text: string, start: number): string {
  const end = text.indexOf(';', start);
  return text.slice(start, end === -1 ? text.length : end);
}

/** 書き込みを足していく器。 */
class Writes {
  readonly map = new Map<string, { kinds: Set<BodyWriteKind>; columns: Set<string> | 'all'; updated: Set<string> | 'all' }>();

  /** `updates` は作成の後の書き換えか(`update` の文・更新の分岐・更新で発火するトリガの代入)。既定は種類が update のとき。 */
  add(tables: readonly string[], kind: BodyWriteKind | null, columns: readonly string[] | 'all', updates = kind === 'update'): void {
    for (const table of tables) {
      const entry = this.map.get(table) ?? { kinds: new Set<BodyWriteKind>(), columns: new Set<string>(), updated: new Set<string>() };
      if (kind !== null) entry.kinds.add(kind);
      if (columns === 'all') entry.columns = 'all';
      else if (entry.columns !== 'all') for (const column of columns) entry.columns.add(column);
      if (updates) {
        if (columns === 'all') entry.updated = 'all';
        else if (entry.updated !== 'all') for (const column of columns) entry.updated.add(column);
      }
      this.map.set(table, entry);
    }
  }
}

/** 行を作成の後に書き換える分岐 1 つ(`update … set`・UPSERT の `do update set`・merge の `then update set`)。 */
export interface UpdateBranch {
  /** 書いたスキーマ(修飾が無ければ undefined)。 */
  readonly schema: string | undefined;
  readonly table: string;
  /** `set` の後ろの代入の並び(`where` / `from` / `returning` / 文の終わりまで)。 */
  readonly clause: string;
}

/**
 * 本文(小文字・注釈を外したもの)の中の、行を**作成の後に書き換える**分岐の全部。
 *
 * 書き換えの読み方の本体はここ 1 か所である —— 関数の書き込みの読み(`readFunction`)と、消去済みを指す行の個人列の凍結の
 * 見張り(`erased-link.ts`)が同じものを呼ぶ(点検 21 回目 A21-4。凍結の見張りが素の `update` しか数えず、UPSERT と merge の
 * 更新の分岐を見落としていた)。
 *
 * @param source 本文(小文字)
 * @returns 分岐の並び(UPSERT → update → merge の順)
 */
export function updateBranches(source: string): readonly UpdateBranch[] {
  const text = folded(source);
  const out: UpdateBranch[] = [];
  for (const match of text.matchAll(new RegExp(String.raw`\binsert\s+into\s+${REF}`, 'g'))) {
    const statement = statementFrom(text, match.index);
    const upsert = /\bdo_update\s+set\s/.exec(statement);
    if (upsert !== null) out.push({ schema: match[1], table: match[2] ?? '', clause: setClause(statement, upsert.index + upsert[0].length) });
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bupdate\s+${REF}(?:\s+(?:as\s+)?(?!set\b)[a-z_][a-z_0-9]*)?\s+set\s`, 'g'))) {
    if (match[2] === 'set') continue;
    out.push({ schema: match[1], table: match[2] ?? '', clause: setClause(text, match.index + match[0].length) });
  }
  for (const match of text.matchAll(new RegExp(String.raw`\bmerge\s+into\s+${REF}`, 'g'))) {
    const statement = statementFrom(text, match.index);
    for (const branch of statement.matchAll(/\bthen\s+update\s+set\s/g)) {
      out.push({ schema: match[1], table: match[2] ?? '', clause: setClause(statement, branch.index + branch[0].length) });
    }
  }
  return out;
}

/**
 * 関数 1 本を読む。
 *
 * @param fn カタログの関数
 * @param viewBases ビュー → 基表(スキーマ付き)
 * @returns 書き込み(読めなければ理由)
 */
export function readFunction(fn: CatalogFunction, viewBases: ReadonlyMap<string, readonly string[]>): FunctionReading {
  const full = `${fn.schema}.${fn.name}`;
  if (fn.language !== 'plpgsql' && fn.language !== 'sql') return { readable: false, full, reason: `言語 ${fn.language} の本文は読めません` };
  const body = dollarBody(fn.definition);
  if (body === null) return { readable: false, full, reason: 'ドル引用符の本文を取り出せません(begin atomic など)' };
  const readable = readableBody(unquoteIdentifiers(body));
  // 入れ子のドル引用符の中身は文字列(書き込みとして読まない。動的 SQL の判定と名前の言及は code と元の bare で見る)。
  const bare = readable.bare.replace(/\$([a-z_][a-z0-9_]*)?\$[\s\S]*?\$\1\$/g, "''");
  const text = folded(bare);
  const schemas = searchSchemas(fn.searchPath);
  const resolve = (schema: string | undefined, name: string): readonly string[] => {
    const direct = schema === undefined ? schemas.map((candidate) => `${candidate}.${name}`) : [`${schema}.${name}`];
    const out = new Set<string>();
    const queue = [...direct];
    while (queue.length > 0) {
      const next = queue.shift() ?? '';
      if (out.has(next)) continue;
      out.add(next);
      queue.push(...(viewBases.get(next) ?? []));
    }
    return [...out];
  };
  const writes = new Writes();
  for (const match of text.matchAll(new RegExp(String.raw`\binsert\s+into\s+${REF}(?:\s+as\s+[a-z_][a-z_0-9]*)?\s*(\()?`, 'g'))) {
    const tables = resolve(match[1], match[2] ?? '');
    // 列の並び(`(` の直後から対の `)` まで)。並びが無ければ全部の列。`insert into t (select …)` の副問い合わせは並びではない。
    const listed = match[3] === undefined ? null : (/^\(([^()]*)\)/.exec(text.slice(match.index + match[0].length - 1))?.[1] ?? null);
    const columns = listed === null || /\bselect\b/.test(listed) ? 'all' : listed.split(',').map((column) => column.trim()).filter((column) => column !== '');
    writes.add(tables, 'insert', columns === 'all' || columns.length === 0 ? 'all' : columns);
  }
  for (const branch of updateBranches(text)) writes.add(resolve(branch.schema, branch.table), 'update', assignedIdentifiers(branch.clause));
  for (const match of text.matchAll(new RegExp(String.raw`\bdelete\s+from\s+${REF}`, 'g'))) writes.add(resolve(match[1], match[2] ?? ''), 'delete', []);
  for (const match of text.matchAll(new RegExp(String.raw`\bmerge\s+into\s+${REF}`, 'g'))) {
    const tables = resolve(match[1], match[2] ?? '');
    const statement = statementFrom(text, match.index);
    writes.add(tables, null, []);
    for (const branch of statement.matchAll(/\bthen\s+insert\b\s*(\(([^)]*)\))?/g)) writes.add(tables, 'insert', branch[2] === undefined ? 'all' : branch[2].split(',').map((column) => column.trim()));
    if (/\bthen\s+delete\b/.test(statement)) writes.add(tables, 'delete', []);
  }
  for (const match of text.matchAll(/\btruncate\s+(?:table\s+)?([^;]*)/g)) {
    const names = (match[1] ?? '').split(/\b(?:restart|continue|cascade|restrict)\b/)[0] ?? '';
    for (const part of names.split(',')) {
      const name = /^\s*(?:only\s+)?(?:([a-z_][a-z_0-9]*)\.)?([a-z_][a-z_0-9]*)\s*$/.exec(part);
      if (name !== null) writes.add(resolve(name[1], name[2] ?? ''), 'delete', []);
    }
  }
  const triggerTables = (fn.triggerTables ?? []).flatMap((table) => resolve(table.slice(0, table.indexOf('.')), table.slice(table.indexOf('.') + 1)));
  if (triggerTables.length > 0) {
    // `:=` はどこでも代入。`=` は文の頭のときだけ代入(`if new.x = …` は比較)。
    const assigned = [
      ...text.matchAll(/\bnew\.([a-z_][a-z_0-9]*)\s*:=/g),
      ...text.matchAll(new RegExp(String.raw`${STATEMENT_HEAD}new\.([a-z_][a-z_0-9]*)\s*=`, 'g')),
      ...text.matchAll(/\binto\s+(?:strict\s+)?(?:[a-z_][a-z_0-9.]*\s*,\s*)*new\.([a-z_][a-z_0-9]*)/g),
    ].map((match) => match[1] ?? '');
    // 代入は、トリガが更新で発火するときだけ作成の後の書き換えに数える(挿入だけのトリガの代入は作成の値)。
    const onUpdate = fn.triggerOnUpdate !== false;
    writes.add(triggerTables, null, assigned, onUpdate);
    if (/\bnew\s*:=/.test(text) || new RegExp(String.raw`${STATEMENT_HEAD}new\s*=`).test(text) || /\binto\s+(?:strict\s+)?new\b(?!\.)/.test(text)) writes.add(triggerTables, null, 'all', onUpdate);
  }
  return { readable: true, full, writes: writes.map, dynamic: usesDynamicSql(readable), code: readable.code, bare };
}

/** 動的 SQL の本文に表の名前(スキーマを除いた名前)が出るか(文字列の中を含む)。 */
function dynamicMentions(reading: Extract<FunctionReading, { readable: true }>, table: string): boolean {
  const name = table.slice(table.indexOf('.') + 1);
  return reading.dynamic && new RegExp(String.raw`\b${name}\b`).test(reading.code);
}

/**
 * 関数が表(スキーマ付き)を書くか。読めない関数は書く側に数える(黙って飛ばさない)。
 *
 * @param reading 読んだ結果
 * @param table スキーマ付きの表
 * @param kind 種類を問うなら(動的 SQL と読めない関数は全部の種類)
 * @returns 書くなら true
 */
export function writesTable(reading: FunctionReading, table: string, kind?: BodyWriteKind): boolean {
  if (!reading.readable) return true;
  if (dynamicMentions(reading, table)) return true;
  const entry = reading.writes.get(table);
  if (entry === undefined) return false;
  return kind === undefined || entry.kinds.has(kind);
}

/**
 * 関数が表(スキーマ付き)の列を書くか。読めない関数・動的 SQL で名前が出る関数・列の並びの無い insert は書く側に数える。
 *
 * @param reading 読んだ結果
 * @param table スキーマ付きの表
 * @param column 列
 * @returns 書くなら true
 */
export function writesColumnOf(reading: FunctionReading, table: string, column: string): boolean {
  if (!reading.readable) return true;
  if (dynamicMentions(reading, table)) return true;
  const columns = reading.writes.get(table)?.columns;
  return columns === 'all' || columns?.has(column) === true;
}

/**
 * 関数が表(スキーマ付き)の列を**作成の後に**書き換えるか(`update … set`・UPSERT と merge の更新の分岐・更新で発火するトリガの代入)。
 * 読めない関数・動的 SQL で名前が出る関数は書き換える側に数える(掴む順の判定の前提の見張り。lock-order-parity)。
 *
 * @param reading 読んだ結果
 * @param table スキーマ付きの表
 * @param column 列
 * @returns 書き換えるなら true
 */
export function updatesColumnOf(reading: FunctionReading, table: string, column: string): boolean {
  if (!reading.readable) return true;
  if (dynamicMentions(reading, table)) return true;
  const updated = reading.writes.get(table)?.updated;
  return updated === 'all' || updated?.has(column) === true;
}

/** 本文が書き込む表の種類(スキーマ付き。読めない関数は空)。 */
export function writtenKindsOf(reading: FunctionReading, table: string): readonly BodyWriteKind[] {
  if (!reading.readable) return [];
  return [...(reading.writes.get(table)?.kinds ?? [])].sort();
}

/** ビュー → 基表の行を写像にする。 */
export function viewBaseMap(rows: readonly { readonly view: string; readonly base: string }[]): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();
  for (const { view, base } of rows) map.set(view, [...(map.get(view) ?? []), base]);
  return map;
}
