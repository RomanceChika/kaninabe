/**
 * code-implemented-scope の `owners`(持ち主の全種類ごとの id → 範囲の中か)のユニットテスト。
 *
 * 表は範囲の決定の写しで、画面・クエリ・操作などを 1 つずつ回す手書きのテストが `walkInScope` を通して読む正である。
 * ここでは、種類が必ず全部載ること・id の並び・各 id の範囲の中と外・宣言なしと空の宣言・`inScopeTables` との一致・
 * 見出しが全種類の仕様を名指す(画面だけを足した変更も鮮度の検査に見える)ことを固定する。
 * 題材は図書館のデモと、仮の語(`entry` / `room`)である。
 */

import { describe, expect, it } from 'vitest';
import { implementedScopeGenerator } from '../../../../lib/generate/render/code-implemented-scope.js';
import type { GenerateContext } from '../../../../lib/gen-kit/generator.js';
import type { ScopeOwner, ScopeOwnerKind } from '../../../../lib/kernel/scope-owner.js';
import type { DataTableSpec } from '../../../../lib/model/data/types.js';
import type { ProductImplemented } from '../../../../lib/model/product/implemented.js';
import { specPath } from '../../../../lib/model/product/paths.js';
import { aggregate, specModel, stubGuards } from '../../../helpers/model-builder.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { actionSpec, scanDecl } from '../../../helpers/trace-builder.js';
import { querySpec } from '../../../helpers/query-builder.js';
import { screenSpec } from '../../../helpers/screen-builder.js';
import { usecaseSpec } from '../../../helpers/usecase-builder.js';
import { jobModel, outboxJob } from '../../../helpers/job-builder.js';
import { notificationModel } from '../../../helpers/notification-builder.js';
import { authModel } from '../../../helpers/auth-builder.js';
import { guaranteeModel } from '../../../helpers/guarantee-builder.js';
import { externalModel } from '../../../helpers/external-builder.js';
import { configModel } from '../../../helpers/config-builder.js';
import { tokenSpec } from '../../../helpers/design-builder.js';
import { NO_GATES } from '../../../helpers/generate-context.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { TEST_PLATFORM, TEST_LAYOUT } from '../../../helpers/platform.js';
import { scopeOf, type ScopeTable } from '../../../helpers/implemented-scope-eval.js';

const KINDS: readonly ScopeOwnerKind[] = ['action', 'query', 'screen', 'table', 'usecase', 'scan', 'invariant', 'catalog'];

const TABLES: readonly DataTableSpec[] = [dataTable('entries', { entity: 'entry' }), dataTable('rooms', { entity: 'room' })];

/** 全種類の持ち主 1 つ以上(画面は 3 つ・カタログは 2 枚)。順は故意に昇順でない。 */
const UNIVERSE: readonly ScopeOwner[] = [
  { kind: 'screen', id: 'screen-patron-home' },
  { kind: 'screen', id: 'screen-loan-list' },
  { kind: 'screen', id: 'screen-loan-detail' },
  { kind: 'action', id: 'action-loan-checkout' },
  { kind: 'query', id: 'query-loans-by-patron' },
  { kind: 'table', id: 'table-entries' },
  { kind: 'table', id: 'table-rooms' },
  { kind: 'usecase', id: 'usecase-borrow-book' },
  { kind: 'scan', id: 'loan.expire' },
  { kind: 'invariant', id: 'INV-LOAN-001' },
  { kind: 'catalog', id: 'job-catalog' },
  { kind: 'catalog', id: 'notification-catalog' },
  { kind: 'catalog', id: 'auth-flow' },
];

function contextOf(implemented: ProductImplemented, owners: readonly ScopeOwner[] = UNIVERSE, extra: Partial<GenerateContext> = {}): GenerateContext {
  return {
    roots: TEST_ROOTS,
    platform: TEST_PLATFORM,
    layout: TEST_LAYOUT,
    gates: NO_GATES,
    guards: stubGuards(),
    dataTables: dataTableModel(TABLES, true),
    implementedScope: { implemented, owners },
    ...extra,
  };
}

