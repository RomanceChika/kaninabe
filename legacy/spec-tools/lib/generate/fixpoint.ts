/**
 * `generate` を 1 回の起動で不動点まで進める(束 F21)。
 *
 * 1 回の実行は入力を 1 度読み、全部を描いて 1 度書く。ところが生成物のうち、仕様ファイルのフロントマターの中の
 * 生成ブロック(操作のテスト・計算の例・表の等価テスト・RLS テスト・ユースケースの等価テスト)は、**同じ実行の
 * 入力でもある**(ローダーが YAML として読み戻す)。読み手(仕様の本文の表・ハンドブックの件数・検索の索引)は
 * 入力を読んだ時点の古い値で描かれ、1 回遅れる。そこで、実行が仕様ファイルのフロントマターを書き換えたときだけ
 * 実行を繰り返す。出力が同じ実行の入力に戻る辺として今わかっているのはこの 1 本で、ほかに無いとは言わない(ほかの辺を見つけるのは、生成の後の鮮度の確認
 * `generate:check` である)。上限は {@link FIXPOINT_BOUND} 回で、超えたら止めて、まだ動くファイルを名指す。上限は欠陥を止める栓であり、収束の証明ではない。
 *
 * 入口(`cli/generate-docs.ts`)と通し実行(`__tests__/samples/harness.ts`)が同じ 1 本を呼ぶ。
 * `--check` は 1 回のまま(書かないので不動点という概念が無い)。
 */

import path from 'node:path';
import { tryReadText } from '../io/read-text.js';
import { toRelative, walkFiles } from '../io/paths.js';

/** 実行の上限(これを超えて動き続けるのは、生成が収束しない欠陥)。 */
export const FIXPOINT_BOUND = 3;

/** 開きの行・閉じの行(`---` と空白だけ)。 */
const DELIMITER = /^---[ \t]*\r?$/;

/**
 * ファイル先頭のフロントマターの本文(開きと閉じの間の生テキスト)。無ければ空文字列。
 * 解析はしない: 生成ブロックの 1 文字の違いも「変わった」と見るため。
 *
 * @param source ファイルの中身
 * @returns フロントマターの生テキスト
 */
export function frontMatterText(source: string): string {
  const lines = (source.startsWith('﻿') ? source.slice(1) : source).split('\n');
  if (lines[0] === undefined || !DELIMITER.test(lines[0])) return '';
  const closeAt = lines.findIndex((line, index) => index > 0 && DELIMITER.test(line));
  return (closeAt === -1 ? lines.slice(1) : lines.slice(1, closeAt)).join('\n');
}

/**
 * このファイルの書き換えは、次の実行の入力を変えるか。
 * 仕様の根の下の Markdown で、フロントマターのテキストが変わったときだけ真(本文の生成ブロックは入力でない)。
 *
 * @param file リポジトリルート相対のパス
 * @param before 実行の前の中身(無ければ null)
 * @param after 実行の後の中身(無ければ null)
 * @param specsRoot 仕様の根(リポジトリルート相対)
 * @returns 次の実行の入力が変わるなら true
 */
export function feedsInputs(file: string, before: string | null, after: string | null, specsRoot: string): boolean {
  const prefix = specsRoot.endsWith('/') ? specsRoot : `${specsRoot}/`;
  if (!file.startsWith(prefix) || !file.endsWith('.md')) return false;
  return (before === null ? null : frontMatterText(before)) !== (after === null ? null : frontMatterText(after));
}

/** 仕様の根の下の全 Markdown の中身(リポジトリルート相対 → 中身)。 */
function snapshotSpecs(repoRoot: string, specsRoot: string): ReadonlyMap<string, string> {
  const snapshot = new Map<string, string>();
  for (const absolute of walkFiles(path.join(repoRoot, specsRoot), (name) => name.endsWith('.md'))) {
    const text = tryReadText(absolute);
    if (text !== null) snapshot.set(toRelative(repoRoot, absolute), text);
  }
  return snapshot;
}

/** 実行の前後で、次の実行の入力を変えたファイル(昇順)。 */
function feeders(before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>, specsRoot: string): readonly string[] {
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((file) => feedsInputs(file, before.get(file) ?? null, after.get(file) ?? null, specsRoot))
    .sort();
}

/** 不動点までの実行の結果。 */
export interface FixpointRun<R> {
  /** 実行した回数。 */
  readonly passes: number;
  /** 各回の結果(実行順)。 */
  readonly results: readonly R[];
  /** 上限を超えてもまだ入力を書き換えたファイル(最後の回のもの)。収束したなら空。 */
  readonly unsettled: readonly string[];
}

/**
 * 実行が仕様のフロントマターを書き換えなくなるまで繰り返す(上限 {@link FIXPOINT_BOUND} 回)。
 *
 * @param pass 1 回の実行(入力を読み直すところから)
 * @param where 製品の根と仕様の根(リポジトリルート相対)
 * @param bound 実行の上限(既定 {@link FIXPOINT_BOUND})
 * @param stop 回の結果を見て、真ならそこで止める(失敗した回を最後の回にして、その回の結果を報告させる)。収束の判定より先に見る
 * @returns 実行の回数・各回の結果・収束しなかったファイル
 */
export async function untilFixpoint<R>(
  pass: () => Promise<R> | R,
  where: { readonly repoRoot: string; readonly specsRoot: string },
  bound: number = FIXPOINT_BOUND,
  stop?: (result: R) => boolean,
): Promise<FixpointRun<R>> {
  const results: R[] = [];
  let unsettled: readonly string[] = [];
  for (let run = 1; run <= bound; run += 1) {
    const before = snapshotSpecs(where.repoRoot, where.specsRoot);
    const result = await pass();
    results.push(result);
    if (stop?.(result) === true) return { passes: run, results, unsettled: [] };
    unsettled = feeders(before, snapshotSpecs(where.repoRoot, where.specsRoot), where.specsRoot);
    if (unsettled.length === 0) return { passes: run, results, unsettled };
  }
  return { passes: bound, results, unsettled };
}

/**
 * 収束しなかったときの出力の行(標準エラーへ出す)。
 *
 * @param run 収束しなかった実行の結果
 * @returns 見出しと、動き続けたファイル 1 行ずつ
 */
export function unsettledLines(run: FixpointRun<unknown>): readonly string[] {
  return [
    `生成が収束しません: ${run.passes} 回回しても仕様のフロントマターが変わり続けています(生成物が自分の入力を書き換えている)。`,
    ...run.unsettled.map((file) => `  - ${file}`),
  ];
}
