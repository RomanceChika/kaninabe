/**
 * N3 テスト突合チェック(通知カタログ ⇔ テスト)。
 *
 * notification-spec-writing.md の要求:「`test_cases[].implementation` が実在し、テスト側の `@tc` と一致する」。
 * 3 段の突合(ファイルの実在 → `@tc` の存在 → テスト名の一致)は A6 / Q6 / S8 / H3 / X4 とまったく同じ規則なので
 * `lib/testcase/test-trace-match.ts` を共用し、突合する宣言はテストケース ID 台帳の `notification_spec` エントリから引く。
 *
 * **持ち主はカタログ 1 枚(`notification-catalog`)**。`@tc` がどこにも無い**不在だけ**が、製品が `implemented` を宣言していて
 * このカタログを宣言していないときに範囲の外として外れる(持ち主は `tcOwnerOf` が出す。印を付けるのは `checkTestCaseTrace` だけ)。
 * 名前・ファイル・`spec_ids` の食い違いは範囲に依らず出る。
 *
 * `spec_ids` の実在は見ない(H3 は見る)。通知の test_cases が名指す先(ドメインの仕様 ID・通知 ID・カタログの id)の
 * 母集合はまだ決めていない(known-gaps 24)。逆方向(テストにあるが仕様に無い `@tc`)は A6、ID の一意性は A9 が、
 * 同じ台帳を母集合にして見るので、ここでは重ねて実装しない。
 */

import type { Finding } from '../../kernel/finding.js';
import type { TcRegistry, TestScanResult } from '../../testcase/types.js';
import { checkTestCaseTrace, groupByTcId, tcOwnerOf } from '../../testcase/index.js';

/** この検証器の ID。 */
export const VERIFIER_ID = 'N3';

/**
 * 通知カタログの test_cases が実在するテストに接地しているかを検証する。
 *
 * app/ を走査できていない構成(実装の木が無い)では何も見ない(A6 / H3 と同じ扱い)。
 *
 * @param registry テストケース ID 台帳
 * @param tests app/ の走査結果
 * @returns 違反のリスト
 */
export function verifyNotificationTestTrace(registry: TcRegistry, tests: TestScanResult): Finding[] {
  if (!tests.available) return [];
  const byTcId = groupByTcId(tests.annotations);
  const testFiles = new Set(tests.testFiles);
  return registry
    .ofKind('notification_spec')
    .flatMap((entry) => checkTestCaseTrace(entry, byTcId.get(entry.tcId) ?? [], testFiles, VERIFIER_ID, tcOwnerOf(entry)));
}
