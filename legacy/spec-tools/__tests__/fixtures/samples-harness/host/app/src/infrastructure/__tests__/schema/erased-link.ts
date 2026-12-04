/**
 * **消去された行への紐づけの関所**と**指したままの行の個人列の凍結**の読み方(`erased-link-parity.test.ts` の判定の本体。純関数)。
 * 点検 19 回目 A19-4・20 回目 A20-1 / O20-2。
 *
 * data_table の `foreign_keys[].refuse_erased` を宣言した列を書く本文、および `freezes_personal` の表の個人列を入力の値で
 * 書き換える本文は、関所を持たなければならない —— 指す行を掴み(`for share` / `for update`)、**掴んだのと同じ値で**消去済みかを
 * 見て、宣言の拒否の語で断る(`detail = '{語}'`)。関所の無い書き込みは、消去の後に実名の行が消去済みの行を指す(以後消す道が無い)。
 *
 * **結びつき**(O20-2): 「指す表を掴む文」と「拒否の語の字面」が別々にあるだけでは足りない。拒否の文の `exists (… {別名}.id = {値} …)` の
 * 値が、掴む文の `{別名}.id = …` / `{別名}.id in (…)` に同じ字面で現れること(実行者の行だけを掴んで紐づけ先を読むだけの本文・
 * 実行者を見て断る本文は赤)。凍結は、拒否の値が書いた後の行の外部キー(`v_row.{列}`)で、掴む文がその表の行の同じ列
 * (`{対象の別名}.{列}`)から引いていること。紐づけは、拒否の値が書く値の式の中に現れること(別の値を見て断らない)。
 *
 * **書き込みと数える形**:
 * - 紐づけ: `update {表} … set {列} = {式}`(式が `null` の定数・実行者 `p_actor_id` なら数えない —— 外すことと、本人の行が有効であることを
 *   ロールの判定が確かめた実行者自身を指すことは、消去済みの行への新しい紐づけにならない)と、`insert into {表} ({…列…})`(列の並びに
 *   その列がある)。`set` の列を読めない update は書き込みと数える(黙って緑にしない)。
 * - 凍結: `update {表} … set {個人列} = {式}`(式が定数(文字列・数・真偽・null)なら数えない —— 消去自身の置き換えのように、入力から
 *   実名が来ない)。作る文(insert)は数えない(新しい行の紐づけは上の紐づけの関所が見る)。`set` の列を読めない update は数える。
 */

import 'server-only';
import { updateBranches } from './catalog-writes';
import { readForms } from './lock-order-forms';
import { insertedValues, setAssignments, splitStatements, splitTopLevel, stripComments } from './lock-order-sql';

/** 関所の宣言 1 つ(生成物 `lock-expectations.ts` の `refuseErasedKeys` の形)。 */
export interface ErasedLinkKey {
  readonly table: string;
  readonly column: string;
  readonly references: string;
  readonly word: string;
  /** 指したままの行の個人列の凍結(`freezes_personal`)。 */
  readonly freezes?: { readonly word: string; readonly columns: readonly string[] };
}

/** 新しい紐づけにならない値(外す・実行者自身)。 */
const HARMLESS_LINK = /^(?:null|p_actor_id)$/;

/** 入力から実名を運ばない値(定数)。 */
const CONSTANT = /^(?:null|true|false|-?\d+(?:\.\d+)?|'(?:[^']|'')*')(?:\s*::\s*[a-z_][a-z0-9_]*)?$/;

