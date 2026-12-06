/**
 * X9(同期の書き込みの接地。`invocation: user_sync` の行だけ。ADR-0025)のユニットテスト。
 *
 * **実装が提供する口(`lib/external/verifiers/x9-user-sync.ts`)**:
 *
 *   export const VERIFIER_ID = 'X9';
 *   export interface UserSyncInput {
 *     readonly catalog: ExternalCatalogSpec;                   // 外部連携カタログ(X0 を通ったもの)
 *     readonly domain: SpecModel;                              // entity / state / access / invariants
 *     readonly actions: ActionSpecModel;                       // 予約を作る action_spec の `owner` / `input`(owner_field の接地)
 *     readonly jobs: CatalogInput<JobCatalogSpec>;             // 掃除の 2 本の job(実在・fires・due_from・cron)
 *     readonly dataTables: CatalogInput<DataTableSpecModel>;   // (i) 予約の表(ddl_migration の有無)。未選択・阻害は gap として名指す
 *   }
 *   export function verifyUserSync(input: UserSyncInput): Finding[];
 *
 * 規約網羅(external-spec-writing.md §検証 X9 の (a)〜(i)):
 *   (a) reservation の entity・state・event・列の実在と対応
 *   (b) confirm / fail / expire / recover が by: [system] だけ・from が pending だけ・owner_field が作成のとき実行者の欄から入る
 *   (c) 予約の entity に業務キーの uniqueness があり where が pending と confirmed に絞られている
 *   (d) cleanup の 2 つの job が実在し、fires が recover / expire・due_from が reconcile_field / expires_field
 *   (e) reconcile_after_ms > timeout_ms + request_budget_ms ・ expires_after_ms > reconcile_after_ms + interval_ms
 *   (f) reconcile_after_ms > B + S + W(external_key は W = 0)・external_key なら key_ttl_ms > expires_after_ms
 *   (g) 結果の欄・checked/released/inflight と期限の欄(reconcile/expires/inflight)を書ける人間のロールの writes の規則が無い・
 *       予約を作る action_spec の input に結果の欄(result_fields)・期限の欄が無い(利用者が結果や期限を偽れない)
 *   (h) scheduler: host なら cleanup.interval_ms が cron 式と食い違わない(それ以外は宣言の値を見る)
 *   (i) pending の行で reconcile_field / expires_field が null にならない — **X9 は宣言(両方の列が予約の entity に実在し、
 *       `*_after_ms` が正の整数であること = (a) と X0)と、予約の表が ddl_migration を持つこと(手書きの DDL は、第 2 部が check 制約を
 *       置く先が無い)を見る。実体の表の check 制約は第 2 部(PR B)が生成する**(第 1 部は生成しない)。
 *       data_tables の入力は X9 に**渡す**(型の必須の欄。未選択・阻害のときは (i) を黙って飛ばさず gap として名指す)
 * 追加(round 2。実装前は赤で当然):
 *   (b) 4 つの event は互いに異なる・どれの `to` も pending でない・fail / expire の `to` は uniqueness の where の外
 *   (c) keys に主キー(id)を含む鍵は数えない・where の state の重複書きは受け入れる
 *   (g) 作成の input に checked_field / released_field も無い・人間のロールの event が守る列を records_time / records_actor / clears で書かない
 *   (h) scheduler: host の cron が読めない形(毎分と N 分おきの 2 形以外)ならエラー
 *   (i) 手書きの DDL(ddl_migration が無い)の予約の表は X9 がエラー(入力 `dataTables` が使えるとき)。使えない(未選択・阻害)ときは gap
 *   (c) where は `state in [..]` のほか、補集合の形 `state not in [..]` も(状態機械の state が分かっているので)読む
 *   (g) 守る列は confirm / fail / expire / recover 自身が書く列(records_time / records_actor / clears)も含む(人間が書けるとエラー)
 *   (k) 予約の entity あたり user_sync の行は高々 1 本・作成の action_spec が 1 本以上・入力が使えないときは `userSyncGaps` で名指し
 *   - **呼び直しの窓が空(reconcile_after_ms <= 2B + S + W)でも違反ではない**(受け入れる)
 *   - user_sync でない行は何も見ない
 *
 * 算術の境界(B = timeout_ms + request_budget_ms、S = receive_ms + settle_ms、W = list_visibility_ms)は**等号で落ちる**。
 * 既定の数値は library の room_pass(external_key: B 34000・S 15000・W 0)と locker_tag(reconcile: W 20000)。
 */

import { describe, expect, it } from 'vitest';
import { VERIFIER_ID, userSyncGaps, verifyUserSync } from '../../../../lib/external/verifiers/x9-user-sync.js';
import type { UserSyncInput } from '../../../../lib/external/verifiers/x9-user-sync.js';
import type { Finding } from '../../../../lib/kernel/finding.js';
import { externalCatalog, integration, userSyncIntegration } from '../../../helpers/external-builder.js';
import type { UserSyncOpts } from '../../../helpers/external-builder.js';
import { loadedJobs, scheduledJob } from '../../../helpers/job-builder.js';
import { blockedInput, loadedInput } from '../../../helpers/verify-inputs.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import {
  accessSpec,
  aggregate,
  createRule,
  entitySpec,
  event,
  field,
  invariant,
  invariantSpec,
  machine,
  role,
  specModel,
  writeRule,
} from '../../../helpers/model-builder-v8plus.js';
import { actionSpec } from '../../../helpers/trace-builder.js';
import type { ActionSpec, ActionSpecModel } from '../../../../lib/model/trace/types.js';
import type { SpecModel } from '../../../../lib/model/types.js';
import type { CatalogInput } from '../../../../lib/kernel/input-state.js';
import type { DataTableSpecModel } from '../../../../lib/model/data/types.js';

