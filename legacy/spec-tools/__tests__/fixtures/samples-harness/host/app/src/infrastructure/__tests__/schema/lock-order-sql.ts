/**
 * 掴む順の走査(`lock-order.ts`)が使う **SQL の字面の読み方**(純関数。DB にもファイルにも触れない)。
 *
 * 字句(コメント・文字列・文の区切り)・`update … set` の代入・`insert` が入れる値・`where` の等式・トリガの本文の先頭の門だけを持つ。
 * 読めない形は null / false / 空を返し、呼ぶ側が「掴む・発火する・覆えない」側に倒す(黙って掴みを減らさない)。
 *
 * **字句は文字列を見てから切る**(点検 19 回目 A19-2)。以前は `--` を文字列の中でもコメントとして消し、`;` を文字列の中でも
 * 文の区切りにしていた —— `raise notice 'a -- b'; update public.entries …` の後ろの書き込みが消えた。
 */

import 'server-only';
import { quotedEnd, startsEString } from './sql-literals';

/** トリガが発火する書き込みの種類。 */
export type WriteEvent = 'insert' | 'update' | 'delete';

/**
 * トリガの本文の先頭の門(`if new.{列} <> '{値}' then return new; end if;` か `if new.{列} not in ('{値}', …) then return new; end if;`。
 * 真偽の欄は引用符の無い `true` / `false` も門として読む —— 生成した条件のトリガが、自表の真偽の欄だけで条件が言い切れる行を読まずに通す形。fix25s)。
 */
const TRIGGER_GATE =
  /^[\s\S]*?\bbegin\s+if\s+new\.([a-z_][a-z0-9_]*)\s*(?:(?:<>|!=)\s*(?:'([^']*)'|(true|false))|not\s+in\s*\(((?:\s*'[^']*'\s*,?)+)\))\s+then\s+return\s+(?:new|null)\s*;\s*end\s+if\s*;/;

