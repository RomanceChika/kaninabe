/**
 * 仕組みの台帳の `generated_role`(行が、実装の木に生成されるテストで実現される宣言)の読み口(Z0)。
 *
 * 規約(guarantee-spec-writing.md §生成されたテストが見張りの行):
 *   - 仕組みの台帳の test_cases の行は `implementation` か `generated_role` のどちらか 1 つだけを持つ(両方・どちらも無いは error)
 *   - `generated_role` を書けるのは仕組みの台帳だけである(製品の台帳・他の仕様種は、知らない鍵として error)
 *   - 値は役割の名前(空でない文字列)。役割が実在するか・テストを出す役割かは Z3 が見る(配置の語彙は検証器の側が持つ)
 */

import { describe, expect, it } from 'vitest';
import { SpecReporter } from '../../../../lib/model/parse-common.js';
import { parseGuaranteeCatalog } from '../../../../lib/model/guarantee/parse-guarantee.js';
import { parseTestCases } from '../../../../lib/model/parse-test-case.js';
import { YamlReader } from '../../../../lib/model/yaml-reader.js';

const VOCABULARY = { enforcer: [{ id: 'verifier' }] };

const GUARANTEE = {
  id: 'fw_wiring',
  label: '配線は見張られている',
  enforced_by: ['verifier'],
  status: 'enforced',
  canaries: ['TC-FW-WIRING-001', 'TC-FW-WIRING-002'],
  summary: '配線を見張るテストがある',
};

const IMPLEMENTED = {
  id: 'TC-FW-WIRING-001',
  type: 'unit',
  covers: ['other'],
  spec_ids: ['framework-guarantee-catalog'],
  implementation: 'legacy/spec-tools/__tests__/guarantees/wiring.test.ts::配線を見る',
};

const GENERATED = {
  id: 'TC-FW-WIRING-002',
  type: 'unit',
  covers: ['other'],
  spec_ids: ['framework-guarantee-catalog'],
  generated_role: 'lint-wiring-test',
};

type Row = Readonly<Record<string, unknown>>;

/** 仕組みの台帳(`owner: framework`)として読む。 */
function parseFramework(testCases: readonly Row[]) {
  const reporter = new SpecReporter('framework/guarantees.md');
  const data = {
    doc_type: 'guarantee_spec',
    scope: 'backend',
    id: 'framework-guarantee-catalog',
    vocabulary: VOCABULARY,
    guarantees: [GUARANTEE],
    test_cases: testCases,
  };
  return parseGuaranteeCatalog(data, reporter, { owner: 'framework' });
}

/** 製品の台帳として読む(`TC-GUAR-*` の綴りに直した行)。 */
function parseProduct(testCases: readonly Row[]) {
  const reporter = new SpecReporter('docs/specs/backend/guarantees.md');
  const data = {
    doc_type: 'guarantee_spec',
    scope: 'backend',
    id: 'guarantee-catalog',
    vocabulary: VOCABULARY,
    guarantees: [{ ...GUARANTEE, id: 'wiring', canaries: ['TC-GUAR-WIRING-001'] }],
    test_cases: testCases,
  };
  return parseGuaranteeCatalog(data, reporter);
}

describe('Z0: 仕組みの台帳の generated_role', () => {
  it('generated_role の行を読める(実装の参照は持たず、役割の名前を載せる。implementation の行はそのまま読める)', () => {
    const { value, findings } = parseFramework([IMPLEMENTED, GENERATED]);

    expect(findings).toEqual([]);
    const cases = value?.testCases ?? [];
    expect(cases).toHaveLength(2);
    expect(cases[0]?.generatedRole).toBeUndefined();
    expect(cases[0]?.implementation.file).toBe('legacy/spec-tools/__tests__/guarantees/wiring.test.ts');
    expect(cases[1]?.generatedRole).toBe('lint-wiring-test');
    expect(cases[1]?.implementation.raw).toBe('generated_role: lint-wiring-test');
  });

  it('implementation と generated_role の両方を書いた行は error にする(実現の場所が 2 つになる)', () => {
    const { findings } = parseFramework([IMPLEMENTED, { ...GENERATED, implementation: IMPLEMENTED.implementation }]);

    const both = findings.filter((finding) => finding.message.includes('implementation と generated_role の両方'));
    expect(both).toHaveLength(1);
    expect(both[0]?.message).toContain('TC-FW-WIRING-002');
  });

  it('implementation も generated_role も無い行は error にする(実現の場所が無い)', () => {
    const { generated_role: _role, ...bare } = GENERATED;
    const { findings } = parseFramework([IMPLEMENTED, bare]);

    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings.map((finding) => finding.message).join('\n')).toContain('implementation か generated_role のどちらか');
  });

  it('generated_role が空の文字列・文字列でない行は error にする', () => {
    const empty = parseFramework([IMPLEMENTED, { ...GENERATED, generated_role: '' }]);
    const listed = parseFramework([IMPLEMENTED, { ...GENERATED, generated_role: ['lint-wiring-test'] }]);

    expect(empty.findings.length).toBeGreaterThanOrEqual(1);
    expect(listed.findings.length).toBeGreaterThanOrEqual(1);
  });

  it('製品の台帳は generated_role を書けない(知らない鍵として error。仕組みの行の宣言を製品に持ち込ませない)', () => {
    const { findings } = parseProduct([
      { ...GENERATED, id: 'TC-GUAR-WIRING-001' },
    ]);

    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings.map((finding) => finding.message).join('\n')).toContain('generated_role');
  });

  it('既定の読み口(仕組みの台帳以外の仕様種)も generated_role を書けない', () => {
    const reporter = new SpecReporter('docs/specs/backend/actions/entry/submit.md');
    const root = new YamlReader({ test_cases: [{ ...GENERATED, id: 'TC-ENTRY-SUBMIT-001' }] }, '', reporter);

    parseTestCases(root, reporter);

    const messages = reporter.findings().map((finding) => finding.message).join('\n');
    expect(messages).toContain('generated_role');
  });
});
