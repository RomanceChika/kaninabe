/**
 * 実装の範囲の要約の行(`formatScopeSummary`)が、`needs` で待っている test の件数を言う(ADR-0021 D5)。
 *
 *   - `implemented` を宣言した製品(報告がある)では、必ず出す: 件数(0 を含む)、または走査できなかったときの「未判定」
 *   - 「確かめて 0 件」と「確かめられなかった」を分ける(未判定のとき、0 件とは言わない)
 *   - 内訳の id は `--list-out-of-scope`(listNames)のときだけ。`{TC} → {待っている持ち主の id}`
 *   - 既定の行(公開される log に載りうる)は種類と件数だけで、id を含まない
 *   - 宣言が無い製品には報告そのものが無いので、何も出さない(`partitionByScope` の `report` が null)
 */

import { describe, expect, it } from 'vitest';
import type { ScopeReport } from '../../../lib/scope/partition.js';
import { formatScopeSummary } from '../../../lib/scope/summary.js';
import { partitionByScope } from '../../../lib/scope/partition.js';
import { makeFinding } from '../../../lib/kernel/finding.js';
import { absentFor } from '../../../lib/kernel/scope-owner.js';
import { ALL_USES, CHECK_OUT, JOB_CATALOG, NOTIFICATION_CATALOG, OWNERS, REPORT_OVERDUE } from '../../helpers/needs-fixture.js';

const REPORT: ScopeReport = {
  declared: 1,
  kinds: { action: 1, catalog: 2 },
  owners: [CHECK_OUT, JOB_CATALOG, NOTIFICATION_CATALOG],
  relieved: 3,
  excused: { count: 2, rows: [{ tc: 'TC-LOAN-REPORT_OVERDUE-901', ids: ['job-catalog', 'notification-catalog'] }, { tc: 'TC-LOAN-REPORT_OVERDUE-902', ids: ['job-catalog'] }] },
};

/** これまでの行(`needs` の件数を足す前から変わらない部分)。 */
const BASE_LINE = '実装の範囲: 宣言 1 件。範囲の外: action 1 / catalog 2 (求めなかった突合 3 件)';

describe('要約の行: needs で待っている test の件数', () => {
  it('これまでの行は先頭のまま変わらず、件数が続く', () => {
    const line = formatScopeSummary(REPORT, { listNames: false });

    expect(line.startsWith(BASE_LINE)).toBe(true);
    expect(line).toContain('needs で待っている test: 2 件');
  });

  it('0 件も出す(確かめて 0 件)', () => {
    const line = formatScopeSummary({ ...REPORT, excused: { count: 0, rows: [] } }, { listNames: false });

    expect(line).toContain('needs で待っている test: 0 件');
    expect(line).not.toContain('未判定');
  });

  it('実装の木を走査できなかったとき(excused が null)は、件数の 0 を出さず未判定と言う', () => {
    const line = formatScopeSummary({ ...REPORT, excused: null }, { listNames: false });

    expect(line).toContain('needs で待っている test は未判定(実装の木を走査できませんでした)');
    expect(line).not.toMatch(/needs で待っている test: \d+ 件/u);
  });

  it('既定の行は id を含まない(種類と件数だけ。公開される log に載りうる)', () => {
    const line = formatScopeSummary(REPORT, { listNames: false });

    for (const secret of ['TC-LOAN-REPORT_OVERDUE-901', 'job-catalog', 'notification-catalog', 'loan-check_out-action']) expect(line).not.toContain(secret);
  });

  it('listNames のとき、範囲の外の仕様に続けて `{TC} → {id}` を並べる', () => {
    const text = formatScopeSummary(REPORT, { listNames: true });

    expect(text).toContain('範囲の外の仕様: action:loan-check_out-action / catalog:job-catalog / catalog:notification-catalog');
    expect(text).toContain('TC-LOAN-REPORT_OVERDUE-901 → job-catalog, notification-catalog');
    expect(text).toContain('TC-LOAN-REPORT_OVERDUE-902 → job-catalog');
  });

  it('listNames でも、未判定のときは行を並べない(件数が無いので内訳も無い)', () => {
    const text = formatScopeSummary({ ...REPORT, excused: null }, { listNames: true });

    expect(text).not.toContain('TC-LOAN-REPORT_OVERDUE-901 →');
  });

  it('listNames でも、0 件なら行は無い', () => {
    expect(formatScopeSummary({ ...REPORT, excused: { count: 0, rows: [] } }, { listNames: true })).not.toContain('→');
  });
});

describe('仕分けの報告から要約まで(宣言の有無)', () => {
  const finding = absentFor(
    REPORT_OVERDUE,
    makeFinding('A6', { message: 'x', location: { file: 'f', pointer: 'test_cases.TC-LOAN-REPORT_OVERDUE-901' }, suggestion: 's', counterexample: { test_case: 'TC-LOAN-REPORT_OVERDUE-901' } }),
    [JOB_CATALOG.id],
  );

  it('宣言した製品: 報告の件数がそのまま行に出る', () => {
    const report = partitionByScope([finding], { declared: true, ids: [REPORT_OVERDUE.id] }, OWNERS, { uses: ALL_USES, unloaded: [] }).report;

    expect(report).not.toBeNull();
    expect(formatScopeSummary(report as ScopeReport, { listNames: true })).toContain('TC-LOAN-REPORT_OVERDUE-901 → job-catalog');
  });

  it('宣言が無い製品: 報告が無い(要約の行そのものが無い。needs の件数も出さない)', () => {
    expect(partitionByScope([finding], { declared: false }, OWNERS, { uses: ALL_USES, unloaded: [] }).report).toBeNull();
  });
});
