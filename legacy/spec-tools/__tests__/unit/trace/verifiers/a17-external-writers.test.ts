/**
 * A17(`writes` に並ぶのに誰も動かせない欄)の、同期の外部書き込みの writer の扱い(ADR-0025)のユニットテスト。
 *
 * 規約(external-spec-writing.md §同期の書き込み・§検証 A17):
 *   予約の entity の system 専用の `writes` の欄 — `reservation.result_fields` と `checked_field` / `released_field` / `inflight_field` —
 *   は、**生成された `external` の段と掃除が書く**。それらは action_spec の `input` / `computes` にも遷移の `records_*` にも現れないので、
 *   由来の 5 つだけを数える A17 は「誰も動かせない」と警告してしまう。`invocation: user_sync` の行が名指す欄は、
 *   生成された段と掃除という writer を持つ欄として由来に数える。
 *
 * 免除は連携の行の名指しだけである:
 *   - 名指されていない欄は従来どおり警告する
 *   - `invocation: outbox` の行や、予約の entity が別の連携は免除しない(別の entity の同名の欄も免除しない)
 *   - `reconcile_field` / `expires_field` は `writes` に並べない(作成の書き込みが入れる)ので、ここでは扱わない
 */

import { describe, expect, it } from 'vitest';
import { writableFieldsVerifier } from '../../../../lib/trace/verifiers/a17-writable-fields.js';
import { externalModel, integration, userSyncIntegration } from '../../../helpers/external-builder.js';
import { traceInput } from '../../../helpers/trace-builder.js';
import { accessSpec, aggregate, entitySpec, field, role, specModel, writeRule } from '../../../helpers/model-builder-v8plus.js';

const SYSTEM_COLUMNS = ['code', 'checked_at', 'released_at', 'inflight_until'] as const;

/** `entityName` の system 専用の列(library の room_pass と同じ 4 本)を `writes` に並べたドメイン。 */
function domain(entityName = 'room_pass', columns: readonly string[] = SYSTEM_COLUMNS) {
  return specModel({
    roles: [role('patron'), role('system')],
    aggregates: [
      aggregate({
        name: entityName,
        entity: entitySpec(entityName, [
          field('state', { kind: 'state', machine: entityName }, { required: true }),
          ...SYSTEM_COLUMNS.map((name) => field(name, name === 'code' ? { kind: 'string' } : { kind: 'datetime' })),
          field('note', { kind: 'string' }),
        ]),
        access: accessSpec(entityName, { writes: [writeRule('system', columns)] }),
      }),
    ],
  });
}

function messages(init: Parameters<typeof traceInput>[0]): readonly string[] {
  return writableFieldsVerifier.verify(traceInput(init)).map((finding) => finding.message);
}

describe('A17: 生成された external の段と掃除は、system 専用の欄の writer である', () => {
  it('連携が名指す 4 本(result_fields・checked_field・released_field・inflight_field)は警告しない', () => {
    expect(messages({ domain: domain(), external: externalModel([userSyncIntegration('room_pass_access')]) })).toEqual([]);
  });

  it('reconcile の行(locker_tag と同じ形)も同じ', () => {
    const external = externalModel([userSyncIntegration('room_pass_access', { idempotencySource: 'reconcile' })]);

    expect(messages({ domain: domain(), external })).toEqual([]);
  });

  it('result_fields が複数でも全部免除される', () => {
    const external = externalModel([
      userSyncIntegration('room_pass_access', { reservation: { resultFields: ['room_pass.code', 'room_pass.note'] } }),
    ]);

    expect(messages({ domain: domain('room_pass', [...SYSTEM_COLUMNS, 'note']), external })).toEqual([]);
  });

  it('連携が名指していない system 専用の欄は従来どおり警告する(免除は名指しだけ)', () => {
    const found = messages({ domain: domain('room_pass', [...SYSTEM_COLUMNS, 'note']), external: externalModel([userSyncIntegration('room_pass_access')]) });

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('room_pass.note');
  });

  it('予約の entity と別の entity の同名の欄は免除しない', () => {
    const found = messages({ domain: domain('locker_tag'), external: externalModel([userSyncIntegration('room_pass_access')]) });

    expect(found).toHaveLength(SYSTEM_COLUMNS.length);
    expect(found.every((m) => m.includes('locker_tag.'))).toBe(true);
  });

  it('invocation: outbox の連携は欄を名指さない(免除しない)', () => {
    const found = messages({ domain: domain(), external: externalModel([integration('discord_webhook', { idempotencySource: 'external_key', retry: 'job' })]) });

    expect(found).toHaveLength(SYSTEM_COLUMNS.length);
  });

  it('外部連携を採っていない(未選択)製品は従来どおり(4 本とも警告する)', () => {
    expect(messages({ domain: domain() })).toHaveLength(SYSTEM_COLUMNS.length);
  });
});
