/**
 * トリガが**効いている**か(`data-table-parity.test.ts` が実 DB の `pg_trigger` を読んで呼ぶ。判定の表も同じファイルにある。点検 20 回目 C20-7)。
 *
 * 宣言どおり「在る」だけでは、`alter table … disable trigger` で無効にしたまま戻し忘れた・`when (…)` で発火を絞ったトリガも緑になる。
 * 宣言の検査(T28 の記録の口など)は発火を宣言で見て、実物との一致は実 DB との突合に頼るので、ここで「効いている」まで見る。
 * - `tgenabled` は `O`(普段どおり発火)だけを許す(`D` = 無効・`R` = replica だけ・`A` = いつも)
 * - `when (…)` の条件は、宣言の `fires` の `when (…)` と比べる(空白・括弧・大文字小文字を畳んで。宣言に無い条件・違う条件は赤)
 */

import 'server-only';
import { identifiersOf, literalsOf } from './plpgsql-strings';

export { identifiersOf, literalsOf } from './plpgsql-strings';

/** 実 DB のトリガのうち、ここで見る欄。 */
export interface TriggerLiveness {
  /** 発火の状態(`pg_trigger.tgenabled`)。 */
  readonly enabled: string;
  /** `when (…)` の条件(`pg_get_triggerdef` の WHEN 句。無ければ null)。 */
  readonly condition: string | null;
}

/**
 * 1 本のトリガが効いているかの食い違い。
 *
 * @param table 対象テーブル
 * @param name トリガの名前
 * @param actual 実 DB のトリガ
 * @param declared 宣言の `when (…)` の条件(無ければ null)
 * @returns 食い違いの文面(無ければ空)
 */
export function diffLiveness(table: string, name: string, actual: TriggerLiveness, declared: string | null): string[] {
  const problems: string[] = [];
  if (actual.enabled !== 'O')
    problems.push(
      `[相違] ${table}: トリガ ${name} の発火の状態が普段どおり(O)でありません(DB: ${actual.enabled}。D = 無効・R = replica だけ・A = いつも)` +
        ` —— "alter table ${table} enable trigger ${name}" で戻す`,
    );
  if (comparable(actual.condition) !== comparable(declared))
    problems.push(
      `[相違] ${table}: トリガ ${name} の発火の条件が宣言(${declared === null ? '無し' : `when (${declared})`})と DB(${actual.condition === null ? '無し' : `when (${actual.condition})`})で` +
        '食い違います —— 宣言に無い条件で発火を絞ると、宣言どおりの瞬間に発火しません(fires に when (…) を書くか、条件を本文の中で判定する)',
    );
  return problems;
}

/**
 * 条件を比べられる形にする(宣言の字面と DB の定義文の両方をここで畳む —— 畳み方の本体はここ 1 か所)。
 *
 * Postgres は定義文で部分式ごとに括弧を足し語を大文字にするので、字面のままでは比べられない。以前は空白と括弧を**全部**落としたので、
 * 結合の違い(`(a or b) and c` と `a or (b and c)`)と、文字列のリテラルの中の空白・大文字が消えて同じに見えた(点検 21 回目 C21-5)。
 * ここでは `and` / `or` / `not` の木を読み、余分な括弧だけを外して、木の形(結合)を残した字面にする。原子(比較など)の中は、
 * 文字列のリテラルの外だけ小文字にして空白を落とし、原子を丸ごと包む括弧を外す。
 *
 * @param condition 条件(無ければ null)
 * @returns 比べる形(無ければ空文字)
 */
export function comparable(condition: string | null): string {
  if (condition === null) return '';
  const tokens = conditionTokens(condition);
  const reader = { tokens, at: 0 };
  const tree = readOr(reader);
  // 読み残しがあれば(釣り合わない括弧など)、字面の畳みにだけ倒す(木を作れない形は結合で比べない)。
  return reader.at === tokens.length ? printed(tree) : atomText(tokens);
}

/** 条件の木(`and` / `or` は平らにした並び・`not` は 1 つ・原子は畳んだ字面)。 */
type ConditionTree = { readonly op: 'and' | 'or'; readonly items: readonly ConditionTree[] } | { readonly op: 'not'; readonly item: ConditionTree } | { readonly op: 'atom'; readonly text: string };

/** 字句(文字列のリテラル・括弧・語・記号)。 */
function conditionTokens(text: string): readonly string[] {
  return [...text.matchAll(/'(?:[^']|'')*'|[()]|[a-z_][a-z0-9_.$]*|\s+|[^\s()'a-z_]+/gi)].map((match) => match[0]).filter((token) => token.trim() !== '');
}

/** 読み手(字句と位置)。 */
interface ConditionReader {
  readonly tokens: readonly string[];
  at: number;
}

