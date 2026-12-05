/**
 * X9 (d)(e)(f)(h): 掃除の 2 本の job と、期限の算術(`x9-user-sync.ts` が呼ぶ下位の部品。責務は時間の軸の接地に閉じる)。
 */

import type { JobDecl } from '../../model/job/types.js';
import { inputValue } from '../../kernel/input-state.js';
import { cronPeriodMs } from './x9-cron.js';
import { report, type Ctx } from './x9-ctx.js';

/** (d)(h) 掃除の 2 本の job。 */
export function checkJobs(ctx: Ctx): void {
  const jobs = ctx.input.jobs;
  if (jobs.state === 'blocked') return;
  const declared = inputValue(jobs)?.jobs ?? [];
  const { cleanup, reservation: r } = ctx.row;
  const targets: readonly (readonly [key: string, id: string, fires: string, dueFrom: string])[] = [
    ['reconcile_job', cleanup.reconcileJob, r.recover, r.reconcileField],
    ['expire_job', cleanup.expireJob, r.expire, r.expiresField],
  ];
  for (const [key, id, fires, dueFrom] of targets) {
    const job = declared.find((candidate) => candidate.id === id);
    if (job === undefined) {
      report(ctx, `cleanup.${key} ${id} が job_spec にありません`, `jobs.md に ${id} の行(source: schedule・fires: ${fires}・due_from: ${dueFrom})を足す`, { job: id });
      continue;
    }
    if (job.schedule?.fires !== fires) {
      report(ctx, `掃除のジョブ ${id} の fires が ${fires} ではありません(${job.schedule?.fires ?? '無し'})`, `${id} に "fires: ${fires}" を書く`, { job: id });
    }
    if (job.schedule?.dueFrom !== dueFrom) {
      report(ctx, `掃除のジョブ ${id} の due_from が ${dueFrom} ではありません(${job.schedule?.dueFrom ?? '無し'})`, `${id} に "due_from: ${dueFrom}" を書く`, { job: id });
    }
    checkCron(ctx, job);
  }
}

/** (h) `scheduler: host` の job は cleanup.interval_ms が cron 式の周期と食い違わない。 */
function checkCron(ctx: Ctx, job: JobDecl): void {
  const schedule = job.schedule;
  if (schedule === undefined || schedule.scheduler !== 'host' || schedule.cron === undefined) return;
  const period = cronPeriodMs(schedule.cron);
  if (period === null) {
    report(
      ctx,
      `掃除のジョブ ${job.id} の cron(${schedule.cron})から周期を決められません(読める形は * * * * * と */N * * * * だけ。scheduler: host の掃除は周期を cleanup.interval_ms と照らす)`,
      `${job.id} の cron を "*/N * * * *"(N 分おき)にするか、scheduler を host 以外にする`,
      { job: job.id, cron: schedule.cron },
    );
    return;
  }
  if (period === ctx.row.cleanup.intervalMs) return;
  report(
    ctx,
    `cleanup.interval_ms ${ctx.row.cleanup.intervalMs} が掃除のジョブ ${job.id} の cron(${schedule.cron}。周期 ${period} ms)と食い違います`,
    `cleanup.interval_ms を ${period} に直すか、cron を interval_ms に合わせる`,
    { job: job.id, cron: schedule.cron },
  );
}

/** (e)(f) 期限の算術(境界は等号で落ちる)。 */
export function checkArithmetic(ctx: Ctx): void {
  const { reservation: r, contract: c, cleanup, timeoutMs, idempotencySource } = ctx.row;
  const timeout = timeoutMs ?? 0;
  const b = timeout + r.requestBudgetMs;
  const s = c.receiveMs + c.settleMs;
  const w = idempotencySource === 'reconcile' ? (c.listVisibilityMs ?? 0) : 0;
  if (r.reconcileAfterMs <= b) {
    report(ctx, `reservation.reconcile_after_ms ${r.reconcileAfterMs} が timeout_ms + request_budget_ms(${b})を超えていません(リクエストが生きられる最長の時間より後でなければならない)`, `reconcile_after_ms を ${b} より大きくする`, { reconcile_after_ms: String(r.reconcileAfterMs), bound: String(b) });
  }
  if (r.reconcileAfterMs <= b + s + w) {
    report(ctx, `reservation.reconcile_after_ms ${r.reconcileAfterMs} が B + S + W(${b} + ${s} + ${w} = ${b + s + w})を超えていません(確かめる時点で呼び出しが確定し、物が一覧に見えていなければならない)`, `reconcile_after_ms を ${b + s + w} より大きくするか、contract の値(receive_ms / settle_ms / list_visibility_ms)を外部の実際の約束に合わせる`, { reconcile_after_ms: String(r.reconcileAfterMs), bound: String(b + s + w) });
  }
  const expiresBound = r.reconcileAfterMs + cleanup.intervalMs;
  if (r.expiresAfterMs <= expiresBound) {
    report(ctx, `reservation.expires_after_ms ${r.expiresAfterMs} が reconcile_after_ms + interval_ms(${expiresBound})を超えていません(expires は reconcile より少なくとも掃除 1 周期あとでなければならない)`, `expires_after_ms を ${expiresBound} より大きくする`, { expires_after_ms: String(r.expiresAfterMs), bound: String(expiresBound) });
  }
  if (idempotencySource === 'external_key' && c.keyTtlMs !== undefined && c.keyTtlMs <= r.expiresAfterMs) {
    report(ctx, `contract.key_ttl_ms ${c.keyTtlMs} が expires_after_ms ${r.expiresAfterMs} を超えていません(閉じたあとの遅れた効果を同じキーが止められない)`, `key_ttl_ms を ${r.expiresAfterMs} より大きくするか、expires_after_ms を縮める`, { key_ttl_ms: String(c.keyTtlMs), expires_after_ms: String(r.expiresAfterMs) });
  }
}

