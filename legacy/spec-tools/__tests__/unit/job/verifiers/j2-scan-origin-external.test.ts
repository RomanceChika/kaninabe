/**
 * J2(続き)`scans` の発火元 — `external` の段が起こす 2 つの event への扱い(ADR-0025)のユニットテスト。
 *
 * 規約(job-spec-writing.md §予約の掃除・action-spec-writing.md §A10):
 *   - `scans` の行は `recover` / `expire` の 2 つだけに要り、発火元は掃除の job の `fires`(ちょうど 1 つ)である
 *   - **`confirm` / `fail` には `scans` の行を書かない**(発火元は `external` の段)。`scans` の行が無い(外部の段だけ)のが通る形で、
 *     J2 の「`scans` の行は発火元をちょうど 1 つ」はこの 2 つの event には**適用しない**(行があっても発火元 0 本とは言わない)
 *   - 適用しない対象は、`invocation: user_sync` の行が `reservation.confirm` / `reservation.fail` で名指す event だけ
 *     (連携の行が名指さない event は従来どおり「ちょうど 1 つ」)。**加えて、その行を `external:` で名指す action_spec が
 *     あるときだけ**(名指す action_spec が無ければ `external` の段が無いので、従来どおり発火元が要る)
 *   - 「発火元が 2 本以上」の判定は残る: **`scans` の行が無くても**、ジョブが `fires` で、または sign_in が `runs` で confirm / fail を
 *     起こすと、`external` の段と並ぶのでエラー(`scans` の行を数える向きだけでは、行の無い 2 本目を見逃す)
 *   - 2 本目の発火元には**受信 Webhook(`direction: inbound`)の `emits`**(第 3 の発火元)も含む: `emits: room_pass.confirm` / `room_pass.fail` の受信の行が
 *     `external` の段と並ぶとエラー(`scans` の行の有無によらない)。`confirm` / `fail` 以外の event を `emits` する受信の行は、この検査の対象外(従来どおり)
 *   - `scans` の行が無い(`confirm` / `fail`)のメッセージは「scans の … の発火元が 2 つ」と言わない(行が無いのに scans と言わない)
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
import { authBranch, authModel } from '../../../helpers/auth-builder.js';
import { actionSpec, scanDecl } from '../../../helpers/trace-builder.js';

/** その行を `external:` で名指す作成の action_spec(`external` の段が confirm / fail を起こす)。 */
const EXTERNAL_ACTION = actionSpec({ handles: 'room_pass.create', owner: 'room_pass.patron_id', external: 'room_pass_access' });

function actionsWith(...events: readonly string[]): ActionSpecModel {
  return actionsWithSpecs([EXTERNAL_ACTION], ...events);
}

