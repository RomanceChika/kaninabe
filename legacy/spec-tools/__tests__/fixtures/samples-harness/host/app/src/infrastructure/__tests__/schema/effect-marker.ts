/**
 * `realized_by` の効果の目印(効果 ID のリテラル)の突き合わせ。
 *
 * 目印を要るのは**手で書く本文**である。生成した本文(`migration` を宣言した RPC)は、効果を同じ取引の記録(イベント表への挿入)で
 * 実現し、効果 ID のリテラルを本文に書かない。形(遷移・作成・更新・削除)では分けない —— 手書きの遷移の RPC は目印を要る。
 */

/** 目印の突き合わせに要る期待(RPC の期待表の一部)。 */
export interface EffectMarkerExpectation {
  /** 生成した本文なら、その migration の名前(手書きの本文は無い)。 */
  readonly migration?: string | undefined;
  /** `realized_by` でこの RPC を名指す効果の ID。 */
  readonly realizes: readonly string[];
}

/**
 * 目印が本文に無い効果の指摘。
 *
 * @param name RPC の名前
 * @param expected 期待
 * @param has 本文に `'{効果 ID}'` のリテラルがあるか
 * @returns 指摘(無ければ空)
 */
export function missingEffectMarkers(name: string, expected: EffectMarkerExpectation, has: (effect: string) => boolean): string[] {
  if (expected.migration !== undefined) return [];
  return expected.realizes
    .filter((effect) => !has(effect))
    .map(
      (effect) =>
        `[不足] ${name}: realized_by でこの RPC を名指す効果 ${effect} の目印('${effect}' のリテラル)が本文にありません` +
        '(名指した RPC が本当にその効果を実現しているかを確かめられない)',
    );
}
