/**
 * 手書きの module の持ち主を引くキー(`handWrittenKeysOf`)— 小さな仕様のモデルに対して、キーの表の全体を**文字どおり**固定する。
 *
 * 閉世界の通し実行の test はこの表を使って持ち主を決めるので、表が広すぎる(例: どの参照も全部の action の持ち主にする)と、
 * 別の持ち主の module への import が通ってしまう。通し実行の 6 題材は「参照を複数の持ち主が宣言する」「宣言しない持ち主が居る」形を持たないので、
 * ここで、表そのもの(完全一致。含まれるかではなく、持ち主の集合まで)を見る。
 *
 * 操作の計画・保存点の計画・例の表の組み立ては、表の組み立てが読む入力(宣言した参照と持ち主)に置き換える。この test が固定するのは表の組み立てだけ。
 */

import { describe, expect, it, vi } from 'vitest';
import type { GenerateContext } from '../../../lib/gen-kit/generator.js';
import type { ScopeOwner } from '../../../lib/kernel/scope-owner.js';
import { AUTH_FLOW_ID } from '../../../lib/model/auth/parse-auth.js';
import { EXTERNAL_CATALOG_ID } from '../../../lib/model/external/parse-external.js';
import { JOB_CATALOG_ID } from '../../../lib/model/job/parse-jobs.js';
import type { SpecModel } from '../../../lib/model/types.js';
import { authCallback, authEntry, authModel, platformOpsSection, platformPort, platformShape } from '../../helpers/auth-builder.js';
import { externalModel, integration } from '../../helpers/external-builder.js';
import { jobModel, outboxJob, scheduledJob } from '../../helpers/job-builder.js';

/** 計画の手順(宣言した `computes` = 欄 → 参照)だけを持つ。 */
const steps = (...computes: readonly Readonly<Record<string, string>>[]): { readonly computes: Readonly<Record<string, string>> }[] => computes.map((one) => ({ computes: one }));

vi.mock('../../../lib/usecase/operation-plan.js', () => ({
  buildOperationPlans: () => ({
    operations: [
      { op: 'loan.checkout', plan: { steps: steps({ due_on: 'dueDate' }) } },
      { op: 'loan.return', plan: { steps: steps({ fee: 'lateFee' }, { due: 'dueDate' }) } },
      { op: 'loan.renew', plan: { steps: steps() } },
      { op: 'loan.orphan', plan: { steps: steps({ ghost: 'ghostRef' }) } },
    ],
    problems: [],
    manual: [],
    undecided: [],
  }),
}));
vi.mock('../../../lib/usecase/plan-build.js', () => ({
  buildSavePlans: () => ({
    saves: [
      { usecase: { id: 'borrow_book' }, plan: { steps: steps({ due_on: 'dueDate' }) } },
      { usecase: { id: 'reserve_copy' }, plan: { steps: steps({ slot: 'pickupSlot' }) } },
    ],
    problems: [],
  }),
}));
vi.mock('../../../lib/generate/render/scope-owners.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../lib/generate/render/scope-owners.js')>()),
  computeExamplesByAction: () => [
    { action: { id: 'loan-checkout-action' }, sets: [{ decl: { ref: 'dueDate' } }] },
    { action: { id: 'loan-renew-action' }, sets: [{ decl: { ref: 'renewalLimit' } }, { decl: { ref: 'dueDate' } }] },
  ],
}));

const { handWrittenKeysOf } = await import('../../../lib/generate/render/hand-written-keys.js');

const action = (id: string, handles: string): { readonly id: string; readonly handles: { readonly raw: string } } => ({ id, handles: { raw: handles } });
const OWNER = (kind: ScopeOwner['kind'], id: string): ScopeOwner => ({ kind, id });

