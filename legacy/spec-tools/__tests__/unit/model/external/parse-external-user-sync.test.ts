/**
 * X0(外部連携カタログのスキーマ適合)のうち、同期の外部書き込み(`invocation: user_sync`。ADR-0025)の軸のユニットテスト。
 *
 * 規約網羅(external-spec-writing.md §共通形式・§同期の書き込み・§検証 X0):
 *   - `invocation` の値域(`outbox` / `user_sync`)・既定は `outbox`・`direction: outbound` かつ `effect: write` の行だけが持てる(逆向きも禁止)
 *   - `user_sync` ⇒ `reservation`(全キー・`result_fields` を含む)・`cleanup`・`contract`・`reconcile_port`・`retry: none`・
 *     `idempotency_source` が `external_key` か `reconcile`(`none` / `local_ledger` は書けない)・`timeout_ms` が必須
 *   - `reservation` / `cleanup` / `contract` / `reconcile_port` は `user_sync` の行だけが持つ(それ以外の行に書けば違反)
 *   - `contract` は `receive_ms` / `settle_ms` が共通・`key_ttl_ms` は `external_key` だけ(必須)・`list_visibility_ms` は `reconcile` だけ(必須)・
 *     すべて正の整数
 *   - `idempotency_source: reconcile` は新しい値(`user_sync` の行だけが選べる)
 *
 * **モデルの形(実装が提供するもの)**: 行に `invocation` / `reservation` / `cleanup` / `contract` / `reconcilePort` を camelCase で持つ。
 * `invocation` は `direction: outbound` かつ `effect: write` の行では省略時に `'outbox'` が入る(それ以外の行は持たない)。
 */

import { describe, expect, it } from 'vitest';
import { SpecReporter } from '../../../../lib/model/parse-common.js';
import { parseExternalCatalog } from '../../../../lib/model/external/parse-external.js';

const VOCABULARY = {
  service: [{ id: 'room_access', label: '入退室サービス', adapter_root: 'app/src/infrastructure/room_access' }],
};

/** 予約の宣言(全キー。健全な既定)。 */
const RESERVATION = {
  entity: 'room_pass',
  owner_field: 'room_pass.patron_id',
  pending: 'pending',
  confirm: 'room_pass.confirm',
  fail: 'room_pass.fail',
  expire: 'room_pass.expire',
  recover: 'room_pass.recover',
  reconcile_field: 'room_pass.reconcile_at',
  checked_field: 'room_pass.checked_at',
  released_field: 'room_pass.released_at',
  inflight_field: 'room_pass.inflight_until',
  expires_field: 'room_pass.expires_at',
  result_fields: ['room_pass.code'],
  reconcile_after_ms: 120000,
  expires_after_ms: 300000,
  request_budget_ms: 30000,
};

/** `user_sync` の行(冪等キーを受ける外部。健全な既定。テストはここから 1 つだけ崩す)。 */
function userSyncRow(): Record<string, unknown> {
  return {
    id: 'room_pass_access',
    service: 'room_access',
    direction: 'outbound',
    effect: 'write',
    invocation: 'user_sync',
    port: 'RoomPassIssuer',
    reconcile_port: 'RoomPassReconciler',
    adapter: 'app/src/infrastructure/room_access/room-pass.ts',
    config: ['ROOM_ACCESS_API_KEY'],
    degrade: 'refuse',
    timeout_ms: 4000,
    retry: 'none',
    idempotency: '予約の行の id を冪等キーとして渡す',
    idempotency_source: 'external_key',
    reservation: { ...RESERVATION },
    cleanup: { reconcile_job: 'reconcile_room_pass', expire_job: 'expire_room_pass', interval_ms: 60000 },
    contract: { receive_ms: 5000, settle_ms: 10000, key_ttl_ms: 86400000 },
    sends: { fields: ['room_pass.id'], neutralize: ['control_chars'] },
    summary: '入室コードを発行する',
  };
}

/** `user_sync` の行(冪等キーを受けない外部 = reconcile)。 */
function reconcileRow(): Record<string, unknown> {
  return {
    ...userSyncRow(),
    id: 'locker_tag_service',
    idempotency: '予約の行の id を札の注記に載せ、掃除が一覧を引いて突き合わせる',
    idempotency_source: 'reconcile',
    contract: { receive_ms: 5000, settle_ms: 10000, list_visibility_ms: 20000 },
  };
}

