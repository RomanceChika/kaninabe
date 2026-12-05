/**
 * A15(操作の実行計画が仕様から決まる)の `external` の拡張(ADR-0025)のユニットテスト。
 *
 * 規約(action-spec-writing.md §external・§検証 A15):
 *   - `external: {連携 id}` を宣言した操作は、**導出できる(生成される)ものとして扱う**。導出が通れば違反なし
 *   - `external` は external_spec の `invocation: user_sync` の行を指さなければならない
 *     (実在しない id・`invocation: outbox` の行・`direction: inbound` の行はエラー)
 *   - その操作は、連携の行の `reservation.entity` の `{entity}.create` でなければならない
 *     (別の entity の作成・作成でない遷移はエラー)
 *   - `runner: manual` は書けない(導出できる範囲にこの段を持つ操作が入るので、A15 が error にする)
 *   - 外部連携カタログが読めない(阻害)ときは、`external` の指す先を判断できないので、その判定だけ出さない(既存の A10 と同じ扱い)
 *
 * 指摘の文は、どれも `external` を名指す(`runner: manual` の文面に紛れて通らないように)。
 */

import { describe, expect, it } from 'vitest';
import { operationPlanVerifier } from '../../../../lib/trace/verifiers/a15-operation-plan.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { externalModel, integration, userSyncIntegration } from '../../../helpers/external-builder.js';
import {
  accessSpec,
  aggregate,
  createRule,
  entitySpec,
  event,
  field,
  machine,
  role,
  specModel,
  stubContext,
} from '../../../helpers/model-builder-v8plus.js';
import { actionSpec, traceInput } from '../../../helpers/trace-builder.js';
import type { ExternalSpecModel } from '../../../../lib/model/external/types.js';
import type { ActionSpec } from '../../../../lib/model/trace/types.js';

/** 予約の entity を持つドメイン(`room_pass`)と、別の entity(`other`)。 */
function domain() {
  const transitions = ['confirm', 'fail', 'expire', 'recover'].map((id) =>
    event({ id, from: ['pending'], to: id === 'confirm' || id === 'recover' ? 'confirmed' : 'failed', by: ['system'] }),
  );
  return specModel({
    roles: [role('anonymous'), role('member'), role('system')],
    aggregates: [
      aggregate({
        name: 'room_pass',
        entity: entitySpec('room_pass', [
          field('state', { kind: 'state', machine: 'room_pass' }, { required: true }),
          field('patron_id', { kind: 'string' }),
          field('room', { kind: 'string' }, { required: true }),
        ]),
        stateMachines: [machine({ machine: 'room_pass', states: ['pending', 'confirmed', 'failed'], initial: 'pending', final: ['confirmed', 'failed'], events: transitions })],
        access: accessSpec('room_pass', { creates: [createRule('member')] }),
      }),
      aggregate({
        name: 'other',
        entity: entitySpec('other', [field('room', { kind: 'string' }, { required: true })]),
        access: accessSpec('other', { creates: [createRule('member')] }),
      }),
    ],
  });
}

/** 作成の定型 RPC(`insert_*`)を持つ表。 */
const TABLES = dataTableModel([
  dataTable('room_passes', {
    entity: 'room_pass',
    functions: [
      { name: 'insert_room_pass', args: ['text', 'text', 'jsonb', 'text[]'], params: ['p_id', 'p_actor_id', 'p_values', 'p_actor_roles'], kind: 'rpc', shape: 'create', alsoWrites: [] },
    ],
  }),
  dataTable('others', {
    entity: 'other',
    functions: [
      { name: 'insert_other', args: ['text', 'text', 'jsonb', 'text[]'], params: ['p_id', 'p_actor_id', 'p_values', 'p_actor_roles'], kind: 'rpc', shape: 'create', alsoWrites: [] },
    ],
  }),
]);

const CATALOG = externalModel([
  userSyncIntegration('room_pass_access'),
  integration('discord_webhook', { idempotencySource: 'external_key', retry: 'job' }),
  integration('room_hook', {
    direction: 'inbound',
    degrade: 'refuse',
    signature: 'hmac_sha256',
    eventIdTable: 'table-room_events',
    emits: 'room_pass.confirm',
  }),
]);

/** A15 を回して、A15 の指摘の文を返す。 */
function run(spec: ActionSpec, external: ExternalSpecModel = CATALOG): readonly string[] {
  const { guards } = stubContext();
  return operationPlanVerifier
    .verify(traceInput({ domain: domain(), actions: [spec], dataTables: TABLES, guards, external }))
    .filter((finding) => finding.verifier === 'A15')
    .map((finding) => finding.message);
}

const create = (extra: { external?: string; runner?: { reason: string } } = {}) =>
  actionSpec({ handles: 'room_pass.create', input: ['room_pass.room'], owner: 'room_pass.patron_id', ...extra });

describe('A15: external を宣言した操作は導出できるものとして扱う', () => {
  it('user_sync の連携を指し、その reservation.entity の作成なら違反なし(runner も manual も無い)', () => {
    expect(run(create({ external: 'room_pass_access' }))).toEqual([]);
  });

  it('runner: manual を書けば error(導出できるのに manual。文面は external を名指す)', () => {
    const found = run(create({ external: 'room_pass_access', runner: { reason: '定型に乗らない' } }));

    expect(found.some((m) => m.includes('room_pass.create') && m.includes('external') && m.includes('runner: manual'))).toBe(true);
  });

  it('実在しない連携 id を指せば error(連携 id を名指す)', () => {
    const found = run(create({ external: 'ghost_access' }));

    expect(found.some((m) => m.includes('external') && m.includes('ghost_access'))).toBe(true);
  });

  it('invocation: outbox の連携を指せば error(user_sync の行だけを指せる)', () => {
    const found = run(create({ external: 'discord_webhook' }));

    expect(found.some((m) => m.includes('external') && m.includes('user_sync') && m.includes('discord_webhook'))).toBe(true);
  });

  it('direction: inbound の連携を指せば error', () => {
    const found = run(create({ external: 'room_hook' }));

    expect(found.some((m) => m.includes('external') && m.includes('user_sync') && m.includes('room_hook'))).toBe(true);
  });

  it('reservation.entity と別の entity の作成が指せば error(予約の行を作る操作だけが踏む)', () => {
    const found = run(actionSpec({ handles: 'other.create', input: ['other.room'], external: 'room_pass_access' }));

    expect(found.some((m) => m.includes('external') && m.includes('reservation') && m.includes('other'))).toBe(true);
  });

  it('作成でない遷移(room_pass.confirm)が external を持てば error(予約を作る操作ではない)', () => {
    const found = run(actionSpec({ handles: 'room_pass.confirm', input: ['room_pass.id'], external: 'room_pass_access' }));

    expect(found.some((m) => m.includes('external') && m.includes('create'))).toBe(true);
  });

  it('external を持たない通常の作成は従来どおり(新しい指摘を足さない)', () => {
    expect(run(create())).toEqual([]);
  });

  it('外部連携カタログが阻害なら、external の指す先を判断できないので違反にしない(見ていないことは入力の状態の報告が言う)', () => {
    const { guards } = stubContext();
    const result = operationPlanVerifier.runPartial(
      traceInput({
        domain: domain(),
        actions: [create({ external: 'room_pass_access' })],
        dataTables: TABLES,
        guards,
        externalInput: { state: 'blocked', reason: 'invalid', findings: [] },
      }),
    );

    expect(result.findings.filter((finding) => finding.message.includes('external'))).toEqual([]);
  });
});
