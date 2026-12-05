/**
 * A15 の `external` の拡張(ADR-0025)。action_spec の `external: {連携 id}` を宣言した操作は、
 * **導出できる(生成される)ものとして扱う** — 実行計画の新しい段(`external`)を踏む操作であり、手書きの口は無い。
 *
 *   - `external` は external_spec の `invocation: user_sync` の行を指す(実在しない id・`outbox` の行・`inbound` の行は error)
 *   - その操作は、連携の行の `reservation.entity` の `{entity}.create` である(別の entity の作成・作成でない遷移は error)
 *   - `runner: manual` は書けない(導出できる範囲にこの段を持つ操作が入る)
 *
 * 外部連携カタログが読めない(阻害)ときは、`external` の指す先を判断できないので判定を出さない(見ていないことは入力の状態の報告が言う)。
 * 未選択(製品が外部連携を採っていない)は「連携は無い」という事実なので、`external` を書けば指す先が無い error になる。
 */

import type { Finding } from '../verifier.js';
import { traceFinding } from '../verifier.js';
import type { ActionSpec } from '../../model/trace/types.js';
import { inputValue } from '../../kernel/input-state.js';
import { isUserSync } from '../../model/external/types.js';
import type { TraceInput } from '../input.js';

/** A15 の `external` の指摘を組み立てる。 */
function externalFinding(spec: ActionSpec, message: string, suggestion: string): Finding {
  return traceFinding('A15', {
    severity: 'error',
    message: `${spec.handles.raw} の external: ${message}`,
    location: spec.location,
    suggestion,
    counterexample: { operation: spec.handles.raw, ...(spec.external === undefined ? {} : { external: spec.external }) },
  });
}

/**
 * `external` を宣言した操作の接地を見る。
 *
 * @param input トレース検査の入力
 * @returns 違反(`external` を持つ操作が無い・カタログが阻害のときは空)
 */
export function externalOperationFindings(input: TraceInput): Finding[] {
  if (input.external.state === 'blocked') return [];
  const catalog = inputValue(input.external);
  const findings: Finding[] = [];
  for (const spec of input.actions.actions) {
    const id = spec.external;
    if (id === undefined) continue;
    if (spec.runner !== undefined) {
      findings.push(
        externalFinding(spec, `${id} を宣言した操作は runner: manual を書けません(予約・issue・confirm / fail の段は生成され、手書きの口は無い)`, 'runner の宣言を外す'),
      );
    }
    const row = catalog?.integrations.find((candidate) => candidate.id === id);
    if (row === undefined) {
      findings.push(externalFinding(spec, `連携 ${id} が external_spec にありません`, `external.md に invocation: user_sync の行 ${id} を宣言するか、external の連携 id を直す`));
      continue;
    }
    if (!isUserSync(row)) {
      findings.push(
        externalFinding(spec, `連携 ${id} は invocation: user_sync の行ではありません(external が指せるのは user_sync の行だけ)`, `${id} を invocation: user_sync の行にするか、external を外して outbox の経路で書く`),
      );
      continue;
    }
    if (spec.handles.raw !== `${row.reservation.entity}.create`) {
      findings.push(
        externalFinding(
          spec,
          `連携 ${id} の reservation.entity は ${row.reservation.entity} で、予約の行を作る操作は ${row.reservation.entity}.create だけです(この操作は ${spec.handles.raw})`,
          `external は ${row.reservation.entity}.create の action_spec に書く(confirm / fail / expire / recover は生成された段と掃除が起こす)`,
        ),
      );
    }
  }
  return findings;
}
