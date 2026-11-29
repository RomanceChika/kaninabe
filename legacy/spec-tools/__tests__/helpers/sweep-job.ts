/**
 * 題材 library に、時刻起点のジョブ(Cron の起動口を持つ `overdue_sweep_scan`)を 1 行足す書き換え。
 *
 * Cron の起動口の見張りテストは保証台帳の持ち主のもので、読む起動口はジョブ台帳のもの(生成が頼る辺 = `requires`)。
 * 6 つの題材のどれも、時刻起点のジョブと保証台帳を両方は持たないので、この辺を踏むには題材に足す必要がある。
 * 通し実行(`samples/generated-scope.test.ts` の `rewrite`)と CLI の test(`unit/cli/generate-scope.test.ts`)が同じ 1 本を使う。
 */

/** `docs/specs/backend/jobs.md`(題材 library)の本文に、時刻起点のジョブを足す。 */
export function withSweepJob(text: string): string {
  const edited = text
    .replace('      means: retry_to_dead\n', '      means: retry_to_dead\n    - id: skip_and_next_run\n      label: その 1 件を飛ばして続行(次の起動が拾い直す)\n      means: next_run\n')
    .replace('      label: 通知の送信\n', '      label: 通知の送信\n    - id: scan\n      label: 時刻で実行できるものを実行する走査\n')
    .replace(
      '    summary: 返却期限を過ぎたことを借受本人へ送る\n',
      '    summary: 返却期限を過ぎたことを借受本人へ送る\n  - id: overdue_sweep_scan\n    source: schedule\n    kind: scan\n    schedule: "0 21 * * *"\n    endpoint: /api/overdue/sweep\n    implementation: app/src/operation/jobs/overdue-sweep.ts\n    scheduler: host\n    on_failure: skip_and_next_run\n    summary: 返却期限を過ぎた貸出を拾い直す\n',
    )
    .replace(
      'カタログの outbox ジョブと登録済みハンドラが過不足なく一致する\n',
      'カタログの outbox ジョブと登録済みハンドラが過不足なく一致する\n  - id: TC-JOB-OVERDUE_SWEEP_SCAN-001\n    type: integration\n    covers: [success]\n    spec_ids: [overdue_sweep_scan]\n    implementation: app/src/composition/__tests__/jobs/overdue_sweep_scan.test.ts::期限を過ぎた貸出だけが拾われる\n',
    );
  if (edited === text) throw new Error('jobs.md に時刻起点のジョブを足せませんでした');
  return edited;
}

/** その書き換えを置く先(題材のルート相対)。 */
export const JOBS_FILE = 'docs/specs/backend/jobs.md';
