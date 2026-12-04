/**
 * **掴む文の形の閉じた表**(点検 19 回目 A19-2。`lock-order.ts` が 1 文ずつ呼ぶ。純関数)。
 *
 * 走査が読める掴みの形は下の 6 つだけである。文の中に掴みの語(`update` / `delete` / `share` / `merge` / `lock` /
 * `pg_*advisory*`)が現れて、どの形にも当たらなければ**読めない**として赤にする(以前は開いた正規表現で拾えた分だけを
 * 数え、拾えない形は黙って緑だった)。
 *
 * | 形 | 読み | 掴む強さ |
 * |---|---|---|
 * | `update [only] {表} [別名] set …` | その表の行の書き込み | 排他 |
 * | `delete from [only] {表} [別名]` | その表の行の削除 | 排他 |
 * | `insert into {表} …`(`on conflict … do nothing` を含む) | 新しい行(既存の行は掴まない。トリガは発火させる) | — |
 * | `insert into {表} … on conflict … do update set …` | 衝突した既存の行の書き込み(update のトリガも発火させる) | 排他 |
 * | `… for update / no key update / share / key share [of a, b, …]` | `of` の別名の全部。`of` が無ければ同じ段の `from` の表がちょうど 1 つのときだけ | 排他 / 共有 |
 * | `pg_advisory_xact_lock(hashtext('{鍵の接頭辞}' …))`・`hashtextextended('{鍵の接頭辞}' …, 0)`(64bit) | 宣言した鍵(`send-limit-expectations.ts` などの写し)の掴み | — |
 *
 * 表に無い形(`merge`・`lock table`・`of` の無い結合の掴み・`public` と `auth` の外のスキーマ(`api` のビュー)への書き込み・
 * 鍵を字面で読めない advisory lock・取引の外まで持つ advisory lock)は赤である。`auth` の表は持ち主の順で掴むので数えない。
 */

import 'server-only';
import { maskLiterals, type WriteEvent } from './lock-order-sql';

/** 掴みの強さ(共有 = `for share` / `for key share`、排他 = `for update` / `for no key update` / `update` / `delete`)。 */
export type Strength = 'share' | 'update';

/** 文が名指す表 1 つ(`from` / `join` / `using` / 書き込みの先)。 */
export interface TableRef {
  readonly schema: string | null;
  readonly table: string;
  readonly alias: string | null;
}

/** 読めた掴みの形 1 つ(`index` は文の中の位置。並べ替えに使う)。 */
export type LockForm =
  | { readonly kind: 'write'; readonly event: WriteEvent; readonly ref: TableRef; readonly index: number }
  | { readonly kind: 'upsert'; readonly ref: TableRef; readonly index: number; readonly setFrom: number }
  | { readonly kind: 'clause'; readonly strength: Strength; readonly refs: readonly TableRef[]; readonly index: number }
  | { readonly kind: 'advisory'; readonly key: string; readonly index: number };

/** 1 文を読んだ結果。 */
export interface StatementForms {
  readonly forms: readonly LockForm[];
  readonly refs: readonly TableRef[];
  readonly unreadable: readonly string[];
}

/** 順序の対象のスキーマ(修飾の無い名前は関数の `search_path` = public)。 */
const ORDERED_SCHEMA = 'public';

/** 持ち主の順で掴むので数えないスキーマ。 */
const OWNED_ELSEWHERE: ReadonlySet<string> = new Set(['auth']);

const NAME = '[a-z_][a-z0-9_]*';

/** 掴みの語(どれかの形に当たらなければ読めない)。 */
const LOCK_WORDS = /\b(?:update|delete|share|merge|lock|pg_[a-z_]*advisory[a-z_]*)\b/g;

