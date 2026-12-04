/**
 * 掴む順の走査(`lock-order.ts`)が使う**行の集合**(点検 20 回目 A20-2 / A20-3。純関数)。この仕組みの持ち主はこのモジュールである。
 *
 * - **読み**: 1 文の `where` と結合の `on` を、括弧の外の `and` で割った等式にする。`select {別名}.id from …` の副問い合わせと
 *   ループの変数は `in({from 以降の字面})` の 1 つの値(同じ字面は同じ集合)。等式でない条件・`or`・件数や集約の語があれば、
 *   その文の行の集合は等式で**言い切れない**(`exact` が偽)。
 * - **包含**: 先掴みの文が掴んだ行の集合(条件の連言 {@link Conjunct})が、後の掴みが要る行(等式の全部の and)を含むか。
 *   含むと言えるのは、先掴みの**全部の**条件が後の掴みの等式に現れ(`in` の並びは値のどれか)、先掴みが言い切れるときだけである。
 *   以前は等式を 1 つずつ独立の証拠として扱い、絞った先掴み(`parent_id = p_c and flag = false`)を全部の行の覆いと読んだ。
 * - **行の順**: 複数の行を掴む文は `order by {別名}.id` の昇順で掴む(同じ表の 2 本が逆の順で行を掴み合わない)。
 *
 * 値の揃え(`{列}={値}` の値を呼び出しの言葉にする)は `lock-order-values.ts`、判定は `lock-order-judge.ts` が持つ。
 */

import 'server-only';
import type { TableRef } from './lock-order-forms';
import { flatten, splitTopLevel } from './lock-order-sql';

/** `where` / `on` の終わり(括弧の外)。 */
const CLAUSE_END = /\b(?:group\s+by|order\s+by|limit|for\s+(?:update|share|no\s+key|key)|returning|loop|union|having|on\s+conflict|where|join|left|right|inner|full|cross)\b/;

/** 等式 1 つ(左辺と、右辺の候補。`in (…)` は右辺が複数)。 */
export interface Equality {
  readonly left: string;
  readonly right: readonly string[];
}

/**
 * 行の集合を等式の外で狭める文の語(括弧の外。`limit`・`skip locked`・集約・集合演算)。`distinct` は数えない —— 掴みの句とは
 * 併せて書けず、`is distinct from`(文の前の `if` の条件)を拾うだけである。
 */
const NARROWING = /\b(?:limit|offset|fetch\s+(?:first|next)|skip\s+locked|group\s+by|having|union|intersect|except)\b/;

/** 文の `where` / `on` の読み(等式と、行の集合を等式どおりに言えるか)。 */
export interface WhereReading {
  readonly equalities: readonly Equality[];
  /** 全部の条件が等式(`in` の並びを含む)で読め、`or` も等式の外の絞りも無い(先掴みの行の集合を等式で言い切れる)。 */
  readonly exact: boolean;
}

/**
 * 文の最初の `where` と、結合の `on` の、括弧の外の `and` で割った等式。`or` が括弧の外にある節は読まない(行の集合を言えない)。
 * 等式でない条件・`or`・読めない副問い合わせ・{@link NARROWING} の語があれば `exact` を偽にする(点検 20 回目 A20-2。
 * 以前は落とした条件を無かったことにし、絞った先掴みを全部の行の覆いと読んでいた)。
 *
 * @param statement - 文(コメントを落としたもの)
 * @returns 等式の並びと、言い切れるか
 */
export function whereReading(statement: string): WhereReading {
  const flat = flatten(statement);
  let exact = !NARROWING.test(flat);
  const equalities = whereClauses(statement).flatMap((clause) => {
    if (/\bor\b/.test(flatten(clause))) {
      exact = false;
      return [];
    }
    return conjuncts(clause).flatMap((conjunct): Equality[] => {
      const read = conjunctEquality(conjunct);
      if (read === null) exact = false;
      return read === null ? [] : [read];
    });
  });
  return { equalities, exact };
}

/**
 * 文の最初の `where` と、結合の `on` の、括弧の外の `and` で割った等式(`whereReading` の等式だけ)。
 *
 * @param statement - 文(コメントを落としたもの)
 * @returns 等式の並び
 */
export function whereEqualities(statement: string): readonly Equality[] {
  return whereReading(statement).equalities;
}

/** 文の最初の `where` と、結合の `on` の節の字面(括弧の外の終わりの語まで)。 */
export function whereClauses(statement: string): readonly string[] {
  const flat = flatten(statement);
  const heads = [/\bwhere\b/.exec(flat), ...flat.matchAll(/\bon\b(?!\s+conflict)/g)].filter((head): head is RegExpExecArray => head !== null);
  return heads.map((head) => {
    const start = head.index + head[0].length;
    const tail = flat.slice(start);
    return statement.slice(start, start + (CLAUSE_END.exec(tail)?.index ?? tail.length));
  });
}

