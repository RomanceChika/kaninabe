/**
 * 実装の範囲(`implemented`)に従う生成の絞り込み。`generate`(CLI)と通し実行は、**`composeGenerationScope` の 1 本**を呼ぶ
 * (印の契約 → 絞り → 頼る辺の順。キーの有無に関わらず呼ぶ)。持ち主の型・持ち主の一覧・`implemented` の読みは、検査の仕分け
 * (`partition.ts`)と同じものを使う。
 *
 *   - キーが無ければ、入力と同じ map を返し、報告も無い(出力は 1 byte も変わらない)。印の契約は、それでも見る
 *   - 絞るのは、実装の木のうち、絞らない木(`roots.generated`・仕様の側・本・migration ほか宣言した根。実装の木の中に置いても役割が先に決まる。順序は `generation-marks.ts`)の外の file だけ。絞らない木は全部残る
 *   - 持ち主の全部が持ち主の一覧にあって範囲の外のときだけ落とす(一覧に無い id は残す・複数の持ち主は 1 つでも範囲の中なら残す)。
 *     範囲の中かは宣言した id との一致だけで決める(種類は一覧との照合にだけ使う)
 *   - `ownerless` は常に残す(自己完結であること。開発の流れ「生成と範囲」)。支えは、使う側の鍵に合う持ち主が範囲の中にあるときだけ残す
 *   - 出す section が前提にする持ち主(`requires`)が範囲の外なら、頼る辺の error(`GenerationDependencyError`。検査 ID は C33)
 *   - 範囲の外の生成物がすでに木にあれば error(消さない)
 */

import type { ConsumerKey, ScopeOwner, ScopeOwnerKind } from '../kernel/scope-owner.js';
import { makeFinding, type Finding } from '../kernel/finding.js';
import type { ProductImplemented } from '../model/product/implemented.js';
import { assertMarkContract, generationRootsOf, inScopedTree, ownerKey } from './generation-marks.js';
import type { DeclaredRoots, GenerationRoots, ScopedSection } from './generation-marks.js';

export { GeneratorMarkError } from './generation-marks.js';
export type { DeclaredRoots, GenerationRoots, MarkProblem, ScopedSection } from './generation-marks.js';

/** 絞る前後の file → section の並び。 */
export type ByFile<S extends ScopedSection> = ReadonlyMap<string, readonly S[]>;

/** 範囲の報告(要約の 1 行の材料。種類と件数だけで、id は持たない)。 */
export interface GenerationScopeReport {
  /** 宣言した id の数。 */
  readonly declared: number;
  /** 範囲の外の持ち主の数(持ち主の一覧から数える。種類ごと)。 */
  readonly kinds: Readonly<Partial<Record<ScopeOwnerKind, number>>>;
  /** 絞って出さなかった file の数。 */
  readonly dropped: number;
}

/** 絞った結果。 */
export interface FilteredGeneration<S extends ScopedSection> {
  readonly kept: ByFile<S>;
  /** 落とした file(入力の順)。 */
  readonly dropped: readonly string[];
  /** キーが無ければ null。 */
  readonly report: GenerationScopeReport | null;
}

/** 頼る辺の error(範囲の外の持ち主を前提にする生成物がある)。 */
export class GenerationDependencyError extends Error {
  readonly findings: readonly Finding[];

  constructor(findings: readonly Finding[]) {
    super(`生成が頼る辺のエラー: ${String(findings.length)} 件。何も書かずに止めます:\n${findings.map((finding) => `  - ${finding.verifier} ${finding.message}`).join('\n')}`);
    this.name = 'GenerationDependencyError';
    this.findings = findings;
  }
}


/** 種類の表(`Record` なので、種類を足して書き忘れると型検査が落ちる。並びは報告の安定した順)。 */
const KIND_TABLE: Readonly<Record<ScopeOwnerKind, true>> = { action: true, query: true, screen: true, table: true, usecase: true, scan: true, invariant: true, catalog: true };

/** 持ち主の種類の全部(`ScopeOwnerKind` の唯一の一覧。報告の順・全部の種類を要る生成物の印が読む)。 */
export const KIND_ORDER: readonly ScopeOwnerKind[] = Object.keys(KIND_TABLE) as ScopeOwnerKind[];

/** 検査 ID(頼る辺と、範囲の外の生成物がすでに木にあること)。 */
const VERIFIER = 'C33';

/** 範囲の中の持ち主(一覧にあり、宣言した id に当たるもの)。 */
const inScopeOwners = (scope: { readonly ids: readonly string[] }, universe: readonly ScopeOwner[]): ScopeOwner[] => {
  const ids = new Set(scope.ids);
  return universe.filter((owner) => ids.has(owner.id));
};

