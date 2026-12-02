/**
 * 実装の範囲の仕分け(`partitionByScope` / `findingsInScope`)が `needs`(ADR-0021 D2)を読む境界。
 *
 * 免除の規則は、これまでの 1 つの比較に `needs` の分を足すだけである。
 *   免除 = 印の持ち主が範囲の外 **または** `needs` のどれか 1 つが「P15 を通るカタログで、宣言されていない」(ANY)
 * 守るのは、免除が**広がりすぎない**向きの境界。1 つずつ固定する:
 *   - 4 つのカタログの各々が免除する(宣言していなければ)
 *   - 免除しない(件数にも入らない): 一覧に無い id・`uses` に無い種類・読めなかった種類・自分自身の持ち主・4 つのカタログでない実在の持ち主
 *   - 推移しない・宣言が無ければ効かない・範囲が広がれば切れる・印を作らない
 *   - 件数は `needs` だけを理由に外れた指摘に限る(持ち主も範囲の外のものは入らない)
 */

import { describe, expect, it } from 'vitest';
import { makeFinding, type Finding } from '../../../lib/kernel/finding.js';
import { absentFor, type ScopeOwner } from '../../../lib/kernel/scope-owner.js';
import type { ProductImplemented } from '../../../lib/model/product/implemented.js';
import { findingsInScope, partitionByScope } from '../../../lib/scope/partition.js';
import {
  ALL_USES,
  AUTH_FLOW,
  CHECK_OUT,
  EXTERNAL_CATALOG,
  GUARANTEE_CATALOG,
  ITEM_LIST,
  JOB_CATALOG,
  LOANS_TABLE,
  NEED_CATALOGS,
  NOTIFICATION_CATALOG,
  OWNERS,
  REPORT_OVERDUE,
} from '../../helpers/needs-fixture.js';

const ENV = { uses: ALL_USES, unloaded: [] } as const;

/** 印つきの error(「テストが無い」)。持ち主 `owner` の test case `tcId` が `needs` を持つ。 */
function tagged(owner: ScopeOwner, tcId: string, needs?: readonly string[]): Finding {
  return absentFor(
    owner,
    makeFinding('A6', {
      message: `${tcId} の implementation が指すテストファイルがありません`,
      location: { file: 'docs/specs/backend/actions/loan/report_overdue.md', pointer: `test_cases.${tcId}` },
      suggestion: 'テストを書く',
      counterexample: { test_case: tcId },
    }),
    needs,
  );
}

const only = (...ids: readonly string[]): ProductImplemented => ({ declared: true, ids });
const NOT_DECLARED: ProductImplemented = { declared: false };

/** 入口の持ち主(範囲の中)の test case が、`needs` を持つ。 */
const withNeeds = (needs: readonly string[], tcId = 'TC-LOAN-REPORT_OVERDUE-901'): Finding => tagged(REPORT_OVERDUE, tcId, needs);

describe('4 つのカタログの各々が免除する(持ち主は範囲の中・カタログは宣言されていない)', () => {
  it.each(NEED_CATALOGS.map((owner) => [owner.id]))('%s', (id) => {
    const result = partitionByScope([withNeeds([id])], only(REPORT_OVERDUE.id), OWNERS, ENV);

    expect(result.kept).toEqual([]);
    expect(result.relieved).toHaveLength(1);
    expect(result.report?.excused).toEqual({ count: 1, rows: [{ tc: 'TC-LOAN-REPORT_OVERDUE-901', ids: [id] }] });
  });
});