/** 予約の entity の欄(結果の欄・取り残しの記録の欄は null 可)。 */
const FIELDS = [
  field('id', { kind: 'uuid' }, { auto: true }),
  field('patron_id', { kind: 'ref', entity: 'patron' }, { required: true }),
  field('room', { kind: 'string' }, { required: true }),
  field('code', { kind: 'string' }),
  field('reconcile_at', { kind: 'datetime' }),
  field('checked_at', { kind: 'datetime' }),
  field('released_at', { kind: 'datetime' }),
  field('inflight_until', { kind: 'datetime' }),
  field('expires_at', { kind: 'datetime' }),
  field('state', { kind: 'state', machine: 'room_pass' }, { required: true }),
];

/** 業務キーの一意(pending と confirmed の枠)。 */
const UNIQUE_ACTIVE = invariant({
  id: 'INV-ROOM_PASS-001',
  entities: ['room_pass'],
  formal: { kind: 'uniqueness', keys: ['patron_id', 'room'], where: 'state in [pending, confirmed]' },
});

/** 予約の entity を持つドメインを組み立てる(健全な既定。テストは 1 か所だけ崩す)。 */
function domain(
  init: {
    readonly fields?: typeof FIELDS;
    readonly events?: ReturnType<typeof event>[];
    readonly states?: readonly string[];
    readonly invariants?: ReturnType<typeof invariant>[];
    readonly writes?: ReturnType<typeof writeRule>[];
    readonly creates?: ReturnType<typeof createRule>[];
  } = {},
): SpecModel {
  const systemEvents = ['confirm', 'fail', 'expire', 'recover'].map((id) =>
    event({ id, from: ['pending'], to: id === 'confirm' || id === 'recover' ? 'confirmed' : 'failed', by: ['system'] }),
  );
  return specModel({
    roles: [role('anonymous'), role('patron'), role('librarian'), role('system')],
    aggregates: [
      aggregate({
        name: 'room_pass',
        entity: entitySpec('room_pass', init.fields ?? FIELDS),
        stateMachines: [
          machine({
            machine: 'room_pass',
            states: init.states ?? ['pending', 'confirmed', 'failed'],
            initial: 'pending',
            final: ['confirmed', 'failed'],
            events: init.events ?? systemEvents,
          }),
        ],
        access: accessSpec('room_pass', {
          creates: init.creates ?? [createRule('patron')],
          writes: init.writes ?? [writeRule('system', ['code', 'checked_at', 'released_at', 'inflight_until'])],
        }),
        invariants: invariantSpec(init.invariants ?? [UNIQUE_ACTIVE]),
      }),
    ],
  });
}

/** 予約を作る action_spec(`owner` は作成者で埋める欄。入力に owner_field を持たない)。 */
function createAction(init: { readonly owner?: string | undefined; readonly input?: readonly string[]; readonly external?: string } = {}): ActionSpec {
  return actionSpec({
    handles: 'room_pass.create',
    input: init.input ?? ['room_pass.room'],
    ...('owner' in init ? (init.owner === undefined ? {} : { owner: init.owner }) : { owner: 'room_pass.patron_id' }),
    external: init.external ?? 'room_pass_access',
  });
}

function actions(...specs: readonly ActionSpec[]): ActionSpecModel {
  return { actions: [...specs], unhandled: [], scans: [], unscanned: [], testTagBaseline: [] };
}

/** 掃除の 2 本の job(健全な既定: cron 1 分おき・scheduler: host)。 */
function cleanupJobs(over: { readonly reconcile?: Record<string, unknown>; readonly expire?: Record<string, unknown> } = {}) {
  return loadedJobs([
    scheduledJob('reconcile_room_pass', { cron: '*/1 * * * *', fires: 'room_pass.recover', dueFrom: 'room_pass.reconcile_at', ...over.reconcile }),
    scheduledJob('expire_room_pass', { cron: '*/1 * * * *', fires: 'room_pass.expire', dueFrom: 'room_pass.expires_at', ...over.expire }),
  ]);
}

/** 既定の入力(すべて健全)。 */
function input(over: Partial<UserSyncInput> & { readonly row?: UserSyncOpts; readonly rowOverride?: ReturnType<typeof userSyncIntegration> } = {}): UserSyncInput {
  const { row, rowOverride, ...rest } = over;
  return {
    catalog: externalCatalog([rowOverride ?? userSyncIntegration('room_pass_access', row)]),
    domain: domain(),
    actions: actions(createAction()),
    jobs: cleanupJobs(),
    dataTables: loadedInput(dataTableModel([dataTable('room_passes', { entity: 'room_pass', ddlMigration: '20260911080010_ddl_room_passes.sql' })])),
    ...rest,
  };
}

/** 検証して違反を返す(すべて X9 の error であることも確かめる)。 */
function run(over: Parameters<typeof input>[0] = {}): Finding[] {
  const findings = verifyUserSync(input(over));
  for (const finding of findings) {
    expect(finding.verifier).toBe(VERIFIER_ID);
    expect(finding.severity).toBe('error');
  }
  return findings;
}

/** 指摘の文のどれかが、全部の語を含む。 */
function mentions(findings: readonly Finding[], ...words: readonly string[]): boolean {
  return findings.some((f) => words.every((word) => f.message.includes(word)));
}