/** `insert into {表} ({列…})` の後に `values (…)` か `select …` が続く形。 */
const INSERT_HEAD = /\binsert\s+into\s+(?:[a-z_][a-z0-9_]*\.)?[a-z_][a-z0-9_]*\s*\(([^)]*)\)\s*(values\s*\(|select\b)/;

/** `update … set` の代入の終わり(括弧の外の `from` / `where` / `returning`)。 */
const SET_END = /\b(?:from|where|returning)\b/;

/** 代入 1 つ(`{別名}.{列} = {式}` / `{列} = {式}`)。 */
const ASSIGNED = /^(?:[a-z_][a-z0-9_]*\.)?([a-z_][a-z0-9_]*)\s*=\s*([\s\S]*)$/;

/**
 * 文字列の外の `--` / `/* *\/` のコメントを落とす(文字列の中は触らない)。
 *
 * @param body - SQL の本文
 * @returns コメントを落とした本文
 */
export function stripComments(body: string): string {
  let out = '';
  let index = 0;
  while (index < body.length) {
    const char = body[index] ?? '';
    if (char === "'") {
      const end = literalEnd(body, index);
      out += body.slice(index, end);
      index = end;
    } else if (char === '-' && body[index + 1] === '-') {
      const end = body.indexOf('\n', index);
      index = end < 0 ? body.length : end;
    } else if (char === '/' && body[index + 1] === '*') {
      const end = body.indexOf('*/', index + 2);
      index = end < 0 ? body.length : end + 2;
      out += ' ';
    } else {
      out += char;
      index += 1;
    }
  }
  return out;
}

/** 文字列の終わりの次の位置(`''` は文字列の中の引用符。`E'…'` は `\'` も。読み方は `sql-literals.ts` と同じ)。閉じなければ末尾。 */
function literalEnd(text: string, start: number): number {
  return quotedEnd(text, start, startsEString(text, start - 1));
}

/**
 * 文字列の中身を空白にした写し(長さは同じ。引用符は残す)。掴む形の語を文字列の中で拾わないため。
 *
 * @param text - コメントを落とした SQL
 * @returns 文字列の中身を空白にした写し
 */
export function maskLiterals(text: string): string {
  let out = '';
  let index = 0;
  while (index < text.length) {
    if (text[index] === "'") {
      const end = literalEnd(text, index);
      const closed = end - index >= 2 && text[end - 1] === "'";
      out += `'${' '.repeat(Math.max(0, end - index - (closed ? 2 : 1)))}${closed ? "'" : ''}`;
      index = end;
    } else {
      out += text[index] ?? '';
      index += 1;
    }
  }
  return out;
}

/**
 * 文字列の外の `;` で文に割る(ループの頭の `loop` の後ろも区切る)。
 *
 * @param text - コメントを落とした SQL
 * @returns 文の並び(区切りの `;` は含まない)
 */
export function splitStatements(text: string): readonly string[] {
  const masked = maskLiterals(text);
  const parts: string[] = [];
  let start = 0;
  for (let index = 0; index < masked.length; index += 1) {
    if (masked[index] === ';') {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  // ループの頭(`for … in select … loop`)は本体の最初の文と区切る(頭の where を本体の文の where と読まない)。
  return parts.flatMap((part) => {
    const pieces: string[] = [];
    let from = 0;
    for (const found of maskLiterals(part).matchAll(/(?<!\bend\s)\bloop\b/g)) {
      pieces.push(part.slice(from, found.index + found[0].length));
      from = found.index + found[0].length;
    }
    pieces.push(part.slice(from));
    return pieces;
  });
}

/** 括弧の外のカンマで割る(`values (a, f(b, c))` の値を 1 つずつ取る)。 */
export function splitTopLevel(text: string): readonly string[] {
  const parts: string[] = [];
  let depth = 0;
  let quoted = false;
  let current = '';
  for (const char of text) {
    if (char === "'") quoted = !quoted;
    if (!quoted && (char === '(' || char === '[')) depth += 1;
    if (!quoted && (char === ')' || char === ']')) depth -= 1;
    if (!quoted && depth === 0 && char === ',') {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  parts.push(current.trim());
  return parts;
}

/**
 * `update` の文が書き換える列と式(読めなければ null = どの列も書くと読む)。
 *
 * @param statement - `update … set …` の文(最初の `set` から読む。`do update set` は呼ぶ側がそこから渡す)
 * @returns 列 → 式、または null
 */
export function setAssignments(statement: string): ReadonlyMap<string, string> | null {
  const head = /\bset\b/.exec(statement);
  if (head === null) return null;
  const rest = statement.slice(head.index + head[0].length);
  const end = SET_END.exec(flatten(rest))?.index ?? rest.length;
  const assigned = new Map<string, string>();
  for (const part of splitTopLevel(rest.slice(0, end))) {
    const found = ASSIGNED.exec(part);
    if (found === null) return null;
    assigned.set(found[1] ?? '', (found[2] ?? '').trim());
  }
  return assigned;
}

/**
 * `update` の文が書き換える列(読めなければ null = どの列も書くと読む)。
 *
 * @param statement - `update … set …` の文
 * @returns 列の並び、または null
 */
export function setColumns(statement: string): readonly string[] | null {
  const assigned = setAssignments(statement);
  return assigned === null ? null : [...assigned.keys()];
}

/**
 * 括弧と文字列の中を空白にした写し(長さは同じ。括弧の外の語だけを探すため)。
 *
 * @param text - SQL の断片
 * @returns 括弧の中と文字列を空白にした写し
 */
export function flatten(text: string): string {
  let depth = 0;
  let quoted = false;
  let out = '';
  for (const char of text) {
    if (char === "'") quoted = !quoted;
    else if (!quoted && (char === '(' || char === '[')) depth += 1;
    else if (!quoted && (char === ')' || char === ']')) depth -= 1;
    out += quoted || depth > 0 || char === "'" || char === ')' || char === ']' ? ' ' : char;
  }
  return out;
}

/**
 * `insert` が列に入れる値の並び(`values (…)` 1 行か `select …` の選択の並び。読めなければ null)。
 *
 * @param statement - `insert into {表} ({列…}) …` の文
 * @returns 列と値の並び(数が合わなければ null)
 */
export function insertedValues(statement: string): { readonly columns: readonly string[]; readonly values: readonly string[] } | null {
  const head = INSERT_HEAD.exec(statement);
  if (head === null) return null;
  const columns = splitTopLevel(head[1] ?? '');
  const rest = statement.slice(head.index + head[0].length);
  // values: 開き括弧の対応が閉じる位置まで(2 行目以降の値の並びがあれば読まない)。select: 括弧の外の from / where まで。
  const list = head[2]?.startsWith('values') === true ? valuesList(rest) : rest.slice(0, /\bfrom\b|\bwhere\b/.exec(flatten(rest))?.index ?? rest.length);
  if (list === null) return null;
  const values = splitTopLevel(list);
  return values.length === columns.length ? { columns, values } : null;
}

/** `values (` の後ろから、対応する閉じ括弧までの中身(その後に別の行が続けば null)。 */
function valuesList(rest: string): string | null {
  let depth = 1;
  let quoted = false;
  for (let index = 0; index < rest.length; index += 1) {
    const char = rest[index];
    if (char === "'") quoted = !quoted;
    else if (!quoted && char === '(') depth += 1;
    else if (!quoted && char === ')') depth -= 1;
    if (depth === 0) return /^\s*,/.test(rest.slice(index + 1)) ? null : rest.slice(0, index);
  }
  return null;
}

/**
 * トリガがこの文で発火しないと言えるか(先頭の門と、書き込みが入れる定数が食い違うときだけ)。
 *
 * @param triggerBody - トリガ関数の本文
 * @param event - 発火させた書き込みの種類
 * @param statement - 発火させた文
 * @returns 発火しないと言えるなら true(言えなければ false = 発火すると読む)
 */
export function gateSkips(triggerBody: string, event: WriteEvent, statement: string): boolean {
  if (event === 'delete') return false;
  const gate = TRIGGER_GATE.exec(stripComments(triggerBody).toLowerCase());
  if (gate === null) return false;
  const column = gate[1] ?? '';
  const value = event === 'insert' ? insertedValueOf(statement, column) : setAssignments(statement)?.get(column);
  if (gate[3] !== undefined) return value === 'true' || value === 'false' ? value !== gate[3] : false;
  const literal = value === undefined ? null : /^'([^']*)'$/.exec(value);
  if (literal === null) return false;
  if (gate[2] !== undefined) return literal[1] !== gate[2];
  const passing = [...(gate[4] ?? '').matchAll(/'([^']*)'/g)].map((found) => found[1] ?? '');
  return !passing.includes(literal[1] ?? '');
}

/** `insert` がその列に入れる値の式(読めなければ undefined)。 */
function insertedValueOf(statement: string, column: string): string | undefined {
  const values = insertedValues(statement);
  if (values === null) return undefined;
  return values.values[values.columns.indexOf(column)];
}

/**
 * `pg_trigger.tgtype` を発火する書き込みに割る(insert = 4・delete = 8・update = 16。truncate は行を掴まないので数えない)。
 *
 * @param tgtype - `pg_trigger.tgtype`
 * @returns 発火する書き込みの並び
 */
export function triggerEvents(tgtype: number): readonly WriteEvent[] {
  const events: WriteEvent[] = [];
  if ((tgtype & 4) !== 0) events.push('insert');
  if ((tgtype & 8) !== 0) events.push('delete');
  if ((tgtype & 16) !== 0) events.push('update');
  return events;
}

/**
 * 値の式から型の変換(`::uuid`・`::text[]`)と外側の括弧を外す(別名の読みの前に。点検 22 回目 A22-2)。
 *
 * @param value - 値の式
 * @returns 外した字面
 */
export function bareValue(value: string): string {
  let text = value.trim();
  for (;;) {
    const next = text.replace(/::[a-z_][a-z0-9_ ]*(?:\[\])*$/, '').trim().replace(/^\((.*)\)$/, '$1').trim();
    if (next === text) return text;
    text = next;
  }
}

