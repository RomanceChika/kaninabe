/**
 * 実装の範囲の要約の 1 行(指摘ではなく要約。警告にすると `--fail-on-unclassified` と拡張候補の台帳に絡む)。
 *
 * 既定は**種類と件数だけ**(公開される場所の log に載りうる。範囲の外の仕様の名前は出さない)。名指すのは手元で
 * `--list-out-of-scope` を付けたときだけ。
 *
 * `needs`(ADR-0021)で待っている test の件数は、範囲を宣言した製品では**必ず**出す(報告があるときだけ呼ばれる)。件数(0 を含む)は
 * 実装の木を走査できたときだけで、走査できなかったとき(`excused` が `null`)は 0 件と言わず「未判定」と言う。内訳 `{TC} → {id}` は
 * `--list-out-of-scope` のときだけ。
 */

import type { GenerationScopeReport } from './generation.js';
import type { ScopeReport } from './partition.js';

/** 要約の行の書式。 */
export interface ScopeSummaryOptions {
  /** 範囲の外の仕様の id を名指す(`--list-out-of-scope`)。 */
  readonly listNames: boolean;
}

/**
 * 要約の 1 行を組み立てる。
 *
 * @param report 仕分けの報告
 * @param options 書式
 * @returns 1 行(`listNames` のときは id を続ける)
 */
export function formatScopeSummary(report: ScopeReport, options: ScopeSummaryOptions): string {
  const kinds = Object.entries(report.kinds).map(([kind, count]) => `${kind} ${String(count)}`);
  const outside = kinds.length === 0 ? 'なし' : kinds.join(' / ');
  const waiting =
    report.excused === null
      ? 'needs で待っている test は未判定(実装の木を走査できませんでした)'
      : `needs で待っている test: ${String(report.excused.count)} 件`;
  const line = `実装の範囲: 宣言 ${String(report.declared)} 件。範囲の外: ${outside} (求めなかった突合 ${String(report.relieved)} 件)。${waiting}`;
  if (!options.listNames) return line;
  const rows = (report.excused?.rows ?? []).map((row) => `\n  ${row.tc} → ${row.ids.join(', ')}`).join('');
  return `${line}\n範囲の外の仕様: ${report.owners.map((owner) => `${owner.kind}:${owner.id}`).join(' / ')}${rows === '' ? '' : `\nneeds で待っている test:${rows}`}`;
}

/**
 * 生成の範囲の要約の 1 行(キーがあるときだけ。種類と件数だけで、id は書かない)。
 *
 * @param report 絞りの報告
 * @returns 1 行(`生成の範囲: 宣言 N 件。範囲の外: action 1 / … (出さなかった生成物 M ファイル)`)
 */
export function formatGenerationScopeSummary(report: GenerationScopeReport): string {
  const kinds = Object.entries(report.kinds).map(([kind, count]) => `${kind} ${String(count)}`);
  const outside = kinds.length === 0 ? 'なし' : kinds.join(' / ');
  return `生成の範囲: 宣言 ${String(report.declared)} 件。範囲の外: ${outside} (出さなかった生成物 ${String(report.dropped)} ファイル)`;
}
