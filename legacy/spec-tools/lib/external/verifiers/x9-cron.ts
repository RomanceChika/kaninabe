/**
 * cron 式から周期(ミリ秒)を読む(X9 (h) が、掃除の周期の宣言と cron の食い違いを見る)。
 *
 * 読めるのは分の欄が `*` か `*` / N の刻みで、残りの 4 欄が `*` の形だけである(それ以外の式は周期を 1 つに決められないので null)。
 */

/** 1 分(ミリ秒)。 */
const MINUTE_MS = 60_000;

/**
 * @param cron 5 欄の cron 式
 * @returns 周期(ミリ秒)。読めない式は null
 */
export function cronPeriodMs(cron: string): number | null {
  const parts = cron.trim().split(/\s+/u);
  if (parts.length !== 5 || parts.slice(1).some((part) => part !== '*')) return null;
  const minute = parts[0] ?? '';
  if (minute === '*') return MINUTE_MS;
  const step = /^\*\/([1-9][0-9]*)$/u.exec(minute);
  return step === null ? null : Number(step[1]) * MINUTE_MS;
}
