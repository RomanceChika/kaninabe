/**
 * T29 が「生成 migration の述語や本文が名指す表」を、生成器と同じ組み立てから引くことのテスト。
 *
 * 宣言を持つ表だけを名指すと見落とす 2 形を固定する:
 * - 補助関数は**どの表に宣言してもよい**(T7)が、本文は実行者の集約の表を読む(役の補助関数・境界の補助関数とも)。
 * - ポリシー・ビューの述語は、ロールの束縛が指す別の集約を**参照の鎖で辿って**その表を読む。
 */

import { describe, expect, it } from 'vitest';
import { verifyCreationOrder, type CreationOrderInput } from '../../../../lib/data/verifiers/t29-creation-order.js';
import { verifyPoliciesMigration } from '../../../../lib/data/verifiers/t7-policies-migration.js';
import type { DataFunctionDecl } from '../../../../lib/model/data/types.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { accessSpec, aggregate, entitySpec, field, read, role, roleSpec, specModel } from '../../../helpers/model-builder.js';
import { invariant, invariantSpec } from '../../../helpers/model-builder-v8plus.js';
import { TEST_PLATFORM } from '../../../helpers/platform.js';

/** 本番と同じプラットフォームの設定で回す。 */
function verify(input: Omit<CreationOrderInput, 'platform'>) {
  return verifyCreationOrder({ platform: TEST_PLATFORM, ...input });
}

const ROLES = roleSpec([
  role('anonymous', undefined, undefined, 'anonymous'),
  role('user', undefined, undefined, 'authenticated_default'),
  role('system', undefined, undefined, 'system'),
  role('room_owner', 'room.owner_id == actor.id', ['user']),
]);

/** 予約(booking)→ 会議室(room)→ 持ち主(user)。会議室の持ち主だけが予約を読める。 */
function domain(reads: Parameters<typeof read>[]) {
  return specModel(
    [
      aggregate('booking', {
        entity: entitySpec('booking', {
          fields: [field('id', { kind: 'uuid' }), field('room_id', { kind: 'ref', entity: 'room' }, { required: true }), field('tenant', { kind: 'string' })],
        }),
        access: accessSpec('booking', { reads: reads.map((args) => read(...args)), fieldsHidden: [{ field: 'tenant', from: ['user'], location: { file: 'docs/specs/domain/test/access.md', pointer: 'fields_hidden.tenant' } }] }),
      }),
      aggregate('room', {
        entity: entitySpec('room', { fields: [field('id', { kind: 'uuid' }), field('owner_id', { kind: 'ref', entity: 'user' }, { required: true })] }),
      }),
      aggregate('user', {
        entity: entitySpec('user', { fields: [field('id', { kind: 'uuid' }), field('tenant', { kind: 'string' }, { session: true })] }),
      }),
    ],
    ROLES,
  );
}

function helper(name: string, extra: Partial<DataFunctionDecl>, migration: string): DataFunctionDecl {
  return { name, args: [], params: [], kind: 'helper', alsoWrites: [], migration, ...extra };
}

