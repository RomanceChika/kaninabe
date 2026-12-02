/**
 * 実装の範囲による仕分け。`runAllVerifications` の最後に 1 回だけ行い、ビルドの関所(build-gate)も同じ関数を呼ぶ。
 *
 * 守るのは 5 つ(どれも「範囲が本物の誤りを消さない」向き)。
 *   ① 宣言が無ければ入力と同じものが返り、報告も無い
 *   ② 範囲の外の持ち主の印(`absentFor`)が付いた **error だけ**が報告へ移る。印の無い指摘は種類を問わず絶対に移らない
 *   ③ 範囲の中の持ち主の error は残る
 *   ④ 印が warning に付いていたら throw する(印は不在の error 専用。宣言が無いときも見る)
 *   ⑤ 印の持ち主が持ち主の一覧に無ければ、範囲の外とは扱わず残す
 *
 * test case の `needs`(ADR-0021)は、②の比較に 1 項足すだけである: 印の持ち主が範囲の外 **または** 印の `needs` のどれか 1 つが
 * `eligibleNeed` を通る(P15 が error にしない)id で、かつ宣言されていない。判定(`lib/scope/needs.ts`)は P15 と共有の 1 つの関数で、
 * ここに第 2 の規則は持たない。`needs` は印を作らない(印の無い指摘は、`needs` があっても移らない)。印の持ち主が持ち主の一覧に無い指摘は、`needs` でも外さない(⑤と同じ厳しい側)。
 */

import type { Finding } from '../kernel/finding.js';
import type { ScopeOwner, ScopeOwnerKind } from '../kernel/scope-owner.js';
import type { ProductImplemented } from '../model/product/implemented.js';
import { eligibleNeed, type NeedContext } from './needs.js';

/** `needs` を判定する材料のうち、持ち主の一覧(仕分けの引数)の外にあるもの。必須(省略して `needs` を黙って無効にする口は持たない)。 */
export type NeedEnv = Pick<NeedContext, 'uses' | 'unloaded'>;

/** `needs` だけを理由に免除した test case 1 件(待っている持ち主の id は、宣言されていない順に書いた順)。 */
export interface ExcusedRow {
  readonly tc: string;
  readonly ids: readonly string[];
}

/**
 * `needs` だけを理由に外した指摘の数え(D5)。自分の持ち主が範囲の外で外れたものは入れない(それは `relieved` に数える)。
 * 実装の木を走査できず、数えられなかったときは呼び手が `null` にする(「確かめて 0 件」と「確かめられなかった」を分ける)。
 */
export interface ExcusedReport {
  readonly count: number;
  readonly rows: readonly ExcusedRow[];
}

/** 仕分けの報告(要約の行の材料)。 */
export interface ScopeReport {
  /** 範囲に入れると宣言した id の数。 */
  readonly declared: number;
  /** 範囲の外にある持ち主の数(種類ごと。指摘が無い仕様も含める)。 */
  readonly kinds: Readonly<Partial<Record<ScopeOwnerKind, number>>>;
  /** 範囲の外にある持ち主(`--list-out-of-scope` のときだけ名指す)。 */
  readonly owners: readonly ScopeOwner[];
  /** 外した(求めなかった)指摘の件数(`needs` だけを理由に外したものも含む)。 */
  readonly relieved: number;
  /** `needs` だけを理由に外した分。数えられなかった(実装の木を走査できなかった)ときは `null`。 */
  readonly excused: ExcusedReport | null;
}

/** 仕分けの結果。 */
export interface ScopePartition {
  /** 残った指摘(入力の順)。 */
  readonly kept: readonly Finding[];
  /** 範囲の外として外した指摘(入力の順)。 */
  readonly relieved: readonly Finding[];
  /** 報告。宣言が無ければ null。 */
  readonly report: ScopeReport | null;
}

/**
 * 指摘を仕分ける。
 *
 * @param findings 全群の指摘
 * @param scope 製品の宣言
 * @param universe 持ち主の一覧(`scopeOwners` の結果)
 * @param needEnv `needs` を判定する材料(採る種類・読めなかった種類。必須)
 * @returns 残る指摘・外した指摘・報告
 */
export function partitionByScope(findings: readonly Finding[], scope: ProductImplemented, universe: readonly ScopeOwner[], needEnv: NeedEnv): ScopePartition {
  for (const finding of findings) {
    if (finding.absentFor !== undefined && finding.severity !== 'error') {
      throw new Error(`${finding.verifier} の warning に不在の印が付いています。印は不在の error 専用です: ${finding.message}`);
    }
  }
  if (!scope.declared) return { kept: findings, relieved: [], report: null };

  const inScope = new Set(scope.ids);
  const known = new Set(universe.map((owner) => key(owner)));
  const context: NeedContext = { owners: universe, ...needEnv };
  const kept: Finding[] = [];
  const relieved: Finding[] = [];
  const excused: ExcusedRow[] = [];
  for (const finding of findings) {
    const mark = finding.absentFor;
    if (mark === undefined) {
      kept.push(finding);
      continue;
    }
    // 印の持ち主が持ち主の一覧に無い指摘は、`needs` でも外さない(⑤と同じ厳しい側)。
    const ownerKnown = known.has(key(mark));
    const ownerOut = ownerKnown && !inScope.has(mark.id);
    const waiting = !ownerKnown ? [] : (mark.needs ?? []).filter((id) => eligibleNeed(id, mark, context) && !inScope.has(id));
    if (!ownerOut && waiting.length === 0) {
      kept.push(finding);
      continue;
    }
    relieved.push(finding);
    if (!ownerOut) excused.push({ tc: testCaseOf(finding), ids: waiting });
  }
  const outside = universe.filter((owner) => !inScope.has(owner.id));
  const kinds: Partial<Record<ScopeOwnerKind, number>> = {};
  for (const owner of outside) kinds[owner.kind] = (kinds[owner.kind] ?? 0) + 1;
  return { kept, relieved, report: { declared: scope.ids.length, kinds, owners: outside, relieved: relieved.length, excused: { count: excused.length, rows: excused } } };
}

/** 指摘が名指す test case(不在の指摘は、反例に `test_case` を持つ。無ければ位置の文字列)。 */
function testCaseOf(finding: Finding): string {
  return finding.counterexample?.['test_case'] ?? finding.location.pointer ?? finding.message;
}

const key = (owner: ScopeOwner): string => `${owner.kind}\u0000${owner.id}`;

/**
 * 範囲の外の持ち主の不在の error を外した指摘の並び(ビルドの関所用。`partitionByScope(...).kept` と同じ答え)。
 *
 * 関所は verify と同じ**全部の仕様から作った持ち主の一覧**で仕分ける(部分的な一覧を自作すると、同じ `implemented` に対して
 * 「何が範囲の中か」が verify と食い違う)。報告は要らないので、残る指摘だけを返す。
 *
 * @param findings 関所の指摘
 * @param scope 製品の宣言
 * @param universe 持ち主の一覧(verify と同じ源)
 * @param needEnv `needs` を判定する材料(`partitionByScope` と同じ。必須)
 * @returns 残る指摘
 */
export function findingsInScope(findings: readonly Finding[], scope: ProductImplemented, universe: readonly ScopeOwner[], needEnv: NeedEnv): Finding[] {
  return [...partitionByScope(findings, scope, universe, needEnv).kept];
}
