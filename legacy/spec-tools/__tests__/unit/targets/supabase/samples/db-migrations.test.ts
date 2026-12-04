/**
 * 題材の生成 SQL を、**ファイル名の順**に並べるところの単体テスト(`lib/targets/supabase/samples/db-migrations.ts`)。
 *
 * ここが見るのは 1 つだけである: **種類で並べ替えず、宣言したファイル名の辞書順で当てること**。
 * 種類の並べ替えが残っていると、ファイル名の順では空の DB に通らない木(T29 が赤にする木)でも通し実行が緑になり、
 * ホスト型の push が当てる順序と食い違う。
 */

import { describe, expect, it } from 'vitest';
import { orderMigrations } from '../../../../../lib/targets/supabase/samples/db-migrations.js';
import { TEST_ROOTS } from '../../../../helpers/product-roots.js';

/** 種類の並べ替えならば順序が変わる、番号の付き方が混ざった生成物(挿入の順も番号の順ではない)。 */
function generated(): ReadonlyMap<string, string> {
  return new Map([
    ['supabase/migrations/20260912110101_policies_bookings.sql', '-- policies'],
    ['supabase/migrations/20260911000000_api_base.sql', '-- api'],
    ['supabase/migrations/20260912000002_inbound_payment_notice_webhook.sql', '-- inbound'],
    ['supabase/migrations/20260911000102_ddl_bookings.sql', '-- ddl bookings'],
    ['supabase/migrations/20260912100001_rpc_insert_booking.sql', '-- rpc'],
    ['supabase/migrations/20260911000101_ddl_users.sql', '-- ddl users'],
    ['supabase/migrations/20260911000200_usecase_book_room_reserve.sql', '-- usecase'],
    ['app/src/domain/generated/booking.schema.ts', '// 生成 TS(SQL ではない)'],
  ]);
}

describe('題材の生成 SQL の並べ方', () => {
  it('宣言したファイル名の辞書順になる(種類では並べ替えない)', () => {
    expect(orderMigrations(generated(), TEST_ROOTS).map(([file]) => file)).toEqual([
      'supabase/migrations/20260911000000_api_base.sql',
      'supabase/migrations/20260911000101_ddl_users.sql',
      'supabase/migrations/20260911000102_ddl_bookings.sql',
      'supabase/migrations/20260911000200_usecase_book_room_reserve.sql',
      'supabase/migrations/20260912000002_inbound_payment_notice_webhook.sql',
      'supabase/migrations/20260912100001_rpc_insert_booking.sql',
      'supabase/migrations/20260912110101_policies_bookings.sql',
    ]);
  });

  it('番号が同じなら接尾辞の辞書順(コードユニット順)で決まる', () => {
    const same = new Map([
      ['supabase/migrations/20260911000001_b.sql', '-- b'],
      ['supabase/migrations/20260911000001_a.sql', '-- a'],
      ['supabase/migrations/20260911000001_B.sql', '-- B'],
    ]);
    expect(orderMigrations(same, TEST_ROOTS).map(([file]) => file)).toEqual([
      'supabase/migrations/20260911000001_B.sql',
      'supabase/migrations/20260911000001_a.sql',
      'supabase/migrations/20260911000001_b.sql',
    ]);
  });

  it('SQL でない生成物は 1 つも混ざらない', () => {
    expect(orderMigrations(generated(), TEST_ROOTS).every(([file]) => file.endsWith('.sql'))).toBe(true);
  });
});
