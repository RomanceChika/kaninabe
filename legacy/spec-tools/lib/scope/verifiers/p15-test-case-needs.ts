/**
 * P15: test case の `needs`(ADR-0021)の形を見る。
 *
 * `needs` に書けるのは、入口のあとに走る実行時の実装を持つカタログ(`job-catalog` / `notification-catalog` / `auth-flow` / `external-catalog`)の
 * id だけである。判定は仕分けと共有の `classifyNeed` 1 本で、**P15 が error にする id は、仕分けも免除しない**。
 *
 * `implemented` を宣言しているかにも、実装の木を走査できたか(`tests.available`)にも**依らず回る**(P13 は宣言が無ければ何も言わないが、
 * P15 はそれを真似ない)。綴り違いを、製品が範囲を宣言する前に見つけるためである。P15 の指摘は印(`absentFor`)を持たず、範囲では外れない。
 * `needs` に書いたカタログの実装を、その test が**実際に走らせているか**は見ない(review の確認事項)。
 */

import { makeFinding, type Finding } from '../../kernel/finding.js';
import { needsOf, ownerOf, tcOwnerOf } from '../../testcase/index.js';
import type { TcRegistryEntry } from '../../testcase/types.js';
import { classifyNeed, NEED_CATALOG_IDS, type NeedContext } from '../needs.js';

/** 検査 ID。 */
export const P15_VERIFIER_ID = 'P15';

/** P15 の入力。 */
export interface TestCaseNeedsInput {
  /** 台帳のエントリ(全仕様種)。 */
  readonly entries: readonly TcRegistryEntry[];
  /** 持ち主の一覧・採る種類・読めなかった種類(仕分けと同じ文脈)。 */
  readonly context: NeedContext;
}

/** `needs` を書いた test case の `needs` の形を見る。 */
export function verifyTestCaseNeeds(input: TestCaseNeedsInput): Finding[] {
  const findings: Finding[] = [];
  for (const entry of input.entries) {
    const needs = needsOf(entry);
    if (needs.length === 0) continue;
    if (ownerOf(entry) === 'framework') {
      findings.push(finding(entry, `${entry.tcId} は仕組みの台帳の行なので needs を書けません`, 'needs の行を消す(仕組み自身の台帳の行は、範囲の宣言と関わらない)', needs[0] ?? ''));
      continue;
    }
    const own = tcOwnerOf(entry);
    for (const id of needs) {
      const message = messageOf(entry, id, classifyNeed(id, own, input.context));
      if (message !== null) findings.push(finding(entry, message.text, message.suggestion, id));
    }
  }
  return findings;
}

/** 判定が `eligible` でなければ、その行の文面と対処。 */
function messageOf(entry: TcRegistryEntry, id: string, verdict: ReturnType<typeof classifyNeed>): { readonly text: string; readonly suggestion: string } | null {
  switch (verdict.state) {
    case 'eligible':
      return null;
    case 'unknown':
      return {
        text: `${entry.tcId} の needs の ${id} は実装の範囲の持ち主ではありません`,
        suggestion: '綴りを直すか、その種類を uses に採るか、行を消す(書けるのは job-catalog・notification-catalog・auth-flow・external-catalog だけ)',
      };
    case 'not_catalog':
      return {
        text: `${entry.tcId} の needs の ${id} は、入口のあとに走る実装を持つカタログではありません(needs に書けるのは ${NEED_CATALOG_IDS.join('・')} だけです)`,
        suggestion: 'その持ち主の実装を走らせる test は、その持ち主が範囲に入るまで求められ続ける。needs から消す',
      };
    case 'own':
      return {
        text: `${entry.tcId} の needs に、この test case 自身の持ち主 ${id} が入っています`,
        suggestion: '自分の持ち主は needs に書かない(持ち主が範囲の外なら、それだけで外れる)。行を消す',
      };
    case 'unloaded':
      return {
        text: `${entry.tcId} の needs の ${id} は、${verdict.kind} が読めなかったため確かめられませんでした`,
        suggestion: `${verdict.kind} の仕様の読み込みの error を先に直す(読めるまで needs は確かめられない)`,
      };
  }
}

function finding(entry: TcRegistryEntry, message: string, suggestion: string, id: string): Finding {
  return makeFinding(P15_VERIFIER_ID, {
    message,
    location: entry.location,
    suggestion,
    counterexample: { test_case: entry.tcId, id },
  });
}
