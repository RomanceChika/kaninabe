/**
 * 台帳のエントリが `needs`(ADR-0021)を持つ形。
 *
 * `TcRegistryEntry` の型には欄を足さない(C24 の写し元の閉包に入る葉で、触ると RPC のモデルの hash が動く)。
 * 構造的に上位の型 `NeedingTcRegistryEntry` と、読む口 `needsOf` の 1 本だけで扱う(`ownerOf` と同じ流儀)。
 * 仕様の `needs` は、台帳に写されるときに載り、持たない test case のエントリには鍵ごと無い。
 */

import { describe, expect, it } from 'vitest';
import { collectTcEntries } from '../../../lib/spec-index/sources.js';
import { needsOf } from '../../../lib/testcase/needs.js';
import { actionSpec, testCase } from '../../helpers/trace-builder.js';
import { needingEntry, tcEntry } from '../../helpers/needs-fixture.js';

describe('needsOf', () => {
  it('needs を持たないエントリは空の並びを返す', () => {
    expect(needsOf(tcEntry('TC-LOAN-REPORT_OVERDUE-001'))).toEqual([]);
  });

  it('needs を持つエントリはその並びを返す(宣言順)', () => {
    expect(needsOf(needingEntry('TC-LOAN-REPORT_OVERDUE-901', ['notification-catalog', 'job-catalog']))).toEqual([
      'notification-catalog',
      'job-catalog',
    ]);
  });
});

describe('仕様の needs が台帳のエントリに載る', () => {
  const overdue = actionSpec({
    handles: 'loan.report_overdue',
    testCases: [
      testCase({ id: 'TC-LOAN-REPORT_OVERDUE-001', implementation: 'app/src/operation/__tests__/loan/a.test.ts::a', specIds: ['loan.report_overdue'] }),
      testCase({ id: 'TC-LOAN-REPORT_OVERDUE-901', implementation: 'app/src/composition/__tests__/loan/b.test.ts::b', specIds: ['loan.report_overdue'], needs: ['job-catalog'] }),
    ],
  });

  it('needs を持つ test case のエントリだけが needs を持ち、持たないエントリには鍵が無い', () => {
    const entries = collectTcEntries({ actions: { actions: [overdue], unhandled: [], scans: [], unscanned: [], testTagBaseline: [] } });

    expect(entries.map((entry) => needsOf(entry))).toEqual([[], ['job-catalog']]);
    expect('needs' in (entries[0] as object)).toBe(false);
    expect('needs' in (entries[1] as object)).toBe(true);
  });
});