/** `outbox`(従来)の write 行。 */
function outboxRow(): Record<string, unknown> {
  const row = userSyncRow();
  for (const key of ['invocation', 'reconcile_port', 'reservation', 'cleanup', 'contract']) delete row[key];
  row['idempotency_source'] = 'external_key';
  row['retry'] = 'job';
  return row;
}

function parse(row: Record<string, unknown>) {
  const reporter = new SpecReporter('docs/specs/backend/external.md');
  return parseExternalCatalog(
    { doc_type: 'external_spec', scope: 'backend', id: 'external-catalog', vocabulary: VOCABULARY, integrations: [row] },
    reporter,
  );
}

/** 行を 1 か所だけ崩して違反の文を返す。 */
function messages(row: Record<string, unknown>): readonly string[] {
  return parse(row).findings.map((finding) => finding.message);
}

/** 行から 1 つのキーを外す。 */
function without(row: Record<string, unknown>, ...keys: readonly string[]): Record<string, unknown> {
  const copy = { ...row };
  for (const key of keys) delete copy[key];
  return copy;
}

describe('X0: invocation の値域と既定', () => {
  it('invocation を書かない outbound の write 行は outbox になる(既存の製品は動かない)', () => {
    const { value, findings } = parse(outboxRow());

    expect(findings).toEqual([]);
    expect(value?.integrations[0]).toMatchObject({ invocation: 'outbox' });
  });

  it('invocation: outbox を明示しても読める', () => {
    const { value, findings } = parse({ ...outboxRow(), invocation: 'outbox' });

    expect(findings).toEqual([]);
    expect(value?.integrations[0]).toMatchObject({ invocation: 'outbox' });
  });

  it('値域の外(sync)はエラーで、値域(outbox / user_sync)を名指す', () => {
    const found = messages({ ...outboxRow(), invocation: 'sync' });

    expect(found.some((m) => m.includes('invocation') && m.includes('outbox') && m.includes('user_sync'))).toBe(true);
  });

  it('effect: read の行に invocation は書けない(write の行だけが持つ)', () => {
    const read = without(outboxRow(), 'idempotency', 'idempotency_source');
    const found = messages({ ...read, effect: 'read', invocation: 'outbox' });

    expect(found.some((m) => m.includes('invocation') && m.includes('effect: write'))).toBe(true);
  });

  it('direction: inbound の行に invocation は書けない(outbound の行だけが持つ)', () => {
    const inbound = {
      ...without(outboxRow(), 'timeout_ms'),
      direction: 'inbound',
      degrade: 'refuse',
      retry: 'none',
      signature: 'hmac_sha256',
      signature_key: 'ROOM_ACCESS_API_KEY',
      event_id_table: 'table-inbound_events',
      emits: 'room_pass.confirm',
      migration: '20260912000001_inbound_x.sql',
      on_conflict: 'retry',
      sends: { text: '本文' },
      invocation: 'outbox',
    };
    const found = messages(inbound);

    expect(found.some((m) => m.includes('invocation') && m.includes('direction: outbound'))).toBe(true);
  });
});

describe('X0: user_sync の行が読めること', () => {
  it('external_key の user_sync の行を、予約・掃除・約束・確かめの口つきで読める', () => {
    const { value, findings } = parse(userSyncRow());

    expect(findings).toEqual([]);
    expect(value?.integrations[0]).toMatchObject({
      invocation: 'user_sync',
      idempotencySource: 'external_key',
      retry: 'none',
      timeoutMs: 4000,
      reconcilePort: 'RoomPassReconciler',
      reservation: {
        entity: 'room_pass',
        ownerField: 'room_pass.patron_id',
        pending: 'pending',
        confirm: 'room_pass.confirm',
        fail: 'room_pass.fail',
        expire: 'room_pass.expire',
        recover: 'room_pass.recover',
        reconcileField: 'room_pass.reconcile_at',
        checkedField: 'room_pass.checked_at',
        releasedField: 'room_pass.released_at',
        inflightField: 'room_pass.inflight_until',
        expiresField: 'room_pass.expires_at',
        resultFields: ['room_pass.code'],
        reconcileAfterMs: 120000,
        expiresAfterMs: 300000,
        requestBudgetMs: 30000,
      },
      cleanup: { reconcileJob: 'reconcile_room_pass', expireJob: 'expire_room_pass', intervalMs: 60000 },
      contract: { receiveMs: 5000, settleMs: 10000, keyTtlMs: 86400000 },
    });
  });

  it('reconcile の user_sync の行を読める(idempotency_source: reconcile は新しい値。contract は list_visibility_ms を持つ)', () => {
    const { value, findings } = parse(reconcileRow());

    expect(findings).toEqual([]);
    const row = value?.integrations[0];
    expect(row).toMatchObject({
      invocation: 'user_sync',
      idempotencySource: 'reconcile',
      contract: { receiveMs: 5000, settleMs: 10000, listVisibilityMs: 20000 },
    });
    expect(JSON.stringify(row)).not.toContain('keyTtlMs');
  });

  it('result_fields は複数の列を持てる', () => {
    const row = userSyncRow();
    row['reservation'] = { ...RESERVATION, result_fields: ['room_pass.code', 'room_pass.url'] };

    const { value, findings } = parse(row);

    expect(findings).toEqual([]);
    expect(value?.integrations[0]).toMatchObject({ reservation: { resultFields: ['room_pass.code', 'room_pass.url'] } });
  });
});

