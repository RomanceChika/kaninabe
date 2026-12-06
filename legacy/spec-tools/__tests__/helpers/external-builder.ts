/**
 * external_spec(外部連携カタログ)テスト用の最小ビルダー。
 *
 * 規約(scripts-code-quality.md)により検証器・生成器のテストはファイル I/O を行わず、
 * モデルをテスト内でリテラル構築する。ここではその定型部分(location・語彙の既定)を引き受ける。
 */

import type {
  ExternalAbuseDecl,
  ExternalAuthzDecl,
  ExternalCatalogSpec,
  ExternalSpend,
  ExternalSpecModel,
  IdempotencySource,
  InboundConflictReply,
  InboundSignature,
  IntegrationDecl,
  OutboundIntegrationDecl,
} from '../../lib/model/external/types.js';
import { DEFAULT_INBOUND_MAX_BODY_BYTES } from '../../lib/model/external/types.js';
import type { ActionTestCase } from '../../lib/testcase/types.js';
import { loc } from './model-builder.js';

/** カタログの仕様ファイル(location に使う)。 */
const CATALOG_FILE = 'docs/specs/backend/external.md';

/** テスト用のテストケース宣言を 1 件作る。`implementation` は `{パス}::{テスト名}` 形式。 */
export function externalTestCase(
  id: string,
  implementation = 'app/src/infrastructure/__tests__/external/example.test.ts::突合',
): ActionTestCase {
  const sep = implementation.indexOf('::');
  return {
    id,
    type: 'integration',
    specIds: ['external-catalog'],
    covers: ['other'],
    implementation: {
      raw: implementation,
      file: implementation.slice(0, sep),
      testName: implementation.slice(sep + 2),
    },
    location: loc(CATALOG_FILE, `test_cases.${id}`),
  };
}

/**
 * ビルダーに渡せる欄(向きによらず平らに受ける。どの欄が効くかは `direction` で決まる)。
 * 受信の軸を渡さなければ、ビルダーの既定(`hmac_sha256` + 鍵 `WEBHOOK_SECRET` ほか)が入る。
 */
export interface IntegrationOpts {
  readonly service?: string;
  readonly direction?: IntegrationDecl['direction'];
  readonly effect?: IntegrationDecl['effect'];
  readonly port?: string;
  readonly adapter?: string;
  readonly config?: readonly string[];
  readonly degrade?: IntegrationDecl['degrade'];
  readonly degradeSummary?: string;
  readonly timeoutMs?: number;
  readonly retry?: IntegrationDecl['retry'];
  readonly retryMax?: number;
  readonly idempotency?: string;
  readonly idempotencySource?: IdempotencySource;
  readonly idempotencyReason?: string;
  readonly sends?: IntegrationDecl['sends'];
  readonly summary?: string;
  readonly endpoints?: readonly string[] | undefined;
  /** 有料の口(R5-7 / R5-8 のテストが使う。向きによらず付く)。 */
  readonly spend?: ExternalSpend | undefined;
  readonly abuse?: ExternalAbuseDecl | undefined;
  /** 有料の口の枠を消費する RPC の名前と認可(R5-7 / R5-9 / X8 のテストが使う)。 */
  readonly meter?: string | undefined;
  readonly authz?: ExternalAuthzDecl | undefined;
  readonly signature?: InboundSignature;
  readonly signatureKey?: string;
  readonly signatureReason?: string;
  readonly eventIdTable?: string;
  readonly emits?: string;
  readonly migration?: string;
  readonly onConflict?: InboundConflictReply;
  readonly maxBodyBytes?: number;
}

/**
 * 連携 1 件を作る。既定は「discord への outbound write(縮退: not_configured)」。
 * `direction: 'inbound'` を渡すときは受け取る側の軸(`signature` + `signatureKey` /
 * `eventIdTable` / `emits`)も渡す(渡さなければ既定が入る。`migration` / `onConflict` / `maxBodyBytes` も同じ)。
 */
