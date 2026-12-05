/**
 * A10 の作成の側: 内部実行が起こす作成(`{entity}.create`)に、入口の宣言か理由つきの免除があるか。
 *
 * 母集合は `creates` に内部実行(role_spec の `kind: system`)の規則を持つ作成で、人だけが作る作成は入らない。
 * 充足は 4 つ —— `scans` の行・`unscanned` の理由(**免除であって発火元ではない**)・有効な受信の `event_id_table`
 * (表が実在し、その表の entity が作る集約であるもの)・有効な写しの snapshot(`mirror: true` の集約を指すもの)。
 * ここが見るのは宣言の網羅と宣言の解決までで、受信の契約そのものの正しさは X5 が、権限の根拠は R2 が見る。
 * 受信の記録(外部連携とテーブル仕様)が阻害されて充足を決められない作成は、判定を出さず `withheld` に載せる。
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import type { Finding } from '../verifier.js';
import { traceFinding } from '../verifier.js';
import type { TraceInput } from '../input.js';
import { dataTablesOf } from '../input.js';
import { inputValue } from '../../kernel/input-state.js';
import type { SourceLocation } from '../../model/types.js';
import type { ScanDecl, UnscannedDecl } from '../../model/trace/types.js';
import { systemRoleId } from '../../model/role-hierarchy.js';
import type { CreateEntry } from '../../semantics/domain-index.js';
import { listCreates } from '../../semantics/domain-index.js';
import { mirrorSnapshots } from '../../semantics/mirror-snapshots.js';

/** 作成の側の検査の結果。 */
export interface SystemCreateRun {
  /** 宣言の無い作成の違反。 */
  readonly findings: Finding[];
  /** 外部連携が阻害のため判定を出さなかった作成の ID。 */
  readonly withheldByExternal: string[];
  /** テーブル仕様が阻害のため判定を出さなかった作成の ID。 */
  readonly withheldByTables: string[];
}

/**
 * `creates` に内部実行の規則を持つ作成(母集合)。
 *
 * @param input 検査への入力
 * @returns 宣言順の作成(内部実行のロールが無い仕様では空)
 */
export function systemCreates(input: TraceInput): CreateEntry[] {
  const system = systemRoleId(input.domain.roles.roles);
  if (system === undefined) return [];
  return listCreates(input.domain).filter((entry) => entry.rules.some((rule) => rule.by === system));
}

/**
 * 作成の側を検査する。
 *
 * @param input 検査への入力
 * @param scans `scans` の行(イベント ID で引く)
 * @param unscanned `unscanned` の行(イベント ID で引く)
 */
export function systemCreateRun(input: TraceInput, scans: ReadonlyMap<string, ScanDecl>, unscanned: ReadonlyMap<string, UnscannedDecl>): SystemCreateRun {
  const run: SystemCreateRun = { findings: [], withheldByExternal: [], withheldByTables: [] };
  const mirrored = new Set(mirrorSnapshots(input.domain).map((snapshot) => snapshot.mirror));
  const system = systemRoleId(input.domain.roles.roles);
  for (const entry of systemCreates(input)) {
    if (scans.has(entry.id) || unscanned.has(entry.id) || mirrored.has(entry.entity) || inboundTableCreates(input, entry.entity)) continue;
    const external = input.external.state === 'blocked';
    const tables = input.dataTables.state === 'blocked' && hasInboundTable(input);
    if (external) run.withheldByExternal.push(entry.id);
    if (tables) run.withheldByTables.push(entry.id);
    const rule = entry.rules.find((candidate) => candidate.by === system);
    if (!external && !tables && rule !== undefined) run.findings.push(missingCreateFinding(entry, rule.location));
  }
  return run;
}

/** 有効な受信の `event_id_table` が、その entity を作る表を指しているか(表が実在し、その表の entity が一致する)。 */
function inboundTableCreates(input: TraceInput, entity: string): boolean {
  const tables = dataTablesOf(input)?.tables ?? [];
  return (inputValue(input.external)?.integrations ?? []).some(
    (integration) =>
      integration.direction === 'inbound' &&
      integration.eventIdTable !== undefined &&
      tables.some((table) => table.id === integration.eventIdTable && table.entity === entity),
  );
}

/** 受信の行が `event_id_table` を持つか(テーブル仕様の阻害が判定に効く形か)。 */
function hasInboundTable(input: TraceInput): boolean {
  return (inputValue(input.external)?.integrations ?? []).some((integration) => integration.direction === 'inbound' && integration.eventIdTable !== undefined);
}

/** 入口の宣言も免除も無い作成の Finding(位置は内部実行の規則)。 */
function missingCreateFinding(entry: CreateEntry, location: SourceLocation): Finding {
  return traceFinding('A10', {
    message: `${entry.id} は内部実行が起こす作成ですが、入口の宣言(scans)がありません`,
    location,
    suggestion:
      `specs/backend/actions/README.md のフロントマターに "scans: - event: ${entry.id} / implementation: {モジュールのパス}" を書き、` +
      `auth.md の sign_in の行の runs か、受信の event_id_table で起こす。外から届く通知が作るなら external.md の受信の行の ` +
      `event_id_table にこの集約の表を書く。まだ実装しないなら "unscanned: - event: ${entry.id} / reason: {理由}" を書く`,
    counterexample: { event: entry.id, by: entry.rules.map((candidate) => candidate.by).join(', ') },
  });
}