describe('T29 生成器が問い合わせる表を名指す表に数える', () => {
  it('役の補助関数を別の表に宣言しても、本文が読む実行者の表より前なら error(宣言した表の DDL が早くても)', () => {
    const tables = dataTableModel([
      dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', policiesMigration: '20260911080010_policies_bookings.sql', functions: [helper('is_user', { role: 'user' }, '20260911080002_helper_is_user.sql')] }),
      dataTable('rooms', { entity: 'room', ddlMigration: '20260911080003_ddl_rooms.sql' }),
      dataTable('users', { entity: 'user', ddlMigration: '20260911080009_ddl_users.sql' }),
    ]);
    const input = { domain: domain([['user', 'all']]), dataTables: tables };
    expect(verifyPoliciesMigration(input.domain, tables, TEST_PLATFORM)).toEqual([]);
    const found = verify(input);
    expect(found.map((f) => [f.message.slice(0, 20), f.counterexample])).toEqual([
      [expect.stringContaining('関数 is_user'), { table: 'users', migration: '20260911080002_helper_is_user.sql', first_creation: '20260911080009_ddl_users.sql' }],
    ]);
  });

  it('同じ補助関数が実行者の表より後ろなら通る', () => {
    const tables = dataTableModel([
      dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', policiesMigration: '20260911080010_policies_bookings.sql', functions: [helper('is_user', { role: 'user' }, '20260911080009_helper_is_user.sql')] }),
      dataTable('rooms', { entity: 'room', ddlMigration: '20260911080003_ddl_rooms.sql' }),
      dataTable('users', { entity: 'user', ddlMigration: '20260911080002_ddl_users.sql' }),
    ]);
    expect(verify({ domain: domain([['user', 'all']]), dataTables: tables })).toEqual([]);
  });

  it('境界の補助関数(actor_{欄})も、実行者の表より前なら error', () => {
    const tables = dataTableModel([
      dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', functions: [helper('actor_tenant', { actorField: 'tenant' }, '20260911080002_helper_actor_tenant.sql')] }),
      dataTable('users', { entity: 'user', ddlMigration: '20260911080009_ddl_users.sql' }),
    ]);
    const found = verify({ domain: domain([['user', 'all']]), dataTables: tables });
    expect(found.map((f) => f.counterexample?.table)).toEqual(['users']);
  });

  it('ポリシーの述語が参照の鎖で辿る親の表(会議室)も名指す表で、その DDL より前のポリシーは error', () => {
    const reads: Parameters<typeof read>[] = [['room_owner', 'context(room)']];
    const make = (policies: string) =>
      dataTableModel([
        dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', policiesMigration: policies }),
        dataTable('rooms', { entity: 'room', ddlMigration: '20260911080009_ddl_rooms.sql' }),
        dataTable('users', { entity: 'user', ddlMigration: '20260911080002_ddl_users.sql' }),
      ]);
    const early = make('20260911080005_policies_bookings.sql');
    const found = verify({ domain: domain(reads), dataTables: early });
    expect(found.map((f) => f.counterexample)).toEqual([{ table: 'rooms', migration: '20260911080005_policies_bookings.sql', first_creation: '20260911080009_ddl_rooms.sql' }]);
    expect(verify({ domain: domain(reads), dataTables: make('20260911080010_policies_bookings.sql') })).toEqual([]);
  });

  it('surface のビューの隠し列の述語が辿る親の表(会議室)も名指す表で、その DDL より前のビューは error', () => {
    const reads: Parameters<typeof read>[] = [['room_owner', 'context(room)'], ['user', 'all']];
    const make = (view: string) =>
      dataTableModel([
        dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', surfaceMigration: view }),
        dataTable('rooms', { entity: 'room', ddlMigration: '20260911080009_ddl_rooms.sql' }),
        dataTable('users', { entity: 'user', ddlMigration: '20260911080002_ddl_users.sql' }),
      ]);
    const found = verify({ domain: domain(reads), dataTables: make('20260911080005_api_view_bookings.sql') });
    expect(found.map((f) => [f.location.pointer, f.counterexample?.table])).toEqual([['surface_migration', 'rooms']]);
    expect(verify({ domain: domain(reads), dataTables: make('20260911080010_api_view_bookings.sql') })).toEqual([]);
  });
});

describe('T29 参照の欄が指す行を読む条件のトリガの本文が、相手の表を名指す', () => {
  /** 予約(booking)は部屋(room)の行を読む条件のトリガを持つ。本文は `declare v public.rooms;` で相手の表の型を使う。 */
  function triggerDomain() {
    return specModel(
      [
        aggregate('room', { entity: entitySpec('room', { fields: [field('id', { kind: 'uuid' }, { auto: true }), field('state', { kind: 'enum', values: ['open', 'closed'] }, { required: true })] }) }),
        aggregate('booking', {
          entity: entitySpec('booking', {
            context: { room: 'booking.room_id' },
            fields: [field('id', { kind: 'uuid' }, { auto: true }), field('room_id', { kind: 'ref', entity: 'room' }, { required: true }), field('note', { kind: 'string' }, { required: true })],
          }),
          invariants: invariantSpec([invariant({ id: 'INV-BOOKING-001', entities: ['booking', 'room'], statement: '閉じた部屋には予約できない', formal: { kind: 'check', expr: 'room.state == open' } })]),
        }),
      ],
      roleSpec(['anonymous', 'member', 'system']),
    );
  }
  const trigger = { name: 'check_booking_room', functionName: 'check_booking_room', fires: 'before insert or update of room_id', deferred: false, supplies: [], params: {}, invariant: 'INV-BOOKING-001' };

  it('トリガを持つ表の DDL が、相手の表の DDL より前なら error', () => {
    const tables = dataTableModel([
      dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', triggers: [trigger] }),
      dataTable('rooms', { entity: 'room', ddlMigration: '20260911080002_ddl_rooms.sql' }),
    ]);
    const found = verify({ domain: triggerDomain(), dataTables: tables });
    expect(found.map((f) => f.counterexample)).toEqual([
      { table: 'rooms', migration: '20260911080001_ddl_bookings.sql', first_creation: '20260911080002_ddl_rooms.sql' },
    ]);
  });

  it('相手の表の DDL が先なら通る', () => {
    const tables = dataTableModel([
      dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080002_ddl_bookings.sql', triggers: [trigger] }),
      dataTable('rooms', { entity: 'room', ddlMigration: '20260911080001_ddl_rooms.sql' }),
    ]);
    expect(verify({ domain: triggerDomain(), dataTables: tables })).toEqual([]);
  });

  it('生成できない形のトリガ(本文が相手の表を使わない)は名指さない', () => {
    const tables = dataTableModel([
      dataTable('bookings', { entity: 'booking', ddlMigration: '20260911080001_ddl_bookings.sql', triggers: [{ ...trigger, deferred: true }] }),
      dataTable('rooms', { entity: 'room', ddlMigration: '20260911080002_ddl_rooms.sql' }),
    ]);
    expect(verify({ domain: triggerDomain(), dataTables: tables })).toEqual([]);
  });
});