/** 語か(大文字小文字を問わない)。 */
function isWord(token: string | undefined, word: string): boolean {
  return token !== undefined && token.toLowerCase() === word;
}

/** `or` の並び。 */
function readOr(reader: ConditionReader): ConditionTree {
  const items = [readAnd(reader)];
  while (isWord(reader.tokens[reader.at], 'or')) {
    reader.at += 1;
    items.push(readAnd(reader));
  }
  return flat('or', items);
}

/** `and` の並び。 */
function readAnd(reader: ConditionReader): ConditionTree {
  const items = [readNot(reader)];
  while (isWord(reader.tokens[reader.at], 'and')) {
    reader.at += 1;
    items.push(readNot(reader));
  }
  return flat('and', items);
}

/** `not` と、括弧の組・原子。 */
function readNot(reader: ConditionReader): ConditionTree {
  if (isWord(reader.tokens[reader.at], 'not')) {
    reader.at += 1;
    return { op: 'not', item: readNot(reader) };
  }
  const start = reader.at;
  if (reader.tokens[reader.at] === '(') {
    reader.at += 1;
    const inner = readOr(reader);
    if (reader.tokens[reader.at] === ')') {
      reader.at += 1;
      // 括弧の組の後に原子の続き(`(a) = b`)が無ければ、その組が 1 つの項。
      if (atBoundary(reader)) return inner;
    }
    reader.at = start;
  }
  return { op: 'atom', text: atomText(readAtom(reader)) };
}

/** 項の終わり(`and` / `or` / 閉じ括弧 / 終わり)か。 */
function atBoundary(reader: ConditionReader): boolean {
  const token = reader.tokens[reader.at];
  return token === undefined || token === ')' || isWord(token, 'and') || isWord(token, 'or');
}

/** 原子の字句(括弧の釣り合いの外の `and` / `or` / 閉じ括弧まで)。 */
function readAtom(reader: ConditionReader): readonly string[] {
  const out: string[] = [];
  let depth = 0;
  while (reader.at < reader.tokens.length) {
    const token = reader.tokens[reader.at] ?? '';
    if (depth === 0 && (token === ')' || isWord(token, 'and') || isWord(token, 'or'))) break;
    if (token === '(') depth += 1;
    if (token === ')') depth -= 1;
    out.push(token);
    reader.at += 1;
  }
  return out;
}

