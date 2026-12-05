/**
 * J2(続き)`scans` の発火元 — `external` の段が起こす 2 つの event への扱い(ADR-0025)のユニットテスト。
 *
 * 規約(job-spec-writing.md §予約の掃除・action-spec-writing.md §A10):
 *   - `scans` の行は `recover` / `expire` の 2 つだけに要り、発火元は掃除の job の `fires`(ちょうど 1 つ)である
 *   - **`confirm` / `fail` には `scans` の行を書かない**(発火元は `external` の段)。J2 の「`scans` の行は発火元をちょうど 1 つ」は
 *     この 2 つの event には**適用しない**(`scans` に行があっても、発火元が 0 本だと言って落とさない)
 *   - 適用しない対象は、`invocation: user_sync` の行が `reservation.confirm` / `reservation.fail` で名指す event だけ
 *     (連携の行が名指さない event は従来どおり「ちょうど 1 つ」)
 *   - `recover` / `expire` は従来どおり(掃除の job の `fires` がちょうど 1 本)
 *
 * 入力: `ScanOriginInput` に `external?: ExternalCatalogSpec`(省略は外部連携を採っていない)が足される。
 */

import { describe, expect, it } from 'vitest';
import { verifyScanOrigin } from '../../../../lib/job/verifiers/j2-scan-origin.js';
import type { JobDecl } from '../../../../lib/model/job/types.js';
import type { ActionSpecModel } from '../../../../lib/model/trace/types.js';
import { externalCatalog, integration, userSyncIntegration } from '../../../helpers/external-builder.js';
import { jobModel, scheduledJob } from '../../../helpers/job-builder.js';
import { scanDecl } from '../../../helpers/trace-builder.js';

function actionsWith(...events: readonly string[]): ActionSpecModel {
  return {
    actions: [],
    unhandled: [],
    scans: events.map((event) => scanDecl(event, `app/src/operation/${event}.ts`)),
    unscanned: [],
    testTagBaseline: [],
  };
}

const CLEANUP: readonly JobDecl[] = [
  scheduledJob('reconcile_room_pass', { fires: 'room_pass.recover', dueFrom: 'room_pass.reconcile_at' }),
  scheduledJob('expire_room_pass', { fires: 'room_pass.expire', dueFrom: 'room_pass.expires_at' }),
];

const USER_SYNC = externalCatalog([userSyncIntegration('room_pass_access')]);

function messages(events: readonly string[], jobs: readonly JobDecl[] = CLEANUP, external = USER_SYNC): readonly string[] {
  return verifyScanOrigin({ jobs: jobModel(jobs), actions: actionsWith(...events), auth: undefined, external }).findings.map(
    (finding) => finding.message,
  );
}

describe('J2: external の段が起こす confirm / fail は scans の発火元の対象外', () => {
  it('recover / expire の scans は掃除の job の fires 1 本ずつで通る(従来どおり)', () => {
    expect(messages(['room_pass.recover', 'room_pass.expire'])).toEqual([]);
  });

  it.each(['room_pass.confirm', 'room_pass.fail'])('scans の %s が発火元 0 本でも落とさない(external の段が起こす)', (event) => {
    expect(messages([event, 'room_pass.recover', 'room_pass.expire'])).toEqual([]);
  });

  it('連携の行が名指さない event(room_pass.create)は、発火元が 0 本なら従来どおり落ちる', () => {
    expect(messages(['room_pass.create'])).toEqual([
      'scans の room_pass.create を起こす発火元がありません(fires で名指すジョブも、sign_in[].runs で名指す行も無い)',
    ]);
  });

  it('invocation: outbox の連携は confirm / fail を名指さないので、発火元 0 本の scans は従来どおり落ちる', () => {
    const outbox = externalCatalog([integration('discord_webhook', { idempotencySource: 'external_key', retry: 'job' })]);

    expect(messages(['room_pass.confirm'], CLEANUP, outbox)).toHaveLength(1);
  });

  it('外部連携を採っていない(external が無い)ときは従来どおり落ちる', () => {
    const found = verifyScanOrigin({ jobs: jobModel(CLEANUP), actions: actionsWith('room_pass.confirm'), auth: undefined }).findings;

    expect(found).toHaveLength(1);
  });

  it('recover の発火元が 2 本あれば従来どおり落ちる(external の段の適用外は confirm / fail だけ)', () => {
    const jobs = [...CLEANUP, scheduledJob('another', { fires: 'room_pass.recover' })];

    expect(messages(['room_pass.recover'], jobs)).toHaveLength(1);
  });
});
