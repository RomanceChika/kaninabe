/**
 * 生成セクションの範囲の印の契約(`generate` がキーの有無に関わらず常に見る。検査 ID は付けない)。
 *
 * 守らせるのは次の形である。違反は**生成器の誤り**で、検査器の判定の不足(`GeneratorPreconditionError`。「検査 N が先に止めるはず」と言う)とは
 * 別の種類(`GeneratorMarkError`)として、file を名指して止める。
 *   - 実装の木(`roots.app`)のうち、絞らない木の外の file: 全部の section が印を持つ。持ち主が空の `owned` は無い。
 *     1 つの file の section は、同じ印の形・同じ持ち主の集合を持つ(並びは問わない)
 *   - 絞らない木(仕様の側・本・`roots.generated`・migration ほか、製品が宣言した根)の file: 印を持たない(絞らない木に、絞る印を付けない)
 *   - 実装の木を持たない製品(`roots.app` が無い): 何も見ない
 *
 * **分類の順序(1 か所)**: file の扱いは**置き場ではなく役割**で決める。宣言した絞らない木の根の下の file は、その根が実装の木の中にあっても、先に
 * その役割の file(全部残す・印を持たない)と決まり、実装の木の規則(全 section に印)は**その残りだけ**に当てる。`roots.generated` が実装の木の中にあって
 * 絞らないのと同じ順序で、migration の根・仕様の根などを実装の木の中に宣言した製品も同じに扱う。
 */

import type { GeneratedScope, ScopeOwner } from '../kernel/scope-owner.js';
import { UNTOUCHED_ROOT_NAMES } from '../model/product/types.js';

/** 印を持てる section(`FileSection` の `scope` 欄だけを見る)。 */
export interface ScopedSection {
  readonly scope?: GeneratedScope;
}

/** 絞る側が知る根(製品の宣言から)。 */
export interface GenerationRoots {
  /** 実装の木。実装の木を持たない製品は null。 */
  readonly app: string | null;
  /** 生成物の根(実装の木の中にあっても絞らない)。 */
  readonly generated: string;
  /**
   * そのほかの絞らない木の根(仕様の側・本・migration など。実装の木の中にあっても、その役割が先に決まり、絞らず、印を持たない)。
   * 省略できない(省略を許すと、位置だけで決める古い規則に戻る呼び手が作れる)。作る口は `generationRootsOf` だけで、呼ぶのは `composeGenerationScope`(唯一の入口)。
   */
  readonly untouched: readonly string[];
}

/** `generationRootsOf` が読む、製品の宣言の根。 */
export interface DeclaredRoots {
  readonly app: string | null;
  readonly generated: string;
  readonly specs: string;
  readonly book: string;
  readonly migrations: string;
  readonly knowledge: string | null;
  readonly previews: string | null;
}

/**
 * 製品の宣言の根から、絞る側が知る根を作る(`generate` の CLI の 1 か所。絞らない木は、宣言された根の全部)。
 *
 * @param roots 製品の宣言の根
 */
export function generationRootsOf(roots: DeclaredRoots): GenerationRoots {
  const untouched = UNTOUCHED_ROOT_NAMES.map((name) => roots[name]).filter((root): root is string => root !== null);
  return { app: roots.app, generated: roots.generated, untouched };
}

/** 印の誤り 1 件(どの file の、何が)。 */
export interface MarkProblem {
  readonly file: string;
  readonly reason: string;
}

/** 生成器が範囲の印の契約を破った(付け忘れ・付けてはいけない木への印・混在)。 */
export class GeneratorMarkError extends Error {
  readonly problems: readonly MarkProblem[];

  constructor(problems: readonly MarkProblem[]) {
    super(
      `生成器の印の誤りです(生成器が付ける範囲の印 ownedBy / supportFor / ownerless の契約に反しています。生成器を直してください):\n${problems
        .map((problem) => `  - ${problem.file}: ${problem.reason}`)
        .join('\n')}`,
    );
    this.name = 'GeneratorMarkError';
    this.problems = problems;
  }
}

/** 持ち主の鍵(種類と id で 1 つ)。 */
export const ownerKey = (owner: ScopeOwner): string => `${owner.kind}\u0000${owner.id}`;

const within = (file: string, dir: string): boolean => file.startsWith(`${dir}/`);

/** その file が、絞る対象の木(実装の木のうち、絞らない木の根の外)か。絞らない木かどうかを先に決める(ヘッダの順序)。 */
export function inScopedTree(file: string, roots: GenerationRoots): boolean {
  if (roots.app === null || !within(file, roots.app)) return false;
  return ![roots.generated, ...roots.untouched].some((root) => within(file, root));
}

/** 印の形(持ち主の集合・使う側の鍵の集合まで含めた比較用の署名)。 */
function signatureOf(scope: GeneratedScope | undefined): string {
  if (scope === undefined) return 'none';
  const requires = (owners: readonly ScopeOwner[] | undefined): string => (owners ?? []).map(ownerKey).sort().join('|');
  if ('owned' in scope) return `owned:${scope.owned.map(ownerKey).sort().join('|')};requires:${requires(scope.requires)}`;
  if ('supports' in scope) return `supports:${scope.supports.map((key) => `${key.kind}/${key.id ?? ''}`).sort().join('|')};requires:${requires(scope.requires)}`;
  return 'ownerless';
}

/**
 * 印の契約を全 file に見て、違反があれば全部をまとめて throw する(最初の 1 つで止めない)。
 *
 * @param byFile file → section の並び
 * @param roots 根
 * @throws {GeneratorMarkError} 1 件でも違反があるとき
 */
export function assertMarkContract(byFile: ReadonlyMap<string, readonly ScopedSection[]>, roots: GenerationRoots): void {
  if (roots.app === null) return;
  const problems: MarkProblem[] = [];
  for (const [file, sections] of byFile) {
    if (!inScopedTree(file, roots)) {
      if (sections.some((section) => section.scope !== undefined)) {
        problems.push({ file, reason: '絞らない木(仕様の側・本・生成物の根・migration ほか宣言した根)の file に範囲の印が付いています' });
      }
      continue;
    }
    if (sections.some((section) => section.scope === undefined)) {
      problems.push({ file, reason: '印の無い section があります(ownedBy / supportFor / ownerless のどれかを付ける)' });
    } else if (sections.some((section) => section.scope !== undefined && 'owned' in section.scope && section.scope.owned.length === 0)) {
      problems.push({ file, reason: '持ち主が空の owned があります' });
    } else if (new Set(sections.map((section) => signatureOf(section.scope))).size > 1) {
      problems.push({ file, reason: '1 つの file に、印の形か持ち主の違う section が混ざっています' });
    }
  }
  if (problems.length > 0) throw new GeneratorMarkError(problems);
}
