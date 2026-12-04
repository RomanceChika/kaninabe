/**
 * 掴む順の走査(`lock-order.ts`)が使う**行の名指し**(点検 19 回目 A19-1。純関数)。
 *
 * 1 文の `where` と結合の `on` の等式から、別名ごとに「どの行を掴んだか」を `{列}={値}` の形で取り出す。値は**呼び出しの言葉**に
 * 揃える —— 引数(`p_id`)はそのまま、別名の列(`t.{列}`)はその別名の行を id で名指せれば `{表}[p_id].{列}`、
 * id でなく 1 つの等式で名指せれば `{表}{列=p_id}.id`、`select {別名}.id from …` の副問い合わせとループの変数は
 * `in({from 以降の字面})`、トリガの `new.{列}` は発火させた書き込みが決めた値、`returning * into {変数}` の変数はその書き込みの行。
 * 揃えられない式は null(先掴みが覆うと証明できない側)に倒す。掴みが 1 行か(軸 7)は、1 行と言い切れる値の閉じた表
 * (`lock-order-single.ts`。点検 23 回目 A23-3)だけで決め、表の外の形は複数の行に倒す。
 *
 * 持つのは値の揃えだけで、`where` の読み・行の集合の包含・行の順は `lock-order-rowsets.ts`(点検 20 回目 A20-2 / A20-3)が持つ。
 * 先掴みの文の行の集合を言い切る `coverOf` は、値の揃えを使うのでここに置く。
 */

import 'server-only';
import { isOrdered, readForms, type TableRef } from './lock-order-forms';
import type { SchemaFacts } from './lock-order-catalog';
import { conjuncts, isSetValue, selectedIds, singleRow, subqueryEqualities, whereClauses, whereEqualities, whereReading, type Conjunct, type Equality } from './lock-order-rowsets';
import { flatten } from './lock-order-sql';
import { singleValue, type SingleContext } from './lock-order-single';

export type { Conjunct } from './lock-order-rowsets';

/** 行の列の値を、呼び出しの言葉で返す(言えなければ null)。 */
export type RowValue = (column: string) => string | null;

/** 値を言えない行。 */
export const UNKNOWN_ROW: RowValue = () => null;

/** 本文の中の変数(ループの変数・`returning * into` の変数)→ その行。 */
export type Variables = ReadonlyMap<string, RowValue>;

/**
 * 書き込みの文の `where` の括弧の外の `exists (select …)` が成り立たせる等式(点検 20 回目 A20-2)。手がかりに残すのは id と、
 * 作成の後に書き換わらない列(`SchemaFacts.fixedColumns`。宣言から決めた前提)の等式だけである。書き込みが行を書いたなら、
 * その副問い合わせが id で名指した行は、副問い合わせの等式の全部を満たす。トリガの中の掴みが同じ id の行を要るとき、その行の
 * 手がかりに足す(作成 RPC の先掴みが行を「id と親」で絞るとき、挿入の `where exists` が同じ結合を求めるので、挿入が
 * 通ったならその行はその親に属し、先掴みの行の集合に入る)。`not exists`・`or` の下の `exists` は使わない。
 *
 * @param statement - 書き込みの文(書き込みの語から)
 * @param scope - 本文の変数と発火させた行
 * @returns 行の手がかり
 */
export function guardFacts(statement: string, scope: ValueScope): readonly Fact[] {
  const clause = whereClauses(statement)[0];
  if (clause === undefined || /\bor\b/.test(flatten(clause))) return [];
  return conjuncts(clause).flatMap((conjunct) => {
    const inner = /^exists\s*\(([\s\S]*)\)$/.exec(conjunct)?.[1];
    if (inner === undefined) return [];
    const refs = readForms(inner).refs.filter((ref, index, all) => isOrdered(ref) && all.findIndex((other) => sameRef(other, ref)) === index);
    const values = statementValues(inner, refs, { ...scope, facts: [] });
    return refs.flatMap((ref): Fact[] => {
      const holds = values.needsOf(ref);
      // 1 行を名指す id だけ(集合の id の exists は「どれか 1 行」しか言わない)。
      const id = holds.find((need) => need.startsWith('id=') && singleRow([need]))?.slice('id='.length);
      // 書き込みの時点の等式を先掴みの時点の行に当てはめてよいのは、作成の後に書き換わらない列だけ(宣言から決めた前提
      // `fixedColumns`。点検 20 回目の後 11-06 01:37Z)。書き換わる列の等式は、先掴みと書き込みの間に別の txn が変えうる。
      const fixed = scope.schema.fixedColumns?.get(ref.table) ?? new Set<string>();
      const kept = holds.filter((need) => need.startsWith('id=') || fixed.has(need.slice(0, need.indexOf('='))));
      return id === undefined ? [] : [{ table: ref.table, id, holds: kept }];
    });
  });
}

