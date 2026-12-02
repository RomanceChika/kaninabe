/**
 * 保証 fw_boundary_rows_checked の見張り: 順序のある比較の演算子を取り違えた式は、書いた意図(`boundaries` の行)と合わず V27 が止める。
 * 検査の表(4 つの形・8 つの下位の検査の全部)は `unit/verify/verifiers/v27-boundary-rows.test.ts` が持ち、ここは台帳の見張りとして最小の一対を固定する。
 */

import { describe, expect, it } from 'vitest';
import { createGuardServices } from '../../lib/guard/services.js';
import type { BoundaryRow } from '../../lib/model/types.js';
import { boundaryRowsVerifier } from '../../lib/verify/verifiers/v27-boundary-rows.js';
import { aggregate, entitySpec, event, field, loc, machine, specModel } from '../helpers/model-builder-v8plus.js';
import { TEST_ROOTS } from '../helpers/product-roots.js';
import { NO_DOMAIN_INPUTS } from '../helpers/verify-inputs.js';

/** 期限ちょうどは延滞ではない、という意図の行(before / at / after は false / false / true)。 */
const OVERDUE_ROW: BoundaryRow = {
  left: 'now',
  right: 'loan.due_at',
  before: false,
  at: false,
  after: true,
  note: '期限ちょうどはまだ延滞ではない',
  location: loc('docs/specs/domain/loan/states.md'),
};

function verify(guard: string, at = false) {
  const report = { ...event({ id: 'report', from: ['open'], to: 'overdue', guard }), boundaries: [{ ...OVERDUE_ROW, at }] };
  const model = specModel({
    aggregates: [
      aggregate({
        name: 'loan',
        entity: entitySpec('loan', [field('due_at', { kind: 'datetime' })]),
        stateMachines: [machine({ machine: 'loan', states: ['open', 'overdue'], events: [report] })],
      }),
    ],
  });
  return boundaryRowsVerifier.verify(model, { guards: createGuardServices(), roots: TEST_ROOTS, ...NO_DOMAIN_INPUTS });
}

describe('順序のある比較の境界の行(V27)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-BOUNDARY-001
  it('意図の行と合う式は通り、演算子を取り違えた式は止まる', () => {
    expect(verify('now > loan.due_at')).toEqual([]);
    const findings = verify('now >= loan.due_at');
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ verifier: 'V27', severity: 'error', counterexample: { check: 'mismatch' } });
  });

  // @spec framework-guarantee-catalog @tc TC-FW-BOUNDARY-002
  it('文面は演算子も式の字面も評価した値も引用しないので、どの演算子の取り違えでも同じ点は同じ文面になる', () => {
    const strictWrongAt = verify('now > loan.due_at', true);
    const looseWrongAt = verify('now >= loan.due_at', false);
    expect(strictWrongAt).toHaveLength(1);
    expect(looseWrongAt).toHaveLength(1);
    expect(strictWrongAt[0]?.message).not.toMatch(/[<>=]/u);
    expect(looseWrongAt[0]?.message).toBe(strictWrongAt[0]?.message);
  });
});
