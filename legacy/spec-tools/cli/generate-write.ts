/**
 * `generate` の書き込みモード: 1 回分(`pass`)を収束まで回し、**最後の 1 回分の出力だけ**を出す(束 F21)。
 *
 * 回ごとの出力(要約・警告・余分の指摘)は同じ内容の繰り返しになるので、標準出力・標準エラーへ出す行を回ごとに溜めて、
 * 最後の回の分だけを元の順で流す。収束しなかったときの指摘は、その後ろに足す。回が例外で終わったときも、その回の出力を流してから例外を上げる。
 */

import { unsettledLines, untilFixpoint } from '../lib/generate/fixpoint.js';

type Channel = 'log' | 'warn' | 'error';

/** 回ごとの出力の溜め先。`stop` で元に戻し、溜めた行を流す関数を返す。 */
function captureConsole(): { readonly stop: () => () => void } {
  const original = { log: console.log, warn: console.warn, error: console.error };
  const lines: { readonly channel: Channel; readonly args: readonly unknown[] }[] = [];
  for (const channel of ['log', 'warn', 'error'] as const) {
    console[channel] = (...args: unknown[]): void => {
      lines.push({ channel, args });
    };
  }
  return {
    stop: () => {
      Object.assign(console, original);
      return () => {
        for (const line of lines) original[line.channel](...line.args);
      };
    },
  };
}

/**
 * 書き込みの 1 回分を収束まで回す。
 *
 * @param pass 1 回分(終了コードを返す)
 * @param where 製品の根と仕様の根
 * @param summary 収束したときの結果の 1 行(回数つき)
 * @returns 終了コード
 */
export async function writeUntilSettled(
  pass: () => Promise<number>,
  where: { readonly repoRoot: string; readonly specsRoot: string },
  summary: (passes: number) => string,
): Promise<number> {
  let replay: () => void = () => undefined;
  let run: Awaited<ReturnType<typeof untilFixpoint<number>>>;
  try {
    run = await untilFixpoint(async () => {
      const capture = captureConsole();
      try {
        return await pass();
      } finally {
        replay = capture.stop();
      }
    }, where, undefined, (code) => code !== 0);
  } catch (error) {
    // 例外で終わった回も、その回が出した行(診断)は失わずに流してから、例外をそのまま上げる。
    replay();
    throw error;
  }
  replay();
  const failed = run.results.at(-1) ?? 0;
  if (failed !== 0) return failed;
  if (run.unsettled.length > 0) {
    for (const line of unsettledLines(run)) console.error(line);
    return 1;
  }
  console.log(summary(run.passes));
  return 0;
}
