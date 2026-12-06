/**
 * A10(走査の網羅)の 5 つ目の発火元 — `external` の段(ADR-0025)のユニットテスト。
 *
 * 規約(action-spec-writing.md §A10):
 *   - `confirm` / `fail`(external_spec の `invocation: user_sync` の行の `reservation.confirm` / `reservation.fail`)の発火元は
 *     `external` の段で、**充足の 5 つ目の条件**として足す(受信の `emits` と同じ形)。`scans` の行も `unscanned` も要らない
 *   - 充足するのは、**action_spec が `external` でその連携を指しているとき**だけ
 *   - `expire` / `recover` は掃除の job の `fires` と `scans` の行で充足する(`external` の段は充足にしない)
 *   - `invocation: outbox` の行は発火元にならない(`reservation` を持たない)
 */

import { describe, expect, it } from 'vitest';
import { systemScanCoverageVerifier } from '../../../../lib/trace/verifiers/a10-system-scan-coverage.js';
import { aggregate, entitySpec, event, field, machine, specModel } from '../../../helpers/model-builder-v8plus.js';
import { externalModel, integration, userSyncIntegration } from '../../../helpers/external-builder.js';
import { actionSpec, scanDecl, scanResult, traceInput } from '../../../helpers/trace-builder.js';

const RECOVER_IMPL = 'app/src/operation/room_pass/recover.ts';
const EXPIRE_IMPL = 'app/src/operation/room_pass/expire.ts';

/** 4 つの system 遷移を持つ予約の集約。 */
function domain() {
  const to = (id: string) => (id === 'confirm' || id === 'recover' ? 'confirmed' : 'failed');
  return specModel({
    aggregates: [
      aggregate({
        name: 'room_pass',
        entity: entitySpec('room_pass', [field('state', { kind: 'state', machine: 'room_pass' }, { required: true })]),
        stateMachines: [
          machine({
            machine: 'room_pass',
            states: ['pending', 'confirmed', 'failed'],
            initial: 'pending',
            final: ['confirmed', 'failed'],
            events: ['confirm', 'fail', 'expire', 'recover'].map((id) => event({ id, from: ['pending'], to: to(id), by: ['system'] })),
          }),
        ],
      }),
    ],
  });
}

/** 予約を作る action_spec(`external` で連携を指す)。 */
const CREATE = actionSpec({ handles: 'room_pass.create', input: ['room_pass.room'], owner: 'room_pass.patron_id', external: 'room_pass_access' });
const SCANS = [scanDecl('room_pass.recover', RECOVER_IMPL), scanDecl('room_pass.expire', EXPIRE_IMPL)];
const TESTS = scanResult({ operationFiles: [RECOVER_IMPL, EXPIRE_IMPL] });

describe('A10: external の段が confirm / fail の発火元になる(5 つ目)', () => {
  it('confirm / fail は scans も unscanned も無くても充足する(expire / recover は掃除の scans)', () => {
    const input = traceInput({
      domain: domain(),
      actions: [CREATE],
      scans: SCANS,
      tests: TESTS,
      external: externalModel([userSyncIntegration('room_pass_access')]),
    });

    expect(systemScanCoverageVerifier.verify(input)).toEqual([]);
  });

  it('reconcile の user_sync の行でも同じ(冪等の根拠で発火元は変わらない)', () => {
    const input = traceInput({
      domain: domain(),
      actions: [CREATE],
      scans: SCANS,
      tests: TESTS,
      external: externalModel([userSyncIntegration('room_pass_access', { idempotencySource: 'reconcile' })]),
    });

    expect(systemScanCoverageVerifier.verify(input)).toEqual([]);
  });

  it('action_spec が external でその連携を指していなければ、confirm / fail は発火元が無い(2 件)', () => {
    const input = traceInput({
      domain: domain(),
      actions: [actionSpec({ handles: 'room_pass.create', input: ['room_pass.room'] })],
      scans: SCANS,
      tests: TESTS,
      external: externalModel([userSyncIntegration('room_pass_access')]),
    });

    const findings = systemScanCoverageVerifier.verify(input);

    expect(findings.map((f) => f.counterexample?.['event']).sort()).toEqual(['room_pass.confirm', 'room_pass.fail']);
    expect(findings.every((f) => f.verifier === 'A10' && f.severity === 'error')).toBe(true);
  });

  it('action_spec が別の連携 id を指していれば、この連携の confirm / fail は充足しない', () => {
    const input = traceInput({
      domain: domain(),
      actions: [actionSpec({ handles: 'room_pass.create', input: [], external: 'other_access' })],
      scans: SCANS,
      tests: TESTS,
      external: externalModel([userSyncIntegration('room_pass_access')]),
    });

    expect(systemScanCoverageVerifier.verify(input)).toHaveLength(2);
  });

  it('expire / recover は external の段では充足しない(scans も unscanned も無ければ 2 件)', () => {
    const input = traceInput({
      domain: domain(),
      actions: [CREATE],
      external: externalModel([userSyncIntegration('room_pass_access')]),
    });

    const findings = systemScanCoverageVerifier.verify(input);

    expect(findings.map((f) => f.counterexample?.['event']).sort()).toEqual(['room_pass.expire', 'room_pass.recover']);
  });

  it('invocation: outbox の行は発火元にならない(reservation を持たないので confirm / fail は残る)', () => {
    const input = traceInput({
      domain: domain(),
      actions: [actionSpec({ handles: 'room_pass.create', input: [], external: 'discord_webhook' })],
      scans: SCANS,
      tests: TESTS,
      external: externalModel([integration('discord_webhook', { idempotencySource: 'external_key', retry: 'job' })]),
    });

    expect(systemScanCoverageVerifier.verify(input)).toHaveLength(2);
  });
});
