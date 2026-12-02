/**
 * test case の `needs`(ADR-0021)の 1 つの id を判定する、**唯一の関数**。
 *
 * P15(`needs` の形を error にする検査)と、実装の範囲の仕分け(`partitionByScope`。範囲の外と数えて免除する)は、同じ id を
 * 同じ文脈で見る。2 つが別々の判定を持つと「P15 は通すが仕分けは免除しない」(またはその逆)が作れてしまうので、
 * 判定はここの `classifyNeed` 1 本にし、仕分けは `eligibleNeed`(判定が `eligible` のときだけ真)だけを呼ぶ。
 * 判定の順は、読めなかった種類 → 持ち主の一覧と `uses` → 4 つのカタログ → 自分自身の持ち主。
 */

import type { ScopeOwner } from '../kernel/scope-owner.js';
import { AUTH_FLOW_ID } from '../model/auth/parse-auth.js';
import { EXTERNAL_CATALOG_ID } from '../model/external/parse-external.js';
import { JOB_CATALOG_ID } from '../model/job/parse-jobs.js';
import { NOTIFICATION_CATALOG_ID } from '../model/notification/parse-notifications.js';
import { usesKind, type ProductUses, type SpecKind } from '../model/product/uses.js';
import { requiredUse } from './owners.js';

/**
 * `needs` に書ける持ち主の id。入口のあとに走る実行時の実装(worker・handler・callback・adapter)を持つカタログだけ。
 * 保証台帳(見張りテストの台帳)・設定(環境の値)・デザイントークン(見た目の値)は、走らせる実装を持たないので含めない。
 */
export const NEED_CATALOG_IDS: readonly string[] = [JOB_CATALOG_ID, NOTIFICATION_CATALOG_ID, AUTH_FLOW_ID, EXTERNAL_CATALOG_ID];

/** `needs` の id を判定する材料(持ち主の一覧・採る種類・head で読めなかった種類)。 */
export interface NeedContext {
  readonly owners: readonly ScopeOwner[];
  readonly uses: ProductUses;
  readonly unloaded: readonly SpecKind[];
}

/** 判定の結果。`eligible` 以外は P15 が error にし、仕分けは免除しない。 */
export type NeedVerdict =
  | { readonly state: 'eligible' }
  /** 持ち主の一覧に無い、またはその種類が `uses` に無い。 */
  | { readonly state: 'unknown' }
  /** 一覧にあるが、4 つのカタログのどれでもない。 */
  | { readonly state: 'not_catalog' }
  /** その test case 自身の持ち主。 */
  | { readonly state: 'own' }
  /** その種類を head で読めなかったので、確かめられない。 */
  | { readonly state: 'unloaded'; readonly kind: SpecKind };

/**
 * `needs` の id 1 つを判定する。
 *
 * @param id `needs` に書かれた id
 * @param own その test case 自身の持ち主(`null` は持ち主を持たない test case)
 * @param context 持ち主の一覧・採る種類・読めなかった種類
 */
export function classifyNeed(id: string, own: ScopeOwner | null, context: NeedContext): NeedVerdict {
  const kind = requiredUse({ kind: 'catalog', id });
  if (kind !== null && context.unloaded.includes(kind)) return { state: 'unloaded', kind };
  const listed = context.owners.some((owner) => {
    if (owner.id !== id) return false;
    const required = requiredUse(owner);
    return required === null || usesKind(context.uses, required);
  });
  if (!listed) return { state: 'unknown' };
  if (!NEED_CATALOG_IDS.includes(id)) return { state: 'not_catalog' };
  if (own !== null && own.id === id) return { state: 'own' };
  return { state: 'eligible' };
}

/**
 * `needs` の id が、P15 を通る(= 仕分けが「範囲の外」と数えてよい)id か。
 *
 * @param id `needs` に書かれた id
 * @param own その test case 自身の持ち主
 * @param context 持ち主の一覧・採る種類・読めなかった種類
 */
export function eligibleNeed(id: string, own: ScopeOwner | null, context: NeedContext): boolean {
  return classifyNeed(id, own, context).state === 'eligible';
}