/**
 * ループの変数の行(`for {変数} in select [{別名}.]id … loop`): id は行の集合、ほかの列は select の `where` が定数・引数に揃える列だけ。
 *
 * @param select - ループの select
 * @param names - 1 つの値と証明できる名前(`lock-order-single.ts` の `singleNames`。揃える右辺に使う)
 * @returns 変数の行(id を選ばなければ null)
 */
export function loopRow(select: string, names: ReadonlySet<string>): RowValue | null {
  const set = selectedIds(select);
  if (set === null) return null;
  const fixed = new Map<string, string>();
  for (const equality of whereEqualities(select)) {
    const value = equality.right.length === 1 ? (equality.right[0] ?? '') : '';
    if (names.has(value) || /^'[^']*'$/.test(value)) fixed.set(equality.left.slice(equality.left.indexOf('.') + 1), value);
  }
  return (column) => (column === 'id' ? set : (fixed.get(column) ?? null));
}

/** 行の手がかり: 表 `table` の id が `id` の行は、等式 `holds` の全部を満たす(書き込みの `where exists` が確かめた)。 */
export interface Fact {
  readonly table: string;
  readonly id: string;
  readonly holds: readonly string[];
}

/** 文の中の等式を、別名ごとに呼び出しの言葉で引ける形にしたもの。 */
export interface StatementValues {
  /**
   * その表(別名)の行の集合を、条件の連言(and)で**言い切った**もの(点検 20 回目 A20-2)。言い切れなければ null —— 等式でない絞り・
   * `or`・揃えられない値・結合の先の表を等式 1 つより多く絞るとき。先掴みの文が掴んだ行の集合で、覆いの証明に使う。
   */
  readonly coverOf: (ref: TableRef) => readonly Conjunct[] | null;
  /** その表の行が満たす等式(1 つの値に揃えられたものの全部と、行の手がかり)。トリガの中の掴みが要る行で、全部の and。 */
  readonly needsOf: (ref: TableRef) => readonly string[];
  /** その表の掴みが 1 行か(id か一意の索引の全部の列を、1 つの値で名指す。点検 20 回目 A20-3)。 */
  readonly singleOf: (ref: TableRef) => boolean;
  /** 式を呼び出しの言葉に揃える(言えなければ null)。 */
  readonly canon: (expression: string) => string | null;
  /** その表の行を変数の id(`id = {変数}.id`)で名指していれば、その変数の行。 */
  readonly variableOf: (ref: TableRef) => RowValue | null;
}

/** 文の読みの文脈(本文の変数と、発火させた行)。 */
export interface ValueScope {
  readonly row: RowValue;
  /** 発火させた行の表(トリガの中で、その表の行を `new.id` で引き直したら発火させた行と読む)。 */
  readonly rowTable: string | null;
  readonly variables: Variables;
  /** 発火させた書き込みが確かめた行の手がかり({@link guardFacts})。 */
  readonly facts: readonly Fact[];
  /** 表の形の事実(一意の索引・必ず実在を指す参照)。 */
  readonly schema: SchemaFacts;
  /** 1 つの値と証明できる名前(1 つの値の判定が使う。`lock-order-single.ts` の `singleNames`)。 */
  readonly names?: ReadonlySet<string>;
}

/** 本文の名前が無い。 */
const NO_NAMES: ReadonlySet<string> = new Set();