/** 原子の字面(リテラルの外は小文字・空白なし。丸ごと包む括弧と、名前・リテラル 1 つだけを包む括弧(関数の呼び出しでない)は外す)。 */
function atomText(tokens: readonly string[]): string {
  let parts = [...tokens];
  while (parts[0] === '(' && parts.at(-1) === ')' && wraps(parts)) parts = parts.slice(1, -1);
  const out: string[] = [];
  for (let index = 0; index < parts.length; index += 1) {
    const token = parts[index] ?? '';
    const single = token === '(' && parts[index + 2] === ')' && /^(?:'|[a-z_0-9])/i.test(parts[index + 1] ?? '');
    if (single && !/^[a-z_]/i.test(out.at(-1) ?? '')) {
      out.push(parts[index + 1] ?? '');
      index += 2;
      continue;
    }
    out.push(token);
  }
  return out.map((token) => (token.startsWith("'") ? token : token.toLowerCase())).join('');
}

/** 先頭の括弧が末尾の括弧と対か。 */
function wraps(tokens: readonly string[]): boolean {
  let depth = 0;
  for (const [index, token] of tokens.entries()) {
    if (token === '(') depth += 1;
    if (token === ')') depth -= 1;
    if (depth === 0 && index < tokens.length - 1) return false;
  }
  return true;
}

/** 同じ演算の入れ子を平らにする(1 つなら中身)。 */
function flat(op: 'and' | 'or', items: readonly ConditionTree[]): ConditionTree {
  const spread = items.flatMap((item) => (item.op === op ? item.items : [item]));
  return spread.length === 1 ? (spread[0] as ConditionTree) : { op, items: spread };
}

/** 木を字面にする(並びは括弧で包み、結合を残す)。 */
function printed(tree: ConditionTree): string {
  if (tree.op === 'atom') return tree.text;
  if (tree.op === 'not') return `not(${printed(tree.item)})`;
  return `(${tree.items.map(printed).join(` ${tree.op} `)})`;
}

/**
 * `pg_get_triggerdef` の定義文から WHEN 句の条件を取り出す(無ければ null)。
 *
 * @param definition 定義文
 * @returns 条件
 */
export function whenClause(definition: string): string | null {
  return /\bWHEN \((.*)\) EXECUTE (?:FUNCTION|PROCEDURE)\b/s.exec(definition)?.[1] ?? null;
}

/** 宣言した不変条件の前提・条件を照らす語(期待表 `triggers[].conditions`。割るのは `legacy/spec-tools/lib/sql/trigger-condition-words.ts`)。 */
export interface TriggerConditions {
  readonly invariant: string;
  /** 照らせない理由(読めたら null。照らせない不変条件は verify の T17 が名指す。点検 21 回目 C21-4)。 */
  readonly unreadable: string | null;
  /** 前提の語。各要素は `[語, …言い換え]`(言い換えは値が 2 つの欄の補集合。どれかが現れればよい)。 */
  readonly premise: readonly (readonly string[])[];
  /** 課す条件の語(形は前提と同じ)。 */
  readonly requires: readonly (readonly string[])[];
  /** 前提が見る列挙・状態以外の欄の名前(本文か `when (…)` の識別子に現れなければならない)。 */
  readonly premiseColumns: readonly string[];
  /** 課す条件が見る列挙・状態以外の欄の名前。 */
  readonly requiresColumns: readonly string[];
  readonly vocabulary: readonly string[];
}

/**
 * 宣言した不変条件の前提・条件と、トリガが実際に見ている条件(本文と `when (…)`)の食い違い(点検 20 回目の後の P3)。
 *
 * 語の水準で照らす(列までは見ない): 前提と課す条件の語は、語か言い換えが本文(`raise` の文と注釈を除く)か `when (…)` の
 * 文字列のリテラルに現れなければならず(無ければ本文が宣言の前提を落としている = 宣言より強い・または条件を課していない)、範囲の語のうち
 * 宣言に無いものは現れてはいけない(本文が宣言に無い条件を見ている)。
 *
 * **下限(点検 21 回目 A の O21-2)**: 値が 2 つの欄の言い換え(補集合)を認めるので、本文がその欄を 1 度でも名指せば、**比べの向き**が逆
 * (`requires: [linked]` に対して本文が `<> 'linked'` で断る)でも緑になる。向きは語の水準では見えず、本文の述語を読む必要がある
 * (BACKLOG の宿題)。照らせない不変条件(形式定義なし・読めない・種類の外)は `unreadable` の理由つきで期待表に載り、T17 が名指す。
 *
 * @param table 対象テーブル
 * @param name トリガの名前
 * @param conditions 照らす語(無ければ照らさない)
 * @param body トリガ関数の本文(`pg_proc.prosrc`。見つからなければ null)
 * @param condition `when (…)` の条件(無ければ null)
 * @returns 食い違いの文面(無ければ空)
 */
export function diffConditions(table: string, name: string, conditions: TriggerConditions | null, body: string | null, condition: string | null): string[] {
  // 照らせない不変条件は、照らさないことを verify の T17 が警告で名指す(未分類なら赤。形式定義が DSL の外だけが拡張候補)。ここで黙って
  // 緑にしているのではなく、照らせる語が無いことが宣言の側で確定している。
  if (conditions === null || conditions.unreadable !== null) return [];
  if (body === null) return [`[不足] ${table}: トリガ ${name} の本文が DB に見つからないので、${conditions.invariant} の条件と照らせません`];
  const seen = literalsOf(`${body}\n${condition ?? ''}`);
  const identifiers = identifiersOf(`${body}\n${condition ?? ''}`);
  const declared = new Set([...conditions.premise, ...conditions.requires].flat());
  const problems: string[] = [];
  for (const [label, words] of [['前提', conditions.premise], ['課す条件', conditions.requires]] as const) {
    const missing = words.filter((word) => !word.some((alternative) => seen.has(alternative))).map((word) => word[0] ?? '');
    if (missing.length > 0)
      problems.push(
        `[相違] ${table}: トリガ ${name} の本文にも when (…) にも、${conditions.invariant} の${label}の語 ${missing.join(', ')} が現れません` +
          ' —— 宣言と本文の条件が食い違っています(宣言の形式定義を本文に合わせるか、本文を宣言どおりにする)',
      );
  }
  for (const [label, columns] of [['前提', conditions.premiseColumns], ['課す条件', conditions.requiresColumns]] as const) {
    const missing = columns.filter((column) => !identifiers.has(column));
    if (missing.length > 0)
      problems.push(
        `[相違] ${table}: トリガ ${name} の本文にも when (…) にも、${conditions.invariant} の${label}が見る欄 ${missing.join(', ')} が現れません` +
          ' —— 本文が宣言の前提・条件の欄を見ていません(真偽・数の欄の前提の取り落とし。宣言の形式定義を本文に合わせるか、本文を宣言どおりにする)',
      );
  }
  const extra = conditions.vocabulary.filter((word) => seen.has(word) && !declared.has(word));
  if (extra.length > 0)
    problems.push(
      `[相違] ${table}: トリガ ${name} の本文が ${conditions.invariant} の宣言に無い条件の語 ${extra.join(', ')} を見ています` +
        ' —— 本文が宣言に無い前提・条件を課しています(宣言の形式定義に書くか、本文から外す)',
    );
  return problems;
}
