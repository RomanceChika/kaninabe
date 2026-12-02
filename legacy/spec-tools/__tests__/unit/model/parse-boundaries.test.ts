/**
 * `boundaries`(順序のある比較の境界の行。ADR-0020)の読み取り。
 * 置き場は state_spec の events[] と access_spec の creates / writes / deletes / reads。
 * 構造だけを見る(行が式に合うかは V27 の単体テスト)。欠けた欄は落とさず持ち上げる。
 */

import { describe, expect, it } from 'vitest';
import { parseAccessSpec } from '../../../lib/model/parse-access.js';
import { parseStateSpecs } from '../../../lib/model/parse-state.js';
import { findByMessage } from './_helpers.js';

const STATES = 'docs/specs/domain/loan/states.md';
const ACCESS = 'docs/specs/domain/loan/access.md';

const ROW = { left: 'now', right: 'loan.due_at', before: false, at: false, after: true, note: '期限ちょうどはまだ延滞ではない' };

function machine(event: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return {
    doc_type: 'state_spec',
    state_machine: 'loan',
    states: [{ id: 'open' }, { id: 'overdue' }],
    initial: 'open',
    final: ['overdue'],
    events: [{ id: 'report', from: ['open'], to: 'overdue', by: ['librarian'], guard: 'now > loan.due_at', ...event }],
  };
}

function access(extra: Readonly<Record<string, unknown>>): Record<string, unknown> {
  return { doc_type: 'access_spec', entity: 'loan', reads: [{ by: 'librarian', scope: 'all' }], ...extra };
}

describe('state_spec の events[].boundaries', () => {
  it('行を読み、真偽と out_of_range と step を型のまま持ち上げる', () => {
    const rows = [ROW, { left: 'claim.total_amount', right: 0, before: 'out_of_range', at: false, after: true, note: 'n', step: 0.5 }];
    const result = parseStateSpecs(machine({ boundaries: rows }), STATES);

    expect(result.findings).toHaveLength(0);
    const parsed = result.value?.[0]?.events[0]?.boundaries;
    expect(parsed).toHaveLength(2);
    expect(parsed?.[0]).toMatchObject({ left: 'now', right: 'loan.due_at', before: false, at: false, after: true });
    expect(parsed?.[1]).toMatchObject({ right: '0', before: 'out_of_range', step: 0.5 });
  });

  it('書いていなければ boundaries のキーそのものを持たない', () => {
    const event = parseStateSpecs(machine({}), STATES).value?.[0]?.events[0];
    expect(event).toBeDefined();
    expect(event).not.toHaveProperty('boundaries');
  });

  it('欠けた before / at / after / note は落とさず持ち上げる(V27 が名指す)', () => {
    const result = parseStateSpecs(machine({ boundaries: [{ left: 'now', right: 'loan.due_at', before: false }] }), STATES);

    expect(result.findings).toHaveLength(0);
    const row = result.value?.[0]?.events[0]?.boundaries?.[0];
    expect(row).toMatchObject({ before: false });
    expect(row).not.toHaveProperty('at');
    expect(row).not.toHaveProperty('note');
  });

  it('知らないキー・読めない型・両辺の欠落は違反にし、その行は載せない', () => {
    const unknown = parseStateSpecs(machine({ boundaries: [{ ...ROW, operator: '>' }] }), STATES);
    expect(findByMessage(unknown.findings, 'operator は書けません').severity).toBe('error');

    const badOutcome = parseStateSpecs(machine({ boundaries: [{ ...ROW, at: 'maybe' }] }), STATES);
    expect(findByMessage(badOutcome.findings, 'at は true / false / out_of_range で書きます').location.pointer).toContain('boundaries[0].at');

    const noLeft = parseStateSpecs(machine({ boundaries: [{ right: 'loan.due_at' }] }), STATES);
    expect(findByMessage(noLeft.findings, 'left がありません').severity).toBe('error');
    expect(noLeft.value?.[0]?.events[0]).not.toHaveProperty('boundaries');
  });
});

describe('access_spec の creates / writes / deletes / reads の boundaries', () => {
  it('4 つの置き場のどれでも行を読む', () => {
    const result = parseAccessSpec(
      access({
        reads: [{ by: 'librarian', scope: 'all', when: 'now > loan.due_at', boundaries: [ROW] }],
        creates: [{ by: 'librarian', when: 'now > loan.due_at', boundaries: [ROW] }],
        writes: [{ by: 'librarian', fields: ['note'], when: 'now > loan.due_at', boundaries: [ROW] }],
        deletes: [{ by: 'librarian', when: 'now > loan.due_at', boundaries: [ROW] }],
      }),
      ACCESS,
    );

    expect(result.findings).toHaveLength(0);
    expect(result.value?.reads[0]?.boundaries).toHaveLength(1);
    expect(result.value?.creates[0]?.boundaries).toHaveLength(1);
    expect(result.value?.writes[0]?.boundaries).toHaveLength(1);
    expect(result.value?.deletes[0]?.boundaries).toHaveLength(1);
  });

  it('書いていなければキーを持たない', () => {
    const result = parseAccessSpec(access({ deletes: [{ by: 'librarian', when: 'now > loan.due_at' }] }), ACCESS);
    expect(result.value?.deletes[0]).not.toHaveProperty('boundaries');
  });

  it('置き場に無い規則(fields_hidden)には書けない', () => {
    const result = parseAccessSpec(access({ fields_hidden: [{ field: 'note', from: ['x'], boundaries: [ROW] }] }), ACCESS);
    expect(findByMessage(result.findings, 'boundaries は書けません').severity).toBe('error');
  });
});
