/**
 * Z3 の `generated_role` の行(仕組みの台帳の行が、実装の木に生成されるテストで実現される宣言)の突合。
 *
 * 仕組みの台帳の行は、`implementation`(仕組みの根のテストの参照)か `generated_role`(置き場の配置の役割の名前)のどちらかで実現を宣言する。
 * 生成されるテストが実現する行を `implementation` にすると、同じ id が仕組みの根のテスト(生成器の出力を確かめる側)と製品の木の生成テストの両方に現れ、
 * 製品の verify で根をまたぐ重複になる。`generated_role` の行はその id を**製品の木の生成テストにだけ**置く。見るのは 3 つ。
 *   1. 役割: 配置の語彙にある「キーを持たない生成テストの役割」であること(未知・テストを出さない・キーを持つ役割は error)。
 *   2. 仕組みの根: どのテストもその id を持たないこと(実現の場所が 2 つになる)。
 *   3. 製品の木: 役割のファイルが出ているなら、その id をちょうど 1 回持つこと(無い・複数・別のテストにある、は error)。
 *      「出ている」は、役割のファイルが製品の木の走査にあるかで決める(生成器の条件から推さない)。無ければ(実装の木が無い・`implemented` が空・このリポジトリのデモ・generate を回していない木)
 *      ファイル無しで満たされ、「実装が無い」とは言わない。消した・古いままの生成物は generate の鮮度の検査(`--check`)が赤にする。
 */

import { makeFinding, type Finding } from '../../kernel/finding.js';
import type { SourceLocation } from '../../kernel/source-location.js';
import type { TcRegistry, TcRegistryEntry, TestAnnotation } from '../../testcase/types.js';
import type { FrameworkScan, ScanWithFramework } from '../../testcase/index.js';
import { generatedRoleOf, ownerOf } from '../../testcase/index.js';
import { KEYLESS_GENERATED_TEST_ROLES, LAYOUT_ROLES, layoutPath, type ProductLayout } from '../../model/product/layout.js';
import type { ProductRoots } from '../../model/product/types.js';

const VERIFIER_ID = 'Z3';

/** 役割のファイルが製品の木のどこに出るかを引く材料(後段の配置と、製品の実装の木の根)。 */
export interface GeneratedRolePlacement {
  readonly layout: ProductLayout;
  readonly roots: Pick<ProductRoots, 'app'>;
}

/** 仕組みの台帳の行のうち、`generated_role` を書いたもの。 */
function roleEntries(registry: TcRegistry): { readonly entry: TcRegistryEntry; readonly role: string }[] {
  return registry.entries.flatMap((entry) => {
    const role = generatedRoleOf(entry);
    return ownerOf(entry) === 'framework' && role !== null ? [{ entry, role }] : [];
  });
}

/** 役割の名前が、キーを持たない生成テストの役割か。 */
function isKeylessTestRole(role: string): role is (typeof KEYLESS_GENERATED_TEST_ROLES)[number] {
  return (KEYLESS_GENERATED_TEST_ROLES as readonly string[]).includes(role);
}

/**
 * 役割の形(走査に依らない)。`generated_role` の名前が、キーを持たない生成テストの役割でなければ error。
 *
 * @param entry 仕組みの台帳の行
 * @returns 違反(役割が正しければ空。`generated_role` を書いていない行も空)
 */
export function generatedRoleShapeFindings(entry: TcRegistryEntry): Finding[] {
  const role = generatedRoleOf(entry);
  if (role === null || isKeylessTestRole(role)) return [];
  const known = (LAYOUT_ROLES as readonly string[]).includes(role);
  return [
    makeFinding(VERIFIER_ID, {
      message: known
        ? `${entry.tcId} の generated_role ${role} は、キーを持つ・テストを出さない役割です(実装の木に高々 1 つのテストファイルを出す役割だけを名指せます)`
        : `${entry.tcId} の generated_role ${role} は配置の語彙にない役割です`,
      location: entry.location,
      suggestion: `generated_role に書けるのは ${KEYLESS_GENERATED_TEST_ROLES.join(' / ')} のどれか(置き場の配置のキーを持たない生成テストの役割)`,
      counterexample: { test_case: entry.tcId, role },
    }),
  ];
}

/** 注釈の場所の列(`file:line` を `, ` でつなぐ)。 */
function placesOf(annotations: readonly TestAnnotation[]): string {
  return annotations.map((annotation) => `${annotation.file}:${annotation.line}`).join(', ');
}

