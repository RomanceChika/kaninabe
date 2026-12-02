/**
 * J8(ジョブカタログの test_cases ⇔ テスト)の規約網羅テスト。
 * 対象の要求: job-spec-writing.md の J8「test_cases[].implementation が実在し、テスト側の @tc と一致する」。
 * 突合そのものは A6 / H3 / X4 と共通実装(lib/testcase/test-trace-match.ts)なので、ここでは
 *   - J8 として動くこと
 *   - 持ち主(job-catalog)が、不在の指摘にだけ印として付くこと(**食い違いには付かない**)
 *   - app/ を走査できていない構成では何も見ないこと
 * を確かめる。
 *
 * 誤った実装と、それを捕まえるテスト:
 *   - 全部の指摘に印を付ける実装 → 「名前の食い違いは印なし」「別のファイルは印なし」が赤(「あるが食い違う」まで範囲の外で消える)
 *   - 印を付けない(持ち主 null のまま) → 「ファイルが無い」「@tc が無い」の印の断言が赤(範囲の外でも外れない)
 *   - 走査できない構成でも実行する → 「tests.available が false なら何も出ない」が赤(実装の木が無い製品が全部赤になる)
 *   - J8 を実装しない・登録しない → このファイルの全部が赤(import できない)/ 実行の段のテストが赤
 */

import { describe, expect, it } from 'vitest';
import { verifyJobTestTrace } from '../../../../lib/job/verifiers/j8-test-trace.js';
import { buildTcRegistry } from '../../../../lib/testcase/registry.js';
import { collectTcEntries } from '../../../../lib/spec-index/sources.js';
import { annotation, scanResult } from '../../../helpers/trace-builder.js';
import { jobModel } from '../../../helpers/job-builder.js';
import { notificationModel } from '../../../helpers/notification-builder.js';

const TEST_FILE = 'app/src/operation/__tests__/jobs/job-catalog.test.ts';
const TC = 'TC-JOB-CATALOG-001';
const NAME = '突合';
const OWNER = { kind: 'catalog', id: 'job-catalog' };

/** 台帳をジョブカタログだけから構築する(カタログに test_cases が 1 件ある)。 */
const REGISTRY = buildTcRegistry(collectTcEntries({ jobs: jobModel([]) }));

describe('J8 テスト突合(ジョブカタログ)', () => {
  it('実在するテストに @tc が付いていれば何も出ない', () => {
    const findings = verifyJobTestTrace(REGISTRY, scanResult({ testFiles: [TEST_FILE], annotations: [annotation({ tcId: TC, file: TEST_FILE, testName: NAME })] }));

    expect(findings).toEqual([]);
  });

  it('テストファイルが無く @tc もどこにも無ければ、J8 の error で、持ち主(job-catalog)の印が付く', () => {
    const findings = verifyJobTestTrace(REGISTRY, scanResult({ testFiles: [] }));

    expect(findings).toHaveLength(1);
    expect(findings[0]?.verifier).toBe('J8');
    expect(findings[0]?.severity).toBe('error');
    expect(findings[0]?.message).toBe(`${TC} の implementation が指すテストファイルがありません`);
    expect(findings[0]?.absentFor).toEqual(OWNER);
  });

  it('テストファイルはあるが @tc がどこにも無ければ、J8 の error で、持ち主の印が付く', () => {
    const findings = verifyJobTestTrace(REGISTRY, scanResult({ testFiles: [TEST_FILE] }));

    expect(findings).toHaveLength(1);
    expect(findings[0]?.verifier).toBe('J8');
    expect(findings[0]?.message).toBe(`${TC} に対応する "@tc ${TC}" がテストコードにありません`);
    expect(findings[0]?.absentFor).toEqual(OWNER);
  });

  it('テスト名の食い違いは error のままで、印は付かない(範囲の外でも消えない)', () => {
    const findings = verifyJobTestTrace(REGISTRY, scanResult({ testFiles: [TEST_FILE], annotations: [annotation({ tcId: TC, file: TEST_FILE, testName: '別の名前' })] }));

    expect(findings.some((finding) => finding.message.includes('テスト名が implementation と一致しません'))).toBe(true);
    for (const finding of findings) expect(finding.absentFor).toBeUndefined();
  });

  it('@tc が別のファイルにあれば、error のままで印は付かない', () => {
    const findings = verifyJobTestTrace(REGISTRY, scanResult({ testFiles: [TEST_FILE], annotations: [annotation({ tcId: TC, file: 'app/src/other.test.ts', testName: NAME })] }));

    expect(findings.length).toBeGreaterThan(0);
    for (const finding of findings) expect(finding.absentFor).toBeUndefined();
  });

  it('app/ を走査できていない構成(tests.available が false)では何も出ない', () => {
    expect(verifyJobTestTrace(REGISTRY, scanResult({ available: false, testFiles: [] }))).toEqual([]);
  });

  it('台帳に job_spec のエントリが無ければ何も出ない', () => {
    expect(verifyJobTestTrace(buildTcRegistry([]), scanResult({ testFiles: [] }))).toEqual([]);
  });

  it('他の種類の台帳エントリは見ない(J8 は job_spec だけ)', () => {
    const other = buildTcRegistry(collectTcEntries({ notifications: notificationModel([]) }));

    expect(verifyJobTestTrace(other, scanResult({ testFiles: [] }))).toEqual([]);
  });
});