describe('X9: 健全な宣言は通る', () => {
  it('external_key の行(library の room_pass と同じ数値)は違反なし', () => {
    expect(run()).toEqual([]);
  });

  it('reconcile の行(library の locker_tag と同じ数値。W = list_visibility_ms)は違反なし', () => {
    expect(run({ row: { idempotencySource: 'reconcile' } })).toEqual([]);
  });

  it('VERIFIER_ID は X9', () => {
    expect(VERIFIER_ID).toBe('X9');
  });

  it('user_sync でない行(outbox)は何も見ない(予約の宣言が無くても違反にしない)', () => {
    const catalog = externalCatalog([integration('discord_webhook', { idempotencySource: 'external_key', retry: 'job' })]);

    expect(verifyUserSync({ ...input(), catalog })).toEqual([]);
  });
});

describe('X9 (a): 予約の entity・state・event・列の実在と対応', () => {
  it('entity が無ければエラー', () => {
    expect(mentions(run({ row: { reservation: { entity: 'ghost' } } }), 'ghost')).toBe(true);
  });

  it('pending の state が状態機械に無ければエラー', () => {
    expect(mentions(run({ row: { reservation: { pending: 'queued' } } }), 'queued')).toBe(true);
  });

  it.each(['confirm', 'fail', 'expire', 'recover'] as const)('%s の event が状態機械に無ければエラー', (key) => {
    const findings = run({ row: { reservation: { [key]: 'room_pass.nope' } } });

    expect(mentions(findings, 'room_pass.nope')).toBe(true);
  });

  it.each([
    'ownerField',
    'reconcileField',
    'checkedField',
    'releasedField',
    'inflightField',
    'expiresField',
  ] as const)('%s の列が entity に無ければエラー', (key) => {
    expect(mentions(run({ row: { reservation: { [key]: 'room_pass.nope' } } }), 'room_pass.nope')).toBe(true);
  });

  it('result_fields の列が entity に無ければエラー', () => {
    expect(mentions(run({ row: { reservation: { resultFields: ['room_pass.code', 'room_pass.ghost'] } } }), 'room_pass.ghost')).toBe(true);
  });

  it('別の entity の列を指していればエラー(列は予約の entity のものだけ)', () => {
    expect(mentions(run({ row: { reservation: { checkedField: 'patron.checked_at' } } }), 'patron.checked_at')).toBe(true);
  });
});

describe('X9 (b): 遷移は system だけ・from は pending だけ・owner_field は実行者の欄から入る', () => {
  it.each(['confirm', 'fail', 'expire', 'recover'] as const)('%s が人間のロールを by に持てばエラー', (id) => {
    const events = ['confirm', 'fail', 'expire', 'recover'].map((e) =>
      event({ id: e, from: ['pending'], to: e === 'confirm' || e === 'recover' ? 'confirmed' : 'failed', by: e === id ? ['system', 'librarian'] : ['system'] }),
    );

    const findings = run({ domain: domain({ events }) });

    expect(mentions(findings, `room_pass.${id}`, 'system')).toBe(true);
  });

  it.each(['confirm', 'fail', 'expire', 'recover'] as const)('%s の from が pending 以外を含めばエラー', (id) => {
    const events = ['confirm', 'fail', 'expire', 'recover'].map((e) =>
      event({
        id: e,
        from: e === id ? ['pending', 'confirmed'] : ['pending'],
        to: e === 'confirm' || e === 'recover' ? 'confirmed' : 'failed',
        by: ['system'],
      }),
    );

    expect(mentions(run({ domain: domain({ events }) }), `room_pass.${id}`, 'pending')).toBe(true);
  });

  it('予約を作る action_spec の owner が owner_field でなければエラー(作成のとき実行者の欄から入らない)', () => {
    const findings = run({ actions: actions(createAction({ owner: 'room_pass.room' })) });

    expect(mentions(findings, 'owner_field', 'room_pass.patron_id')).toBe(true);
  });

  it('予約を作る action_spec が owner を宣言していなければエラー', () => {
    const findings = run({ actions: actions(createAction({ owner: undefined })) });

    expect(mentions(findings, 'owner_field')).toBe(true);
  });

  it('owner_field を action_spec の input に持てばエラー(利用者が値を渡せてしまう)', () => {
    const findings = run({ actions: actions(createAction({ input: ['room_pass.room', 'room_pass.patron_id'] })) });

    expect(mentions(findings, 'owner_field', 'input')).toBe(true);
  });
});

describe('X9 (c): 二重を止めるのは業務キーの uniqueness(where は pending と confirmed に絞る)', () => {
  const uniqueness = (where: string | undefined, keys: readonly string[] = ['patron_id', 'room']) =>
    invariant({
      id: 'INV-ROOM_PASS-001',
      entities: ['room_pass'],
      formal: { kind: 'uniqueness', keys, ...(where === undefined ? {} : { where }) },
    });

  it('uniqueness の不変条件が無ければエラー', () => {
    expect(mentions(run({ domain: domain({ invariants: [] }) }), 'uniqueness')).toBe(true);
  });

  it('where が無い(failed の行も枠を取り続ける)ならエラー', () => {
    expect(mentions(run({ domain: domain({ invariants: [uniqueness(undefined)] }) }), 'uniqueness', 'where')).toBe(true);
  });

  it('where が pending だけ(confirmed の二重を止めない)ならエラー', () => {
    expect(mentions(run({ domain: domain({ invariants: [uniqueness('state in [pending]')] }) }), 'confirmed')).toBe(true);
  });

  it('where が failed まで含めばエラー(失敗で枠が開かない)', () => {
    expect(mentions(run({ domain: domain({ invariants: [uniqueness('state in [pending, confirmed, failed]')] }) }), 'failed')).toBe(true);
  });

  it('where の並びの順序は問わない(confirmed, pending でも通る)', () => {
    expect(run({ domain: domain({ invariants: [uniqueness('state in [confirmed, pending]')] }) })).toEqual([]);
  });

  it('鍵が id だけ(主キーの一意は二重を止めない)ならエラー', () => {
    expect(mentions(run({ domain: domain({ invariants: [uniqueness('state in [pending, confirmed]', ['id'])] }) }), 'uniqueness')).toBe(true);
  });
});