/**
 * 支えが要るか(使う側の鍵のどれかに、範囲の中の持ち主が合う)。ビルドの関所も同じ関数を読む。
 *
 * @param consumers 使う側の鍵(空なら、宣言があるとき要らない)
 * @param scope 製品の宣言
 * @param universe 持ち主の一覧
 * @returns 宣言が無ければ true
 */
export function supportNeeded(consumers: readonly ConsumerKey[], scope: ProductImplemented, universe: readonly ScopeOwner[]): boolean {
  if (!scope.declared) return true;
  const inScope = inScopeOwners(scope, universe);
  return consumers.some((key) => inScope.some((owner) => owner.kind === key.kind && (key.id === undefined || key.id === owner.id)));
}

/** section の並びが持つ持ち主(重複なし)。 */
function ownersOfSections(sections: readonly ScopedSection[]): ScopeOwner[] {
  const owners = new Map<string, ScopeOwner>();
  for (const section of sections) {
    if (section.scope !== undefined && 'owned' in section.scope) for (const owner of section.scope.owned) owners.set(ownerKey(owner), owner);
  }
  return [...owners.values()];
}

/**
 * 持ち主が範囲の中かを答える関数を作る(**範囲の中かを決める唯一の場所**。file を落とす判断も、生成物 `implemented-scope.ts` の「範囲の中」も、これを読む)。
 * 宣言が無ければ全部が範囲の中。あれば、持ち主の一覧にある持ち主だけが宣言した id との一致で決まり、一覧に無い持ち主は範囲の中として扱う。
 *
 * @param scope 製品の宣言
 * @param universe 持ち主の一覧
 * @returns 持ち主が範囲の中なら true
 */
export function ownerScopeTest(scope: ProductImplemented, universe: readonly ScopeOwner[]): (owner: ScopeOwner) => boolean {
  if (!scope.declared) return () => true;
  const ids = new Set(scope.ids);
  const known = new Set(universe.map(ownerKey));
  return (owner) => !known.has(ownerKey(owner)) || ids.has(owner.id);
}

/** この file を落とすか(絞る木の file の、印の形に従う。印の契約は確かめ済み)。 */
function shouldDrop(sections: readonly ScopedSection[], scope: { readonly ids: readonly string[] }, universe: readonly ScopeOwner[], inScope: (owner: ScopeOwner) => boolean): boolean {
  const mark = sections[0]?.scope;
  if (mark === undefined || 'ownerless' in mark) return false;
  if ('supports' in mark) return !supportNeeded(mark.supports, { declared: true, ids: scope.ids }, universe);
  return mark.owned.every((owner) => !inScope(owner));
}

/** 範囲の報告(範囲の外の持ち主を、一覧から種類ごとに数える)。 */
function reportOf(scope: { readonly ids: readonly string[] }, universe: readonly ScopeOwner[], droppedCount: number): GenerationScopeReport {
  const ids = new Set(scope.ids);
  const counts = new Map<ScopeOwnerKind, number>();
  for (const owner of universe) if (!ids.has(owner.id)) counts.set(owner.kind, (counts.get(owner.kind) ?? 0) + 1);
  const kinds: Partial<Record<ScopeOwnerKind, number>> = {};
  for (const kind of KIND_ORDER) {
    const count = counts.get(kind);
    if (count !== undefined) kinds[kind] = count;
  }
  return { declared: scope.ids.length, kinds, dropped: droppedCount };
}

/**
 * 範囲の外の持ち主の生成物を落とす。
 *
 * @param byFile 全 section(file → section の並び)
 * @param scope 製品の宣言
 * @param universe 持ち主の一覧(検査の一覧と同じ 1 本)
 * @param roots 根
 * @returns 出す section・落とした file・報告(キーが無ければ入力と同じ map と null)
 * @throws {GeneratorMarkError} 印の契約を破った section があるとき(キーが無くても)
 */
export function filterGeneratedByScope<S extends ScopedSection>(
  byFile: ByFile<S>,
  scope: ProductImplemented,
  universe: readonly ScopeOwner[],
  roots: GenerationRoots,
): FilteredGeneration<S> {
  assertMarkContract(byFile, roots);
  if (!scope.declared) return { kept: byFile, dropped: [], report: null };
  const inScope = ownerScopeTest(scope, universe);
  const kept = new Map<string, readonly S[]>();
  const droppedFiles: string[] = [];
  for (const [file, sections] of byFile) {
    if (inScopedTree(file, roots) && shouldDrop(sections, scope, universe, inScope)) droppedFiles.push(file);
    else kept.set(file, sections);
  }
  return { kept, dropped: droppedFiles, report: reportOf(scope, universe, droppedFiles.length) };
}

