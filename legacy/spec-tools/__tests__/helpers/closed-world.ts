/**
 * 閉世界の規則の 1 辺の判定(出した file の手書きの import が許されるか)。通し実行の test と、規則そのものの単体の test が同じ関数を使う
 * (規則の写しを 2 つ作らない)。
 *
 * 許されるのは次のどちらかだけ:
 *   - 土台の module(どの印の section も import してよい)
 *   - 持ち主のある module で、import する section の**持ち主か前提(`requires`)のうち、その module の持ち主に当たるもの**が範囲の中に居る
 * どの分類にも当たらない module(`null`)は許さない。
 */

import type { HandWrittenClass, OwnerPattern } from '../../lib/generate/body-modules.js';
import type { GeneratedScope } from '../../lib/gen-kit/scope-mark.js';
import type { ScopeOwner } from '../../lib/kernel/scope-owner.js';

/** 持ち主 `owner` が、持ち主の指し方 `pattern` に当たるか。 */
const matchesOwner = (owner: ScopeOwner, pattern: OwnerPattern): boolean => owner.kind === pattern.kind && (pattern.id === undefined || pattern.id === owner.id);

/**
 * 手書きの import が許されない理由(許されるなら `null`)。
 *
 * @param target 手書きの module の分類(`classifyHandWritten` の結果)
 * @param mark import する section の印(持ち主の印か支えの印。印が無い・`ownerless` は呼び手が先に落とす)
 * @param inScopeIds 宣言した範囲(キー無しなら全部の持ち主の id)
 */
export function importRefusal(target: HandWrittenClass | null, mark: Exclude<GeneratedScope, { readonly ownerless: true }>, inScopeIds: readonly string[]): string | null {
  if (target === null) return '土台の一覧にも持ち主の決まる置き場にも当たらない手書きの module(一覧に足さず報告する)';
  if ('foundation' in target) return null;
  const candidates = [...('owned' in mark ? mark.owned : []), ...(mark.requires ?? [])].filter((owner) => inScopeIds.includes(owner.id));
  if (candidates.some((owner) => target.ownedBy.some((pattern) => matchesOwner(owner, pattern)))) return null;
  return `この module の持ち主(${target.ownedBy.map((pattern) => `${pattern.kind}:${pattern.id ?? '*'}`).join(' / ')})が、この section の持ち主でも範囲の中の前提(requires)でもない`;
}