describe('X0: user_sync の行が揃っていなければエラー', () => {
  it.each(['reservation', 'cleanup', 'contract', 'reconcile_port'])('%s が無ければ、user_sync に必須と名指してエラー', (key) => {
    const found = messages(without(userSyncRow(), key));

    expect(found.some((m) => m.includes('user_sync') && m.includes(key))).toBe(true);
  });

  it.each([
    'entity',
    'owner_field',
    'pending',
    'confirm',
    'fail',
    'expire',
    'recover',
    'reconcile_field',
    'checked_field',
    'released_field',
    'inflight_field',
    'expires_field',
    'result_fields',
    'reconcile_after_ms',
    'expires_after_ms',
    'request_budget_ms',
  ])('reservation.%s が無ければエラー(全キー必須)', (key) => {
    const row = userSyncRow();
    row['reservation'] = without(RESERVATION, key);

    expect(messages(row).some((m) => m.includes('reservation') && m.includes(key))).toBe(true);
  });

  it('result_fields が空の並びならエラー(結果の列を 1 つ以上宣言する)', () => {
    const row = userSyncRow();
    row['reservation'] = { ...RESERVATION, result_fields: [] };

    expect(messages(row).some((m) => m.includes('result_fields'))).toBe(true);
  });

  it.each(['reconcile_after_ms', 'expires_after_ms', 'request_budget_ms'])('reservation.%s は正の整数でなければエラー', (key) => {
    for (const bad of [0, -1, 1.5, '1000']) {
      const row = userSyncRow();
      row['reservation'] = { ...RESERVATION, [key]: bad };

      expect(messages(row).some((m) => m.includes(key))).toBe(true);
    }
  });

  it('reservation の未知のキーは弾く', () => {
    const row = userSyncRow();
    row['reservation'] = { ...RESERVATION, bogus: 1 };

    expect(messages(row).some((m) => m.includes('bogus'))).toBe(true);
  });

  it.each(['reconcile_job', 'expire_job', 'interval_ms'])('cleanup.%s が無ければエラー', (key) => {
    const row = userSyncRow();
    row['cleanup'] = without({ reconcile_job: 'a', expire_job: 'b', interval_ms: 60000 }, key);

    expect(messages(row).some((m) => m.includes('cleanup') && m.includes(key))).toBe(true);
  });

  it('cleanup.interval_ms は正の整数でなければエラー', () => {
    const row = userSyncRow();
    row['cleanup'] = { reconcile_job: 'a', expire_job: 'b', interval_ms: 0 };

    expect(messages(row).some((m) => m.includes('interval_ms'))).toBe(true);
  });

  it('timeout_ms が無ければエラー(outbound の必須に加えて user_sync の必須としても名指す)', () => {
    const found = messages(without(userSyncRow(), 'timeout_ms'));

    expect(found.some((m) => m.includes('timeout_ms'))).toBe(true);
  });

  it.each(['job', 'inline'])('retry: %s は書けない(user_sync は none に固定。再試行は利用者の再操作)', (retry) => {
    const row = { ...userSyncRow(), retry, ...(retry === 'inline' ? { retry_max: 3 } : {}) };

    expect(messages(row).some((m) => m.includes('user_sync') && m.includes('retry'))).toBe(true);
  });

  it.each(['none', 'local_ledger'])('idempotency_source: %s は user_sync に書けない(external_key か reconcile だけ)', (source) => {
    const row = { ...userSyncRow(), idempotency_source: source, ...(source === 'none' ? { idempotency_reason: '理由' } : {}) };

    expect(messages(row).some((m) => m.includes('user_sync') && m.includes('idempotency_source'))).toBe(true);
  });

  it('idempotency_source が値域の外(ledger)ならエラーで、reconcile を含む値域を名指す', () => {
    const found = messages({ ...outboxRow(), idempotency_source: 'ledger' });

    expect(found.some((m) => m.includes('idempotency_source') && m.includes('reconcile'))).toBe(true);
  });
});