export function integration(id: string, opts: IntegrationOpts = {}): IntegrationDecl {
  const effect = opts.effect ?? 'write';
  const degrade = opts.degrade ?? 'not_configured';
  const base = {
    id,
    service: opts.service ?? 'discord',
    effect,
    port: opts.port ?? 'DeliveryPort',
    adapter: opts.adapter ?? 'app/src/infrastructure/discord/webhook.ts',
    config: opts.config ?? ['DISCORD_NOTICE_WEBHOOK_URL'],
    degrade,
    retry: opts.retry ?? ('none' as const),
    sends: opts.sends ?? { fields: [], text: `${id} が送る情報` },
    summary: opts.summary ?? `${id} の説明`,
    location: loc(CATALOG_FILE, `integrations.${id}`),
    ...(degrade === 'not_configured' || degrade === 'fallback'
      ? { degradeSummary: opts.degradeSummary ?? `${id} は縮退する` }
      : opts.degradeSummary === undefined
        ? {}
        : { degradeSummary: opts.degradeSummary }),
    ...(effect === 'write'
      ? {
          idempotency: opts.idempotency ?? `${id} の冪等キー`,
          idempotencySource: opts.idempotencySource ?? ('local_ledger' as const),
        }
      : {}),
    ...(opts.idempotencyReason === undefined ? {} : { idempotencyReason: opts.idempotencyReason }),
    ...(opts.retry === 'inline' ? { retryMax: opts.retryMax ?? 3 } : {}),
    ...(opts.spend === undefined ? {} : { spend: opts.spend }),
    ...(opts.abuse === undefined ? {} : { abuse: opts.abuse }),
    ...(opts.meter === undefined ? {} : { meter: opts.meter }),
    ...(opts.authz === undefined ? {} : { authz: opts.authz }),
  };
  if (opts.direction !== 'inbound') {
    return {
      ...base,
      direction: 'outbound',
      timeoutMs: opts.timeoutMs ?? 5000,
      // 手書きの口(送信の連携が使う HTTP の入口。J2 の閉世界が数える)。
      ...(opts.endpoints === undefined ? {} : { endpoints: opts.endpoints }),
    };
  }
  // 受け取る側の軸(`direction: inbound` の行だけが持つ)。X5 のテストがここから作る。
  const signature =
    opts.signature === 'none'
      ? { signature: 'none' as const, signatureReason: opts.signatureReason ?? `${id} は署名を持たない` }
      : { signature: opts.signature ?? ('hmac_sha256' as const), signatureKey: opts.signatureKey ?? 'WEBHOOK_SECRET' };
  return {
    ...base,
    direction: 'inbound',
    ...signature,
    eventIdTable: opts.eventIdTable ?? 'inbound_events',
    emits: opts.emits ?? `${id}.receive`,
    migration: opts.migration ?? `20260912000001_inbound_${id}.sql`,
    onConflict: opts.onConflict ?? 'retry',
    maxBodyBytes: opts.maxBodyBytes ?? DEFAULT_INBOUND_MAX_BODY_BYTES,
  };
}

/** カタログ 1 件を作る。語彙はビルダーの既定値を全部含む。 */
export function externalCatalog(
  integrations: readonly IntegrationDecl[],
  testCases: readonly ActionTestCase[] = [],
): ExternalCatalogSpec {
  return {
    id: 'external-catalog',
    vocabulary: {
      service: [
        { id: 'discord', label: 'Discord', adapterRoot: 'app/src/infrastructure/discord', sdkPackages: [], clientUi: [] },
        { id: 'anthropic', adapterRoot: 'app/src/infrastructure/anthropic', sdkPackages: [], clientUi: [] },
        { id: 'notion', adapterRoot: 'app/src/infrastructure/notion', sdkPackages: [], clientUi: [] },
      ],
    },
    integrations,
    testCases,
    location: loc(CATALOG_FILE),
  };
}

/** ExternalSpecModel を作る。 */
export function externalModel(
  integrations: readonly IntegrationDecl[],
  opts: { available?: boolean; testCases?: readonly ActionTestCase[] } = {},
): ExternalSpecModel {
  return { available: opts.available ?? true, catalog: externalCatalog(integrations, opts.testCases) };
}

// ---------------------------------------------------------------------------
// 同期の外部書き込み(`invocation: user_sync`。ADR-0025)
// ---------------------------------------------------------------------------

/**
 * 予約の宣言(`reservation`)のモデル形。YAML のキーの camelCase。列の参照は YAML どおり `{entity}.{列}` で持つ
 * (`pending` だけは state 名)。実装(`lib/model/external/types.ts`)はこの形を `OutboundIntegrationDecl.reservation` に持つ。
 */