/** 条件 1 つの等式(`in` の並び・`select … id` の副問い合わせを含む)。等式でなければ null。 */
function conjunctEquality(conjunct: string): Equality | null {
  const inList = /^([a-z_][a-z0-9_.]*)\s+in\s*\(([\s\S]*)\)$/.exec(conjunct);
  if (inList !== null) {
    const inner = inList[2] ?? '';
    if (!/\bselect\b/.test(inner)) return { left: inList[1] ?? '', right: splitTopLevel(inner) };
    const set = selectedIds(inner);
    return set === null ? null : { left: inList[1] ?? '', right: [set] };
  }
  const parts = splitTopLevelEquals(conjunct);
  return parts === null ? null : { left: parts[0], right: [parts[1]] };
}


/**
 * 掴む文の `order by` の最初の鍵が、その表の `id` の昇順か(点検 20 回目 A20-3。複数の行を掴む文の行の順)。
 *
 * @param statement - 文(コメントを落として小文字にしたもの)
 * @param ref - 掴む表
 * @param single - 文が名指す表がその 1 つだけか(修飾の無い `id` をその表と読む)
 * @param at - 掴みの句の位置
 * @returns id の昇順なら true
 */
export function orderedById(statement: string, ref: TableRef, single: boolean, at: number): boolean {
  // 掴みの句と同じ段(副問い合わせの中の `order by … for update` はその副問い合わせ)の `order by` を見る。
  let open = -1;
  let depth = 0;
  for (let index = at - 1; index >= 0; index -= 1) {
    if (statement[index] === ')') depth += 1;
    else if (statement[index] === '(') {
      if (depth === 0) {
        open = index;
        break;
      }
      depth -= 1;
    }
  }
  const segment = open < 0 ? statement : statement.slice(open + 1, open + 1 + closing(statement.slice(open + 1)));
  const flat = flatten(segment);
  const head = /\border\s+by\s+/.exec(flat);
  if (head === null) return false;
  const key = /^([a-z_][a-z0-9_]*\.)?id\b(\s+asc\b|\s+desc\b)?/.exec(flat.slice(head.index + head[0].length));
  if (key === null || key[2]?.trim() === 'desc') return false;
  const qualifier = key[1]?.slice(0, -1);
  return qualifier === undefined ? single : qualifier === (ref.alias ?? ref.table);
}

/**
 * 括弧の外の `and` で割る。
 *
 * @param clause - `where` / `on` の節
 * @returns 条件の並び
 */
export function conjuncts(clause: string): readonly string[] {
  const flat = flatten(clause);
  const parts: string[] = [];
  let start = 0;
  for (const found of flat.matchAll(/\band\b/g)) {
    parts.push(clause.slice(start, found.index).trim());
    start = found.index + found[0].length;
  }
  parts.push(clause.slice(start).trim());
  return parts.filter((part) => part !== '');
}

/** 括弧の外の `=` 1 つで割る(`<=` / `>=` / `<>` / `!=` は等式ではない)。 */
function splitTopLevelEquals(conjunct: string): readonly [string, string] | null {
  const flat = flatten(conjunct);
  const found = /(?<![<>!=])=(?![=>])/.exec(flat);
  if (found === null) return null;
  return [conjunct.slice(0, found.index).trim(), conjunct.slice(found.index + 1).trim()];
}

/**
 * `select [{別名}.]id from …` の行の集合を、字面で比べられる 1 つの値にする(`in({from 以降})`。選ぶ列の並びは落とす)。
 * 同じ字面の副問い合わせ・`for … in select … loop` の変数は同じ行の集合と読む。
 *
 * @param select - `select …` の文(括弧の外側は含まない)
 * @returns 集合の値。id を選ばない・読めないなら null
 */
export function selectedIds(select: string): string | null {
  const flat = flatten(select);
  const head = /^\s*select\s+(?:distinct\s+)?(?:[a-z_][a-z0-9_]*\.)?id\b/.exec(flat);
  const from = /\bfrom\b/.exec(flat);
  if (head === null || from === null) return null;
  const tail = select.slice(from.index);
  const end = /\b(?:order\s+by|for\s+update|for\s+share|loop|limit)\b/.exec(flatten(tail))?.index ?? tail.length;
  return `in(${tail.slice(0, end).replace(/\s+/g, ' ').trim()})`;
}

/** 先掴みの行の集合の条件 1 つ(列が値のどれかに等しい。`in` の並びは値が複数)。 */
export interface Conjunct {
  readonly column: string;
  readonly values: readonly string[];
}


/**
 * 先掴みの行の集合 `cover` が、要る行(等式の全部の and)を含むか。
 *
 * @param cover - 先掴みの文が掴んだ行の集合(言い切れなければ null)
 * @param needs - 後の掴みの行が満たす等式
 * @returns 含むと言えるなら true
 */
export function covers(cover: readonly Conjunct[] | null, needs: readonly string[]): boolean {
  return cover !== null && cover.every((conjunct) => conjunct.values.some((value) => needs.includes(`${conjunct.column}=${value}`)));
}