describe('X0: contract は源ごとに持つ鍵が違う', () => {
  it.each(['receive_ms', 'settle_ms'])('contract.%s は共通で必須', (key) => {
    const row = userSyncRow();
    row['contract'] = without({ receive_ms: 5000, settle_ms: 10000, key_ttl_ms: 86400000 }, key);

    expect(messages(row).some((m) => m.includes('contract') && m.includes(key))).toBe(true);
  });

  it('external_key の行は key_ttl_ms が必須', () => {
    const row = userSyncRow();
    row['contract'] = { receive_ms: 5000, settle_ms: 10000 };

    expect(messages(row).some((m) => m.includes('key_ttl_ms'))).toBe(true);
  });

  it('external_key の行に list_visibility_ms は書けない(reconcile だけ)', () => {
    const row = userSyncRow();
    row['contract'] = { receive_ms: 5000, settle_ms: 10000, key_ttl_ms: 86400000, list_visibility_ms: 20000 };

    expect(messages(row).some((m) => m.includes('list_visibility_ms') && m.includes('reconcile'))).toBe(true);
  });

  it('reconcile の行は list_visibility_ms が必須', () => {
    const row = reconcileRow();
    row['contract'] = { receive_ms: 5000, settle_ms: 10000 };

    expect(messages(row).some((m) => m.includes('list_visibility_ms'))).toBe(true);
  });

  it('reconcile の行に key_ttl_ms は書けない(external_key だけ)', () => {
    const row = reconcileRow();
    row['contract'] = { receive_ms: 5000, settle_ms: 10000, list_visibility_ms: 20000, key_ttl_ms: 86400000 };

    expect(messages(row).some((m) => m.includes('key_ttl_ms') && m.includes('external_key'))).toBe(true);
  });

  it.each(['receive_ms', 'settle_ms', 'key_ttl_ms'])('contract.%s は正の整数でなければエラー', (key) => {
    for (const bad of [0, -5, 2.5]) {
      const row = userSyncRow();
      row['contract'] = { receive_ms: 5000, settle_ms: 10000, key_ttl_ms: 86400000, [key]: bad };

      expect(messages(row).some((m) => m.includes(key))).toBe(true);
    }
  });

  it('contract の未知のキーは弾く', () => {
    const row = userSyncRow();
    row['contract'] = { receive_ms: 5000, settle_ms: 10000, key_ttl_ms: 86400000, bogus_ms: 1 };

    expect(messages(row).some((m) => m.includes('bogus_ms'))).toBe(true);
  });
});

describe('X0: user_sync でない行は user_sync の軸を持てない(逆向きも禁止)', () => {
  it.each([
    ['reservation', { ...RESERVATION }],
    ['cleanup', { reconcile_job: 'a', expire_job: 'b', interval_ms: 60000 }],
    ['contract', { receive_ms: 5000, settle_ms: 10000, key_ttl_ms: 86400000 }],
    ['reconcile_port', 'RoomPassReconciler'],
  ])('outbox の行に %s を書けば、user_sync の行だけが持つと名指してエラー', (key, value) => {
    const found = messages({ ...outboxRow(), [key]: value });

    expect(found.some((m) => m.includes(key) && m.includes('user_sync'))).toBe(true);
  });

  it('invocation: outbox を明示した行にも書けない', () => {
    const found = messages({ ...outboxRow(), invocation: 'outbox', reservation: { ...RESERVATION } });

    expect(found.some((m) => m.includes('reservation') && m.includes('user_sync'))).toBe(true);
  });

  it('idempotency_source: reconcile は outbox の行に書けない(予約の行を持つ user_sync の行だけが選べる)', () => {
    const found = messages({ ...outboxRow(), idempotency_source: 'reconcile' });

    expect(found.some((m) => m.includes('reconcile') && m.includes('user_sync'))).toBe(true);
  });
});
