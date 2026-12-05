/**
 * external_spec の同期の外部書き込み(`invocation: user_sync`。ADR-0025)の軸の読み取り(X0)。
 *
 * 見るのは 1 行の中で閉じる形だけである — `invocation` の値域と、それを持てる行(`direction: outbound` かつ
 * `effect: write`)・`user_sync` の行が揃える軸(`reservation` / `cleanup` / `contract` / `reconcile_port`)・
 * `retry: none` と冪等の根拠(`external_key` / `reconcile`)・`contract` の鍵が根拠ごとに違うこと。
 * 実在の突合(entity・state・列・job)は X9 が見る。
 */

import type { SpecReporter } from '../parse-common.js';
import { asRecord } from '../parse-common.js';
import { YamlReader } from '../yaml-reader.js';
import { codeNameField } from '../sql-fields.js';
import { typeNameProblem } from '../code-names.js';
import type {
  ExternalDirection,
  ExternalEffect,
  ExternalInvocation,
  ExternalRetry,
  IdempotencySource,
  UserSyncAxes,
  UserSyncCleanup,
  UserSyncContract,
  UserSyncReservation,
} from './types.js';
import { EXTERNAL_INVOCATIONS } from './types.js';

/** `user_sync` の行だけが持つキー。 */
export const USER_SYNC_ONLY_KEYS: readonly string[] = ['reservation', 'cleanup', 'contract', 'reconcile_port'];

/** `reservation` の文字列の欄(YAML のキー)。 */
const RESERVATION_STRING_KEYS = [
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
] as const;

/** `reservation` の正の整数の欄。 */
const RESERVATION_MS_KEYS = ['reconcile_after_ms', 'expires_after_ms', 'request_budget_ms'] as const;

const RESERVATION_KEYS: readonly string[] = [...RESERVATION_STRING_KEYS, 'result_fields', ...RESERVATION_MS_KEYS];
const CLEANUP_KEYS: readonly string[] = ['reconcile_job', 'expire_job', 'interval_ms'];
const CONTRACT_KEYS: readonly string[] = ['receive_ms', 'settle_ms', 'key_ttl_ms', 'list_visibility_ms'];

/** 読み取りの途中で違反があったか。 */
interface Tally {
  bad: boolean;
}

/**
 * `invocation` を読む。`direction: outbound` かつ `effect: write` の行だけが持ち、省略は `outbox`。
 *
 * @returns 呼び方(持てない行は undefined)。読めなければ 'invalid'
 */
export function parseInvocation(
  item: YamlReader,
  id: string,
  direction: ExternalDirection,
  effect: ExternalEffect,
  reporter: SpecReporter,
): ExternalInvocation | undefined | 'invalid' {
  const suggestion = `invocation に ${EXTERNAL_INVOCATIONS.join(' / ')} のいずれかを書く(省略は outbox)`;
  if (!item.has('invocation')) return direction === 'outbound' && effect === 'write' ? 'outbox' : undefined;
  if (direction !== 'outbound') {
    reporter.error(item.pointer('invocation'), `連携 ${id} は direction: ${direction} なのに invocation があります(direction: outbound の行だけが持つ)`, 'invocation を消す', { integration: id });
    return 'invalid';
  }
  if (effect !== 'write') {
    reporter.error(item.pointer('invocation'), `連携 ${id} は effect: ${effect} なのに invocation があります(effect: write の行だけが持つ)`, 'invocation を消す', { integration: id });
    return 'invalid';
  }
  const value = item.optionalString('invocation', suggestion);
  if (value === undefined || !EXTERNAL_INVOCATIONS.includes(value as ExternalInvocation)) {
    reporter.error(item.pointer('invocation'), `連携 ${id} の invocation ${value ?? '(空)'} は値域(${EXTERNAL_INVOCATIONS.join(' / ')})にありません`, suggestion, { integration: id });
    return 'invalid';
  }
  return value as ExternalInvocation;
}

/**
 * `user_sync` の軸を読む。`user_sync` の行は 4 つの軸が必須、それ以外の行は持てない(逆向きも禁止)。
 *
 * @param source 読み終えた冪等の根拠(読めなかった・read の行は undefined)
 * @returns `user_sync` の行の軸(それ以外の行は undefined)。読めなければ 'invalid'
 */
export function parseUserSyncAxes(
  item: YamlReader,
  id: string,
  invocation: ExternalInvocation | undefined,
  source: IdempotencySource | undefined,
  retry: ExternalRetry,
  reporter: SpecReporter,
): UserSyncAxes | undefined | 'invalid' {
  const tally: Tally = { bad: false };
  if (invocation !== 'user_sync') {
    for (const key of USER_SYNC_ONLY_KEYS) {
      if (!item.has(key)) continue;
      reporter.error(item.pointer(key), `連携 ${id} は invocation: ${invocation ?? '(無し)'} なのに ${key} があります(invocation: user_sync の行だけが持つ)`, `${key} を消す`, { integration: id });
      tally.bad = true;
    }
    if (source === 'reconcile') {
      reporter.error(item.pointer('idempotency_source'), `連携 ${id} の idempotency_source: reconcile は invocation: user_sync の行だけが選べます(予約の行を持つ形だけが目印で突き合わせられる)`, 'invocation: user_sync を宣言するか、external_key / local_ledger / none から選ぶ', { integration: id });
      tally.bad = true;
    }
    return tally.bad ? 'invalid' : undefined;
  }
  checkUserSyncFixed(item, id, source, retry, reporter, tally);
  const reconcilePort = readReconcilePort(item, id, reporter, tally);
  const reservation = readReservation(item, id, reporter, tally);
  const cleanup = readCleanup(item, id, reporter, tally);
  const contract = readContract(item, id, source, reporter, tally);
  if (tally.bad || reconcilePort === null || reservation === null || cleanup === null || contract === null) return 'invalid';
  return { reconcilePort, reservation, cleanup, contract };
}

