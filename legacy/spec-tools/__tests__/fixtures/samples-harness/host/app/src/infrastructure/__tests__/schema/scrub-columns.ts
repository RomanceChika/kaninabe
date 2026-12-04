/**
 * `scrub`(消去の置換)を宣言した表で、**個人列の全部が書き換えられていること**を列の単位で見る純関数(rpc-parity が使う)。
 *
 * 宣言は表の単位だが、本文の字面の一致は関数の全体の部分文字列だった。個人列を 1 列足したのに本文の `set` 句へ足さないと、値が残ったまま全部の検査が緑になる。
 * ここは「宣言された個人列のうち、本文の代入の左辺に無いもの」を返す。
 */

/**
 * 書き換えていない個人列を返す。
 *
 * @param personal 宣言された個人列
 * @param assigned 本文がその表へ代入している列(無ければ undefined)
 * @returns 書き換えていない個人列(0 件なら全部書き換えている)
 */
export function unscrubbedColumns(personal: readonly string[], assigned: ReadonlySet<string> | undefined): readonly string[] {
  return personal.filter((column) => assigned?.has(column) !== true);
}
