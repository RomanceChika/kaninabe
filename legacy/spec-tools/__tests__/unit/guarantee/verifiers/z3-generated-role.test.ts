/**
 * Z3 の generated_role の行(仕組みの台帳の行が、実装の木に生成されるテストで実現される宣言)のテスト。
 *
 * 規約(guarantee-spec-writing.md §生成されたテストが見張りの行):
 *   - 役割は配置の語彙にある「キーを持たない生成テストの役割」でなければならない(未知・テストを出さない役割は error)
 *   - 仕組みの根のテストが、その行の id を持ってはならない(実現の場所が 2 つになる。製品の verify が根をまたいだ重複で落ちる)
 *   - 役割のファイルが実装の木に出ているときは、その id を**ちょうど 1 回**持つ(無い・重複・別のファイルにある、は error)
 *   - 役割のファイルが出ていない(実装の木が無い・`implemented: []`・このリポジトリのデモ)ときは、ファイル無しで満たされる(error にしない)
 */

import { describe, expect, it } from 'vitest';
import { verifyFrameworkGuarantees } from '../../../../lib/guarantee/verifiers/z3-framework-scan.js';
import type { FrameworkLedgerLoad } from '../../../../lib/model/guarantee/framework-loader.js';
import type { FrameworkScan } from '../../../../lib/testcase/types-scan-framework.js';
import { buildTcRegistry } from '../../../../lib/testcase/registry.js';
import { collectTcEntries } from '../../../../lib/spec-index/sources.js';
import { KEYLESS_GENERATED_TEST_ROLES, LAYOUT_ROLES, layoutPath } from '../../../../lib/model/product/layout.js';
import { NEXTJS_LAYOUT } from '../../../../lib/targets/nextjs/layout.js';
import { annotation, scanResult, testBlock } from '../../../helpers/trace-builder.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { frameworkGuaranteeModel, frameworkTestCase, guarantee, guaranteeModel } from '../../../helpers/guarantee-builder.js';

const FW_FILE = 'framework/runtime/src/domain/engine/__tests__/fire.test.ts';
const FW_TC = 'TC-FW-ENGINE-001';
const FW_NAME = '許可なしでは遷移しない';
const GEN_TC = 'TC-FW-WIRING-007';
const PLACEMENT = { layout: NEXTJS_LAYOUT, roots: TEST_ROOTS };
const ROLE_FILE = layoutPath(NEXTJS_LAYOUT, TEST_ROOTS.app, 'lint-wiring-test') ?? 'ロールの置き場が解決できません';

/** 台帳(実装の行 1 件 + generated_role の行 1 件)。 */
function ledger(role = 'lint-wiring-test'): FrameworkLedgerLoad {
  const generated = {
    ...frameworkTestCase(GEN_TC),
    generatedRole: role,
    implementation: { raw: `generated_role: ${role}`, file: '', testName: '' },
  };
  const model = frameworkGuaranteeModel([guarantee('fw_engine', { canaries: [FW_TC, GEN_TC] })], {
    testCases: [frameworkTestCase(FW_TC, `${FW_FILE}::${FW_NAME}`), generated],
  });
  return { state: 'loaded', model, findings: [] };
}

/** 健全な仕組みの走査(generated_role の行の id は持たない)。 */
function fwScan(extra: Partial<FrameworkScan> = {}): FrameworkScan {
  return {
    state: { state: 'scanned' },
    testFiles: [FW_FILE],
    annotations: [annotation({ tcId: FW_TC, file: FW_FILE, testName: FW_NAME })],
    halfTags: [],
    eachTags: [],
    testBlocks: [testBlock({ file: FW_FILE, tcId: FW_TC })],
    assertionHelpers: [],
    ...extra,
  };
}

/** 製品の木の走査(役割のファイルが出ている・出ていないを選ぶ)。 */
function product(files: readonly string[], carried: readonly { readonly file: string; readonly line?: number }[]) {
  return scanResult({
    testFiles: files,
    annotations: carried.map((place) => annotation({ tcId: GEN_TC, file: place.file, line: place.line ?? 5 })),
  });
}

/** Z3 を走らせる。 */
function run(
  fw: FrameworkLedgerLoad,
  scan: FrameworkScan,
  tests = scanResult({ available: false }),
  placement: typeof PLACEMENT | undefined = PLACEMENT,
) {
  const registry = buildTcRegistry(
    collectTcEntries({ guarantees: guaranteeModel([], { available: false }), frameworkGuarantees: fw.state === 'loaded' ? fw.model : null }),
  );
  return verifyFrameworkGuarantees(registry, { ...tests, framework: scan }, fw, placement);
}