function scopeFor(implemented: ProductImplemented, owners: readonly ScopeOwner[] = UNIVERSE): ScopeTable {
  const sections = implementedScopeGenerator.generate(specModel([]), contextOf(implemented, owners));
  return scopeOf(sections[0]?.content ?? '');
}

describe('code-implemented-scope — owners: 種類と並び', () => {
  it('8 つの種類が必ず全部載る(持ち主の無い製品でも、種類ごとに空のオブジェクト)', () => {
    const empty = scopeFor({ declared: false }, []);

    expect(Object.keys(empty.owners)).toEqual([...KINDS].sort());
    for (const kind of KINDS) expect(empty.owners[kind]).toEqual({});
  });

  it('各種類の id は昇順で、持ち主の一覧の順に依らない', () => {
    const table = scopeFor({ declared: false });

    expect(Object.keys(table.owners.screen)).toEqual(['screen-loan-detail', 'screen-loan-list', 'screen-patron-home']);
    expect(Object.keys(table.owners.catalog)).toEqual(['auth-flow', 'job-catalog', 'notification-catalog']);
    expect(JSON.stringify(scopeFor({ declared: false }, [...UNIVERSE].reverse()).owners)).toBe(JSON.stringify(table.owners));
  });
});

describe('code-implemented-scope — owners: 範囲の中か', () => {
  it('キーが無い(declared: false): 全部の持ち主が真', () => {
    const table = scopeFor({ declared: false });

    expect(table.owners.screen).toEqual({ 'screen-loan-detail': true, 'screen-loan-list': true, 'screen-patron-home': true });
    expect(table.owners.catalog).toEqual({ 'auth-flow': true, 'job-catalog': true, 'notification-catalog': true });
    expect(table.owners.action).toEqual({ 'action-loan-checkout': true });
    expect(table.owners.query).toEqual({ 'query-loans-by-patron': true });
    expect(table.owners.usecase).toEqual({ 'usecase-borrow-book': true });
    expect(table.owners.table).toEqual({ 'table-entries': true, 'table-rooms': true });
    expect(table.owners.scan).toEqual({ 'loan.expire': true });
    expect(table.owners.invariant).toEqual({ 'INV-LOAN-001': true });
  });

  it('implemented: [] — declared は true で、全部の持ち主が偽(種類は全部載ったまま)', () => {
    const table = scopeFor({ declared: true, ids: [] });

    expect(table.declared).toBe(true);
    expect(Object.keys(table.owners)).toEqual([...KINDS].sort());
    // 空の範囲は「持ち主はいるが、全員が範囲の外」である。id を落として空の表を返す実装を通さない
    expect(table.owners.screen).toEqual({ 'screen-loan-detail': false, 'screen-loan-list': false, 'screen-patron-home': false });
    expect(table.owners.catalog).toEqual({ 'auth-flow': false, 'job-catalog': false, 'notification-catalog': false });
    expect(table.owners.action).toEqual({ 'action-loan-checkout': false });
    expect(table.owners.query).toEqual({ 'query-loans-by-patron': false });
    expect(table.owners.usecase).toEqual({ 'usecase-borrow-book': false });
    expect(table.owners.scan).toEqual({ 'loan.expire': false });
    expect(table.owners.invariant).toEqual({ 'INV-LOAN-001': false });
    expect(table.owners.table).toEqual({ 'table-entries': false, 'table-rooms': false });
  });

  it('一部の範囲: 宣言した id の持ち主だけが真で、種類ごとに載る', () => {
    const table = scopeFor({ declared: true, ids: ['screen-loan-list', 'auth-flow', 'action-loan-checkout', 'INV-LOAN-001', 'loan.expire', 'table-rooms'] });

    expect(table.owners.screen).toEqual({ 'screen-loan-detail': false, 'screen-loan-list': true, 'screen-patron-home': false });
    expect(table.owners.catalog).toEqual({ 'auth-flow': true, 'job-catalog': false, 'notification-catalog': false });
    expect(table.owners.action).toEqual({ 'action-loan-checkout': true });
    expect(table.owners.query).toEqual({ 'query-loans-by-patron': false });
    expect(table.owners.usecase).toEqual({ 'usecase-borrow-book': false });
    expect(table.owners.scan).toEqual({ 'loan.expire': true });
    expect(table.owners.invariant).toEqual({ 'INV-LOAN-001': true });
    expect(table.owners.table).toEqual({ 'table-entries': false, 'table-rooms': true });
  });

  it('同じ答えが関数の inScope と inScopeTables にも出る(1 本の決定の写し): 表の答えは owners.table と inScopeTables で一致する', () => {
    for (const implemented of [{ declared: false }, { declared: true, ids: [] }, { declared: true, ids: ['table-rooms'] }] as const) {
      const table = scopeFor(implemented);
      const fromOwners = Object.entries(table.owners.table)
        .filter(([, flag]) => flag)
        .map(([id]) => TABLES.find((spec) => spec.id === id)?.table)
        .sort();

      expect(table.inScopeTables).toEqual(fromOwners);
    }
  });
});

