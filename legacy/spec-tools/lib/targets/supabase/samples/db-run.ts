/**
 * 題材を順に実 DB へ構築する通し実行の**進め方**(`cli/samples-db.ts` の本体から出した関数)。
 *
 * 構築・戻し・許可の解放は引数で受けるので、偽物を差して単体で実行できる(許可を失ったら loop を抜け、戻しをせず、終了コードが 1 になる、
 * を挙動で見るため)。**許可を失ったかは、許可を手放す前に 1 回だけ確定させる** —— 手放したあとは子が終わっているので
 * `leaseHeld` はいつも偽になり、正常な返却と喪失を区別できない。
 */

import type { ResetResult } from './db-reset.js';
import type { SampleOutcome } from './db-report.js';

/** 通し実行の部品(実物は `cli/samples-db.ts`、単体テストは偽物)。 */
export interface RunDeps {
  /** 題材 1 つを構築する。 */
  readonly build: (name: string) => Promise<SampleOutcome>;
  /** リポジトリの形へ戻す reset(許可を持たなければ失敗を返す口)。 */
  readonly restoreReset: () => Promise<ResetResult>;
  /** 許可を手放す。 */
  readonly release: () => Promise<void>;
  /** いま許可を持っているか(`leaseHeld`)。 */
  readonly held: () => boolean;
  /** 印字(標準出力・標準エラー)。 */
  readonly log: (line: string) => void;
  readonly error: (line: string) => void;
  /** 許可を失ったときの理由の文。 */
  readonly lostMessage: string;
  /** 戻しの結末の行(読み取れる行)。 */
  readonly restoreLines: (restored: ResetResult) => readonly string[];
  readonly seconds: (elapsedMs: number) => string;
}

/** 通し実行の結末。 */
export interface RunResult {
  readonly outcomes: readonly SampleOutcome[];
  /** 実行の途中で許可を失ったか(手放す前に確定した値。意図した返却では偽)。 */
  readonly lost: boolean;
}

/**
 * 題材を順に構築し、(許可があれば・戻しを求められていれば)戻し、許可を手放す。
 *
 * @param names 構築する題材
 * @param restore 終わったらリポジトリの形へ戻すか
 * @param deps 部品
 * @returns 題材ごとの結末と、許可を失ったか
 */
export async function runSamples(names: readonly string[], restore: boolean, deps: RunDeps): Promise<RunResult> {
  const outcomes: SampleOutcome[] = [];
  // 最初に起きた例外。構築が例外で抜けても、許可を持っていて戻しを求められていれば**戻しは走らせ**(以前の `finally` と同じ)、
  // そのあとで元の例外を投げ直す。戻しや手放しが投げても、元の例外を隠さない。
  let thrown: { readonly error: unknown } | null = null;
  const note = (error: unknown): void => {
    thrown ??= { error };
  };
  try {
    for (const name of names) {
      deps.log(`samples:db: ${name} を空の DB に構築します`);
      outcomes.push(await deps.build(name));
      // 許可を失ったら、次の題材にも戻しにも進まない(DB を作り直す口は許可を持たない限り閉じているが、ここで止めて理由を出す)。
      if (!deps.held()) {
        deps.error(`samples:db: ${deps.lostMessage}`);
        break;
      }
    }
  } catch (error) {
    note(error);
  }
  try {
    if (!deps.held()) {
      deps.log('');
      deps.log('samples:db: 許可を失ったので、リポジトリの形への戻しはしません(DB には触れません)');
    } else if (restore) {
      // **リポジトリの形へ戻す。** ここを通らないと、この実行のあとの統合テストは「表が 1 つも無い DB」を相手にすることになる。
      deps.log('');
      deps.log('samples:db: リポジトリの workdir で DB を作り直します(統合テストの前提へ戻す)');
      const restored = await deps.restoreReset();
      deps.log(`  戻し: ${restored.ok ? '通った' : '落ちた'} / ${deps.seconds(restored.elapsedMs)}`);
      for (const line of deps.restoreLines(restored)) deps.log(`  戻し: ${line}`);
      if (!restored.ok) {
        deps.error(restored.output);
        deps.error(
          'samples:db: リポジトリの migration の再適用が落ちました。' +
            'この DB には題材のスキーマが残っています(統合テストの前に作り直してください)',
        );
        outcomes.push({ name: '(リポジトリへの戻し)', migrations: 0, reset: restored, tests: null, rlsFiles: 0, parity: null, wiring: null, noDb: null });
      }
    } else {
      deps.log('');
      deps.log('samples:db: --no-restore のためリポジトリの形へは戻しません(この DB には最後の題材のスキーマが残ります)');
    }
  } catch (error) {
    note(error);
  }
  // 手放す前に 1 回だけ確定させる(戻しの reset の取り直しで失うこともあるので、戻しのあと)。
  const lost = !deps.held();
  try {
    await deps.release();
  } catch (error) {
    note(error);
  }
  if (thrown !== null) throw (thrown as { readonly error: unknown }).error;
  return { outcomes, lost };
}

/**
 * 終了コード。結末の報告が 0 で、許可を失っていないときだけ 0。
 *
 * @param reportStatus 結末の報告の終了コード
 * @param lost 許可を失ったか
 * @returns 終了コード
 */
export function exitCodeOf(reportStatus: number, lost: boolean): number {
  return reportStatus === 0 && !lost ? 0 : 1;
}
