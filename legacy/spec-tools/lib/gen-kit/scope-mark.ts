/**
 * 生成セクションに付ける、実装の範囲(`implemented`)の印(gen-kit 層 — 生成器だけが付ける)。
 *
 * 実装の木(`roots.app`)のうち生成の根(`roots.generated`)の外へ書くセクションは、「どの仕様の持ち主のものか」を名乗る
 * (検査側の `absentFor` と同じ形で、同じ `ScopeOwner` を使う。持ち主の id は検査と同じ id)。印は **内容に書かない** —— セクションの
 * 別の欄で、書き出し(`apply-sections`)は読まない。この段階の印は読む側が無い(働きは変えない)。
 *
 * 印は 3 つの形のどれか 1 つ:
 * - `owned`: 持ち主(1 つ以上)のもの。`requires` は、その生成物が前提にする別の持ち主(範囲に入っていなければ出せない)
 * - `supports`: 自分の持ち主を持たず、**使う側**の種類(または特定のカタログ)が範囲に入るときだけ要る支え
 * - `ownerless`: 仕様の側に持ち主を引けない 1 件ごとの生成物(例: 表を持たない集約の一致の証明)。範囲では外さず、常に出す
 *
 * 印の無いセクションは「付け忘れ」であり、`ownerless` とは別である(後者は持ち主が無いことを生成器が明示した形)。
 *
 * 印を書くのはこのファイルの 3 つの関数だけである。
 */

import type { ScopeOwner, ScopeOwnerKind } from '../kernel/scope-owner.js';

/** 支えを使う側の鍵。`id` が無ければその種類の持ち主ならどれでも、あれば特定の持ち主(カタログ 1 枚など)だけ。 */
export interface ConsumerKey {
  readonly kind: ScopeOwnerKind;
  readonly id?: string;
}

/** 持ち主のもの(`requires` は前提にする別の持ち主)。 */
export interface OwnedScope {
  readonly owned: readonly ScopeOwner[];
  readonly requires?: readonly ScopeOwner[];
}

/** 使う側が範囲に入るときだけ要る支え。 */
export interface SupportScope {
  readonly supports: readonly ConsumerKey[];
}

/** 持ち主を引けない 1 件ごとの生成物(範囲では外さない)。 */
export interface OwnerlessScope {
  readonly ownerless: true;
}

/** 生成セクションの範囲の印。 */
export type GeneratedScope = OwnedScope | SupportScope | OwnerlessScope;

/** 印を持てるセクション(`GeneratedSection` / `FileSection` の `scope` 欄だけを見る)。 */
interface Markable {
  readonly content: string;
  readonly scope?: GeneratedScope;
}

/**
 * セクションに「この持ち主のもの」の印を付ける。
 *
 * @param owners 持ち主(1 つ以上。生成テストは、検査が突合で使う持ち主と同じ id)
 * @param section 印を付けるセクション
 * @returns 印つきのセクション(元は変えない)
 */
export function ownedBy<S extends Markable>(owners: ScopeOwner | readonly ScopeOwner[], section: S): S {
  const list = Array.isArray(owners) ? [...(owners as readonly ScopeOwner[])] : [owners as ScopeOwner];
  return { ...section, scope: { owned: list.map(({ kind, id }) => ({ kind, id })) } };
}

/**
 * セクションに「使う側が範囲に入るときだけ要る支え」の印を付ける。
 *
 * @param consumers 使う側の鍵(種類、または特定のカタログ)
 * @param section 印を付けるセクション
 * @returns 印つきのセクション(元は変えない)
 */
export function supportFor<S extends Markable>(consumers: readonly ConsumerKey[], section: S): S {
  return { ...section, scope: { supports: consumers.map((key) => ({ ...key })) } };
}

/**
 * セクションに「持ち主を引けない」印を付ける(範囲では外さず、常に出す)。
 *
 * @param section 印を付けるセクション
 * @returns 印つきのセクション(元は変えない)
 */
export function ownerless<S extends Markable>(section: S): S {
  return { ...section, scope: { ownerless: true } };
}

/**
 * 持ち主の印つきのセクションに、前提にする別の持ち主を足す。
 *
 * @param required 前提にする持ち主
 * @param section `ownedBy` で印を付けたセクション(持ち主の印が無いものに付けるのは生成器の誤りで throw する)
 * @returns 前提つきのセクション(元は変えない)
 */
export function requiring<S extends Markable>(required: readonly ScopeOwner[], section: S): S {
  const scope = section.scope;
  if (scope === undefined || !('owned' in scope)) {
    throw new Error('requiring は ownedBy で印を付けたセクションにだけ付けられます');
  }
  return { ...section, scope: { owned: scope.owned, requires: required.map(({ kind, id }) => ({ kind, id })) } };
}