/** 持ち主の一覧(`種類 id` を ` / ` でつなぐ)。 */
const namesOf = (owners: readonly ScopeOwner[]): string => owners.map((owner) => `${owner.kind} ${owner.id}`).join(' / ');

/** 支えの section の呼び名(使う側の鍵を `種類 id` で ` / ` でつなぐ。id の無い鍵は種類だけ)。 */
function supportNamesOf(sections: readonly ScopedSection[]): string {
  const keys = new Set<string>();
  for (const section of sections) {
    if (section.scope !== undefined && 'supports' in section.scope) for (const key of section.scope.supports) keys.add(key.id === undefined ? key.kind : `${key.kind} ${key.id}`);
  }
  return keys.size === 0 ? '支え' : `支え(使う側 ${[...keys].join(' / ')})`;
}

/**
 * 出す section が前提にする持ち主(`requires`)が範囲の外にある辺を探す。一覧に無い持ち主は範囲の外とは扱わない。
 *
 * @param kept 絞った後の出力(落とした file の前提は数えない)
 * @param scope 製品の宣言(キーが無ければ見ない)
 * @param universe 持ち主の一覧
 * @returns 範囲の外の前提ごとに 1 件(検査 ID C33)
 */
export function generationDependencyFindings(kept: ByFile<ScopedSection>, scope: ProductImplemented, universe: readonly ScopeOwner[]): Finding[] {
  if (!scope.declared) return [];
  const ids = new Set(scope.ids);
  const known = new Set(universe.map(ownerKey));
  const findings: Finding[] = [];
  for (const [file, sections] of kept) {
    const required = new Map<string, ScopeOwner>();
    for (const section of sections) {
      const scope = section.scope;
      if (scope !== undefined && ('owned' in scope || 'supports' in scope)) for (const owner of scope.requires ?? []) required.set(ownerKey(owner), owner);
    }
    const owners = ownersOfSections(sections);
    const who = owners.length > 0 ? namesOf(owners) : supportNamesOf(sections);
    for (const owner of required.values()) {
      if (!known.has(ownerKey(owner)) || ids.has(owner.id)) continue;
      findings.push(
        makeFinding(VERIFIER, {
          message: `${who} の生成物 ${file} は ${owner.kind} ${owner.id} を前提にしますが、${owner.id} は実装の範囲の外です`,
          location: { file },
          suggestion: `${owner.id} を implemented に入れてから、${owners.length > 0 ? owners.map((candidate) => candidate.id).join(' / ') : 'この支えを使う側'} を入れる`,
        }),
      );
    }
  }
  return findings;
}

/**
 * 範囲の外の生成物がすでに木にあるか(落とした file だけを `exists` で聞く。消さない)。
 *
 * @param full 絞る前の全部の出力
 * @param kept 絞った後の出力
 * @param exists 木にその file があるか
 * @returns 木にある範囲の外の file ごとに 1 件(検査 ID C33)
 */
export function outOfScopePresent(full: ByFile<ScopedSection>, kept: ByFile<ScopedSection>, exists: (file: string) => boolean): Finding[] {
  const findings: Finding[] = [];
  for (const [file, sections] of full) {
    if (kept.has(file) || !exists(file)) continue;
    const owners = ownersOfSections(sections);
    const who = owners.length > 0 ? namesOf(owners) : supportNamesOf(sections);
    findings.push(
      makeFinding(VERIFIER, {
        message: `範囲の外の ${who} の生成物 ${file} が木にあります`,
        location: { file },
        suggestion: '範囲に入れるか、削除する',
      }),
    );
  }
  return findings;
}

/**
 * **`generate` と通し実行が呼ぶ唯一の入口**。印の契約 → 絞り → 頼る辺の順に行う。
 *
 * @param byFile 全 section(file → section の並び)
 * @param scope 製品の宣言
 * @param universe 持ち主の一覧
 * @param roots 製品の宣言の根(絞る側が知る根は、ここで `generationRootsOf` が作る。呼び手は作れない)
 * @returns 出す section・落とした file・報告
 * @throws {GeneratorMarkError} 印の契約を破った section があるとき(キーが無くても)
 * @throws {GenerationDependencyError} 出す section の前提が範囲の外にあるとき
 */
export function composeGenerationScope<S extends ScopedSection>(
  byFile: ByFile<S>,
  scope: ProductImplemented,
  universe: readonly ScopeOwner[],
  roots: DeclaredRoots,
): FilteredGeneration<S> {
  const filtered = filterGeneratedByScope(byFile, scope, universe, generationRootsOf(roots));
  const dependency = generationDependencyFindings(filtered.kept, scope, universe);
  if (dependency.length > 0) throw new GenerationDependencyError(dependency);
  return filtered;
}
