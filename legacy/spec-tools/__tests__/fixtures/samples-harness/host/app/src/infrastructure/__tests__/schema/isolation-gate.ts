/**
 * **生成物でないトリガ関数は、隔離の水準の拒否の門を持つ**(観察 O2-1 → 点検 D25s3-2。`isolation-gate-parity.test.ts` が実 DB のトリガ関数の
 * 全部に当てる。純関数)。
 *
 * repeatable read・serializable の取引は、発火した行の外の行を**古い snapshot** で読むので、先にコミットされた行を見落として条件を
 * 素通りする(点検 D25s-3)。生成した家族は拒否の本体 `legacy/spec-tools/lib/sql/ddl-isolation-guard.ts` の門を置き、本文の md5 を
 * data-table-parity が見る(期待スキーマ表の `bodyMd5` が null でないもの = 生成物)。
 *
 * **向き**: 以前は本文の字面で「門が要る」(`check_violation` で断り、`count` / `exists` を読む)を見つけていたので、`23514` の数字・errcode の
 * 無い raise・`perform` と `found`・`select … into … limit 1`・補助関数への切り出しの 5 形を「要らない」と読んで黙って緑だった(点検 D25s3-2)。
 * いまは逆で、**生成物でない全部のトリガ関数に門を必須にする**。例外は閉じた表の行だけで、行には理由と試験の ID(表 → 不変条件の登録簿)が要り、
 * **本文が NEW / OLD しか読まない**ことを本文から機械で確かめる(表・関数を読む語があれば、例外にした行が赤)。
 *
 * **断る生成物は門か行の掴みのどちらかを持つ**(観察 O4-1)。生成物の本文は data-table-parity が md5 で守るが、それは「宣言どおり」であって、
 * 生成器が門も掴み(`for update` / `for share`)も落とした本文を作れば宣言どおりのまま緑だった。生成物でも、行の外を読んで**断る**
 * (`raise exception` を持つ)本文には門か掴みのどちらかを求める(掴みは repeatable read でも、先にコミットされた更新との交錯を 40001 で断る)。
 * 断らない生成物(祖先の列の写し `ddl-copy-triggers.ts` の `select … into new.{列}`)は門の対象の外で、写し元の先掴みは掴む順の軸 6 が見る。
 *
 * 門の字面は生成物 `isolationGateHead`(拒否の本体の 1 行目の写し)。
 */

import 'server-only';
import { dataTableParityAccepts } from '@/domain/generated/data-table-expectations';
import { maskStrings, statementsOf } from './plpgsql-strings';
import { acceptEvidenceProblems, type AcceptEvidence, type AcceptRegistries, type TriggerFunction } from './trigger-accept-rows';

/**
 * 門を受け入れる 1 行(既定は無し)。理由はなぜ門が要らないか(本文が NEW / OLD しか読まないこと)。表・不変条件・試験の ID の照らしは
 * `trigger-accept-rows.ts`(関数を付けた表・その表の集約の不変条件・試験の登録簿。点検 D25s4-4)。
 */
export type IsolationGateAccept = AcceptEvidence;

/**
 * 門の受け入れの閉じた表。**正は表の data_table の `parity_accepts`(`check: isolation_gate`)**で、ここは生成物を読むだけである
 * (点検 26 回目 A26-1)。
 */
export const ISOLATION_GATE_ACCEPTS: readonly IsolationGateAccept[] = dataTableParityAccepts.isolationGate;

/** 表・関数を読む語(DML・問い合わせ・動的 SQL)。 */
const READ_WORDS = /\b(?:select|perform|execute|from|join|insert|update|delete|merge|copy|call)\b|\bpublic\s*\./;

/** 呼んでよい関数(行の外を読まない組み込み。ほかの `名前(` は補助関数の呼び出しと読む)。 */
const PURE_CALLS = new Set([
  'abs', 'and', 'array_length', 'btrim', 'cardinality', 'case', 'char_length', 'coalesce', 'current_setting', 'elsif', 'format', 'greatest',
  'if', 'in', 'is', 'least', 'left', 'length', 'lower', 'not', 'now', 'nullif', 'or', 'return', 'right', 'round', 'then', 'trim', 'upper', 'using', 'values', 'when',
]);