describe('X9 (d): 掃除の 2 本の job', () => {
  it('reconcile_job が job_spec に無ければエラー', () => {
    const jobs = loadedJobs([scheduledJob('expire_room_pass', { cron: '*/1 * * * *', fires: 'room_pass.expire', dueFrom: 'room_pass.expires_at' })]);

    expect(mentions(run({ jobs }), 'reconcile_room_pass')).toBe(true);
  });

  it('expire_job が job_spec に無ければエラー', () => {
    const jobs = loadedJobs([scheduledJob('reconcile_room_pass', { cron: '*/1 * * * *', fires: 'room_pass.recover', dueFrom: 'room_pass.reconcile_at' })]);

    expect(mentions(run({ jobs }), 'expire_room_pass')).toBe(true);
  });

  it('reconcile_job の fires が recover でなければエラー', () => {
    expect(mentions(run({ jobs: cleanupJobs({ reconcile: { fires: 'room_pass.expire' } }) }), 'reconcile_room_pass', 'fires')).toBe(true);
  });

  it('expire_job の fires が expire でなければエラー', () => {
    expect(mentions(run({ jobs: cleanupJobs({ expire: { fires: 'room_pass.recover' } }) }), 'expire_room_pass', 'fires')).toBe(true);
  });

  it('reconcile_job の due_from が reconcile_field でなければエラー', () => {
    expect(mentions(run({ jobs: cleanupJobs({ reconcile: { dueFrom: 'room_pass.expires_at' } }) }), 'reconcile_room_pass', 'due_from')).toBe(true);
  });

  it('expire_job の due_from が expires_field でなければエラー', () => {
    expect(mentions(run({ jobs: cleanupJobs({ expire: { dueFrom: 'room_pass.reconcile_at' } }) }), 'expire_room_pass', 'due_from')).toBe(true);
  });
});

describe('X9 (e)(f): 期限の順序の算術(境界は等号で落ちる)', () => {
  // external_key: B = 4000 + 30000 = 34000、S = 5000 + 10000 = 15000、W = 0 → B + S + W = 49000
  // (e) の等号は B + S + W > B なので (f) も同時に落ちる(算術上 (f) が (e) を含む)。(e) を取り出すには、(e) が名指す語
  // (timeout_ms と request_budget_ms)で見分ける。(f) だけが落ちる 49000 の側では (e) の指摘が出ないことで、逆向きを固定する。
  it('(e) reconcile_after_ms が B = timeout_ms + request_budget_ms と等しければエラー(超えなければならない)', () => {
    expect(mentions(run({ row: { reservation: { reconcileAfterMs: 34000 } } }), 'reconcile_after_ms', 'timeout_ms', 'request_budget_ms')).toBe(true);
  });

  it('(e) B を超えて (f) の B + S + W だけを割る値(34001)では、(e) の指摘は出ない', () => {
    const findings = run({ row: { reservation: { reconcileAfterMs: 34001 } } });

    expect(mentions(findings, 'reconcile_after_ms')).toBe(true);
    expect(mentions(findings, 'timeout_ms', 'request_budget_ms')).toBe(false);
  });

  it('(f) external_key: reconcile_after_ms が B + S + W = 49000 と等しければエラー、49001 なら通る', () => {
    const equal = run({ row: { reservation: { reconcileAfterMs: 49000 } } });
    const above = run({ row: { reservation: { reconcileAfterMs: 49001 } } });

    expect(mentions(equal, 'reconcile_after_ms')).toBe(true);
    expect(above).toEqual([]);
  });

  it('(f) reconcile: W = list_visibility_ms(20000)を数える — B + S + W = 69000 と等しければエラー、69001 なら通る', () => {
    const equal = run({ row: { idempotencySource: 'reconcile', reservation: { reconcileAfterMs: 69000 } } });
    const above = run({ row: { idempotencySource: 'reconcile', reservation: { reconcileAfterMs: 69001 } } });
    const withoutW = run({ row: { idempotencySource: 'reconcile', reservation: { reconcileAfterMs: 60000 } } });

    expect(mentions(equal, 'reconcile_after_ms')).toBe(true);
    expect(above).toEqual([]);
    // B + S = 49000 は超えるが、W を足すと足りない(W を 0 と読む実装はここで通してしまう)
    expect(mentions(withoutW, 'reconcile_after_ms')).toBe(true);
  });

  it('(f) receive_ms / settle_ms を大きくすれば、同じ reconcile_after_ms でも落ちる(S が算術に入る)', () => {
    const findings = run({ row: { contract: { receiveMs: 90000, settleMs: 10000 } } });

    expect(mentions(findings, 'reconcile_after_ms')).toBe(true);
  });

  it('(e) expires_after_ms が reconcile_after_ms + interval_ms と等しければエラー、1 つ超えれば通る', () => {
    // 120000 + 60000 = 180000
    const equal = run({ row: { reservation: { expiresAfterMs: 180000 } } });
    const above = run({ row: { reservation: { expiresAfterMs: 180001 } } });

    expect(mentions(equal, 'expires_after_ms')).toBe(true);
    expect(above).toEqual([]);
  });

  it('(e) cleanup.interval_ms を大きくすれば expires_after_ms が足りなくなる', () => {
    // expires 300000 <= 120000 + 300000(周期 300000)。cron は host の行で見る(h)ので database にして切り離す
    const jobs = cleanupJobs({ reconcile: { scheduler: 'database', cron: undefined }, expire: { scheduler: 'database', cron: undefined } });

    expect(mentions(run({ row: { cleanup: { intervalMs: 300000 } }, jobs }), 'expires_after_ms')).toBe(true);
  });

  it('(f) external_key: key_ttl_ms が expires_after_ms と等しければエラー、1 つ超えれば通る', () => {
    const equal = run({ row: { contract: { keyTtlMs: 300000 } } });
    const above = run({ row: { contract: { keyTtlMs: 300001 } } });

    expect(mentions(equal, 'key_ttl_ms')).toBe(true);
    expect(above).toEqual([]);
  });

  it('(f) reconcile の行は key_ttl_ms を持たず、その大小は見ない', () => {
    expect(run({ row: { idempotencySource: 'reconcile' } })).toEqual([]);
  });

  it('呼び直しの窓が空(reconcile_after_ms <= 2B + S + W = 83000)でも違反ではない(受け入れる)', () => {
    // 49001 < reconcile_after_ms <= 83000 の範囲。等号の 83000 も、80000 も、掃除に任せる形として通る
    expect(run({ row: { reservation: { reconcileAfterMs: 80000 } } })).toEqual([]);
    expect(run({ row: { reservation: { reconcileAfterMs: 83000 } } })).toEqual([]);
    expect(run({ row: { reservation: { reconcileAfterMs: 83001 } } })).toEqual([]);
  });

  it('library の locker_tag(reconcile_after_ms 90000 <= 2B + S + W = 103000。窓が空)は違反なし', () => {
    expect(run({ row: { idempotencySource: 'reconcile' } })).toEqual([]);
  });
});

