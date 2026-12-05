/**
 * 利用者が入力する文字列の共通の検証(点検 17 回目 O17-3・18 回目 O18-2)。
 *
 * 生成する入力スキーマの文字列の欄は、すべてここの `textInput()` から始まる(生成器が 1 か所で書く。欄ごとに書き足さない)。
 * **許すのは改行・復帰・タブだけ**で、ほかの制御文字(C0・DEL・C1)と、対にならない surrogate は入力の不正にする。
 * NUL は Postgres の `text` が拒むので、通すと 500 になる。
 */

import { z } from 'zod';

/** 拒否の理由の語(zod の issue は `custom`、message はこの語)。 */
export const CONTROL_CHARACTER_MESSAGE = 'control_character';

/**
 * 文字列に、入れられない文字があるか(code point で見る。対になった surrogate は 1 字の補助面として通る)。
 *
 * @param text 調べる文字列
 * @returns C0(\n \r \t を除く)・DEL・C1・孤立した surrogate があれば true
 */
export function hasForbiddenCharacter(text: string): boolean {
  for (const char of text) {
    // 対になった surrogate は 1 字の補助面として来る(長さ 2)。孤立したものは長さ 1 で、下の範囲に入る。
    if (char.length > 1) continue;
    const code = char.charCodeAt(0);
    if (code === 0x09 || code === 0x0a || code === 0x0d) continue;
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f) || (code >= 0xd800 && code <= 0xdfff)) return true;
  }
  return false;
}

/**
 * 利用者が入力する文字列のスキーマの起点(制御文字を拒む `z.string()`)。
 * 返すのは文字列のスキーマそのもので、`.trim()` `.min()` `.max()` `.regex()` はそのまま続けられる。
 *
 * @returns 制御文字と孤立した surrogate を拒む文字列のスキーマ
 */
export function textInput(): z.ZodString {
  return z.string().refine((text) => !hasForbiddenCharacter(text), { message: CONTROL_CHARACTER_MESSAGE });
}

/**
 * 文字列の長さを code point で数える(対になった surrogate は 1 字。Postgres の `char_length` と同じ数え方)。
 *
 * @param text 数える文字列
 * @returns code point の数
 */
export function codePointLength(text: string): number {
  return [...text].length;
}

/**
 * code point の数が上限を超えるか。UTF-16 の長さは code point の数以上で 2 倍以下なので、**長さが上限以下なら超えず、上限の 2 倍を超えれば
 * 超える**(どちらも文字列を展開せずに決まる)。その間だけ数える。
 *
 * @param text 調べる文字列
 * @param maximum 上限(code point の数)
 * @returns 上限を超えるなら true
 */
function exceedsCodePoints(text: string, maximum: number): boolean {
  if (text.length <= maximum) return false;
  if (text.length > maximum * 2) return true;
  return codePointLength(text) > maximum;
}

/**
 * 上限(`max_length`)の検査。**code point で数える** —— 表の CHECK(`char_length`)と同じ単位で、
 * zod の `.max` が数える UTF-16 の長さ(補助面の文字は 2)とは違う。`.check(maxCodePoints(n))` で `.trim()` の後ろに置く。
 * 超えたときの issue は zod の `.max` と同じ `too_big`(`form.ts` が欄ごとの `code` に載せる)。
 *
 * @param maximum 上限(code point の数。この数ちょうどは通る)
 * @returns zod の check
 */
export function maxCodePoints(maximum: number): z.core.CheckFn<string> {
  return (ctx) => {
    if (exceedsCodePoints(ctx.value, maximum)) {
      ctx.issues.push({ code: 'too_big', origin: 'string', maximum, inclusive: true, input: ctx.value });
    }
  };
}