/** `retry: none` 固定・冪等の根拠は external_key か reconcile だけ。 */
function checkUserSyncFixed(
  item: YamlReader,
  id: string,
  source: IdempotencySource | undefined,
  retry: ExternalRetry,
  reporter: SpecReporter,
  tally: Tally,
): void {
  if (retry !== 'none') {
    reporter.error(item.pointer('retry'), `連携 ${id} は invocation: user_sync なのに retry: ${retry} です(user_sync は retry: none に固定。再試行は利用者の再操作)`, 'retry: none に直す', { integration: id });
    tally.bad = true;
  }
  if (source !== undefined && source !== 'external_key' && source !== 'reconcile') {
    reporter.error(item.pointer('idempotency_source'), `連携 ${id} は invocation: user_sync なのに idempotency_source: ${source} です(external_key か reconcile だけが書ける)`, 'external_key(外部が冪等キーを受ける)か reconcile(受けない外部に目印を載せる)にする', { integration: id });
    tally.bad = true;
  }
}

/** `reconcile_port`(確かめの口 `find` / `revoke` の IF 名)。 */
function readReconcilePort(item: YamlReader, id: string, reporter: SpecReporter, tally: Tally): string | null {
  const suggestion = 'reconcile_port に確かめの口(find / revoke)の IF 名(型・インターフェース名)を書く';
  if (!item.has('reconcile_port')) {
    reporter.error(item.pointer('reconcile_port'), `連携 ${id} は invocation: user_sync なのに reconcile_port がありません`, suggestion, { integration: id });
    tally.bad = true;
    return null;
  }
  const value = codeNameField(item, reporter, 'reconcile_port', item.requiredString('reconcile_port', suggestion), typeNameProblem);
  if (value === null) tally.bad = true;
  return value;
}

/** 内側のマッピング(`reservation` / `cleanup` / `contract`)を取り出す。 */
function section(item: YamlReader, id: string, key: string, keys: readonly string[], reporter: SpecReporter, tally: Tally): YamlReader | null {
  const suggestion = `${key} に ${keys.join(' / ')} を書く(external-spec-writing.md)`;
  const raw = item.raw(key);
  if (raw === undefined || raw === null) {
    reporter.error(item.pointer(key), `連携 ${id} は invocation: user_sync なのに ${key} がありません`, suggestion, { integration: id });
    tally.bad = true;
    return null;
  }
  const record = asRecord(raw);
  if (record === null) {
    reporter.error(item.pointer(key), `連携 ${id} の ${key} はマッピングで書きます`, suggestion, { integration: id });
    tally.bad = true;
    return null;
  }
  const reader = new YamlReader(record, item.pointer(key), reporter);
  reader.rejectUnknownKeys(keys, `連携 ${id} の ${key}`, `書けるのは ${keys.join(' / ')} だけ`);
  if (Object.keys(record).some((name) => !keys.includes(name))) tally.bad = true;
  return reader;
}

/** 必須の文字列の欄(欠落の文は親のキーと欄を名指す)。 */
function stringIn(reader: YamlReader, id: string, parent: string, key: string, reporter: SpecReporter, tally: Tally): string | null {
  if (!reader.has(key)) {
    reporter.error(reader.pointer(key), `連携 ${id} の ${parent} に ${key} がありません`, `${parent}.${key} を書く`, { integration: id });
    tally.bad = true;
    return null;
  }
  const value = reader.requiredString(key, `${parent}.${key} に文字列を書く`);
  if (value === null) tally.bad = true;
  return value;
}

/** 必須の正の整数の欄。 */
function positiveIn(reader: YamlReader, id: string, parent: string, key: string, reporter: SpecReporter, tally: Tally): number | null {
  if (!reader.has(key)) {
    reporter.error(reader.pointer(key), `連携 ${id} の ${parent} に ${key} がありません`, `${parent}.${key} に 1 以上の整数(ミリ秒)を書く`, { integration: id });
    tally.bad = true;
    return null;
  }
  const value = reader.optionalNumber(key, `${parent}.${key} に 1 以上の整数(ミリ秒)を書く`);
  if (value === undefined || !Number.isInteger(value) || value <= 0) {
    reporter.error(reader.pointer(key), `連携 ${id} の ${parent}.${key} は 1 以上の整数で書きます`, `${parent}.${key} に 1 以上の整数(ミリ秒)を書く`, { integration: id });
    tally.bad = true;
    return null;
  }
  return value;
}