describe('X9 (g): 結果の欄と取り残しの記録の欄を書ける人間のロールの規則が無い', () => {
  it.each(['code', 'checked_at', 'released_at', 'inflight_until'])('人間のロール(librarian)の writes に %s があればエラー', (column) => {
    const writes = [writeRule('system', ['code', 'checked_at', 'released_at', 'inflight_until']), writeRule('librarian', [column])];

    expect(mentions(run({ domain: domain({ writes }) }), column)).toBe(true);
  });

  it('result_fields が複数でも、その全部が対象になる', () => {
    const fields = [...FIELDS, field('url', { kind: 'string' })];
    const writes = [writeRule('system', ['code', 'url', 'checked_at', 'released_at', 'inflight_until']), writeRule('patron', ['url'])];
    const row = { reservation: { resultFields: ['room_pass.code', 'room_pass.url'] } };

    expect(mentions(run({ row, domain: domain({ fields, writes }) }), 'url')).toBe(true);
  });

  it('system だけが書く規則なら通る', () => {
    expect(run({ domain: domain({ writes: [writeRule('system', ['code', 'checked_at', 'released_at', 'inflight_until'])] }) })).toEqual([]);
  });

  it('予約を作る作成の規則だけが人間のロールを持てる(creates の patron は違反にしない)', () => {
    expect(run({ domain: domain({ creates: [createRule('patron')] }) })).toEqual([]);
  });

  it.each(['reconcile_at', 'expires_at', 'inflight_until'])('人間のロールの writes に期限の欄 %s があればエラー(期限を利用者が動かせる)', (column) => {
    const writes = [writeRule('system', ['code', 'checked_at', 'released_at', 'inflight_until']), writeRule('patron', [column])];

    expect(mentions(run({ domain: domain({ writes }) }), column)).toBe(true);
  });

  it('予約と無関係の欄(room)を人間のロールが書けることは違反にしない', () => {
    const writes = [writeRule('system', ['code', 'checked_at', 'released_at', 'inflight_until']), writeRule('librarian', ['room'])];

    expect(run({ domain: domain({ writes }) })).toEqual([]);
  });
});

describe('X9 (g): 予約を作る action_spec の input に結果の欄・期限の欄を持てない', () => {
  it.each(['code', 'reconcile_at', 'expires_at', 'inflight_until'])('input に %s があればエラー(利用者が結果や期限を偽れる)', (column) => {
    const findings = run({ actions: actions(createAction({ input: ['room_pass.room', `room_pass.${column}`] })) });

    expect(mentions(findings, column, 'input')).toBe(true);
  });

  it('result_fields が複数なら、その全部が input の禁止の対象になる', () => {
    const fields = [...FIELDS, field('url', { kind: 'string' })];
    const writes = [writeRule('system', ['code', 'url', 'checked_at', 'released_at', 'inflight_until'])];
    const row = { reservation: { resultFields: ['room_pass.code', 'room_pass.url'] } };
    const findings = run({ row, domain: domain({ fields, writes }), actions: actions(createAction({ input: ['room_pass.room', 'room_pass.url'] })) });

    expect(mentions(findings, 'url', 'input')).toBe(true);
  });

  it('input が業務の入力(room)だけなら通る', () => {
    expect(run({ actions: actions(createAction({ input: ['room_pass.room'] })) })).toEqual([]);
  });
});