describe('Z3 generated_role の行', () => {
  it('役割のファイルが出ていて、id をちょうど 1 回持つなら通る(仕組みの根にはその id が無い)', () => {
    expect(run(ledger(), fwScan(), product([ROLE_FILE], [{ file: ROLE_FILE }]))).toEqual([]);
  });

  it('役割のファイルが出ていないとき(実装の木が無い・デモ)は、ファイル無しで満たされる(実装が無いとは言わない)', () => {
    expect(run(ledger(), fwScan(), scanResult({ available: false }))).toEqual([]);
    expect(run(ledger(), fwScan(), product(['app/src/other.test.ts'], []))).toEqual([]);
  });

  it('配置を渡していない呼び手(単体テスト)でも、実装の行の突合は崩れず、generated_role の行は出ていない扱いになる', () => {
    expect(run(ledger(), fwScan(), scanResult({ available: false }), undefined)).toEqual([]);
  });

  it('未知の役割は error(役割の名前を言う)', () => {
    const findings = run(ledger('no-such-role'), fwScan());

    expect(findings).toHaveLength(1);
    expect(findings[0]?.verifier).toBe('Z3');
    expect(findings[0]?.message).toContain(GEN_TC);
    expect(findings[0]?.message).toContain('no-such-role');
  });

  it('配置の語彙にあってもテストを出す役割でない(キーを持つ・手書きの置き場)なら error', () => {
    const keyed = run(ledger('operation-test'), fwScan());
    const notTest = run(ledger('source-root'), fwScan());

    expect(keyed).toHaveLength(1);
    expect(keyed[0]?.message).toContain('operation-test');
    expect(notTest).toHaveLength(1);
    expect(notTest[0]?.message).toContain('source-root');
  });

  it('仕組みの根のテストがその行の id を持っていたら error(実現の場所が 2 つになる)', () => {
    const scan = fwScan({
      annotations: [
        annotation({ tcId: FW_TC, file: FW_FILE, testName: FW_NAME }),
        annotation({ tcId: GEN_TC, file: FW_FILE, testName: '別の名前', line: 30 }),
      ],
      testBlocks: [testBlock({ file: FW_FILE, tcId: FW_TC }), testBlock({ file: FW_FILE, tcId: GEN_TC, line: 30 })],
    });

    const findings = run(ledger(), scan, product([ROLE_FILE], [{ file: ROLE_FILE }]));

    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings.some((finding) => finding.message.includes(GEN_TC) && finding.message.includes('generated_role'))).toBe(true);
  });

  it('役割のファイルが出ているのに id が無ければ error(生成物が注釈を落とした)', () => {
    const findings = run(ledger(), fwScan(), product([ROLE_FILE], []));

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain(GEN_TC);
    expect(findings[0]?.message).toContain(ROLE_FILE);
  });

  it('役割のファイルに id が 2 回あれば error(重複)', () => {
    const findings = run(ledger(), fwScan(), product([ROLE_FILE], [{ file: ROLE_FILE, line: 5 }, { file: ROLE_FILE, line: 9 }]));

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('複数');
  });

  it('id が役割のファイルでない別のテストにあれば error(出ていないときも、別のファイルが持っていたら)', () => {
    const other = 'app/src/operation/__tests__/other.test.ts';

    const emitted = run(ledger(), fwScan(), product([ROLE_FILE, other], [{ file: ROLE_FILE }, { file: other }]));
    const notEmitted = run(ledger(), fwScan(), product([other], [{ file: other }]));

    expect(emitted.length).toBeGreaterThanOrEqual(1);
    expect(notEmitted).toHaveLength(1);
    expect(notEmitted[0]?.counterexample?.places).toContain(other);
  });

  it('名指せる役割の一覧は、配置の宣言と一致する(生成物・キー無し・A6 が読む役割がすべて載り、載っている役割はすべてそうである)', () => {
    const keyless = LAYOUT_ROLES.filter((role) => {
      const decl = NEXTJS_LAYOUT[role];
      return decl?.origin === 'generated' && decl.multiplicity.key === 'none' && decl.access.readers.includes('A6');
    });

    expect([...KEYLESS_GENERATED_TEST_ROLES].sort()).toEqual([...keyless].sort());
  });
});