describe('免除しない id は、残り、件数にも入らない', () => {
  const cases: readonly (readonly [string, string, Parameters<typeof partitionByScope>[3]])[] = [
    ['持ち主の一覧に無い id', 'ghost', ENV],
    ['uses に無い種類(jobs を採っていない)', JOB_CATALOG.id, { uses: ALL_USES.filter((kind) => kind !== 'jobs'), unloaded: [] }],
    ['読めなかった種類(一覧には載っている)', JOB_CATALOG.id, { uses: ALL_USES, unloaded: ['jobs'] }],
    ['4 つのカタログでない実在の持ち主(範囲の外の表)', LOANS_TABLE.id, ENV],
    ['4 つのカタログでない実在の持ち主(範囲の外の別の操作)', CHECK_OUT.id, ENV],
    ['4 つのカタログでない実在の持ち主(範囲の外の画面)', ITEM_LIST.id, ENV],
    ['4 つのカタログでない実在の持ち主(範囲の外の保証台帳)', GUARANTEE_CATALOG.id, ENV],
  ];

  it.each(cases)('%s', (_label, id, env) => {
    // 一覧から外すのは uses の行だけ。読めなかった種類の行は、一覧に載ったまま(実際の状態)で確かめる。
    const universe = env.uses.includes('jobs') ? OWNERS : OWNERS.filter((owner) => owner.id !== JOB_CATALOG.id);
    const finding = withNeeds([id]);

    const result = partitionByScope([finding], only(REPORT_OVERDUE.id), universe, env);

    expect(result.kept).toEqual([finding]);
    expect(result.relieved).toEqual([]);
    expect(result.report?.excused).toEqual({ count: 0, rows: [] });
  });

  it('自分自身の持ち主は免除の理由にならず、件数にも入らない(持ち主の外れが理由なら、これまでの件数に入る)', () => {
    // job-catalog の test case が needs に job-catalog を書いた形(P15 が error にする形)。持ち主は範囲の外なので、持ち主の理由で外れる。
    const result = partitionByScope([tagged(JOB_CATALOG, 'TC-JOB-CATALOG-901', [JOB_CATALOG.id])], only(REPORT_OVERDUE.id), OWNERS, ENV);

    expect(result.relieved).toHaveLength(1);
    expect(result.report?.relieved).toBe(1);
    expect(result.report?.excused).toEqual({ count: 0, rows: [] });
  });

  it('自分自身の持ち主が範囲の中なら、needs に自身を書いても何も免除しない', () => {
    const finding = tagged(JOB_CATALOG, 'TC-JOB-CATALOG-901', [JOB_CATALOG.id]);

    const result = partitionByScope([finding], only(JOB_CATALOG.id), OWNERS, ENV);

    expect(result.kept).toEqual([finding]);
    expect(result.report?.excused?.count).toBe(0);
  });

  it('印の持ち主が持ち主の一覧に無い指摘は、needs があっても外さず、件数にも入れない(仕分けの ⑤ と同じ厳しい側)', () => {
    const stray: ScopeOwner = { kind: 'action', id: 'ghost-action' };
    const finding = tagged(stray, 'TC-GHOST-901', [JOB_CATALOG.id]);

    const result = partitionByScope([finding], only(REPORT_OVERDUE.id), OWNERS, ENV);

    expect(result.kept).toEqual([finding]);
    expect(result.relieved).toEqual([]);
    expect(result.report?.excused).toEqual({ count: 0, rows: [] });
  });
});

describe('ANY: needs のどれか 1 つが範囲の外なら免除する', () => {
  it('1 つが宣言済み・1 つが宣言されていない: 免除する', () => {
    const result = partitionByScope([withNeeds([JOB_CATALOG.id, NOTIFICATION_CATALOG.id])], only(REPORT_OVERDUE.id, JOB_CATALOG.id), OWNERS, ENV);

    expect(result.relieved).toHaveLength(1);
    expect(result.report?.excused).toEqual({ count: 1, rows: [{ tc: 'TC-LOAN-REPORT_OVERDUE-901', ids: [NOTIFICATION_CATALOG.id] }] });
  });

  it('宣言されていない待ち先は、書いた順に全部名指される', () => {
    const result = partitionByScope([withNeeds([EXTERNAL_CATALOG.id, AUTH_FLOW.id, JOB_CATALOG.id])], only(REPORT_OVERDUE.id, AUTH_FLOW.id), OWNERS, ENV);

    expect(result.report?.excused?.rows).toEqual([{ tc: 'TC-LOAN-REPORT_OVERDUE-901', ids: [EXTERNAL_CATALOG.id, JOB_CATALOG.id] }]);
  });

  it('免除は自然に切れる: needs のカタログが全部宣言されると、その test case はまた求められる', () => {
    const finding = withNeeds([JOB_CATALOG.id, NOTIFICATION_CATALOG.id]);

    const grown = partitionByScope([finding], only(REPORT_OVERDUE.id, JOB_CATALOG.id, NOTIFICATION_CATALOG.id), OWNERS, ENV);

    expect(grown.kept).toEqual([finding]);
    expect(grown.report?.excused).toEqual({ count: 0, rows: [] });
  });

  it('推移しない: B を待つ test case は B が宣言されていれば残り、B の test case が何を待っているかは見ない', () => {
    const waitsForJobs = withNeeds([JOB_CATALOG.id], 'TC-LOAN-REPORT_OVERDUE-901');
    const jobsWaitsForNotifications = tagged(JOB_CATALOG, 'TC-JOB-CATALOG-901', [NOTIFICATION_CATALOG.id]);

    // job-catalog を宣言し、notification-catalog は宣言しない。job-catalog の test case は notification を待って免除される。
    const result = partitionByScope([waitsForJobs, jobsWaitsForNotifications], only(REPORT_OVERDUE.id, JOB_CATALOG.id), OWNERS, ENV);

    expect(result.kept).toEqual([waitsForJobs]);
    expect(result.relieved).toEqual([jobsWaitsForNotifications]);
  });
});