describe('X9 (h): scheduler: host の行は cleanup.interval_ms が cron 式と食い違わない', () => {
  it('cron が 1 分おきで interval_ms 60000 なら通る', () => {
    expect(run()).toEqual([]);
  });

  it('cron が 10 分おきなのに interval_ms が 60000 ならエラー', () => {
    const jobs = cleanupJobs({ reconcile: { cron: '*/10 * * * *' } });

    expect(mentions(run({ jobs }), 'interval_ms', 'reconcile_room_pass')).toBe(true);
  });

  it('expire_job の cron の食い違いも見る', () => {
    const jobs = cleanupJobs({ expire: { cron: '*/5 * * * *' } });

    expect(mentions(run({ jobs }), 'interval_ms', 'expire_room_pass')).toBe(true);
  });

  it('scheduler: database の job は cron を持たず、宣言の値だけを見る(食い違いにしない)', () => {
    const jobs = cleanupJobs({ reconcile: { scheduler: 'database', cron: undefined }, expire: { scheduler: 'database', cron: undefined } });

    expect(run({ jobs })).toEqual([]);
  });
});

/** 4 つの system の event(既定。`to` は上書きできる)。 */
function systemEventsWith(to: Partial<Record<'confirm' | 'fail' | 'expire' | 'recover', string>> = {}): ReturnType<typeof event>[] {
  const defaults = { confirm: 'confirmed', fail: 'failed', expire: 'failed', recover: 'confirmed' } as const;
  return (['confirm', 'fail', 'expire', 'recover'] as const).map((id) => event({ id, from: ['pending'], to: to[id] ?? defaults[id], by: ['system'] }));
}

describe('X9 (b): 4 つの event は互いに異なり、to が pending でなく、fail / expire は枠を開ける', () => {
  it.each(['confirm', 'fail', 'expire', 'recover'] as const)('%s の to が pending なら(枠を開けも閉じもしない)エラー', (id) => {
    const findings = run({ domain: domain({ events: systemEventsWith({ [id]: 'pending' }) }) });

    expect(mentions(findings, `room_pass.${id}`, 'pending')).toBe(true);
  });

  it.each([
    ['recover', 'room_pass.confirm'],
    ['expire', 'room_pass.fail'],
    ['fail', 'room_pass.confirm'],
  ] as const)('%s が別の役の event(%s)と同じ event を指していればエラー(4 つは別々)', (key, ref) => {
    // job の fires も同じ event に揃えて、(d) の指摘ではなく distinct の指摘だけが残るようにする
    const jobs = cleanupJobs({
      ...(key === 'recover' ? { reconcile: { fires: ref } } : {}),
      ...(key === 'expire' ? { expire: { fires: ref } } : {}),
    });
    const findings = run({ row: { reservation: { [key]: ref } }, jobs });

    expect(mentions(findings, ref)).toBe(true);
  });

  it.each(['fail', 'expire'] as const)('%s の to が uniqueness の where の state(confirmed)なら枠が開かないのでエラー', (id) => {
    const findings = run({ domain: domain({ events: systemEventsWith({ [id]: 'confirmed' }) }) });

    expect(mentions(findings, `room_pass.${id}`)).toBe(true);
  });

  it('健全な宣言(fail / expire は failed へ・confirm / recover は confirmed へ)は通る', () => {
    expect(run({ domain: domain({ events: systemEventsWith() }) })).toEqual([]);
  });
});

describe('X9 (c): keys に主キーを含む鍵は数えない・where の重複は受け入れる', () => {
  const uniq = (keys: readonly string[], where: string) =>
    invariant({ id: 'INV-ROOM_PASS-001', entities: ['room_pass'], formal: { kind: 'uniqueness', keys, where } });

  it('keys が [id, room](id を含む鍵は同じ業務キーの重複を止めない)ならエラー', () => {
    const findings = run({ domain: domain({ invariants: [uniq(['id', 'room'], 'state in [pending, confirmed]')] }) });

    expect(mentions(findings, 'uniqueness')).toBe(true);
  });

  it('where の state の重複書き(pending, pending, confirmed)は受け入れる', () => {
    expect(run({ domain: domain({ invariants: [uniq(['patron_id', 'room'], 'state in [pending, pending, confirmed]')] }) })).toEqual([]);
  });
});

describe('X9 (g): 作成の input に checked_field / released_field も無い・人間の event が守る列を書かない', () => {
  it.each(['checked_at', 'released_at'])('作成の input に %s があればエラー', (column) => {
    const findings = run({ actions: actions(createAction({ input: ['room_pass.room', `room_pass.${column}`] })) });

    expect(mentions(findings, column, 'input')).toBe(true);
  });

  it.each([
    ['recordsTime', 'released_at'],
    ['recordsTime', 'checked_at'],
    ['recordsTime', 'reconcile_at'],
    ['recordsActor', 'code'],
    ['clears', 'expires_at'],
    ['clears', 'inflight_until'],
    ['clears', 'code'],
  ] as const)('人間のロールの event が %s で守る列 %s を書けばエラー', (key, column) => {
    const human = event({ id: 'touch', from: ['confirmed'], to: 'confirmed', by: ['librarian'], [key]: [column] });

    const findings = run({ domain: domain({ events: [...systemEventsWith(), human] }) });

    expect(mentions(findings, column)).toBe(true);
  });

  it('人間のロールの event が守る列でない列(room)を書くことは違反にしない', () => {
    const human = event({ id: 'touch', from: ['confirmed'], to: 'confirmed', by: ['librarian'], clears: ['room'] });

    expect(run({ domain: domain({ events: [...systemEventsWith(), human] }) })).toEqual([]);
  });

  it('system の event(confirm など)が守る列を書くことは違反にしない', () => {
    const events = [
      event({ id: 'confirm', from: ['pending'], to: 'confirmed', by: ['system'], recordsTime: ['checked_at'] }),
      ...systemEventsWith().slice(1),
    ];

    expect(run({ domain: domain({ events }) })).toEqual([]);
  });
});