export interface UserSyncReservation {
  readonly entity: string;
  readonly ownerField: string;
  readonly pending: string;
  readonly confirm: string;
  readonly fail: string;
  readonly expire: string;
  readonly recover: string;
  readonly reconcileField: string;
  readonly checkedField: string;
  readonly releasedField: string;
  readonly inflightField: string;
  readonly expiresField: string;
  readonly resultFields: readonly string[];
  readonly reconcileAfterMs: number;
  readonly expiresAfterMs: number;
  readonly requestBudgetMs: number;
}

/** 掃除の宣言(`cleanup`)のモデル形。 */
export interface UserSyncCleanup {
  readonly reconcileJob: string;
  readonly expireJob: string;
  readonly intervalMs: number;
}

/** 外部が守る約束(`contract`)のモデル形。`keyTtlMs` は `external_key` だけ・`listVisibilityMs` は `reconcile` だけが持つ。 */
export interface UserSyncContract {
  readonly receiveMs: number;
  readonly settleMs: number;
  readonly keyTtlMs?: number;
  readonly listVisibilityMs?: number;
}

/** `userSyncIntegration` に渡せる上書き。`reservation` / `cleanup` / `contract` は欄ごとの部分上書き。 */
export interface UserSyncOpts {
  readonly idempotencySource?: 'external_key' | 'reconcile';
  readonly timeoutMs?: number;
  readonly port?: string;
  readonly reconcilePort?: string;
  readonly adapter?: string;
  readonly reservation?: Partial<UserSyncReservation>;
  readonly cleanup?: Partial<UserSyncCleanup>;
  /** 欄ごとの部分上書き。キーを `undefined` で渡すとその欄を消す(`keyTtlMs: undefined` など)。 */
  readonly contract?: { readonly [K in keyof UserSyncContract]?: UserSyncContract[K] | undefined };
}

/**
 * `invocation: user_sync` の行を 1 件作る(library の `room_pass`(external_key)と `locker_tag`(reconcile)の数値と同じ)。
 *
 *   external_key: B = 4000 + 30000 = 34000、S = 5000 + 10000 = 15000、W = 0 → B + S + W = 49000(reconcile_after_ms 120000)
 *   reconcile   : W = list_visibility_ms 20000 → B + S + W = 69000(reconcile_after_ms 90000)
 *
 * 既定は X9 を満たす健全な行である(テストはここから 1 つだけ崩す)。
 */
export function userSyncIntegration(id: string, opts: UserSyncOpts = {}): OutboundIntegrationDecl {
  const source = opts.idempotencySource ?? 'external_key';
  const entity = 'room_pass';
  const reservation: UserSyncReservation = {
    entity,
    ownerField: `${entity}.patron_id`,
    pending: 'pending',
    confirm: `${entity}.confirm`,
    fail: `${entity}.fail`,
    expire: `${entity}.expire`,
    recover: `${entity}.recover`,
    reconcileField: `${entity}.reconcile_at`,
    checkedField: `${entity}.checked_at`,
    releasedField: `${entity}.released_at`,
    inflightField: `${entity}.inflight_until`,
    expiresField: `${entity}.expires_at`,
    resultFields: [`${entity}.code`],
    reconcileAfterMs: source === 'external_key' ? 120000 : 90000,
    expiresAfterMs: source === 'external_key' ? 300000 : 240000,
    requestBudgetMs: 30000,
    ...opts.reservation,
  };
  const baseContract = { receiveMs: 5000, settleMs: 10000 };
  const sourceContract = source === 'external_key' ? { keyTtlMs: 86400000 } : { listVisibilityMs: 20000 };
  const contractEntries = Object.entries({ ...baseContract, ...sourceContract, ...opts.contract }).filter(
    ([, value]) => value !== undefined,
  );
  const row = integration(id, {
    effect: 'write',
    retry: 'none',
    timeoutMs: opts.timeoutMs ?? 4000,
    idempotencySource: source as IdempotencySource,
    degrade: 'refuse',
    port: opts.port ?? 'RoomPassIssuer',
    ...(opts.adapter === undefined ? {} : { adapter: opts.adapter }),
  });
  return {
    ...row,
    invocation: 'user_sync',
    reconcilePort: opts.reconcilePort ?? 'RoomPassReconciler',
    reservation,
    cleanup: { reconcileJob: 'reconcile_room_pass', expireJob: 'expire_room_pass', intervalMs: 60000, ...opts.cleanup },
    contract: Object.fromEntries(contractEntries),
  } as OutboundIntegrationDecl;
}
