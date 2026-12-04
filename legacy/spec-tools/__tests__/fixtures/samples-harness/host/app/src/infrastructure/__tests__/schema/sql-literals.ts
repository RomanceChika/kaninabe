/**
 * SQL 本文の**引用符で囲まれた塊**(文字列・E 文字列・入れ子のドル引用符)を 1 つの単位として読む純関数(点検 18 回目 A18-3)。
 *
 * `readableBody` と `unquoteIdentifiers` は以前、`'` だけで文字列を切り替えていた。そのため、入れ子のドル引用符の中の `'` が奇数個あるときや、
 * `E'it\'s'` の `\'` で引用符の対応がずれ、後ろの `update` が文字列に入って書き手が消えた。ここは 2 つの読み手が同じ切り出し方を使う唯一の場所である。
 *
 *   - 文字列 `'…'`: `''` は引用符 1 つ。閉じなければ本文の終わりまで
 *   - E 文字列 `E'…'`: 上に加えて `\` が次の 1 文字を飲む(`\'` と `\\`)。`E` の前が識別子の一部(`name'`)なら E 文字列ではない
 *   - ドル引用符 `$tag$ … $tag$`: タグは空か識別子。閉じなければ本文の終わりまで。`$1` のような位置引数はドル引用符ではない
 *   - 引用符つきの識別子 `"name"`: 文字列ではなく、外した名前の塊(`readQuotedIdentifier`。点検 fix26 D26-2)
 *
 * DB にもファイルにも触れない(単体テスト: sql-literals.unit.test.ts)。
 */

import 'server-only';

/** 読んだ塊: 元の字面(`code`)と、中身を空にした字面(`bare`)と、次に読む位置。 */
export interface Literal {
  readonly code: string;
  readonly bare: string;
  readonly end: number;
}

/** 識別子の一部になりうる文字(その直後の `E'` や `$` は引用符の始まりではない)。 */
const IDENTIFIER_CHAR = /[a-z0-9_$]/i;

/** ドル引用符の始まり(`$$` / `$tag$`)。 */
const DOLLAR_OPEN = /\$(?:[a-z_][a-z0-9_]*)?\$/iy;

/**
 * 引用符の始まりから、閉じの引用符の次の位置を返す(閉じなければ本文の終わり)。
 *
 * @param body 本文
 * @param open 始まりの `'` の位置
 * @param backslash `\` が次の 1 文字を飲むか(E 文字列)
 * @returns 塊の次の位置
 */
export function quotedEnd(body: string, open: number, backslash: boolean): number {
  let end = open + 1;
  while (end < body.length) {
    if (backslash && body[end] === '\\') end += 2;
    else if (body[end] === "'" && body[end + 1] === "'") end += 2;
    else if (body[end] === "'") return end + 1;
    else end += 1;
  }
  return body.length;
}

/** その位置が E 文字列の始まり(`E'`)か(直前が識別子の一部なら違う)。 */
export function startsEString(body: string, index: number): boolean {
  return (body[index] === 'e' || body[index] === 'E') && body[index + 1] === "'" && !IDENTIFIER_CHAR.test(body[index - 1] ?? '');
}

/**
 * その位置が引用符の塊の始まりなら、塊を読む。
 *
 * @param body 本文
 * @param index 調べる位置
 * @param read 入れ子のドル引用符の中身を読む関数(中身も同じ読み方で、コメントを落とし文字列を空にする)
 * @returns 塊(始まりでなければ null)
 */
export function readLiteral(body: string, index: number, read: (inner: string) => { readonly code: string; readonly bare: string }): Literal | null {
  // 引用符つきの識別子は外した名前の塊として読む(文字列ではないので code と bare の両方に名前を残す)。
  const quoted = readQuotedIdentifier(body, index);
  if (quoted !== null) return { code: quoted.name, bare: quoted.name, end: quoted.end };
  const char = body[index];
  if (char === "'") {
    const end = quotedEnd(body, index, false);
    return { code: body.slice(index, end), bare: "''", end };
  }
  if (startsEString(body, index)) {
    const end = quotedEnd(body, index + 1, true);
    return { code: `e${body.slice(index + 1, end)}`, bare: "''", end };
  }
  if (char === '$' && !IDENTIFIER_CHAR.test(body[index - 1] ?? '')) {
    DOLLAR_OPEN.lastIndex = index;
    const marker = DOLLAR_OPEN.exec(body)?.[0];
    if (marker === undefined) return null;
    const close = body.indexOf(marker, index + marker.length);
    const inner = read(body.slice(index + marker.length, close === -1 ? body.length : close));
    const tag = marker.toLowerCase();
    const closing = close === -1 ? '' : tag;
    return { code: tag + inner.code + closing, bare: tag + inner.bare + closing, end: close === -1 ? body.length : close + marker.length };
  }
  return null;
}

/** 小文字の単純な名前でない引用符つきの識別子の読み(どの表の名前とも一致しない字面。catalog-writes.ts の unquoteIdentifiers も使う)。 */
export const QUOTED_OTHER = '__quoted_other_name__';

/**
 * その位置が引用符つきの識別子(`"name"`)の始まりなら、外した名前と次の位置を返す(点検 fix26 D26-2: 字面の形を数える読み手が `public."t"` を 0 と数えた)。
 * 小文字の単純な名前でないもの(`"T"`)は Postgres では別の名前なので、どの小文字の名前とも一致しない字面 {@link QUOTED_OTHER} にする。
 *
 * @param body 本文
 * @param index 調べる位置
 * @returns 読んだ名前と次の位置(始まりでなければ null)
 */
export function readQuotedIdentifier(body: string, index: number): { readonly name: string; readonly end: number } | null {
  if (body[index] !== '"') return null;
  const close = body.indexOf('"', index + 1);
  const inner = body.slice(index + 1, close === -1 ? body.length : close);
  return { name: /^[a-z_][a-z_0-9]*$/.test(inner) ? inner : QUOTED_OTHER, end: close === -1 ? body.length : close + 1 };
}

/**
 * 文字列の外だけを小文字にする(文字列の中の大文字と小文字は書かれたまま。掴む順の走査の指紋と値が文字列の中を潰さないため。点検 fix26 9 回目 D26i-5)。
 *
 * @param text - コメントを落とした SQL
 * @returns 文字列の外を小文字にした写し(長さは同じ)
 */
export function lowerOutsideLiterals(text: string): string {
  return outsideLiterals(text, (chunk) => chunk.toLowerCase());
}

/**
 * 文字列の外の空白を 1 つに畳み、前後の空白を落とす(文字列の中の空白は書かれたまま)。
 *
 * @param text - SQL の文
 * @returns 畳んだ字面
 */
export function collapseOutsideLiterals(text: string): string {
  return outsideLiterals(text, (chunk) => chunk.replace(/\s+/g, ' ')).trim();
}

/** 文字列の外の塊にだけ `map` を当てる(文字列は `'…'` / `E'…'`。このモジュールの quotedEnd)。 */
function outsideLiterals(text: string, map: (chunk: string) => string): string {
  let out = '';
  let from = 0;
  let index = 0;
  while (index < text.length) {
    if (text[index] === "'") {
      out += map(text.slice(from, index));
      const end = quotedEnd(text, index, startsEString(text, index - 1));
      out += text.slice(index, end);
      index = end;
      from = end;
    } else index += 1;
  }
  return out + map(text.slice(from));
}