/** 1 つの値の字面(拒否と掴みを結ぶ単位。副問い合わせは結ばない = 赤に倒す)。 */
const VALUE = /^[a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?$/;

/**
 * 本文が関所なしに書く、宣言された外部キーの列と凍らせる個人列。
 *
 * @param body - 関数の本文
 * @param keys - 関所の宣言
 * @returns 関所の無い書き込みの説明(無ければ空)
 */
export function unguardedLinks(body: string, keys: readonly ErasedLinkKey[]): readonly string[] {
  const statements = splitStatements(stripComments(body).toLowerCase());
  return keys.flatMap((key) => [...unguardedLink(statements, key), ...unguardedFreeze(statements, key)]);
}

/** 紐づけの書き込み(新しい紐づけ)の関所。 */
function unguardedLink(statements: readonly string[], key: ErasedLinkKey): readonly string[] {
  const written = statements.flatMap((statement) => linkValues(statement, key));
  if (written.length === 0) return [];
  const locked = lockedValues(statements, key.references);
  const tied = refusedValues(statements, key.references, key.word).some(
    (value) => locked.includes(value) && written.every((expression) => expression === null || mentions(expression, value)),
  );
  return tied ? [] : [`${key.table}.${key.column} を書くのに、紐づけ先 ${key.references} の行の掴みと、同じ値を見て断る拒否の語 ${key.word} の関所がありません`];
}

/** 指したままの行の個人列の書き込みの関所。 */
function unguardedFreeze(statements: readonly string[], key: ErasedLinkKey): readonly string[] {
  const freeze = key.freezes;
  if (freeze === undefined) return [];
  const columns = statements.flatMap((statement) => frozenWrites(statement, key.table, freeze.columns));
  if (columns.length === 0) return [];
  const tied = refusedValues(statements, key.references, freeze.word).includes(`v_row.${key.column}`) && lockedViaOwnRow(statements, key);
  return tied
    ? []
    : [`${key.table} の個人列(${[...new Set(columns)].join(', ')})を書くのに、指す ${key.references} の行(${key.table}.${key.column})の掴みと、同じ行を見て断る拒否の語 ${freeze.word} の関所がありません`];
}

/**
 * 本文がその列を(新しい紐づけになりうる値で)書くか(関所の有無は見ない。見張りが空振りしていないことの確かめに使う)。
 *
 * @param body - 関数の本文
 * @param key - 関所の宣言
 * @returns 書くなら true
 */
export function writesLink(body: string, key: ErasedLinkKey): boolean {
  return splitStatements(stripComments(body).toLowerCase()).some((statement) => linkValues(statement, key).length > 0);
}

/**
 * 本文が凍らせる個人列を入力の値で書き換えるか(見張りの空振りの確かめに使う)。
 *
 * @param body - 関数の本文
 * @param key - 関所の宣言
 * @returns 書き換えるなら true
 */
export function writesFrozen(body: string, key: ErasedLinkKey): boolean {
  const freeze = key.freezes;
  if (freeze === undefined) return false;
  return splitStatements(stripComments(body).toLowerCase()).some((statement) => frozenWrites(statement, key.table, freeze.columns).length > 0);
}

/** 文がその列に書く値の式(新しい紐づけになりうるものだけ。式が読めなければ null)。 */
function linkValues(statement: string, key: ErasedLinkKey): readonly (string | null)[] {
  return readForms(statement).forms.flatMap((form): (string | null)[] => {
    if (form.kind !== 'write' || form.ref.table !== key.table || (form.ref.schema !== null && form.ref.schema !== 'public')) return [];
    if (form.event === 'insert') {
      const inserted = insertedValues(statement.slice(form.index));
      if (inserted === null) return /\binsert\s+into\b/.test(statement) && statement.includes(key.column) ? [null] : [];
      const value = inserted.values[inserted.columns.indexOf(key.column)];
      return value !== undefined && !HARMLESS_LINK.test(value.trim()) ? [value.trim()] : [];
    }
    if (form.event !== 'update') return [];
    const assigned = setAssignments(statement.slice(form.index));
    if (assigned === null) return [null];
    const value = assigned.get(key.column);
    return value !== undefined && !HARMLESS_LINK.test(value.trim()) ? [value.trim()] : [];
  });
}

/**
 * 文が入力の値で書き換える、凍らせる個人列。
 *
 * 書き換えの分岐(素の `update`・UPSERT の `do update set`・merge の `then update set`)の読みは `catalog-writes.ts` の
 * `updateBranches` 1 か所に任せる(点検 21 回目 A21-4。ここで素の `update` だけを数えていた)。ここが足すのは「値が定数か」だけ。
 */
function frozenWrites(statement: string, table: string, columns: readonly string[]): readonly string[] {
  return updateBranches(statement).flatMap((branch): string[] => {
    if (branch.table !== table || (branch.schema !== undefined && branch.schema !== 'public')) return [];
    // merge の分岐は `when not matched …` が続くので、そこで切る(切りすぎた値は定数に読めず、書き換える側に数える)。
    const assigned = setAssignments(`set ${branch.clause.split(MERGE_NEXT_BRANCH)[0] ?? ''}`);
    if (assigned === null) return [...columns];
    return columns.filter((column) => {
      const value = assigned.get(column);
      return value !== undefined && !CONSTANT.test(value.trim());
    });
  });
}

/** merge の次の分岐の頭。 */
const MERGE_NEXT_BRANCH = /\bwhen\s+(?:not\s+)?matched\b/;

/** 拒否の文(`exists (select … from public.{表} {別名} where {別名}.id = {値} …) … detail = '{語}'`)が見る値。 */
function refusedValues(statements: readonly string[], references: string, word: string): readonly string[] {
  const pattern = new RegExp(`\\bfrom\\s+(?:public\\.)?${references}\\s+([a-z_][a-z0-9_]*)\\s+where\\s+\\1\\.id\\s*=\\s*([a-z_][a-z0-9_]*(?:\\.[a-z_][a-z0-9_]*)?)`);
  return statements.flatMap((statement) => {
    if (!statement.includes(`detail = '${word}'`)) return [];
    const found = pattern.exec(statement);
    return found?.[2] === undefined ? [] : [found[2]];
  });
}

/** 掴む文が `{表}` の行を掴む別名(`for … of` が名指すもの)と、その文。 */
function lockClauses(statements: readonly string[], table: string): readonly { readonly statement: string; readonly alias: string }[] {
  return statements.flatMap((statement) =>
    readForms(statement).forms.flatMap((form) =>
      form.kind === 'clause' ? form.refs.filter((ref) => ref.table === table && ref.alias !== null).map((ref) => ({ statement, alias: ref.alias ?? '' })) : [],
    ),
  );
}

/** 掴む文が `{表}` の行を選ぶ id の値(`{別名}.id = {値}` / `{別名}.id in ({値}, …)`)。 */
function lockedValues(statements: readonly string[], table: string): readonly string[] {
  return lockClauses(statements, table).flatMap(({ statement, alias }) => idValues(statement, alias));
}

/** 文の中の `{別名}.id = {値}` と `{別名}.id in (…)` の値。 */
function idValues(statement: string, alias: string): readonly string[] {
  const values: string[] = [];
  for (const found of statement.matchAll(new RegExp(`\\b${alias}\\.id\\s*=\\s*([a-z_][a-z0-9_]*(?:\\.[a-z_][a-z0-9_]*)?)`, 'g'))) values.push(found[1] ?? '');
  for (const found of statement.matchAll(new RegExp(`\\b${alias}\\.id\\s+in\\s*\\(`, 'g'))) {
    const open = found.index + found[0].length;
    const close = closingParen(statement, open);
    if (close !== null) values.push(...splitTopLevel(statement.slice(open, close)).filter((value) => VALUE.test(value)));
  }
  return values;
}

/** 開き括弧の直後から数えて、対応する閉じ括弧の位置(無ければ null)。 */
function closingParen(text: string, start: number): number | null {
  let depth = 1;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    if (text[index] === ')') depth -= 1;
    if (depth === 0) return index;
  }
  return null;
}

/** 掴む文が、自表の行の外部キーの列から指す行を引いて掴むか(`{自表の別名}.{列}` が掴む id の値にある)。 */
function lockedViaOwnRow(statements: readonly string[], key: ErasedLinkKey): boolean {
  return lockClauses(statements, key.references).some(({ statement, alias }) => {
    const own = readForms(statement)
      .refs.filter((ref) => ref.table === key.table && ref.alias !== null)
      .map((ref) => `${ref.alias ?? ''}.${key.column}`);
    return idValues(statement, alias).some((value) => own.includes(value));
  });
}

/** 式がその値の字面を語として含むか。 */
function mentions(expression: string, value: string): boolean {
  return new RegExp(`(?<![a-z0-9_.])${value.replace('.', '\\.')}(?![a-z0-9_])`).test(expression);
}