const EXTERNAL = externalModel([
  integration('mail_gateway', { service: 'discord', effect: 'read', endpoints: ['/api/mail/test'], adapter: 'app/src/infrastructure/mail/gateway.ts' }),
  integration('pay_notice', { direction: 'inbound', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 't', emits: 'a.b', adapter: 'app/src/infrastructure/pay/receiver.ts' }),
]);
const SHAPES = [platformShape('session_summary', ['id'])];
const CTX = {
  guards: {},
  roots: {},
  actions: {
    actions: [
      action('loan-checkout-action', 'loan.checkout'),
      action('loan-return-action', 'loan.return'),
      action('loan-renew-action', 'loan.renew'),
      action('loan-orphan-action', 'loan.orphan'),
    ],
  },
  jobs: jobModel([scheduledJob('tick', { endpoint: '/api/jobs/tick' }), scheduledJob('broken', { endpoint: '/api/jobs//bad' }), outboxJob('notify')]),
  external: EXTERNAL,
  auth: authModel({
    callback: authCallback('/api/auth/callback'),
    start: authEntry('start'),
    logout: authEntry('logout'),
    platformOps: platformOpsSection([], { shapes: SHAPES, ports: [platformPort('SessionPort', SHAPES), platformPort('AuditPort', SHAPES)] }),
  }),
} as unknown as GenerateContext;

describe('handWrittenKeysOf: 表の全体を文字どおり固定する', () => {
  const keys = handWrittenKeysOf({} as SpecModel, CTX);

  it('opOwners: 操作 → その操作を `handles` に宣言する action_spec(計算値を持たない操作も入る)', () => {
    expect([...keys.opOwners]).toEqual([
      ['loan.checkout', OWNER('action', 'loan-checkout-action')],
      ['loan.return', OWNER('action', 'loan-return-action')],
      ['loan.renew', OWNER('action', 'loan-renew-action')],
      ['loan.orphan', OWNER('action', 'loan-orphan-action')],
    ]);
  });

  it('computeOwners: 計画の手順 → 操作の action_spec、保存点の手順 → ユースケース、例の表 → その action_spec。重複なし・宣言した持ち主だけ(完全一致)', () => {
    expect(Object.fromEntries(keys.computeOwners)).toEqual({
      // 操作 2 つ・保存点 1 つ・例の表 2 つが名指す(同じ持ち主は 1 回だけ)
      dueDate: [OWNER('action', 'loan-checkout-action'), OWNER('action', 'loan-return-action'), OWNER('usecase', 'borrow_book'), OWNER('action', 'loan-renew-action')],
      // 1 つの操作だけが名指す
      lateFee: [OWNER('action', 'loan-return-action')],
      ghostRef: [OWNER('action', 'loan-orphan-action')],
      pickupSlot: [OWNER('usecase', 'reserve_copy')],
      // 例の表だけが名指す
      renewalLimit: [OWNER('action', 'loan-renew-action')],
    });
  });

  it('entries: 手書きの口を出どころごとに(ジョブの endpoint・送信の連携の endpoints・認証の callback / start / logout)。受信口と書けない URL は入れない', () => {
    expect(keys.entries).toEqual([
      { url: '/api/jobs/tick', owner: OWNER('catalog', JOB_CATALOG_ID) },
      { url: '/api/mail/test', owner: OWNER('catalog', EXTERNAL_CATALOG_ID) },
      { url: '/api/auth/callback', owner: OWNER('catalog', AUTH_FLOW_ID) },
      { url: '/api/auth/sign-in', owner: OWNER('catalog', AUTH_FLOW_ID) },
      { url: '/api/auth/logout', owner: OWNER('catalog', AUTH_FLOW_ID) },
    ]);
  });

  it('adapters / bindingPorts: 連携の adapter(受信も送信も)と、platform_ops のポートの型名', () => {
    expect(keys.adapters).toEqual(['app/src/infrastructure/mail/gateway.ts', 'app/src/infrastructure/pay/receiver.ts']);
    expect(keys.bindingPorts).toEqual(['SessionPort', 'AuditPort']);
  });
});