const UPDATE_FORM = new RegExp(`\\bupdate\\s+(?:only\\s+)?(?:(${NAME})\\.)?(${NAME})(?:\\s+(?:as\\s+)?(?!set\\b)(${NAME}))?\\s+set\\b`, 'g');
const DELETE_FORM = new RegExp(`\\bdelete\\s+from\\s+(?:only\\s+)?(?:(${NAME})\\.)?(${NAME})(?:\\s+(?:as\\s+)?(?!where\\b|using\\b|returning\\b)(${NAME}))?`, 'g');
const INSERT_FORM = new RegExp(`\\binsert\\s+into\\s+(?:(${NAME})\\.)?(${NAME})`, 'g');
const UPSERT_FORM = /\bon\s+conflict\b[^;]*?\bdo\s+update\s+set\b/g;
const CLAUSE_FORM = new RegExp(`\\bfor\\s+(update|no\\s+key\\s+update|share|key\\s+share)\\b(?:\\s+of\\s+(${NAME}(?:\\s*,\\s*${NAME})*))?(?:\\s+(?:nowait|skip\\s+locked))?`, 'g');
const ADVISORY_FORM = /\bpg_advisory_xact_lock\s*\(\s*hashtext(?:extended)?\s*\(\s*'/g;

/** `from` / `join` の並びを読み始める語。 */
const SOURCE_HEAD = /\b(?:from|join|using)\s+/g;

/** 並びの終わり(同じ段の語)。 */
const SOURCE_END = /^(?:where|group|order|limit|having|for|returning|union|on|loop|into|window|offset|then|set|values|select|except|intersect)$/;

/** 結合の語(並びの区切り)。 */
const JOIN_WORDS: ReadonlySet<string> = new Set(['join', 'left', 'right', 'inner', 'outer', 'full', 'cross', 'natural', 'lateral']);

/**
 * 1 文の掴みの形を閉じた表で読む。
 *
 * @param statement - 文(コメントを落として小文字にしたもの)
 * @returns 読めた形・表の名指し・読めなかったもの
 */
export function readForms(statement: string): StatementForms {
  const masked = maskLiterals(statement);
  const refs = sourceRefs(masked);
  const forms: LockForm[] = [];
  const unreadable: string[] = [];
  const claimed = new Set<number>();
  const claim = (from: number, to: number): void => {
    for (const found of masked.slice(from, to).matchAll(LOCK_WORDS)) claimed.add(from + found.index);
  };
  for (const found of masked.matchAll(UPDATE_FORM)) {
    const ref = { schema: found[1] ?? null, table: found[2] ?? '', alias: found[3] ?? null };
    refs.push(ref);
    claim(found.index, found.index + found[0].length);
    forms.push({ kind: 'write', event: 'update', ref, index: found.index });
  }
  for (const found of masked.matchAll(DELETE_FORM)) {
    const ref = { schema: found[1] ?? null, table: found[2] ?? '', alias: found[3] ?? null };
    refs.push(ref);
    claim(found.index, found.index + found[0].length);
    forms.push({ kind: 'write', event: 'delete', ref, index: found.index });
  }
  for (const found of masked.matchAll(INSERT_FORM)) {
    const ref = { schema: found[1] ?? null, table: found[2] ?? '', alias: null };
    forms.push({ kind: 'write', event: 'insert', ref, index: found.index });
    for (const upsert of masked.slice(found.index).matchAll(UPSERT_FORM)) {
      const at = found.index + upsert.index;
      claim(at, at + upsert[0].length);
      forms.push({ kind: 'upsert', ref, index: at, setFrom: at + upsert[0].length - 'set'.length });
      break;
    }
  }
  for (const found of masked.matchAll(CLAUSE_FORM)) {
    claim(found.index, found.index + found[0].length);
    const strength: Strength = /update/.test(found[1] ?? '') ? 'update' : 'share';
    const named = found[2]?.split(',').map((alias) => alias.trim());
    const resolved = named === undefined ? implicitRefs(masked, found.index, refs) : named.map((alias) => resolveAlias(alias, refs));
    if (resolved === null || resolved.some((ref) => ref === null)) {
      unreadable.push(named === undefined ? `of の無い「${found[0]}」が掴む表を 1 つに決められない(of で名指す)` : `掴む相手の表を引き当てられない「${found[0]}」`);
      continue;
    }
    forms.push({ kind: 'clause', strength, refs: resolved.filter((ref): ref is TableRef => ref !== null), index: found.index });
  }
  for (const found of masked.matchAll(ADVISORY_FORM)) {
    const start = found.index + found[0].length;
    const end = statement.indexOf("'", start);
    claim(found.index, found.index + found[0].length);
    forms.push({ kind: 'advisory', key: statement.slice(start, end < 0 ? statement.length : end), index: found.index });
  }
  for (const found of masked.matchAll(LOCK_WORDS)) {
    if (!claimed.has(found.index)) unreadable.push(`読めない掴みの形「${statement.slice(found.index, found.index + 40).trim()}」(merge・lock table・取引の外の advisory lock などは閉じた表の外)`);
  }
  for (const form of forms) {
    const schemas = form.kind === 'clause' ? form.refs.map((ref) => ref.schema) : form.kind === 'advisory' ? [] : [form.ref.schema];
    for (const schema of schemas) {
      if (schema !== null && schema !== ORDERED_SCHEMA && !OWNED_ELSEWHERE.has(schema)) {
        unreadable.push(`public の外のスキーマ ${schema} の表(ビュー)を書く・掴む形は読めません(ビューの先の表とトリガを走査が見ない)`);
      }
    }
  }
  return { forms: [...forms].sort((left, right) => left.index - right.index), refs, unreadable };
}

/**
 * 順序の対象か(修飾が無ければ public)。
 *
 * @param ref - 表の名指し
 * @returns public の表なら true
 */
export function isOrdered(ref: TableRef): boolean {
  return ref.schema === null || ref.schema === ORDERED_SCHEMA;
}

/** 別名(か表名)から表を引く(引けなければ null)。 */
function resolveAlias(alias: string, refs: readonly TableRef[]): TableRef | null {
  return refs.find((ref) => ref.alias === alias) ?? refs.find((ref) => ref.alias === null && ref.table === alias) ?? null;
}

/** `of` の無い掴みの相手: 同じ段で直前の `from` の並びの表(ちょうど 1 つのときだけ。それ以外は null)。 */
function implicitRefs(masked: string, at: number, refs: readonly TableRef[]): readonly TableRef[] | null {
  const level = depthAt(masked, at);
  let head = -1;
  for (const found of masked.slice(0, at).matchAll(/\bfrom\s+/g)) {
    if (depthAt(masked, found.index) === level && !enclosedBefore(masked, found.index, at, level)) head = found.index + found[0].length;
  }
  if (head < 0) return null;
  const items = sourceItems(masked, head);
  if (items.length !== 1) return null;
  const item = items[0];
  if (item === undefined || item.table === null) return null;
  return [refs.find((ref) => ref.table === item.table && ref.alias === item.alias) ?? { schema: item.schema, table: item.table, alias: item.alias }];
}

/** 位置の括弧の深さ。 */
function depthAt(text: string, at: number): number {
  let depth = 0;
  for (let index = 0; index < at; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') depth -= 1;
  }
  return depth;
}

/** 2 つの位置の間で、その段を一度閉じたか(別の副問い合わせの from を拾わない)。 */
function enclosedBefore(text: string, from: number, to: number, level: number): boolean {
  let depth = level;
  for (let index = from; index < to; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') depth -= 1;
    if (depth < level) return true;
  }
  return false;
}

/** 並びの 1 項目(表でない項目 = 関数・副問い合わせは table が null)。 */
interface SourceItem {
  readonly schema: string | null;
  readonly table: string | null;
  readonly alias: string | null;
}

/** 文の中の全部の `from` / `join` / `using` の並びの表(別名の引き当てに使う。段は問わない)。 */
function sourceRefs(masked: string): TableRef[] {
  const refs: TableRef[] = [];
  for (const found of masked.matchAll(SOURCE_HEAD)) {
    for (const item of sourceItems(masked, found.index + found[0].length)) {
      if (item.table !== null) refs.push({ schema: item.schema, table: item.table, alias: item.alias });
    }
  }
  return refs;
}

/** 位置から始まる並びを、同じ段の終わりの語か閉じ括弧まで読む(副問い合わせ・関数の項目は table が null)。 */
function sourceItems(masked: string, start: number): readonly SourceItem[] {
  const tail = masked.slice(start);
  const text = tail.slice(0, closingAt(tail));
  const items: SourceItem[] = [];
  let pos = 0;
  const skipSpace = (): void => {
    while (pos < text.length && /\s/.test(text[pos] ?? '')) pos += 1;
  };
  const peekWord = (): string | null => {
    skipSpace();
    return /^[a-z_][a-z0-9_.]*/.exec(text.slice(pos))?.[0] ?? null;
  };
  const skipGroup = (): void => {
    pos = matchingClose(text, pos) + 1;
  };
  while (pos < text.length) {
    skipSpace();
    let table: string | null = null;
    let schema: string | null = null;
    if (text[pos] === '(') skipGroup();
    else {
      const word = peekWord();
      if (word === null || SOURCE_END.test(word)) break;
      pos += word.length;
      if (JOIN_WORDS.has(word)) continue;
      skipSpace();
      if (text[pos] === '(') skipGroup();
      else if (word.includes('.')) [schema, table] = [word.split('.')[0] ?? null, word.split('.')[1] ?? ''];
      else table = word;
    }
    let alias = peekWord();
    if (alias === 'as') {
      pos += 2;
      alias = peekWord();
    }
    if (alias !== null && (SOURCE_END.test(alias) || JOIN_WORDS.has(alias))) alias = null;
    if (alias !== null) pos += alias.length;
    items.push({ schema, table, alias });
    // 項目の後ろ(結合の on の条件など)を、次の区切り(カンマ・結合の語)か終わりの語まで読み飛ばす。
    for (;;) {
      skipSpace();
      if (pos >= text.length) return items;
      if (text[pos] === ',') {
        pos += 1;
        break;
      }
      if (text[pos] === '(') {
        skipGroup();
        continue;
      }
      const word = peekWord();
      if (word === null) {
        pos += 1;
        continue;
      }
      if (JOIN_WORDS.has(word)) break;
      if (word !== 'on' && SOURCE_END.test(word)) return items;
      pos += word.length;
    }
  }
  return items;
}

/** 開き括弧の位置から、対応する閉じ括弧の位置(無ければ末尾)。 */
function matchingClose(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return text.length;
}

/** 並びが属する段を閉じる括弧の位置(無ければ末尾)。 */
function closingAt(tail: string): number {
  let depth = 0;
  for (let index = 0; index < tail.length; index += 1) {
    if (tail[index] === '(') depth += 1;
    else if (tail[index] === ')') {
      depth -= 1;
      if (depth < 0) return index;
    }
  }
  return tail.length;
}
