/**
 * plpgsql の本文の**文字列の定数と文の割り**の読み(拒否の語の読み `refusal-words.ts` と、トリガの条件の語の照らし `trigger-liveness.ts` が使う。点検 22 回目 C22-2 / A22-4 で `E'…'` を足し、O22-4 で照らしの読みも寄せた)。
 *
XXドル引用 `$tag$…$tag$` と注釈は `statementsOf` が扱う。純関数。
 */

import 'server-only';
import { quotedEnd, startsEString } from './sql-literals';

/** 文字列の定数 1 つの位置と中身(`'…'` と `E'…'`)。 */
export interface StringSpan {
  /** 開きの引用符(`E` の前置きを含む)の位置。 */
  readonly start: number;
  /** 閉じの引用符の次の位置。 */
  readonly end: number;
  /** 中身(逃がしを解いた値)。 */
  readonly value: string;
}

/**
 * 文字列の定数の終わり(閉じの引用符の次の位置)と中身を読む。終わりの見つけ方は SQL の本文の読みと共有の `sql-literals.ts`
 * (`quotedEnd`。`''` は引用符 1 つ・`E'…'` は `\` が次の 1 文字を飲む)で、ここは中身の逃がしを解くだけである。
 *
 * @param text - 文
 * @param open - 開きの引用符の位置
 * @param escaped - `E'…'` か
 */
function readString(text: string, open: number, escaped: boolean): { readonly end: number; readonly value: string } {
  const end = quotedEnd(text, open, escaped);
  const closed = end - 1 > open && text[end - 1] === "'";
  const inner = text.slice(open + 1, closed ? end - 1 : end);
  const value = (escaped ? inner.replace(/\\(.)/gsu, '$1') : inner).replace(/''/gu, "'");
  return { end, value };
}

/** 引用符が `E'…'` の開きか(判定は `sql-literals.ts` の `startsEString`)。 */
function opensEscaped(text: string, quote: number): boolean {
  return quote > 0 && startsEString(text, quote - 1);
}

/** 文の中の文字列の定数の全部(ドル引用と注釈は `statementsOf` が先に扱う)。 */
export function stringSpans(statement: string): readonly StringSpan[] {
  const spans: StringSpan[] = [];
  let index = 0;
  while (index < statement.length) {
    if (statement[index] !== "'") {
      index += 1;
      continue;
    }
    const escaped = opensEscaped(statement, index);
    const read = readString(statement, index, escaped);
    spans.push({ start: escaped ? index - 1 : index, end: read.end, value: read.value });
    index = read.end;
  }
  return spans;
}

/**
 * 本文を文に割る(文字列 `'…'`・`E'…'`・ドル引用 `$tag$…$tag$` の中の `;` では割らない。`--` と `/* … *\/` の注釈は落とす)。
 *
 * @param body - 関数の本文
 * @returns 文の並び(区切りの `;` は含まない)
 */
export function statementsOf(body: string): readonly string[] {
  const statements: string[] = [];
  let current = '';
  let index = 0;
  const dollarTag = /\$[a-z_]*\$/iuy;
  while (index < body.length) {
    dollarTag.lastIndex = index;
    const dollar = dollarTag.exec(body);
    if (body.startsWith('--', index)) {
      const end = body.indexOf('\n', index);
      index = end < 0 ? body.length : end;
    } else if (body.startsWith('/*', index)) {
      const end = body.indexOf('*/', index + 2);
      index = end < 0 ? body.length : end + 2;
      current += ' ';
    } else if (body[index] === "'") {
      const end = readString(body, index, opensEscaped(body, index)).end;
      current += body.slice(index, end);
      index = end;
    } else if (dollar !== null) {
      const close = body.indexOf(dollar[0], index + dollar[0].length);
      const end = close < 0 ? body.length : close + dollar[0].length;
      current += body.slice(index, end);
      index = end;
    } else if (body[index] === ';') {
      statements.push(current);
      current = '';
      index += 1;
    } else {
      current += body[index];
      index += 1;
    }
  }
  if (current.trim() !== '') statements.push(current);
  return statements.map((statement) => statement.trim()).filter((statement) => statement !== '');
}

/** 文字列の定数の中身を空白に置き換えた写し(綴りを探すときに、文面の中の語に当たらないため。位置は保つ。`E` の前置きと引用符は残す)。 */
export function maskStrings(statement: string): string {
  let out = '';
  let at = 0;
  for (const span of stringSpans(statement)) {
    const open = statement[span.start] === "'" ? span.start : span.start + 1;
    out += statement.slice(at, open + 1) + ' '.repeat(Math.max(0, span.end - open - 2)) + "'";
    at = span.end;
  }
  return out + statement.slice(at);
}

/**
 * 条件として読む本文の文(`raise` の文 —— 文面・errcode —— と注釈を除く。条件ではないため)。文の割りと注釈・文字列の扱いは
 * 拒否の語の読みと同じ `plpgsql-strings.ts` の `statementsOf` の 1 か所(点検 22 回目 O22-4。照らしの読み手は `trigger-liveness.ts`。以前は `raise` から最初の `;` までを正規表現で
 * 消したので、文面に `;` を含む raise・`E'…'`・`/* … *\/` の注釈で読みがずれた = C21-8 と同じ形)。`if … then raise …` の文は `raise` の前だけを残す。
 *
 * @param text 本文と `when (…)` の条件
 * @returns 条件として読む文
 */
function conditionStatements(text: string): readonly string[] {
  return statementsOf(text).flatMap((statement) => {
    const at = maskStrings(statement).search(/\braise\b/i);
    const kept = at < 0 ? statement : statement.slice(0, at);
    return kept.trim() === '' ? [] : [kept];
  });
}

/**
 * 本文の文字列のリテラルの集合(`raise` の文と注釈は除く。{@link conditionStatements})。
 *
 * @param text 本文と `when (…)` の条件
 * @returns リテラルの中身
 */
export function literalsOf(text: string): ReadonlySet<string> {
  return new Set(conditionStatements(text).flatMap((statement) => stringSpans(statement).map((span) => span.value)));
}

/**
 * 本文の識別子の集合(小文字。`raise` の文・注釈・文字列のリテラルの中は除く。欄の名前を照らすため。点検 21 回目 C21-4)。
 *
 * @param text 本文と `when (…)` の条件
 * @returns 識別子
 */
export function identifiersOf(text: string): ReadonlySet<string> {
  const words = conditionStatements(text).flatMap((statement) => {
    let outside = '';
    let at = 0;
    for (const span of stringSpans(statement)) {
      outside += `${statement.slice(at, span.start)} `;
      at = span.end;
    }
    outside += statement.slice(at);
    return [...outside.toLowerCase().matchAll(/[a-z_][a-z0-9_]*/g)].map((match) => match[0]);
  });
  return new Set(words);
}
