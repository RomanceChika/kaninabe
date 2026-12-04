/**
 * **写しを作る snapshot**(`effects[].snapshot` のうち、写像先が写しの集約のもの)の事実。
 *
 * 写しの集約は entity_spec の `mirror: true` の宣言で決まる。写像先に名前が出ただけでは写しと認めない
 * (V12 の観点⑤と同じ判定。検査どうしは読み合わないので、同じ判定をこの葉に置く)。
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import type { SourceLocation, SpecModel } from '../model/types.js';

/** 写しを作る snapshot 1 つ(遷移 × 写しの集約)。 */
export interface MirrorSnapshot {
  /** `{機械}.{イベント}`。 */
  readonly eventId: string;
  /** 写しの集約(エンティティ名)。 */
  readonly mirror: string;
  /** snapshot の宣言の位置。 */
  readonly location: SourceLocation;
}

/**
 * 写しの集約(`mirror: true`)を指す snapshot の全部(宣言の順)。
 *
 * @param model 仕様モデル
 * @returns 写しを作る snapshot(写像先が写しを宣言していないものは含まない)
 */
export function mirrorSnapshots(model: SpecModel): MirrorSnapshot[] {
  const mirrors = new Set<string>();
  for (const specs of model.aggregates.values()) {
    if (specs.entity?.mirror === true) mirrors.add(specs.entity.entity);
  }
  const found: MirrorSnapshot[] = [];
  for (const specs of model.aggregates.values()) {
    for (const machine of specs.stateMachines) {
      for (const effect of machine.effects) {
        if (effect.snapshot === undefined || !mirrors.has(effect.snapshot.to)) continue;
        found.push({ eventId: `${machine.machine}.${effect.on}`, mirror: effect.snapshot.to, location: effect.snapshot.location });
      }
    }
  }
  return found;
}
