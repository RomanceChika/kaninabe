/**
 * T29 が「生成 migration の述語や本文が名指す表」を引く部分。
 *
 * **生成器が使う組み立てを、表の引き当て(`tableOf`)だけ記録する関数に替えて呼ぶ**(SQL の字面を正規表現で読み直さない)。
 * 述語が参照の鎖で辿る親の表・補助関数が読む実行者の表は、生成器が `tableOf` に問い合わせた集約の表である。
 * 組み立てが理由つきで失敗しても、そこまでに問い合わせた表は残る(失敗そのものは T7 / T12 が言う)。
 *
 * 純関数であり throw しない。
 */

import type { DataFunctionDecl, DataTableSpec, DataTableSpecModel } from '../../model/data/types.js';
import type { PlatformProfile } from '../../model/product/platform-profile.js';
import type { SpecModel } from '../../model/types.js';
import { refCheckOf } from '../../model/data/ref-check-shape.js';
import { findAccessSpec, findEntitySpec } from '../../semantics/domain-lookup.js';
import { apiViewPlan } from '../../sql/api-views.js';
import { buildBoundaryHelperMigration, buildHelperMigration, buildPolicyMigration } from '../../sql/rls-migration.js';
import { policyPlans } from '../../world/index.js';

/** 表を引く文脈(ドメイン・全 data_table・プラットフォームの設定)。 */
export interface NamingContext {
  readonly domain: SpecModel;
  readonly dataTables: DataTableSpecModel;
  readonly platform: PlatformProfile;
}

/** 問い合わせた表を記録する `tableOf`(生成器と同じ引き当て)。 */
function recordingTableOf(context: NamingContext): { readonly tableOf: (entity: string) => string | null; readonly seen: () => readonly string[] } {
  const seen = new Set<string>();
  return {
    tableOf: (entity) => {
      const table = context.dataTables.tables.find((candidate) => candidate.entity === entity)?.table ?? null;
      if (table !== null) seen.add(table);
      return table;
    },
    seen: () => [...seen],
  };
}

/**
 * 表のポリシー(`policies_migration`)の述語が名指す表(自表を除く。参照の鎖の親・ロールの束縛が指す集約・状態の条件が読む集約)。
 *
 * @param table 対象の表
 * @param context 文脈
 * @returns 名指す表
 */
export function policyTables(table: DataTableSpec, context: NamingContext): readonly string[] {
  const access = table.entity === undefined ? null : findAccessSpec(context.domain, table.entity);
  if (access === null) return [];
  const recorder = recordingTableOf(context);
  buildPolicyMigration({
    plans: policyPlans(access, table.table, context.domain.roles.roles),
    entity: access.entity,
    table: table.table,
    domain: context.domain,
    tableOf: recorder.tableOf,
    roles: context.domain.roles.roles,
    platform: context.platform,
    specFiles: [],
  });
  return recorder.seen().filter((name) => name !== table.table);
}

/**
 * surface のビュー(`surface_migration`)の隠し列の述語が名指す表(自表を除く)。
 *
 * @param table 対象の表
 * @param context 文脈
 * @returns 名指す表
 */
export function viewTables(table: DataTableSpec, context: NamingContext): readonly string[] {
  const access = table.entity === undefined ? null : findAccessSpec(context.domain, table.entity);
  const entity = table.entity === undefined ? null : findEntitySpec(context.domain, table.entity);
  if (access === null || entity === null) return [];
  const recorder = recordingTableOf(context);
  apiViewPlan({ access, entity, table: table.table, domain: context.domain, tableOf: recorder.tableOf, roles: context.domain.roles.roles, platform: context.platform });
  return recorder.seen().filter((name) => name !== table.table);
}

/**
 * 補助関数(`kind: helper`)の本文が読む表。役の補助関数は役の根拠が読む実行者の集約の表、境界の補助関数は実行者の表である。
 * 補助関数は**どの表に宣言してもよい**(T7)ので、宣言した表とは別の表を読むことがある。
 *
 * @param fn 関数の宣言
 * @param context 文脈
 * @returns 本文が読む表
 */
export function helperTables(fn: DataFunctionDecl, context: NamingContext): readonly string[] {
  if (fn.kind !== 'helper') return [];
  const recorder = recordingTableOf(context);
  const role = fn.role === undefined ? undefined : context.domain.roles.roles.find((candidate) => candidate.id === fn.role);
  if (role !== undefined) {
    buildHelperMigration({ role, domain: context.domain, tableOf: recorder.tableOf, specFiles: [], platform: context.platform });
  } else if (fn.actorField !== undefined) {
    buildBoundaryHelperMigration({ field: fn.actorField, domain: context.domain, tableOf: recorder.tableOf, specFiles: [], platform: context.platform });
  }
  return recorder.seen();
}

/**
 * 表の DDL(`ddl_migration`)に出る、**参照の欄が指す行を読む条件のトリガ**の本文が型として名指す相手の表(自表を除く)。
 * 本文は `declare v public.{相手の表};` で相手の表の行の型を使うので、相手の表が先に無いと、空の DB で関数の作成が落ちる。
 * どのトリガがこの形で、どの表を読むかは、生成器が使う判定(`refCheckOf`)の計画の行そのものである。
 *
 * @param table 対象の表
 * @param context 文脈
 * @returns 本文が読む相手の表
 */
export function referenceTriggerTables(table: DataTableSpec, context: NamingContext): readonly string[] {
  const names = table.triggers.flatMap((trigger) => {
    const judged = refCheckOf(trigger, table, context.domain, context.dataTables.tables);
    return judged.kind === 'ok' ? judged.plan.rows.map((row) => row.table) : [];
  });
  return [...new Set(names)].filter((name) => name !== table.table);
}