describe('code-implemented-scope — owners: 見出し', () => {
  const headerOf = (ctx: GenerateContext): string => (implementedScopeGenerator.generate(specModel([]), ctx)[0]?.content ?? '').split('*/')[0] ?? '';

  it('画面だけを足した変更も、見出しの出どころに現れる(鮮度の検査が見つける)', () => {
    const screen = screenSpec({ name: 'loan_list' });
    const base = contextOf({ declared: false });
    const withScreen = contextOf({ declared: false }, UNIVERSE, { screens: { available: true, screens: [screen], chromes: [], unexposed: [], unreachableStates: [], unseenStates: [] } });

    expect(headerOf(base)).not.toContain(screen.location.file);
    expect(headerOf(withScreen)).toContain(screen.location.file);
  });

  it('持ち主を出した全種類の仕様を名指す: 表・操作・読み取り・画面・ユースケース・カタログ 7 枚(ジョブ・通知・認証・保証・外部連携・設定・デザイントークン)・不変条件・走査', () => {
    const action = actionSpec({ handles: 'loan.checkout' });
    const query = querySpec({ name: 'loans_by_patron', source: 'loan', for: ['patron'], scopeUsed: 'own' });
    const screen = screenSpec({ name: 'loan_list' });
    const usecase = usecaseSpec({ saves: [] });
    const jobs = jobModel([outboxJob('mail-digest')]);
    const notifications = notificationModel([]);
    const auth = authModel();
    const guarantees = guaranteeModel([]);
    const external = externalModel([]);
    const config = configModel([]);
    const design = { available: true, spec: tokenSpec({}) };
    const invariantsFile = 'docs/specs/domain/loan/invariants.md';
    const domain = specModel([aggregate('loan', { invariants: { invariants: [], location: { file: invariantsFile } } as never })]);
    const ctx = contextOf({ declared: false }, UNIVERSE, {
      actions: { actions: [action], unhandled: [], scans: [scanDecl('loan.expire')], unscanned: [], testTagBaseline: [] },
      queries: { available: true, queries: [query] },
      screens: { available: true, screens: [screen], chromes: [], unexposed: [], unreachableStates: [], unseenStates: [] },
      usecases: { available: true, usecases: [usecase] },
      jobs,
      notifications,
      auth,
      guarantees,
      external,
      config,
      design,
    });
    const header = (implementedScopeGenerator.generate(domain, ctx)[0]?.content ?? '').split('*/')[0] ?? '';

    for (const file of [
      TABLES[0]?.location.file,
      action.location.file,
      query.location.file,
      screen.location.file,
      usecase.location.file,
      jobs.catalog?.location.file,
      notifications.catalog?.location.file,
      auth.flow?.location.file,
      guarantees.catalog?.location.file,
      external.catalog?.location.file,
      config.catalog?.location.file,
      design.spec.file,
      invariantsFile,
      specPath(TEST_ROOTS, 'backend/actions/README.md'),
    ]) {
      expect(file, 'テストの前提(出どころの宣言)').toBeDefined();
      expect(header).toContain(file ?? '');
    }
  });
});
