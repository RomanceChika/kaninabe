/**
 * 実装の範囲(`product.md` の `implemented`)の**持ち主**と、不在の指摘に付ける印(kernel 層 — 全層が読む共通語)。
 *
 * 印は「仕様 X が名指す Y が無い」という**純粋な不在の error**だけに付け、仕様の持ち主(`kind` と `id`)を載せる。
 * 最後の仕分け(`scope/partition.ts`)が、範囲の外の持ち主の印つき error を報告へ移す。印の無い指摘は絶対に移らない
 * (付け忘れは error のまま = 厳しい側に倒れる)。
 *
 * **印の欄を書くのはこの `absentFor()` だけ**で、検査はこれを呼んで付ける(値の export もこの 1 つに固定。
 * `scope-sites-parity.test.ts` が見張る)。
 */

import type { Finding } from './finding.js';

/** 持ち主の種類(仕様の id の空間)。`catalog` は 1 枚のカタログ(`job-catalog` など)全体。 */
export type ScopeOwnerKind = 'action' | 'query' | 'screen' | 'table' | 'usecase' | 'scan' | 'invariant' | 'catalog';

/** 実装の範囲の持ち主 1 つ(`implemented` に書く id と対応する)。 */
export interface ScopeOwner {
  readonly kind: ScopeOwnerKind;
  readonly id: string;
}

/**
 * 不在の指摘に、範囲の持ち主の印を付ける(印を書く唯一の入口)。
 *
 * @param owner 不在を名指している仕様の持ち主
 * @param finding 不在の指摘(error)
 * @returns 印つきの指摘(元は変えない)
 */
export function absentFor(owner: ScopeOwner, finding: Finding): Finding {
  return { ...finding, absentFor: { kind: owner.kind, id: owner.id } };
}

/** 支えを使う側の鍵。`id` が無ければその種類の持ち主ならどれでも、あれば特定の持ち主(カタログ 1 枚など)だけ。 */
export interface ConsumerKey {
  readonly kind: ScopeOwnerKind;
  readonly id?: string;
}

/** 生成セクションの印: 持ち主(1 つ以上)のもの。`requires` は、その生成物が前提にする別の持ち主(範囲に入っていなければ出せない)。 */
export interface OwnedScope {
  readonly owned: readonly ScopeOwner[];
  readonly requires?: readonly ScopeOwner[];
}

/** 生成セクションの印: 使う側が範囲に入るときだけ要る支え。`requires` は、手書きの入口を import する支えが前提にする持ち主(持ち主の印と同じ意味)。 */
export interface SupportScope {
  readonly supports: readonly ConsumerKey[];
  readonly requires?: readonly ScopeOwner[];
}

/** 生成セクションの印: 持ち主を引けない 1 件ごとの生成物(範囲では外さず、常に出す)。自己完結でなければならない(開発の流れ「生成と範囲」)。 */
export interface OwnerlessScope {
  readonly ownerless: true;
}

/** 生成セクションの範囲の印(生成器が付け、`lib/scope/generation.ts` が読む。型は kernel に置き、どちらの層からも同じ形を読む)。 */
export type GeneratedScope = OwnedScope | SupportScope | OwnerlessScope;