function actionsWithSpecs(specs: ActionSpecModel['actions'], ...events: readonly string[]): ActionSpecModel {
  return {
    actions: specs,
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

describe('J2: external の段の適用外は、その行を external: で名指す action_spec があるときだけ', () => {
  it.each(['room_pass.confirm', 'room_pass.fail'])('名指す action_spec が無ければ、scans の %s は従来どおり発火元 0 本で落ちる', (event) => {
    const found = verifyScanOrigin({
      jobs: jobModel(CLEANUP),
      actions: actionsWithSpecs([], event, 'room_pass.recover', 'room_pass.expire'),
      auth: undefined,
      external: USER_SYNC,
    }).findings;

    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain(event);
  });

  it('別の連携を external: で名指す action_spec しか無ければ、この行の confirm は適用外にならない', () => {
    const other = actionSpec({ handles: 'room_pass.create', owner: 'room_pass.patron_id', external: 'other_access' });
    const found = verifyScanOrigin({
      jobs: jobModel(CLEANUP),
      actions: actionsWithSpecs([other], 'room_pass.confirm', 'room_pass.recover', 'room_pass.expire'),
      auth: undefined,
      external: USER_SYNC,
    }).findings;

    expect(found).toHaveLength(1);
  });

  it.each(['room_pass.confirm', 'room_pass.fail'])('scans の行が無くても、ジョブが %s を fires で起こすと external の段と合わせて 2 本以上になりエラー', (event) => {
    const jobs = [...CLEANUP, scheduledJob('sneaky_fire', { fires: event })];

    const found = messages(['room_pass.recover', 'room_pass.expire'], jobs);

    expect(found).toHaveLength(1);
    expect(found[0]).toContain(event);
    expect(found[0]).toContain('sneaky_fire');
  });

  it.each(['room_pass.confirm', 'room_pass.fail'])('scans の行があり、ジョブが %s も fires で起こしてもエラー(1 件)', (event) => {
    const jobs = [...CLEANUP, scheduledJob('sneaky_fire', { fires: event })];

    expect(messages([event, 'room_pass.recover', 'room_pass.expire'], jobs)).toHaveLength(1);
  });

  it.each(['room_pass.confirm', 'room_pass.fail'])('scans の行が無くても、sign_in の runs が %s を名指すとエラー', (event) => {
    const found = verifyScanOrigin({
      jobs: jobModel(CLEANUP),
      actions: actionsWith('room_pass.recover', 'room_pass.expire'),
      auth: authModel({ branches: [authBranch('member_active', { runs: [event] })] }),
      external: USER_SYNC,
    }).findings;

    expect(found).toHaveLength(1);
    expect(found[0]?.message).toContain(event);
  });

  it.each(['room_pass.confirm', 'room_pass.fail'])('名指す action_spec が無ければ、scans の行が無くジョブが %s を起こしても external の段は無く従来どおり(この検査は何も言わない)', (event) => {
    const jobs = [...CLEANUP, scheduledJob('other_fire', { fires: event })];
    const found = verifyScanOrigin({
      jobs: jobModel(jobs),
      actions: actionsWithSpecs([], 'room_pass.recover', 'room_pass.expire'),
      auth: undefined,
      external: USER_SYNC,
    }).findings;

    expect(found).toEqual([]);
  });
});

describe('J2: 受信 Webhook の emits は external の段の event の 2 本目の発火元になる(第 3 の発火元)', () => {
  const withInbound = (emits: string) => externalCatalog([userSyncIntegration('room_pass_access'), integration('pass_webhook', { direction: 'inbound', emits })]);

  it.each(['room_pass.confirm', 'room_pass.fail'])('scans の行が無くても、受信の行が %s を emits すると external の段と並びエラー', (event) => {
    const found = messages(['room_pass.recover', 'room_pass.expire'], CLEANUP, withInbound(event));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain(event);
    expect(found[0]).toContain('受信 Webhook');
  });

  it.each(['room_pass.confirm', 'room_pass.fail'])('scans の行があり、受信の行が %s も emits するとエラー(1 件)', (event) => {
    expect(messages([event, 'room_pass.recover', 'room_pass.expire'], CLEANUP, withInbound(event))).toHaveLength(1);
  });

  it('confirm / fail 以外を emits する受信の行は、external の段の event と無関係で通る', () => {
    expect(messages(['room_pass.confirm', 'room_pass.recover', 'room_pass.expire'], CLEANUP, withInbound('other.receive'))).toEqual([]);
  });

  it('名指す action_spec が無ければ external の段が無いので、受信の emits だけでは何も言わない', () => {
    const found = verifyScanOrigin({
      jobs: jobModel(CLEANUP),
      actions: actionsWithSpecs([], 'room_pass.recover', 'room_pass.expire'),
      auth: undefined,
      external: withInbound('room_pass.confirm'),
    }).findings;

    expect(found).toEqual([]);
  });

  it('scans の行が無い 2 本目のメッセージは「scans の」と言わず、発火元の個数と種類を示す', () => {
    const [message = ''] = messages(['room_pass.recover', 'room_pass.expire'], [...CLEANUP, scheduledJob('sneaky_fire', { fires: 'room_pass.confirm' })]);

    expect(message.startsWith('scans')).toBe(false);
    expect(message).toContain('発火元が 2 つ');
    expect(message).toContain('external の段');
  });
});
