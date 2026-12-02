/**
 * 持ち主の一覧(`scopeOwners`)と、持ち主の id を書くのに要る種類(`requiredUse`)のうち、通知カタログ(`notification-catalog`)の分。
 *
 * 通知カタログは、製品が `notifications` を採り、カタログを**読めた**ときだけ持ち主の一覧に載る(他のカタログと同じ。読めなかった種類の持ち主は載らない)。
 *
 * 誤った実装と、それを捕まえるテスト:
 *   - 無条件で載せる → 「`notifications` を採っていなければ載らない」「読めていなければ載らない」が赤
 *     (P13 が、製品の使わない種類の id を受理する・読めなかった head で base の id が消えたと数える)
 *   - 載せない(今の状態) → 「採って読めれば載る」が赤(`implemented` に書けず、J8 / N3 の不在も範囲で外せない)
 *   - `requiredUse` が null を返す(種類に依らない持ち主として扱う) → 「notifications を要る」が赤(採っていない製品の id が通る)
 *   - ジョブカタログの旗(`catalogs.jobs`)で載せる → 「ジョブだけ読めても通知は載らない」が赤
 */

import { describe, expect, it } from 'vitest';
import { SPEC_KINDS, type ProductUses } from '../../../lib/model/product/uses.js';
import { requiredUse, scopeOwners, type ScopeOwnerInput } from '../../../lib/scope/owners.js';

const NOTIFICATION_OWNER = { kind: 'catalog', id: 'notification-catalog' } as const;

/** 全部読めた入力(持ち主の中身は id の一覧が空なので、カタログだけが載る)。 */
function input(overrides: Partial<ScopeOwnerInput> = {}): ScopeOwnerInput {
  return {
    uses: SPEC_KINDS as ProductUses,
    actionIds: [],
    scanEvents: [],
    queryIds: [],
    screenIds: [],
    tableIds: [],
    usecaseIds: [],
    invariantIds: [],
    catalogs: { jobs: true, notifications: true, auth: true, guarantees: true, external: true, config: true, designTokens: true },
    ...overrides,
  };
}

describe('scopeOwners: 通知カタログ', () => {
  it('notifications を採っていて、カタログを読めたとき、持ち主に載る', () => {
    expect(scopeOwners(input())).toContainEqual(NOTIFICATION_OWNER);
  });

  it('notifications を採っていなければ、読めていても載らない', () => {
    const uses = SPEC_KINDS.filter((kind) => kind !== 'notifications');

    expect(scopeOwners(input({ uses }))).not.toContainEqual(NOTIFICATION_OWNER);
  });

  it('カタログを読めていなければ(採っていても)載らない', () => {
    const owners = scopeOwners(input({ catalogs: { jobs: true, notifications: false, auth: true, guarantees: true, external: true, config: true, designTokens: true } }));

    expect(owners).not.toContainEqual(NOTIFICATION_OWNER);
  });

  it('ジョブだけ読めて通知を読めていなければ、ジョブだけが載る(旗は種類ごとに別)', () => {
    const owners = scopeOwners(input({ catalogs: { jobs: true, notifications: false, auth: false, guarantees: false, external: false, config: false, designTokens: false } }));

    expect(owners).toEqual([{ kind: 'catalog', id: 'job-catalog' }]);
  });

  it('通知だけ読めてジョブを読めていなければ、通知だけが載る', () => {
    const owners = scopeOwners(input({ catalogs: { jobs: false, notifications: true, auth: false, guarantees: false, external: false, config: false, designTokens: false } }));

    expect(owners).toEqual([NOTIFICATION_OWNER]);
  });

  it('重複しない(同じカタログは 1 回だけ)', () => {
    expect(scopeOwners(input()).filter((owner) => owner.id === 'notification-catalog')).toHaveLength(1);
  });
});

describe('requiredUse: 通知カタログ', () => {
  it('notification-catalog の id を書くのに要る種類は notifications', () => {
    expect(requiredUse(NOTIFICATION_OWNER)).toBe('notifications');
  });
});
