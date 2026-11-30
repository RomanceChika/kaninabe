/**
 * 生成器のソースに残った、**メンバーを一覧から作る型の宣言の直書き**の走査(構造の見張り)。
 *
 * 型の宣言の開き(`'export interface X {'` / `` `export type X = {` `` の字面の行)と閉じ(`'}'` / `'};'`)の間に、
 * 字面の行が 1 本も無く**一覧の展開(`...xs.map(…)`)だけ**が入る形は、一覧が空のとき `interface X {\n}`(空のオブジェクト型。
 * 製品の lint `no-empty-object-type` が落ちる)を出す。gen-kit の `interfaceLines` / `objectTypeLines` を通せば、空は lint を通る形になる。
 * 見るのは**字面だけ**(構文木は読まない): 展開のほかに固定の行(Props の `skin` など)が 1 つでもあれば、空にならないので見ない。
 */

/** 型の宣言の開きの字面の行(`export` / `declare` は任意。文字列・テンプレートの 1 要素の行)。 */
const OPEN = /^\s*[`'"](?:export\s+)?(?:declare\s+)?(?:interface\s[^`'"]*|type\s[^`'"]*=\s*)\{[`'"],?\s*$/;

/** 閉じの字面の行。 */
const CLOSE = /^\s*[`'"]\};?[`'"],?\s*$/;

/** 直書きの 1 件。 */
export interface RawMemberList {
  /** 開きの行の番号(1 始まり)。 */
  readonly line: number;
  /** 開きの行の本文。 */
  readonly text: string;
}

/** 行の字下げの幅。 */
function indentOf(line: string): number {
  return line.length - line.trimStart().length;
}

/**
 * 本文から、メンバーが一覧の展開 1 つだけの型の宣言の直書きを見つける。
 *
 * @param source 生成器のソース
 * @returns 見つかった開きの行(無ければ空)
 */
export function rawMemberLists(source: string): readonly RawMemberList[] {
  const lines = source.split('\n');
  const found: RawMemberList[] = [];
  lines.forEach((text, index) => {
    if (!OPEN.test(text)) return;
    const next = lines[index + 1];
    if (next === undefined || !next.trimStart().startsWith('...')) return;
    const indent = indentOf(next);
    const close = lines.findIndex((line, at) => at > index && CLOSE.test(line) && indentOf(line) === indentOf(text));
    if (close < 0) return;
    // 展開と同じ字下げで始まる要素(閉じ括弧だけの行は要素ではない)。展開 1 つだけなら、一覧が空のとき中身が 0 行になる。
    const elements = lines.slice(index + 1, close).filter((line) => indentOf(line) === indent && !/^\s*[)\]}]/.test(line));
    if (elements.length === 1) found.push({ line: index + 1, text: text.trim() });
  });
  return found;
}
