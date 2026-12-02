/**
 * `test_cases` のパーサー(全仕様種の共有の読み口)が `needs`(ADR-0021 D1)を読むこと。
 *
 * - `needs` は任意。無ければ test case は `needs` を持たない
 * - 書いてあれば、持ち主の id の並びとして読む(中身の検証 = 持ち主の一覧にあるか・書ける種類かは P15 の仕事)
 * - 空の並び・並びでない値・文字列でない要素・重複は error。読めなかった `needs` は test case に載せない
 *   (免除が効かない側 = 厳しい側に倒す)。test case 自体は、`needs` 以外が正しければ読めたまま残る
 */

import { describe, expect, it } from 'vitest';
import { SpecReporter } from '../../../lib/model/parse-common.js';
import { parseTestCases } from '../../../lib/model/parse-test-case.js';
import { YamlReader } from '../../../lib/model/yaml-reader.js';

const FILE = 'docs/specs/backend/actions/loan/report_overdue.md';

/** 正しい test case 1 件(`needs` を足して使う)。 */
function testCase(extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> {
  return {
    id: 'TC-LOAN-REPORT_OVERDUE-901',
    type: 'integration',
    covers: ['success'],
    by_role: 'librarian',
    spec_ids: ['loan.report_overdue'],
    implementation: 'app/src/composition/__tests__/loan/report-overdue-reminder.test.ts::延滞の報告のあと、積まれた督促を処理する',
    ...extra,
  };
}

function read(cases: readonly unknown[]) {
  const reporter = new SpecReporter(FILE);
  const parsed = parseTestCases(new YamlReader({ test_cases: cases }, '', reporter), reporter);
  return { parsed, findings: reporter.findings() };
}

describe('test case の needs の読み取り', () => {
  it('needs が無ければ、test case は needs を持たない', () => {
    const { parsed, findings } = read([testCase()]);

    expect(findings).toEqual([]);
    expect(parsed?.[0]).toBeDefined();
    expect(parsed?.[0] && 'needs' in parsed[0]).toBe(false);
  });

  it('needs を持ち主の id の並びとして読む(宣言順のまま)', () => {
    const { parsed, findings } = read([testCase({ needs: ['notification-catalog', 'job-catalog'] })]);

    expect(findings).toEqual([]);
    expect(parsed?.[0]?.needs).toEqual(['notification-catalog', 'job-catalog']);
  });

  it('空の並びは error で、needs は test case に載らない(test case 自体は残る)', () => {
    const { parsed, findings } = read([testCase({ needs: [] })]);

    expect(findings.filter((finding) => finding.severity === 'error').map((finding) => finding.location.pointer)).toEqual(['test_cases[0].needs']);
    expect(findings[0]?.message).toContain('needs が空です');
    expect(parsed?.[0]?.id).toBe('TC-LOAN-REPORT_OVERDUE-901');
    expect(parsed?.[0] && 'needs' in parsed[0]).toBe(false);
  });

  it.each([
    ['文字列', 'job-catalog'],
    ['マッピング', { 'job-catalog': true }],
    ['数', 3],
  ])('並びでない値(%s)は error で、needs は test case に載らない', (_label, value) => {
    const { parsed, findings } = read([testCase({ needs: value })]);

    expect(findings.some((finding) => finding.severity === 'error' && finding.location.pointer === 'test_cases[0].needs')).toBe(true);
    expect(parsed?.[0] && 'needs' in parsed[0]).toBe(false);
  });

  it('文字列でない要素は error で、needs は test case に載らない(読めた要素だけで免除しない)', () => {
    const { parsed, findings } = read([testCase({ needs: ['job-catalog', 7] })]);

    expect(findings.some((finding) => finding.severity === 'error' && finding.location.pointer === 'test_cases[0].needs[1]')).toBe(true);
    expect(parsed?.[0] && 'needs' in parsed[0]).toBe(false);
  });

  it('重複は error で、needs は test case に載らない', () => {
    const { parsed, findings } = read([testCase({ needs: ['job-catalog', 'job-catalog'] })]);

    expect(findings.filter((finding) => finding.severity === 'error')).toHaveLength(1);
    expect(findings[0]?.message).toContain('job-catalog');
    expect(findings[0]?.message).toContain('重複');
    expect(findings[0]?.location.pointer).toBe('test_cases[0].needs');
    expect(parsed?.[0] && 'needs' in parsed[0]).toBe(false);
  });

  it('needs の指摘は他の test case を巻き込まない', () => {
    const { parsed } = read([testCase({ needs: [] }), testCase({ id: 'TC-LOAN-REPORT_OVERDUE-902', needs: ['job-catalog'] })]);

    expect(parsed?.map((c) => c.id)).toEqual(['TC-LOAN-REPORT_OVERDUE-901', 'TC-LOAN-REPORT_OVERDUE-902']);
    expect(parsed?.[1]?.needs).toEqual(['job-catalog']);
  });
});