describe('X9 (h): scheduler: host の cron が読めない形ならエラー', () => {
  it.each(['0 * * * *', '*/5 0 * * *', '0 3 * * 1', '*/0 * * * *', 'every minute'])('cron %s は周期を決められないのでエラー', (cron) => {
    const findings = run({ jobs: cleanupJobs({ reconcile: { cron } }) });

    expect(mentions(findings, 'reconcile_room_pass', cron)).toBe(true);
  });

  it('expire_job の読めない cron もエラー', () => {
    expect(mentions(run({ jobs: cleanupJobs({ expire: { cron: '0 * * * *' } }) }), 'expire_room_pass')).toBe(true);
  });

  it('*/5 * * * * で interval_ms 300000 なら読めて、食い違いも無く通る', () => {
    const jobs = cleanupJobs({ reconcile: { cron: '*/5 * * * *' }, expire: { cron: '*/5 * * * *' } });

    expect(run({ row: { cleanup: { intervalMs: 300000 }, reservation: { expiresAfterMs: 600000 } }, jobs })).toEqual([]);
  });

  it('scheduler: database の job は読めない cron を持たず、見ない', () => {
    const jobs = cleanupJobs({ reconcile: { scheduler: 'database', cron: undefined }, expire: { scheduler: 'database', cron: undefined } });

    expect(run({ jobs })).toEqual([]);
  });
});

describe('X9 (i): 予約の表は ddl_migration を持つ(手書きの DDL は第 2 部が check 制約を置く先が無いのでエラー)', () => {
  const tables = (init: { readonly ddlMigration?: string }) =>
    loadedInput(dataTableModel([dataTable('room_passes', { entity: 'room_pass', ...init })]));

  it('data_table に ddl_migration が無ければエラー(予約の entity の表名を名指す)', () => {
    const findings = run({ dataTables: tables({}) });

    expect(mentions(findings, 'room_passes', 'ddl_migration')).toBe(true);
  });

  it('data_table に ddl_migration があれば通る', () => {
    expect(run({ dataTables: tables({ ddlMigration: '20260911080010_ddl_room_passes.sql' }) })).toEqual([]);
  });
});

describe('X9 (k): 全体の条件', () => {
  it('同じ予約の entity に user_sync の行が 2 本あればエラー(予約の行の持ち主が 2 つになる)', () => {
    const catalog = externalCatalog([userSyncIntegration('room_pass_access'), userSyncIntegration('room_pass_access_2')]);
    const both = actions(createAction(), createAction({ external: 'room_pass_access_2' }));

    const findings = run({ catalog, actions: both });

    expect(findings.length).toBeGreaterThan(0);
    expect(mentions(findings, 'room_pass_access_2')).toBe(true);
  });

  it('action_spec を読み込んでいて、その行を external: で指す作成の action_spec が 1 本も無ければエラー(owner / input の検査が空振りする)', () => {
    expect(mentions(run({ actions: actions() }), 'room_pass_access', 'external')).toBe(true);
  });

  it('別の連携を指す action_spec しか無ければ、その行についてエラー', () => {
    expect(mentions(run({ actions: actions(createAction({ external: 'other_access' })) }), 'room_pass_access')).toBe(true);
  });

  it('action_spec の入力が使えない(null)とき、owner / input の判定は出さず(偽の error を出さず)、見ていないことを名指す', () => {
    const base = input({ actions: null });

    expect(verifyUserSync(base)).toEqual([]);
    const gaps = userSyncGaps(base);
    expect(gaps.length).toBeGreaterThan(0);
    expect(gaps.some((gap) => gap.subjects?.includes('room_pass_access') === true)).toBe(true);
  });

  it('job_spec の入力が阻害のとき、job の判定は出さず、見ていないことを名指す', () => {
    const base = input({ jobs: blockedInput('missing') });

    expect(verifyUserSync(base)).toEqual([]);
    expect(userSyncGaps(base).some((gap) => gap.subjects?.includes('room_pass_access') === true)).toBe(true);
  });

  it.each([
    ['未選択', { state: 'unselected', findings: [] }],
    ['阻害', { state: 'blocked', reason: 'missing', findings: [] }],
  ] as const satisfies readonly (readonly [string, CatalogInput<DataTableSpecModel>])[])('data_tables の入力が%sのとき、(i) を黙って飛ばさず、見ていないことを名指す(偽の error は出さない)', (_label, dataTables) => {
    const base = input({ dataTables });

    expect(verifyUserSync(base)).toEqual([]);
    const gaps = userSyncGaps(base);
    expect(gaps.some((gap) => gap.gap.input === 'data_tables' && gap.subjects?.includes('room_pass_access') === true)).toBe(true);
  });

  it('入力がすべて使えるなら、見ていないことは空', () => {
    expect(userSyncGaps(input())).toEqual([]);
  });

  it('user_sync の行が無ければ、見ていないことも空', () => {
    const catalog = externalCatalog([integration('discord_webhook', { idempotencySource: 'external_key', retry: 'job' })]);

    expect(userSyncGaps({ ...input({ actions: null }), catalog })).toEqual([]);
  });
});

