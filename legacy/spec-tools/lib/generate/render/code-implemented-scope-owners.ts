/**
 * 実装の範囲の表(`implemented-scope.ts`)の `owners`(持ち主の全種類ごとの id → 範囲の中か)と、見出しの出どころの導出。
 *
 * 範囲の中かは、表の持ち主に使うのと同じ `ownerScopeTest` の答えを写す(検査の仕分け・file を落とす判断・ビルドの関所と食い違えない)。
 * 種類は 8 つが**必ず全部**載る(持ち主の無い種類は空のオブジェクト)ので、持ち主を回す手書きのテストが、種類の有無で分岐しない。
 * 規約どおりファイル I/O はせず、モデルと文脈から値を返す純粋関数である(scripts-code-quality.md)。
 */

import type { ScopeOwner, ScopeOwnerKind } from '../../kernel/scope-owner.js';
import type { GenerateContext } from '../../gen-kit/generator.js';
import type { DataTableSpec } from '../../model/data/types.js';
import { specPath } from '../../model/product/paths.js';
import type { SpecModel } from '../../model/types.js';

/** 辞書順(コードポイント順)の比べ。環境の言語に依らない。 */
const byCode = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** 持ち主の種類(表に必ず載る 8 つ。辞書順)。 */
export const OWNER_KINDS: readonly ScopeOwnerKind[] = ['action', 'catalog', 'invariant', 'query', 'scan', 'screen', 'table', 'usecase'];

/** 種類ごとの id → 範囲の中か。 */
export type OwnerFlags = Readonly<Record<ScopeOwnerKind, Readonly<Record<string, boolean>>>>;

/**
 * 持ち主の一覧から、種類ごとの id → 範囲の中かを導く(種類は全部載り、id は昇順)。
 *
 * @param inScope 範囲の中かの決定(`ownerScopeTest` の結果)
 * @param owners 持ち主の一覧(検査の仕分けと同じ 1 本)
 */
export function ownerFlagsOf(inScope: (owner: ScopeOwner) => boolean, owners: readonly ScopeOwner[]): OwnerFlags {
  const entry = (kind: ScopeOwnerKind): [ScopeOwnerKind, Readonly<Record<string, boolean>>] => [
    kind,
    Object.fromEntries(
      owners
        .filter((owner) => owner.kind === kind)
        .map((owner) => [owner.id, inScope(owner)] as const)
        .sort(([a], [b]) => byCode(a, b)),
    ),
  ];
  return Object.fromEntries(OWNER_KINDS.map(entry)) as OwnerFlags;
}

/**
 * 見出しに並べる仕様の出どころ: 表の仕様(入力順)のあとに、そのほかの持ち主を出す種類の仕様(昇順・重複なし)を続ける。
 * 画面・読み取り・操作などだけを足した変更も、見出しが変わって鮮度の検査が見つける。
 *
 * @param tables 全 data_table
 * @param model ドメイン仕様(不変条件の出どころ)
 * @param ctx 生成の文脈(読み込み済みの仕様)
 */
export function ownerSpecFiles(tables: readonly DataTableSpec[], model: SpecModel, ctx: GenerateContext): readonly string[] {
  const first = tables.map((spec) => spec.location.file);
  const others = [
    ...(ctx.actions === undefined ? [] : ctx.actions.actions.map((action) => action.location.file)),
    // 走査の宣言は action_spec の README(個々の操作の仕様ではない)に書く。
    ...(ctx.actions === undefined || ctx.actions.scans.length === 0 ? [] : [specPath(ctx.roots, 'backend/actions/README.md')]),
    ...(ctx.queries?.available === true ? ctx.queries.queries.map((query) => query.location.file) : []),
    ...(ctx.screens?.available === true ? ctx.screens.screens.map((screen) => screen.location.file) : []),
    ...(ctx.usecases?.available === true ? ctx.usecases.usecases.map((usecase) => usecase.location.file) : []),
    ...(ctx.jobs?.catalog == null ? [] : [ctx.jobs.catalog.location.file]),
    ...(ctx.notifications?.catalog == null ? [] : [ctx.notifications.catalog.location.file]),
    ...(ctx.auth?.flow == null ? [] : [ctx.auth.flow.location.file]),
    ...(ctx.guarantees?.catalog == null ? [] : [ctx.guarantees.catalog.location.file]),
    ...(ctx.external?.catalog == null ? [] : [ctx.external.catalog.location.file]),
    ...(ctx.config?.catalog == null ? [] : [ctx.config.catalog.location.file]),
    ...(ctx.design?.spec == null ? [] : [ctx.design.spec.file]),
    ...[...model.aggregates.values()].flatMap((specs) => (specs.invariants === undefined ? [] : [specs.invariants.location.file])),
  ];
  const seen = new Set(first);
  return [...first, ...[...new Set(others)].filter((file) => !seen.has(file)).sort(byCode)];
}