/**
 * 行の集合を表す値(`in(…)` の副問い合わせ・ループの変数と、`{表}{…}.{列}` の 1 つの等式で引いた行の列)と、
 * 揃えたまま残った集合の式(`any(…)` / `all(…)` / `some(…)` / `unnest(…)` / `array[…]`。`= any(select …)` は any で集合になる。
 * `= (select …)` の副問い合わせは 1 つの値(2 行以上なら DB が例外にする)なので集合に数えない。点検 21 回目 A21-2 ——
 * 以前は字面がこの 2 形に当たらなければ 1 つの値と読み、`id = any(p_ids)` の複数行の掴みを 1 行と読んでいた)。
 */
const SET_VALUE = /^in\(|\}\.[a-z_][a-z0-9_]*$|\b(?:any|all|some|unnest|array)\s*[([]/;

/**
 * 揃えた値が行の集合か(1 つの値でない)。
 *
 * @param value - 呼び出しの言葉に揃えた値
 * @returns 集合なら true
 */
export function isSetValue(value: string): boolean {
  return SET_VALUE.test(value);
}

/** `in(from {表} [{別名}] where …)` の副問い合わせ(結合・集合演算の無い 1 表の形)。 */
const SUBQUERY_SET = /^in\(from\s+(?:public\.)?([a-z_][a-z0-9_]*)(?:\s+(?:as\s+)?(?!where\b)([a-z_][a-z0-9_]*))?\s+where\s+([\s\S]*)\)$/;

/**
 * id の集合の値が同じ表の 1 表の副問い合わせなら、その行が必ず満たす等式(括弧の外の `and` の等式。`{列}={値}`。点検 21 回目 A21-3)。
 *
 * 軸 7 の覆いを行の包含だけにしたとき、`update … where id in (select id from {表} where owner_id = p)` の行は
 * `owner_id = p` を満たす —— 先掴み `where owner_id = p order by id` の覆いを、表の単位でなく行の包含で言える。
 * 結合・集合演算(`union` ほか)・`or` があれば何も言わない(全部の行が満たすとは言えない)。
 *
 * @param value - 揃えた id の値(`in(from …)`)
 * @param table - 掴む表
 * @returns 列と値の並び(言えなければ空)
 */
export function subqueryEqualities(value: string, table: string): readonly { readonly column: string; readonly value: string }[] {
  const found = SUBQUERY_SET.exec(value.trim());
  if (found === null || found[1] !== table) return [];
  const clause = found[3] ?? '';
  if (/\b(?:join|union|intersect|except)\b/.test(clause) || /\bor\b/.test(flatten(clause))) return [];
  const alias = found[2] ?? table;
  return conjuncts(clause).flatMap((conjunct) => {
    const read = conjunctEquality(conjunct);
    const column = /^(?:([a-z_][a-z0-9_]*)\.)?([a-z_][a-z0-9_]*)$/.exec(read?.left ?? '');
    if (read === null || column === null || read.right.length !== 1 || (column[1] !== undefined && column[1] !== alias)) return [];
    return [{ column: column[2] ?? '', value: read.right[0] ?? '' }];
  });
}

/**
 * 等式の並びが 1 行を名指すか(id の 1 つの値がある)。
 *
 * @param needs - 行が満たす等式
 * @returns 1 行なら true
 */
export function singleRow(needs: readonly string[]): boolean {
  return needs.some((need) => need.startsWith('id=') && !isSetValue(need.slice('id='.length)));
}

/** 待たない掴み(`skip locked` は掴まれた行を飛ばし、`nowait` は待たずに失敗する。待ちの輪に入らない)。 */
const NON_WAITING = /^for\s+(?:update|no\s+key\s+update|share|key\s+share)\b(?:\s+of\s+[a-z0-9_,\s]+?)?\s+(?:nowait|skip\s+locked)\b/;

/**
 * 掴みが待たないか(点検 20 回目 O20-3 の後: 内部テーブルを数えると、`jobs` の取り出しの `for update skip locked` が並ぶ)。
 * 掴みの文そのものの `skip locked` / `nowait` と、同じ文の `with {名前} as (… skip locked)` が掴んだ行だけを
 * `{別名}.id = {名前}.id` で書く書き込みは待たない。
 *
 * @param statement - 文(コメントを落として小文字にしたもの)
 * @param at - 掴みの形の位置
 * @param ref - 掴む表
 * @returns 待たないなら true
 */
export function nonWaiting(statement: string, at: number, ref: TableRef): boolean {
  if (NON_WAITING.test(statement.slice(at))) return true;
  const alias = ref.alias ?? ref.table;
  const source = new RegExp(`\\b${alias}\\.id\\s*=\\s*([a-z_][a-z0-9_]*)\\.id\\b`).exec(statement)?.[1];
  if (source === undefined) return false;
  const cte = new RegExp(`\\bwith\\s+${source}\\s+as\\s*\\(`).exec(statement);
  if (cte === null) return false;
  const body = statement.slice(cte.index + cte[0].length);
  const inner = body.slice(0, closing(body));
  return new RegExp(`\\bfrom\\s+(?:public\\.)?${ref.table}\\b`).test(inner) && /\bskip\s+locked\b/.test(inner);
}

/** 開き括弧の直後から、対応する閉じ括弧の位置(無ければ末尾)。 */
function closing(text: string): number {
  let depth = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') {
      if (depth === 0) return index;
      depth -= 1;
    }
  }
  return text.length;
}
