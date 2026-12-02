/**
 * 生成物の test case の表の `spec_ids` の欄(ADR-0021 D6)。
 *
 * `needs` がある test case の行にだけ、`spec_ids` の後ろに ` (needs: a, b)` を足す。列は足さない。`needs` を持たない行の出力は
 * 1 byte も変わらない。表を出す 7 つの本文(`spec-body` の `testCaseTable`・data_table・通知・ジョブ・認証・外部連携・保証台帳)がこの 1 本を呼ぶ
 * (欄の書き方を本文ごとに持たない)。仕様の YAML の test case の行は、この表示とは別で、生成器は `needs` を書き足さない。
 */

import { cell } from '../../gen-kit/state-machine-table.js';
import type { ActionTestCase } from '../../testcase/types.js';

/**
 * `spec_ids` の欄の文字列(表のセル用に整形済み)。
 *
 * @param testCase 仕様の test case
 */
export function specIdsCell(testCase: ActionTestCase): string {
  const specIds = testCase.specIds.join(', ');
  const needs = testCase.needs ?? [];
  return cell(needs.length === 0 ? specIds : `${specIds} (needs: ${needs.join(', ')})`);
}