/** `reservation` を読む。 */
function readReservation(item: YamlReader, id: string, reporter: SpecReporter, tally: Tally): UserSyncReservation | null {
  const reader = section(item, id, 'reservation', RESERVATION_KEYS, reporter, tally);
  if (reader === null) return null;
  const text: Record<string, string | null> = {};
  for (const key of RESERVATION_STRING_KEYS) text[key] = stringIn(reader, id, 'reservation', key, reporter, tally);
  const ms: Record<string, number | null> = {};
  for (const key of RESERVATION_MS_KEYS) ms[key] = positiveIn(reader, id, 'reservation', key, reporter, tally);
  let resultFields: readonly string[] | null = null;
  if (reader.has('result_fields')) {
    resultFields = reader.requiredStringList('result_fields', 'reservation.result_fields に確定が書く結果の列({entity}.{列})を 1 つ以上並べる', false);
  } else {
    reporter.error(reader.pointer('result_fields'), `連携 ${id} の reservation に result_fields がありません`, 'reservation.result_fields に確定が書く結果の列({entity}.{列})を 1 つ以上並べる', { integration: id });
  }
  if (resultFields === null) tally.bad = true;
  const t = text as Record<(typeof RESERVATION_STRING_KEYS)[number], string | null>;
  const m = ms as Record<(typeof RESERVATION_MS_KEYS)[number], number | null>;
  if (Object.values(t).includes(null) || Object.values(m).includes(null) || resultFields === null) return null;
  return {
    entity: t.entity ?? '',
    ownerField: t.owner_field ?? '',
    pending: t.pending ?? '',
    confirm: t.confirm ?? '',
    fail: t.fail ?? '',
    expire: t.expire ?? '',
    recover: t.recover ?? '',
    reconcileField: t.reconcile_field ?? '',
    checkedField: t.checked_field ?? '',
    releasedField: t.released_field ?? '',
    inflightField: t.inflight_field ?? '',
    expiresField: t.expires_field ?? '',
    resultFields,
    reconcileAfterMs: m.reconcile_after_ms ?? 0,
    expiresAfterMs: m.expires_after_ms ?? 0,
    requestBudgetMs: m.request_budget_ms ?? 0,
  };
}

/** `cleanup` を読む。 */
function readCleanup(item: YamlReader, id: string, reporter: SpecReporter, tally: Tally): UserSyncCleanup | null {
  const reader = section(item, id, 'cleanup', CLEANUP_KEYS, reporter, tally);
  if (reader === null) return null;
  const reconcileJob = stringIn(reader, id, 'cleanup', 'reconcile_job', reporter, tally);
  const expireJob = stringIn(reader, id, 'cleanup', 'expire_job', reporter, tally);
  const intervalMs = positiveIn(reader, id, 'cleanup', 'interval_ms', reporter, tally);
  if (reconcileJob === null || expireJob === null || intervalMs === null) return null;
  return { reconcileJob, expireJob, intervalMs };
}

/** `contract` を読む。`key_ttl_ms` は external_key だけ(必須)・`list_visibility_ms` は reconcile だけ(必須)。 */
function readContract(item: YamlReader, id: string, source: IdempotencySource | undefined, reporter: SpecReporter, tally: Tally): UserSyncContract | null {
  const reader = section(item, id, 'contract', CONTRACT_KEYS, reporter, tally);
  if (reader === null) return null;
  const receiveMs = positiveIn(reader, id, 'contract', 'receive_ms', reporter, tally);
  const settleMs = positiveIn(reader, id, 'contract', 'settle_ms', reporter, tally);
  const keyTtlMs = sourceKey(reader, id, 'key_ttl_ms', 'external_key', source, reporter, tally);
  const listVisibilityMs = sourceKey(reader, id, 'list_visibility_ms', 'reconcile', source, reporter, tally);
  if (receiveMs === null || settleMs === null || keyTtlMs === null || listVisibilityMs === null) return null;
  return {
    receiveMs,
    settleMs,
    ...(keyTtlMs === undefined ? {} : { keyTtlMs }),
    ...(listVisibilityMs === undefined ? {} : { listVisibilityMs }),
  };
}

/** 根拠ごとの contract の鍵。持つべき根拠なら必須・それ以外の根拠が書けば違反。根拠が読めていないときは見ない(undefined)。 */
function sourceKey(
  reader: YamlReader,
  id: string,
  key: string,
  owner: 'external_key' | 'reconcile',
  source: IdempotencySource | undefined,
  reporter: SpecReporter,
  tally: Tally,
): number | null | undefined {
  if (source !== 'external_key' && source !== 'reconcile') return undefined;
  if (source === owner) return positiveIn(reader, id, 'contract', key, reporter, tally);
  if (!reader.has(key)) return undefined;
  reporter.error(reader.pointer(key), `連携 ${id} の contract.${key} は idempotency_source: ${owner} の行だけが持ちます(この行は ${source})`, `${key} を消す`, { integration: id });
  tally.bad = true;
  return undefined;
}
