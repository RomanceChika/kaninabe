/**
 * `needs`(ADR-0021)のテストが共有する材料。デモ製品(図書館)の持ち主の一覧と、台帳のエントリの作り方。
 *
 * `needs` を持つ台帳のエントリは `TcRegistryEntry` に欄を足さず、構造的に上位の型(`NeedingTcRegistryEntry`)で作る。
 */

import type { ScopeOwner } from '../../lib/kernel/scope-owner.js';
import type { SpecKind } from '../../lib/model/product/uses.js';
import type { NeedContext } from '../../lib/scope/needs.js';
import type { OwnedTcRegistryEntry } from '../../lib/testcase/owner.js';
import type { NeedingTcRegistryEntry } from '../../lib/testcase/needs.js';
import type { TcRegistryEntry } from '../../lib/testcase/types.js';

/** 入口の持ち主(操作)。 */
export const REPORT_OVERDUE: ScopeOwner = { kind: 'action', id: 'loan-report_overdue-action' };
/** 入口とは別の操作・表・画面(`needs` に書けない種類の、実在する持ち主)。 */
export const CHECK_OUT: ScopeOwner = { kind: 'action', id: 'loan-check_out-action' };
export const LOANS_TABLE: ScopeOwner = { kind: 'table', id: 'table-loans' };
export const ITEM_LIST: ScopeOwner = { kind: 'screen', id: 'screen-item-list' };

/** カタログの持ち主(`needs` に書ける 4 つ)。 */
export const JOB_CATALOG: ScopeOwner = { kind: 'catalog', id: 'job-catalog' };
export const NOTIFICATION_CATALOG: ScopeOwner = { kind: 'catalog', id: 'notification-catalog' };
export const AUTH_FLOW: ScopeOwner = { kind: 'catalog', id: 'auth-flow' };
export const EXTERNAL_CATALOG: ScopeOwner = { kind: 'catalog', id: 'external-catalog' };
/** カタログの持ち主(`needs` に書けない 3 つ)。 */
export const GUARANTEE_CATALOG: ScopeOwner = { kind: 'catalog', id: 'guarantee-catalog' };
export const CONFIG_CATALOG: ScopeOwner = { kind: 'catalog', id: 'config-catalog' };
export const DESIGN_TOKENS: ScopeOwner = { kind: 'catalog', id: 'design-tokens' };

/** `needs` に書ける 4 つ。 */
export const NEED_CATALOGS: readonly ScopeOwner[] = [JOB_CATALOG, NOTIFICATION_CATALOG, AUTH_FLOW, EXTERNAL_CATALOG];

/** 持ち主の全体(`scopeOwners` の結果の代わり)。 */
export const OWNERS: readonly ScopeOwner[] = [
  REPORT_OVERDUE,
  CHECK_OUT,
  LOANS_TABLE,
  ITEM_LIST,
  JOB_CATALOG,
  NOTIFICATION_CATALOG,
  AUTH_FLOW,
  EXTERNAL_CATALOG,
  GUARANTEE_CATALOG,
  CONFIG_CATALOG,
  DESIGN_TOKENS,
];

/** 全部の種類を採る。 */
export const ALL_USES: readonly SpecKind[] = [
  'actions',
  'queries',
  'data_tables',
  'notifications',
  'jobs',
  'config',
  'auth',
  'guarantees',
  'external',
  'surface',
  'screens',
  'usecases',
  'ux_principles',
  'design_tokens',
];

/** 仕分けと P15 が共有する文脈(`needs` の id を判定する材料)。 */
export function needContext(overrides: Partial<NeedContext> = {}): NeedContext {
  return { owners: OWNERS, uses: ALL_USES, unloaded: [], ...overrides };
}

/** 台帳のエントリ(入口は延滞の報告の操作)。`needs` を渡すと `needs` を持つエントリになる。 */
export function tcEntry(tcId: string, overrides: Partial<TcRegistryEntry> = {}): TcRegistryEntry {
  return {
    tcId,
    specKind: 'action_spec',
    specId: REPORT_OVERDUE.id,
    specIds: ['loan.report_overdue'],
    implementation: {
      raw: 'app/src/composition/__tests__/loan/report-overdue-reminder.test.ts::延滞の報告のあと、積まれた督促を処理する',
      file: 'app/src/composition/__tests__/loan/report-overdue-reminder.test.ts',
      testName: '延滞の報告のあと、積まれた督促を処理する',
    },
    location: { file: 'docs/specs/backend/actions/loan/report_overdue.md', pointer: `test_cases.${tcId}` },
    specFile: 'docs/specs/backend/actions/loan/report_overdue.md',
    ...overrides,
  };
}

/** `needs` を持つ台帳のエントリ。 */
export function needingEntry(tcId: string, needs: readonly string[], overrides: Partial<TcRegistryEntry> = {}): NeedingTcRegistryEntry {
  return { ...tcEntry(tcId, overrides), needs };
}

/** 仕組み自身の台帳の行(持ち主つき)に `needs` を持たせたもの。 */
export function frameworkEntry(tcId: string, needs: readonly string[]): OwnedTcRegistryEntry & NeedingTcRegistryEntry {
  return {
    ...tcEntry(tcId, { specKind: 'guarantee_spec', specId: 'framework-guarantee-catalog', specIds: ['framework-guarantee-catalog'] }),
    owner: 'framework',
    needs,
  };
}