/** 1 行分の指摘を作る。 */
function finding(entry: TcRegistryEntry, role: string, message: string, suggestion: string, places: string): Finding {
  const location: SourceLocation = entry.location;
  return makeFinding(VERIFIER_ID, { message, location, suggestion, counterexample: { test_case: entry.tcId, role, places } });
}

/**
 * `generated_role` の行を、仕組みの根の走査と製品の木の走査に突き合わせる(役割が正しい行だけ。形の違反は `generatedRoleShapeFindings` が言う)。
 *
 * @param registry テストケース ID 台帳
 * @param tests 製品の木の走査(注釈とテストファイルの一覧)
 * @param framework 仕組みの根の走査(読めたもの)
 * @param placement 役割のファイルの置き場を引く材料。省略は「出ていない」扱い(単体テスト用 — CLI は必ず渡す)
 * @returns 違反のリスト
 */
export function generatedRoleTraceFindings(
  registry: TcRegistry,
  tests: ScanWithFramework,
  framework: FrameworkScan,
  placement: GeneratedRolePlacement | undefined,
): Finding[] {
  return roleEntries(registry).flatMap(({ entry, role }) => {
    if (!isKeylessTestRole(role)) return [];
    const inFramework = framework.annotations.filter((annotation) => annotation.tcId === entry.tcId);
    const carriers = tests.available ? tests.annotations.filter((annotation) => annotation.tcId === entry.tcId) : [];
    const file = placement === undefined ? null : layoutPath(placement.layout, placement.roots.app, role);
    const emitted = file !== null && tests.available && tests.testFiles.includes(file);
    return [...inFrameworkFindings(entry, role, inFramework), ...inProductFindings(entry, role, emitted ? file : null, carriers)];
  });
}

/** 仕組みの根のテストがその id を持つ(実現の場所が 2 つになる)。 */
function inFrameworkFindings(entry: TcRegistryEntry, role: string, annotations: readonly TestAnnotation[]): Finding[] {
  if (annotations.length === 0) return [];
  return [
    finding(
      entry,
      role,
      `${entry.tcId} は generated_role の行なのに、仕組みの根のテストが "@tc ${entry.tcId}" を持っています(実現の場所が 2 つになり、製品の verify で根をまたぐ重複になります)`,
      'generated_role の行の id は製品の木の生成テストにだけ置く。仕組みの根のテストには別の行(implementation)と別の id を振る',
      placesOf(annotations),
    ),
  ];
}

/** 製品の木の側: 役割のファイルが出ていれば id をちょうど 1 回持つ。出ていなければ、どのテストも持たない。 */
function inProductFindings(entry: TcRegistryEntry, role: string, emittedAt: string | null, carriers: readonly TestAnnotation[]): Finding[] {
  const elsewhere = carriers.filter((annotation) => annotation.file !== emittedAt);
  const findings: Finding[] = [];
  if (elsewhere.length > 0) {
    findings.push(
      finding(
        entry,
        role,
        `"@tc ${entry.tcId}" は generated_role: ${role} の行の id なのに、役割のファイルでないテストが持っています`,
        emittedAt === null
          ? `役割のファイルは出ていないので、この id を持つテストは無いはずである。別の id に直す(${role} を出す生成器の出力にだけこの id を置く)`
          : `${emittedAt} だけがこの id を持つ。別のテストの注釈を別の id に直す`,
        placesOf(elsewhere),
      ),
    );
  }
  if (emittedAt === null) return findings;
  const inRole = carriers.filter((annotation) => annotation.file === emittedAt);
  if (inRole.length === 0) {
    findings.push(
      finding(
        entry,
        role,
        `${entry.tcId} の generated_role: ${role} のファイル ${emittedAt} が "@tc ${entry.tcId}" を持っていません`,
        `${role} を出す生成器が、この id の注釈を \`it\` の直前の行に出す`,
        emittedAt,
      ),
    );
  } else if (inRole.length > 1) {
    findings.push(
      finding(
        entry,
        role,
        `"@tc ${entry.tcId}" が generated_role: ${role} のファイル内の複数のテストに付いています`,
        `生成器の出力が持つこの id の注釈は 1 つにする`,
        placesOf(inRole),
      ),
    );
  }
  return findings;
}
