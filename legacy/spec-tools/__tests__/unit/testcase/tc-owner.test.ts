/**
 * テストケースの持ち主(`testcase/owner.ts` の `tcOwnerOf`)。
 *
 * 検査の不在の印と、生成器が生成テストに付ける印の持ち主は、この 1 つの関数から出る。仕様の種類ごとの写像と、
 * 持ち主を持たない場合(仕組み自身の台帳)と、通知・ジョブがカタログ 1 枚の持ち主であることを固定する。
 */

import { describe, expect, it } from 'vitest';
import { SCAN_SPEC_ID_PREFIX, tcOwnerOf, type OwnedTcRegistryEntry } from '../../../lib/testcase/owner.js';
import type { SpecKind, TcRegistryEntry } from '../../../lib/testcase/types.js';

/** 台帳のエントリ(種類と specId だけを変える)。 */
function entry(specKind: SpecKind, specId: string): TcRegistryEntry {
  return {
    tcId: 'TC-LOAN-001',
    specKind,
    specId,
    specIds: [specId],
    implementation: { raw: 'app/src/x.test.ts::t', file: 'app/src/x.test.ts', testName: 't' },
    location: { file: 'docs/specs/x.md', pointer: 'test_cases.TC-LOAN-001' },
    specFile: 'docs/specs/x.md',
  };
}

describe('tcOwnerOf: 仕様の id が持ち主になる種類', () => {
  it.each([
    ['action_spec', 'action'],
    ['query_spec', 'query'],
    ['screen_spec', 'screen'],
    ['data_table', 'table'],
    ['usecase_spec', 'usecase'],
  ] as const)('%s は %s の持ち主(id は specId)', (specKind, kind) => {
    expect(tcOwnerOf(entry(specKind, 'loan-x'))).toEqual({ kind, id: 'loan-x' });
  });

  it('認証フロー・外部連携・製品の保証台帳はカタログ 1 枚の持ち主(id は specId)', () => {
    expect(tcOwnerOf(entry('auth_spec', 'auth-flow'))).toEqual({ kind: 'catalog', id: 'auth-flow' });
    expect(tcOwnerOf(entry('external_spec', 'external-catalog'))).toEqual({ kind: 'catalog', id: 'external-catalog' });
    expect(tcOwnerOf(entry('guarantee_spec', 'guarantee-catalog'))).toEqual({ kind: 'catalog', id: 'guarantee-catalog' });
  });

  // 通知・ジョブが null のままなら、J8 / N3 の不在の指摘は範囲の外でも外れず、若い製品が全部赤になる(null は「免除されない」の意味)。
  // 持ち主をジョブ ID・通知 ID・test case の ID にすると、`implemented` に書けない id(P13 が落とす)が持ち主になり、どの宣言でも外れなくなる。
  it('ジョブ・通知はカタログ 1 枚の持ち主(id は specId = カタログの id。ジョブ 1 本・通知 1 件の持ち主ではない)', () => {
    expect(tcOwnerOf(entry('job_spec', 'job-catalog'))).toEqual({ kind: 'catalog', id: 'job-catalog' });
    expect(tcOwnerOf(entry('notification_spec', 'notification-catalog'))).toEqual({ kind: 'catalog', id: 'notification-catalog' });
  });

  it('ジョブ・通知の持ち主の id は test case の ID でも spec_ids でもなく、specId から出る', () => {
    const job: TcRegistryEntry = { ...entry('job_spec', 'job-catalog'), tcId: 'TC-JOB-CATALOG-001', specIds: ['loan.report_overdue'] };

    expect(tcOwnerOf(job)).toEqual({ kind: 'catalog', id: 'job-catalog' });
  });
});

describe('tcOwnerOf: system 走査の event', () => {
  it('scan: 始まりの specId は scan の持ち主で、接頭辞を落とした id になる', () => {
    expect(tcOwnerOf(entry('action_spec', `${SCAN_SPEC_ID_PREFIX}loan-overdue`))).toEqual({ kind: 'scan', id: 'loan-overdue' });
  });

  it('接頭辞は scan: の 1 つで、特定の綴りに固定される', () => {
    expect(SCAN_SPEC_ID_PREFIX).toBe('scan:');
  });

  it('scan: が先頭に無ければ操作の持ち主のまま', () => {
    expect(tcOwnerOf(entry('action_spec', 'loan-scan:x'))).toEqual({ kind: 'action', id: 'loan-scan:x' });
  });
});

describe('tcOwnerOf: 持ち主を持たない行は null(仕組み自身の台帳だけ)', () => {
  it('仕組み自身の保証台帳の行(owner: framework)は null', () => {
    const framework: OwnedTcRegistryEntry = { ...entry('guarantee_spec', 'guarantee-catalog'), owner: 'framework' };

    expect(tcOwnerOf(framework)).toBeNull();
  });

  it('owner: product を明示した保証台帳の行はカタログの持ち主', () => {
    const product: OwnedTcRegistryEntry = { ...entry('guarantee_spec', 'guarantee-catalog'), owner: 'product' };

    expect(tcOwnerOf(product)).toEqual({ kind: 'catalog', id: 'guarantee-catalog' });
  });
});