/** 別の別名の列(結合の条件)か。 */
const DOTTED = /^(?!new\.|old\.)[a-z_][a-z0-9_]*\.[a-z_][a-z0-9_]*$/;

/** 1 表を id の 1 つの等式で引くスカラー副問い合わせ(`select {別名}.{列} from public.{表} {別名} where {別名}.id = {値}`。値は 1 語)。 */
const SCALAR_BY_ID = /^select ([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*) from public\.([a-z_][a-z0-9_]*) ([a-z_][a-z0-9_]*) where ([a-z_][a-z0-9_]*)\.id = ([a-z_][a-z0-9_.]*)$/;

/**
 * 1 文の等式を読む。
 *
 * @param statement - 文(コメントを落として小文字にしたもの)
 * @param refs - 文が名指す表
 * @param scope - 本文の変数と発火させた行
 * @returns 別名ごとの等式
 */
export function statementValues(statement: string, refs: readonly TableRef[], scope: ValueScope): StatementValues {
  const { equalities, exact } = whereReading(statement);
  // 修飾の無い列の持ち主は、文の括弧の外の表(副問い合わせの表は数えない)がちょうど 1 つのときその表。
  const top = readForms(flatten(statement)).refs;
  const ordered = refs.filter((ref, index) => isOrdered(ref) && refs.findIndex((other) => sameRef(other, ref)) === index && top.some((other) => sameRef(other, ref)));
  const owner = (column: string): { readonly ref: TableRef | null; readonly column: string } => {
    const dot = column.indexOf('.');
    if (dot < 0) return { ref: ordered.length === 1 ? (ordered[0] ?? null) : null, column };
    const alias = column.slice(0, dot);
    return { ref: refs.find((ref) => ref.alias === alias) ?? refs.find((ref) => ref.alias === null && ref.table === alias) ?? null, column: column.slice(dot + 1) };
  };
  const raw = (ref: TableRef): readonly { readonly column: string; readonly values: readonly string[] }[] =>
    equalities.flatMap((equality) => {
      const left = owner(equality.left);
      if (left.ref !== null && sameRef(left.ref, ref) && !/^(?:new|old)\./.test(equality.left)) return [{ column: left.column, values: equality.right }];
      const only = equality.right.length === 1 ? (equality.right[0] ?? '') : '';
      const right = DOTTED.test(only) ? owner(only) : null;
      return right?.ref !== null && right?.ref !== undefined && sameRef(right.ref, ref) ? [{ column: right.column, values: [equality.left] }] : [];
    });
  // path: 言い切る相手の表(先掴みの行の集合)から辿った表の並び。結合の鎖を辿って値を揃えるとき、辿ってきた表へ戻る等式は手がかりにしない。
  const canon = (expression: string, depth: number, path: readonly TableRef[] | null = null): string | null => {
    const text = expression.replace(/::[a-z_][a-z0-9_ []*/g, '').replace(/\s+/g, ' ').trim().replace(/^\((.*)\)$/, '$1');
    const field = /^(?:new|old)\.([a-z_][a-z0-9_]*)$/.exec(text);
    if (field !== null) return scope.row(field[1] ?? '');
    // 1 表を id の 1 つの等式で引くスカラー副問い合わせは、その行の列(`{表}[{id}].{列}`。別名の列を id で名指したときと同じ言葉。点検 24 回目 B24-1)。
    const scalar = SCALAR_BY_ID.exec(text);
    if (scalar !== null && scalar[1] === scalar[4] && scalar[1] === scalar[5]) {
      const id = canon(scalar[6] ?? '', depth + 1, path);
      return id === null ? null : `${scalar[3] ?? ''}[${id}].${scalar[2] ?? ''}`;
    }
    const dotted = /^([a-z_][a-z0-9_]*)\.([a-z_][a-z0-9_]*)$/.exec(text);
    if (dotted === null) return text;
    const column = dotted[2] ?? '';
    const variable = scope.variables.get(dotted[1] ?? '');
    if (variable !== undefined) return variable(column);
    const ref = refs.find((candidate) => candidate.alias === dotted[1]) ?? refs.find((candidate) => candidate.alias === null && candidate.table === dotted[1]);
    if (ref === undefined || depth > 2) return null;
    // 結合の条件(別の別名の列を値に持つ等式)は、その別名の行を名指す手がかりにしない(互いを指し合って閉じない)。言い切る相手が
    // 決まっているときだけ、その相手へ戻らない結合を鎖として辿る(`a → b → c` の `b.c_id = c.id`)。
    const entries = raw(ref);
    const own = entries.filter((entry) => {
      const target = DOTTED.test(entry.values[0] ?? '') ? owner(entry.values[0] ?? '').ref : undefined;
      return entry.values.length === 1 && (target === undefined || (path !== null && target !== null && !path.includes(target)));
    });
    const next = path === null ? null : [...path, ref];
    const id = own.find((entry) => entry.column === 'id');
    if (id !== undefined) {
      const value = canon(id.values[0] ?? '', depth + 1, next);
      if (value === null) return null;
      if (column === 'id') return value;
      // 発火させた行を id で引き直したなら、その行の値(トリガの中の `from {自表} t … where t.id = new.id`)。
      if (ref.table === scope.rowTable && value === scope.row('id')) return scope.row(column);
      return `${ref.table}[${value}].${column}`;
    }
    // id でなく 1 つの等式で名指した行の列は、その行の集合の列の値の集合(`{表}{…}.{列}`)。id 以外の列は、外した等式が今揃えている
    // 結合(その列の等式)だけのときに限る —— 相手の端が自表の行を経て錨の行を掴む `v_anchor.id = t.{列}`(点検 D25s2-1)。
    // ほかの結合を外した集合は実際の行より広い(id は以前からその読み方で、覆いを言えない側になる)。
    const only = own.length === 1 ? own[0] : undefined;
    if (only === undefined || (column !== 'id' && entries.some((entry) => !own.includes(entry) && entry.column !== column))) return null;
    const value = canon(only.values[0] ?? '', depth + 1, next);
    return value === null ? null : `${ref.table}{${only.column}=${value}}.${column}`;
  };
  const needsOf = (ref: TableRef): readonly string[] => {
    const own = raw(ref).flatMap((entry) => {
      const value = entry.values.length === 1 ? canon(entry.values[0] ?? '', 0) : null;
      return value === null ? [] : [`${entry.column}=${value}`];
    });
    const facts = scope.facts.filter((fact) => fact.table === ref.table && own.includes(`id=${fact.id}`)).flatMap((fact) => fact.holds);
    // id が同じ表の 1 表の副問い合わせなら、その行はそこの等式も満たす(軸 7 の覆いを行の包含で言う。点検 21 回目 A21-3)。
    const derived = own
      .filter((need) => need.startsWith('id='))
      .flatMap((need) => subqueryEqualities(need.slice('id='.length), ref.table))
      .flatMap((equality) => {
        const value = canon(equality.value, 0);
        return value === null || isSetValue(value) ? [] : [`${equality.column}=${value}`];
      });
    return [...new Set([...own, ...facts, ...derived])];
  };
  // 1 つの値と言えるのは閉じた表の形だけ(`lock-order-single.ts`。点検 23 回目 A23-3 で既定を逆にした —— 以前は揃えられない式を
  // 1 つの値に倒し、集合の形を 1 つずつ足していた)。結合の先の表の列は、その表が 1 行に名指されているときだけ(辿ってきた表へは戻らない)。
  const singleRef = (ref: TableRef, path: readonly TableRef[]): boolean => {
    if (path.length > 3) return false;
    const next = [...path, ref];
    const context: SingleContext = {
      statement,
      variables: scope.variables,
      names: scope.names ?? NO_NAMES,
      refOf: (name) => refs.find((candidate) => candidate.alias === name) ?? refs.find((candidate) => candidate.alias === null && candidate.table === name),
      refSingle: (other) => !next.some((seen) => sameRef(seen, other)) && singleRef(other, next),
    };
    const pinned = new Set(raw(ref).flatMap((entry) => (entry.values.length === 1 && singleValue(entry.values[0] ?? '', context) ? [entry.column] : [])));
    return pinned.has('id') || (scope.schema.uniqueKeys?.get(ref.table) ?? []).some((key) => key.every((column) => pinned.has(column)));
  };
  const singleOf = (ref: TableRef): boolean => singleRef(ref, []);
  return {
    canon: (expression) => canon(expression, 0),
    variableOf: (ref) => {
      const id = raw(ref).find((entry) => entry.column === 'id' && entry.values.length === 1);
      const name = /^([a-z_][a-z0-9_]*)\.id$/.exec(id?.values[0] ?? '')?.[1];
      return name === undefined ? null : (scope.variables.get(name) ?? null);
    },
    coverOf: (ref) => (exact ? coverOf(ref, { equalities, owner, canon: (expression) => canon(expression, 0, [ref]), schema: scope.schema }) : null),
    needsOf,
    singleOf,
  };
}

/** {@link coverOf} の材料(文の等式と、別名の引き当て・値の揃え)。 */
interface CoverInput {
  readonly equalities: readonly Equality[];
  readonly owner: (column: string) => { readonly ref: TableRef | null; readonly column: string };
  readonly canon: (expression: string) => string | null;
  readonly schema: SchemaFacts;
}

/**
 * 先掴みの文が掴んだ表 `ref` の行の集合を、条件の連言で言い切る(言い切れなければ null)。その表の等式は値を揃えて条件にする。
 * 結合の先の表の等式は、その表を名指す等式 1 つ(値の揃えが結合の値に畳む)だけを許す —— 2 つ以上あれば、畳んだ値より狭い。
 * 結合の先の表どうしの結合は、片方が id の参照の鎖(値の揃えが辿る)だけを許す。
 * 結合の先の表がその結合にしか現れず、自表の NOT NULL の外部キーで参照先の id へ結ぶだけなら、参照先は必ず実在するので行を狭めない。
 */
function coverOf(ref: TableRef, input: CoverInput): readonly Conjunct[] | null {
  const conjuncts: Conjunct[] = [];
  const others = new Map<string, number>();
  const mentions = (other: TableRef): number =>
    input.equalities.filter((equality) => [equality.left, ...equality.right].some((side) => DOTTED.test(side) && input.owner(side).ref === other)).length;
  for (const equality of input.equalities) {
    const left = /^(?:new|old)\./.test(equality.left) ? null : input.owner(equality.left);
    const only = equality.right.length === 1 ? (equality.right[0] ?? '') : '';
    const right = DOTTED.test(only) ? input.owner(only) : null;
    const leftMine = left !== null && left.ref !== null && sameRef(left.ref, ref);
    const rightMine = right !== null && right.ref !== null && sameRef(right.ref, ref);
    if (leftMine && rightMine) return null;
    if (leftMine || rightMine) {
      const values = leftMine ? equality.right.map((value) => input.canon(value)) : [input.canon(equality.left)];
      const mine = (leftMine ? left : right)?.column ?? '';
      const target = leftMine ? right : left;
      const reference = input.schema.requiredReferences?.get(`${ref.table}.${mine}`);
      if (values.some((value) => value === null)) {
        // 参照先の実在だけを言う結合(参照先が他に現れない・NOT NULL の外部キー)は条件にしない。
        if (target !== null && target.ref !== null && target.column === 'id' && target.ref.table === reference && mentions(target.ref) === 1) continue;
        return null;
      }
      conjuncts.push({ column: mine, values: values.filter((value): value is string => value !== null) });
      continue;
    }
    if (left === null || left.ref === null) return null;
    if (right !== null) {
      if (right.ref !== null && (left.column === 'id' || right.column === 'id')) continue;
      return null;
    }
    const key = `${left.ref.table} ${left.ref.alias ?? ''}`;
    others.set(key, (others.get(key) ?? 0) + 1);
  }
  return [...others.values()].some((count) => count > 1) ? null : conjuncts;
}

/** 同じ表の名指しか(同じ表と別名が、`from` の並びと書き込みの先の 2 か所から読まれる)。 */
function sameRef(left: TableRef, right: TableRef): boolean {
  return left.table === right.table && left.alias === right.alias && (left.schema ?? 'public') === (right.schema ?? 'public');
}
