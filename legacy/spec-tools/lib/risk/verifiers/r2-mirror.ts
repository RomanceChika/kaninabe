/**
 * R2 **写しの snapshot の未対応**(ADR-0024 D4 の (4))。
 *
 * 写しの集約(`mirror: true`)の行は、遷移の `effects[].snapshot` が作る。R2 はその発火元(この遷移を起こす入口)をまだ
 * 確かめないので、写しが役の根拠の欄を 1 本でも持つなら、その形を**未対応として止める**(ほかに追える入口があっても、
 * snapshot がその欄に値を写さなくても通さない)。指摘は「snapshot を持つ遷移 × 写しの集約」の組ごとに 1 件。
 * 同じ写しの作成の経路の指摘は出さない(二重にしない)。その抑制は、呼ぶたびにモデルの宣言から導く(状態を持たない)。
 *
 * カタログを読まないので、入口の材料の阻害に依らない。純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import type { SpecModel } from '../../model/types.js';
import { makeFinding, type Finding } from '../../kernel/finding.js';
import { mirrorSnapshots } from '../../semantics/mirror-snapshots.js';
import type { Ground } from './r2-grounds.js';
import { VERIFIER_ID } from './r2-id.js';

/** 写しの集約ごとの、役の根拠の欄の名前(`{集約}.{欄}`)。根拠の欄を持たない写しは載らない。 */
function groundNamesOf(model: SpecModel, grounds: readonly Ground[]): ReadonlyMap<string, readonly string[]> {
  const names = new Map<string, string[]>();
  for (const snapshot of mirrorSnapshots(model)) {
    const own = [...new Set(grounds.filter((ground) => ground.entity === snapshot.mirror).map((ground) => `${ground.entity}.${ground.field}`))];
    if (own.length > 0) names.set(snapshot.mirror, own);
  }
  return names;
}

/**
 * 作成の経路の指摘を出さない集約(役の根拠の欄を持つ写し)。
 *
 * @param model 仕様モデル
 * @param grounds 役の根拠の欄
 */
export function suppressedCreators(model: SpecModel, grounds: readonly Ground[]): ReadonlySet<string> {
  return new Set(groundNamesOf(model, grounds).keys());
}

/**
 * 写しの snapshot の未対応の指摘(遷移 × 写しの組ごとに 1 件)。
 *
 * @param model 仕様モデル
 * @param grounds 役の根拠の欄
 */
export function mirrorFindings(model: SpecModel, grounds: readonly Ground[]): Finding[] {
  const names = groundNamesOf(model, grounds);
  return mirrorSnapshots(model).flatMap((snapshot) => {
    const fields = names.get(snapshot.mirror);
    if (fields === undefined) return [];
    return [
      makeFinding(VERIFIER_ID, {
        message:
          `遷移 ${snapshot.eventId} の effects[].snapshot が作る写し ${snapshot.mirror} は、役の根拠の欄(${fields.join('・')})を持ちます。` +
          'R2 は snapshot の入口(この遷移を起こす発火元)をまだ確かめないので、この形を未対応として止めます' +
          '(ほかに追える入口があっても、snapshot がその欄に値を写さなくても通しません)',
        location: snapshot.location,
        suggestion:
          '写しの行が役を立てないようにする(役の根拠の欄を写しの集約から外す)か、その作成を追える入口に移して snapshot を外す' +
          '(作成の追える入口は、サインインの決定表の runs の行 — 主語以外の軸の条件つき — と、受信の記録の表 event_id_table)。その集約への最後の snapshot を外すときは、' +
          'entity_spec の mirror: true も外す(V12)。別の入口を足すだけでは直らない',
        counterexample: { event: snapshot.eventId, mirror: snapshot.mirror, fields: fields.join(', ') },
      }),
    ];
  });
}