describe('件数は needs だけを理由に外れた指摘に限る', () => {
  it('持ち主も範囲の外で外れたものは、これまでの件数に入り、needs の件数に入らない', () => {
    const bothOut = tagged(CHECK_OUT, 'TC-LOAN-CHECK_OUT-901', [JOB_CATALOG.id]);
    const needsOnly = withNeeds([JOB_CATALOG.id]);

    const result = partitionByScope([bothOut, needsOnly], only(REPORT_OVERDUE.id), OWNERS, ENV);

    expect(result.relieved).toHaveLength(2);
    expect(result.report?.relieved).toBe(2);
    expect(result.report?.excused).toEqual({ count: 1, rows: [{ tc: 'TC-LOAN-REPORT_OVERDUE-901', ids: [JOB_CATALOG.id] }] });
  });

  it('needs を持たない製品の報告の件数は変わらない(excused は 0 件)', () => {
    const result = partitionByScope([tagged(CHECK_OUT, 'TC-LOAN-CHECK_OUT-001')], only(REPORT_OVERDUE.id), OWNERS, ENV);

    expect(result.report).toMatchObject({ declared: 1, relieved: 1, excused: { count: 0, rows: [] } });
  });

  it('test case が 2 件なら、件数は 2 件で、行も test case ごとに 1 行ずつ(宣言順)', () => {
    const result = partitionByScope([withNeeds([JOB_CATALOG.id], 'TC-A-B-901'), withNeeds([JOB_CATALOG.id], 'TC-A-B-902')], only(REPORT_OVERDUE.id), OWNERS, ENV);

    expect(result.report?.excused?.count).toBe(2);
    expect(result.report?.excused?.rows.map((row) => row.tc)).toEqual(['TC-A-B-901', 'TC-A-B-902']);
  });
});

describe('宣言が無ければ効かず、印も作らない', () => {
  it('implemented の宣言が無い: needs があっても何も外れず、報告も無い', () => {
    const finding = withNeeds([JOB_CATALOG.id]);

    const result = partitionByScope([finding], NOT_DECLARED, OWNERS, ENV);

    expect(result.kept).toEqual([finding]);
    expect(result.relieved).toEqual([]);
    expect(result.report).toBeNull();
  });

  it('印の無い指摘は、needs を持つ test case の指摘でも絶対に移らない(needs は印を作らない)', () => {
    const plain = makeFinding('A6', {
      message: 'TC-LOAN-REPORT_OVERDUE-901 の "@tc" は別のファイルにあります',
      location: { file: 'docs/specs/backend/actions/loan/report_overdue.md' },
      suggestion: '直す',
      counterexample: { test_case: 'TC-LOAN-REPORT_OVERDUE-901' },
    });

    expect(partitionByScope([plain], only(REPORT_OVERDUE.id), OWNERS, ENV).kept).toEqual([plain]);
    expect(partitionByScope([plain], only(), OWNERS, ENV).kept).toEqual([plain]);
  });

  it('範囲を何も宣言しない(implemented: [])でも、needs だけを理由にした件数が数えられる', () => {
    const result = partitionByScope([withNeeds([JOB_CATALOG.id])], only(), OWNERS, ENV);

    // 持ち主(入口の操作)も範囲の外なので、これまでの件数に入る。needs の件数には入らない。
    expect(result.relieved).toHaveLength(1);
    expect(result.report?.excused?.count).toBe(0);
  });
});

describe('ビルドの関所(findingsInScope)は同じ仕分けを呼ぶ', () => {
  it('同じ宣言・同じ持ち主の一覧・同じ文脈で、partitionByScope の kept と同じ答え', () => {
    const findings = [withNeeds([JOB_CATALOG.id]), withNeeds([GUARANTEE_CATALOG.id], 'TC-LOAN-REPORT_OVERDUE-902'), tagged(CHECK_OUT, 'TC-LOAN-CHECK_OUT-001')];
    const scope = only(REPORT_OVERDUE.id);

    expect(findingsInScope(findings, scope, OWNERS, ENV)).toEqual([...partitionByScope(findings, scope, OWNERS, ENV).kept]);
    expect(findingsInScope(findings, scope, OWNERS, ENV)).toEqual([findings[1]]);
  });
});
