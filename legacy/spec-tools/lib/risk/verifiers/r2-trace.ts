/**
 * R2 の**内部実行の入口の追跡**(`kind: system` のロールが役の根拠の欄を書くとき、誰の指示で何を書くかが仕様から追えるか)。
 *
 * 内部実行のロールは呼び手を問わない —— `by: [system]` は「仕組みの中のどこからでも起こせる」の宣言であり、それだけでは
 * 誰の指示で役が立つのかが仕様のどこにも無い。だから内部実行を許可の集合に**無条件では入れない**。追える入口は 3 つで閉じる。
 *
 * | 入口 | 誰の指示で | 何を | 宣言 |
 * |---|---|---|---|
 * | サインインの決定表 | サインインした本人(主語の軸)+ 主語以外の軸の条件(在籍確認などの外の事実) | `runs` のイベント | auth_spec の `sign_in[]` |
 * | 受信 Webhook | 外の相手(署名で確かめる) | `emits` のイベント・`event_id_table` の行 | external の `direction: inbound` |
 * | 時刻の走査 | 時計(発火時刻の供給元の欄) | `fires` のイベント | job_spec の `schedule.fires` + `due_from` |
 *
 * 主語の軸だけで役を立てる決定表の行(「サインインしただけで有効メンバー」)は追えるが、本人が自分に役を与える形なので追えたことにしない。
 * 時刻の走査は発火時刻の供給元(`due_from`)を宣言したものだけを数える —— 供給元の無い走査は、どの行に役を与えるかを
 * 実装だけが知っている。純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import { subjectAxis, type AuthFlowSpec } from '../../model/auth/types.js';
import type { DataTableSpecModel } from '../../model/data/types.js';
import type { ExternalCatalogSpec } from '../../model/external/types.js';
import type { JobCatalogSpec } from '../../model/job/types.js';

/** 追跡の材料(使えないカタログは undefined)。 */
export interface TraceCatalogs {
  readonly auth: AuthFlowSpec | undefined;
  readonly external: ExternalCatalogSpec | undefined;
  readonly jobs: JobCatalogSpec | undefined;
  readonly dataTables: DataTableSpecModel | undefined;
}

/** 内部実行の操作を起こす宣言 1 つと、その判定。 */
export interface OperationEntry {
  readonly kind: 'sign_in' | 'inbound_emits' | 'inbound_table' | 'job';
  /** 行の id・連携の id・job の id。 */
  readonly id: string;
  readonly traced: boolean;
  /** 人が読む 1 行。 */
  readonly label: string;
  /** 追えないときの直し方の 1 文(追えるときは空)。 */
  readonly fix: string;
}

/**
 * その操作(遷移または作成の予約 ID)を `runs` に持つサインインの決定表の行(宣言の順)。
 * 主語以外の軸の条件を持つ行だけが追えた入口で、持たない行は「サインインしただけ」なので追えない。
 */
function signInEntries(catalogs: TraceCatalogs, operation: string): OperationEntry[] {
  const flow = catalogs.auth;
  if (flow === undefined) return [];
  const subject = subjectAxis(flow)?.id;
  return flow.branches
    .filter((branch) => branch.runs.includes(operation))
    .map((branch) => {
      const gates = Object.keys(branch.values).filter((axis) => axis !== subject);
      const traced = gates.length > 0;
      return {
        kind: 'sign_in' as const,
        id: branch.id,
        traced,
        label: traced ? `サインインの決定表 ${branch.id}(${gates.join('・')} の条件)` : `サインインの決定表 ${branch.id}(主語以外の軸の条件が無い)`,
        fix: traced ? '' : `決定表の行 ${branch.id} に主語以外の軸の条件を足すか、その行の runs から ${operation} を外す`,
      };
    });
}

/**
 * 内部実行が起こすイベントの入口(その遷移を起こす宣言の全部。宣言の順。追えないものも落とさない)。
 *
 * @param catalogs 追跡の材料
 * @param eventId `{機械}.{イベント}`
 */
export function eventEntries(catalogs: TraceCatalogs, eventId: string): OperationEntry[] {
  const entries = signInEntries(catalogs, eventId);
  for (const integration of catalogs.external?.integrations ?? []) {
    if (integration.direction === 'inbound' && integration.emits === eventId) {
      entries.push({ kind: 'inbound_emits', id: integration.id, traced: true, label: `受信 ${integration.id}`, fix: '' });
    }
  }
  for (const job of catalogs.jobs?.jobs ?? []) {
    if (job.schedule?.fires !== eventId) continue;
    const dueFrom = job.schedule.dueFrom;
    entries.push({
      kind: 'job',
      id: job.id,
      traced: dueFrom !== undefined,
      label: dueFrom === undefined ? `走査 ${job.id}(due_from が無い)` : `走査 ${job.id}(${dueFrom})`,
      fix: dueFrom === undefined ? `job ${job.id} に due_from を宣言するか、fires を外す` : '',
    });
  }
  return entries;
}

/**
 * 内部実行が作る行の入口(作成 `{entity}.create` を `runs` に持つ決定表の行の全部と、受信 Webhook が冪等の記録として作る表の全部。宣言の順)。
 *
 * @param catalogs 追跡の材料
 * @param entity 作られる行の集約
 */
export function createEntries(catalogs: TraceCatalogs, entity: string): OperationEntry[] {
  const entries = signInEntries(catalogs, `${entity}.create`);
  for (const integration of catalogs.external?.integrations ?? []) {
    if (integration.direction !== 'inbound' || integration.eventIdTable === undefined) continue;
    const table = catalogs.dataTables?.tables.find((candidate) => candidate.id === integration.eventIdTable);
    if (table?.entity === entity) entries.push({ kind: 'inbound_table', id: integration.id, traced: true, label: `受信 ${integration.id} の記録の表`, fix: '' });
  }
  return entries;
}