describe('X9 (c): where は補集合の形(state not in [..])も、状態機械の state が分かっていれば読む', () => {
  const uniqueness = (where: string) =>
    invariant({ id: 'INV-ROOM_PASS-001', entities: ['room_pass'], formal: { kind: 'uniqueness', keys: ['patron_id', 'room'], where } });

  it('state not in [failed](= pending と confirmed)は通る', () => {
    expect(run({ domain: domain({ invariants: [uniqueness('state not in [failed]')] }) })).toEqual([]);
  });

  it('state not in [confirmed](= pending と failed。failed まで含む)ならエラー', () => {
    expect(mentions(run({ domain: domain({ invariants: [uniqueness('state not in [confirmed]')] }) }), 'uniqueness', 'where')).toBe(true);
  });

  it('state not in [pending, failed](= confirmed だけ。pending の二重を止めない)ならエラー', () => {
    expect(mentions(run({ domain: domain({ invariants: [uniqueness('state not in [pending, failed]')] }) }), 'uniqueness', 'where')).toBe(true);
  });
});

describe('X9 (g): 守る列は confirm / fail / expire / recover 自身が書く列も含む(人間が書けるとエラー)', () => {
  const FIELDS_WITH = [...FIELDS, field('confirmed_at', { kind: 'datetime' }), field('closed_by', { kind: 'ref', entity: 'patron' })];
  const SYSTEM_WRITES = writeRule('system', ['code', 'checked_at', 'released_at', 'inflight_until', 'confirmed_at', 'closed_by']);
  const eventsWriting = (id: 'confirm' | 'fail' | 'expire' | 'recover', key: 'recordsTime' | 'recordsActor' | 'clears', column: string) =>
    systemEventsWith().map((e) => (e.id === id ? event({ id, from: ['pending'], to: e.to, by: ['system'], [key]: [column] }) : e));

  it.each([
    ['confirm', 'recordsTime', 'confirmed_at'],
    ['fail', 'recordsTime', 'confirmed_at'],
    ['expire', 'recordsActor', 'closed_by'],
    ['recover', 'clears', 'confirmed_at'],
  ] as const)('%s が %s で書く列 %s を人間のロールの writes が書けるとエラー', (id, key, column) => {
    const writes = [SYSTEM_WRITES, writeRule('librarian', [column])];

    expect(mentions(run({ domain: domain({ fields: FIELDS_WITH, events: eventsWriting(id, key, column), writes }) }), column)).toBe(true);
  });

  it.each([
    ['confirm', 'recordsTime', 'confirmed_at'],
    ['expire', 'recordsActor', 'closed_by'],
  ] as const)('%s が %s で書く列 %s を、人間の event が clears で書くとエラー', (id, key, column) => {
    const human = event({ id: 'touch', from: ['confirmed'], to: 'confirmed', by: ['librarian'], clears: [column] });
    const events = [...eventsWriting(id, key, column), human];

    expect(mentions(run({ domain: domain({ fields: FIELDS_WITH, events, writes: [SYSTEM_WRITES] }) }), column)).toBe(true);
  });

  it('system の event が書く列を、人間が書けなければ通る', () => {
    const events = eventsWriting('confirm', 'recordsTime', 'confirmed_at');

    expect(run({ domain: domain({ fields: FIELDS_WITH, events, writes: [SYSTEM_WRITES] }) })).toEqual([]);
  });

  it.each([
    ['confirm', 'recordsTime', 'confirmed_at'],
    ['fail', 'recordsTime', 'confirmed_at'],
    ['expire', 'recordsActor', 'closed_by'],
    ['recover', 'clears', 'confirmed_at'],
  ] as const)('予約を作る action_spec の input に、%s が %s で書く列 %s があるとエラー(event が書く列も守る列)', (id, key, column) => {
    const events = eventsWriting(id, key, column);
    const created = actions(createAction({ input: ['room_pass.room', `room_pass.${column}`] }));

    expect(mentions(run({ domain: domain({ fields: FIELDS_WITH, events, writes: [SYSTEM_WRITES] }), actions: created }), column, 'input')).toBe(true);
  });

  it('input に event が書かない列(room)だけなら、event が列を書いていても通る', () => {
    const events = eventsWriting('confirm', 'recordsTime', 'confirmed_at');

    expect(run({ domain: domain({ fields: FIELDS_WITH, events, writes: [SYSTEM_WRITES] }), actions: actions(createAction({ input: ['room_pass.room'] })) })).toEqual([]);
  });

  it.each(['recordsTime', 'recordsActor', 'clears'] as const)('予約の event と人間の event が %s で同じ列(updated_at)を共有するとエラー(共有を許さない)', (key) => {
    const fields = [...FIELDS, field('updated_at', { kind: 'datetime' })];
    const events = [...eventsWriting('confirm', 'recordsTime', 'updated_at'), event({ id: 'edit', from: ['confirmed'], to: 'confirmed', by: ['librarian'], [key]: ['updated_at'] })];

    expect(mentions(run({ domain: domain({ fields, events, writes: [SYSTEM_WRITES] }) }), 'updated_at', 'edit')).toBe(true);
  });

  it('予約の event の列を人間のロールの writes が共有する(updated_at)とエラー', () => {
    const fields = [...FIELDS, field('updated_at', { kind: 'datetime' })];
    const writes = [SYSTEM_WRITES, writeRule('librarian', ['updated_at'])];

    expect(mentions(run({ domain: domain({ fields, events: eventsWriting('fail', 'recordsTime', 'updated_at'), writes }) }), 'updated_at')).toBe(true);
  });
});