/**
 * 関数の定義(`pg_get_functiondef`)から本文(ドル引用の中)を取り出す。読めなければ定義の全部。
 *
 * @param definition - 関数の定義
 * @returns 本文
 */
export function bodyOf(definition: string): string {
  const found = /\bas\s+(\$[a-z_]*\$)([\s\S]*)\1/i.exec(definition);
  return found?.[2] ?? definition;
}

/** 文字列の中身を空白にして小文字にした文の並び(注釈は落ちる)。 */
function masked(definition: string): readonly string[] {
  return statementsOf(bodyOf(definition)).map((statement) => maskStrings(statement).toLowerCase());
}

/**
 * 本文に門があるか(注釈を落とした文に門の 1 行目がある。文字列の中の字面は引用符が重なるので当たらない。位置は見ない)。
 *
 * @param definition - 関数の定義
 * @param head - 門の 1 行目
 * @returns あれば true
 */
export function hasIsolationGate(definition: string, head: string): boolean {
  const gate = head.toLowerCase().replace(/\s+/g, ' ');
  return statementsOf(bodyOf(definition)).some((statement) => statement.toLowerCase().replace(/\s+/g, ' ').includes(gate));
}

/** 文字列を空白にした小文字の文 1 つが、NEW / OLD の外を読むか(表を読む語・`public.` の参照・組み込みでない関数の呼び出しのどれか)。 */
function statementReads(statement: string): boolean {
  // `is [not] distinct from` の from は表を読まない。
  const text = statement.replace(/\bis\s+(?:not\s+)?distinct\s+from\b/g, ' ');
  if (READ_WORDS.test(text)) return true;
  const stripped = text.replace(/::\s*[a-z_][a-z0-9_ ]*\(\s*\d+(?:\s*,\s*\d+)?\s*\)/g, '');
  return [...stripped.matchAll(/\b([a-z_][a-z0-9_]*)\s*\(/g)].some((call) => !PURE_CALLS.has(call[1] ?? ''));
}

/**
 * 本文が NEW / OLD の外を読むか。
 *
 * @param definition - 関数の定義
 * @returns 外を読むなら true(読めない形も true = 例外にしない側に倒す)
 */
export function readsBeyondRow(definition: string): boolean {
  return masked(definition).some(statementReads);
}

/** 断る文(`raise exception`)。 */
const REFUSES = /\braise\s+exception\b/;

/** 行の掴み(`for update` / `for no key update` / `for share` / `for key share`)。 */
const ROW_LOCK = /\bfor\s+(?:no\s+key\s+update|update|key\s+share|share)\b/;

/**
 * 本文が行を掴むか(注釈と文字列の中は見ない)。
 *
 * @param definition - 関数の定義
 * @returns 掴むなら true
 */
export function locksRows(definition: string): boolean {
  return masked(definition).some((statement) => ROW_LOCK.test(statement));
}

/** 発火した行を読み直す副問い合わせの中身(`select … from public.{表} {別名} where {別名}.id = new.id …`)。 */
const SELF_ROW = /^\s*select\s+([\s\S]*?)\s+from\s+public\.([a-z_][a-z0-9_]*)\s+([a-z_][a-z0-9_]*)\s+where\s+\3\.id\s*=\s*new\.id\b([\s\S]*)$/;

/** `exists (` の開き。 */
const EXISTS_OPEN = /\bexists\s*\(/g;

/** 開きの括弧に対応する閉じの位置(無ければ -1)。 */
function closingParen(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')') {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

/**
 * 文から、**発火した行そのもの**を読み直す `exists (…)` を落とす(付けた表を `{別名}.id = new.id` で名指し、結合も別の表の参照も無いもの)。
 * 書き込んだ行は書いた取引が掴んでいるので、読み直しは repeatable read でも他の取引の行を古い snapshot で読まない(観察 O4-1)。
 */
function withoutSelfRowReads(statement: string, tables: readonly string[]): string {
  let text = statement;
  for (let guard = 0; guard < 16; guard += 1) {
    const found = [...text.matchAll(EXISTS_OPEN)].find((match) => {
      const open = match.index + match[0].length - 1;
      const close = closingParen(text, open);
      const inner = SELF_ROW.exec(close < 0 ? '' : text.slice(open + 1, close));
      return inner !== null && tables.includes(inner[2] ?? '') && !statementReads(`${inner[1] ?? ''} ${inner[4] ?? ''}`.replaceAll(`${inner[3] ?? ''}.`, 'new.'));
    });
    if (found === undefined) return text;
    const open = found.index + found[0].length - 1;
    text = `${text.slice(0, found.index)}true${text.slice(closingParen(text, open) + 1)}`;
  }
  return text;
}

/**
 * 本文が、付けた表の発火した行の外を読むか(`readsBeyondRow` から、発火した行そのものの読み直しを除いたもの。観察 O4-1 の生成物の照らし)。
 *
 * @param definition - 関数の定義
 * @param tables - 関数を付けた表
 * @returns 外を読むなら true
 */
export function readsBeyondOwnRow(definition: string, tables: readonly string[]): boolean {
  return masked(definition).some((statement) => statementReads(withoutSelfRowReads(statement, tables)));
}

/** 早い戻り(`if {条件} then return new|old|null` の文。次の文が `end if`)。 */
const EARLY_RETURN = /^if\s+([\s\S]+?)\s+then\s+return\s+(?:new|old|null)$/;

/** 宣言 1 つの初期化子(`{名前} [constant] {型} [not null] := | = | default {式}` の式)。 */
const DECLARATION_INITIALIZER = /(?::=|=|\bdefault\b)([\s\S]*)$/;

/** 本文の begin(宣言の節の後ろ)。 */
const BEGIN = /(?:^|\s)begin(?:\s+|$)/;

/**
 * 門の位置の食い違い(点検 D25s3-3)。門は**本文の最上段**にあり、その前に置けるのは早い戻り(`if {行の外を読まない条件} then return …;
 * end if;` の組)だけである。表を読む文の後・早い戻りでない分岐の中に置いた門は、その分岐に入らない書き込みで素通りする
 * (掴む順の見張り `lock-order-sql.ts` の `gateSkips` が先頭の早い戻りを門として読むのと同じ読み方)。
 * 宣言の節の初期化子(`:=` / `=` / `default` の右辺)も門の前に評価されるので、行の外を読む初期化子は門の前の文として赤にする(点検 D25s4-2)。
 *
 * @param definition - 関数の定義
 * @param head - 門の 1 行目
 * @returns 食い違いの理由(門が無い・位置が正しいなら null)
 */
export function gatePositionProblem(definition: string, head: string): string | null {
  const gate = head.toLowerCase().replace(/\s+/g, ' ');
  const statements = statementsOf(bodyOf(definition)).map((statement) => statement.toLowerCase().replace(/\s+/g, ' ').trim());
  const at = statements.findIndex((statement) => statement.includes(gate));
  if (at < 0) return null;
  const begin = statements.findIndex((statement) => BEGIN.test(maskStrings(statement)));
  if (begin < 0 || begin > at) return '本文の begin を読めない';
  const opening = (index: number): string => {
    const statement = statements[index] ?? '';
    if (index !== begin) return statement;
    const found = BEGIN.exec(maskStrings(statement));
    return found === null ? statement : statement.slice(found.index + found[0].length);
  };
  // 宣言の節の初期化子(`:=` / `=` / `default` の右辺)は begin の最初の文より前に評価される(点検 D25s4-2。`v := (select …)` は門の前に表を読む)。
  const opener = maskStrings(statements[begin] ?? '');
  const declarations = [...statements.slice(0, begin).map(maskStrings), opener.slice(0, BEGIN.exec(opener)?.index ?? opener.length)];
  for (const declaration of declarations) {
    const initializer = DECLARATION_INITIALIZER.exec(declaration)?.[1] ?? '';
    if (statementReads(initializer)) return `門の前の宣言の初期化子が行の外を読む(「${declaration.trim().slice(0, 60)}」)`;
  }
  for (let index = begin; index < at; index += 2) {
    const early = EARLY_RETURN.exec(maskStrings(opening(index)));
    if (early === null || index + 1 >= at || statements[index + 1] !== 'end if') return `門の前に早い戻りでない文がある(「${opening(index).slice(0, 60)}」)`;
    if (statementReads(early[1] ?? '')) return `門の前の早い戻りの条件が行の外を読む(「${(early[1] ?? '').slice(0, 60)}」)`;
  }
  return opening(at).startsWith(gate) ? null : `門が分岐の中にある(「${opening(at).slice(0, 60)}」)`;
}

/**
 * 門と受け入れの食い違い。
 *
 * @param functions - 実 DB のトリガ関数(名前と定義と、関数を付けた表)
 * @param head - 門の 1 行目(生成物 `isolationGateHead`)
 * @param generated - 本文が生成物のトリガ関数の名前(期待スキーマ表の `bodyMd5` が null でないもの)
 * @param accepts - 受け入れの表
 * @param registries - 試験の登録簿と表の集約の不変条件(生成物 `dataTableInvariantTestCaseIds`・`dataTableOwnInvariants`)
 * @returns 食い違いの文面(無ければ空)
 */
export function isolationGateProblems(
  functions: readonly TriggerFunction[],
  head: string,
  generated: ReadonlySet<string>,
  accepts: readonly IsolationGateAccept[],
  registries: AcceptRegistries,
): string[] {
  const handwritten = functions.filter((fn) => !generated.has(fn.name));
  const open = new Map(handwritten.filter((fn) => !hasIsolationGate(fn.body, head)).map((fn) => [fn.name, fn]));
  const accepted = new Set(accepts.map((accept) => accept.function));
  const misplaced = handwritten.flatMap((fn) => {
    const reason = gatePositionProblem(fn.body, head);
    return reason === null ? [] : [`[門の位置] ${fn.name} —— ${reason}(門は本文の最上段の、行の外を読む最初の文より前に置く。前に置けるのは早い戻りだけ)`];
  });
  const bare = functions
    .filter((fn) => generated.has(fn.name) && masked(fn.body).some((statement) => REFUSES.test(statement)) && !hasIsolationGate(fn.body, head) && readsBeyondOwnRow(fn.body, fn.tables) && !locksRows(fn.body))
    .map((fn) => `[門も掴みも無い生成物] ${fn.name} —— 生成物のトリガ関数が行の外を読んで断るのに、隔離の門も行の掴み(for update / for share)もありません(生成器が両方を落とした。拒否の本体か掴みを生成器に戻す)`);
  const problems = [...misplaced, ...bare, ...[...open.keys()]
    .filter((name) => !accepted.has(name))
    .map((name) => `[門の無い手書きのトリガ] ${name} —— 生成物でないトリガ関数が、read committed 以外の隔離の水準を断りません(本文の先頭に門を置く。NEW / OLD しか読まないなら理由と試験の ID つきで受け入れの表に名指す)`)];
  for (const accept of accepts) {
    const fn = open.get(accept.function);
    if (fn === undefined) problems.push(`[要らなくなった受け入れ] ${accept.function} —— 門を持つか、生成物か、実 DB に無い(行を消す)`);
    else if (readsBeyondRow(fn.body)) problems.push(`[NEW / OLD の外を読む受け入れ] ${accept.function} —— 本文が表か関数を読むので、門を例外にできません(門を置く)`);
    problems.push(...acceptEvidenceProblems(accept, functions.find((candidate) => candidate.name === accept.function), registries));
  }
  return problems.sort();
}
