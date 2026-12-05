/**
 * 題材 `library` の、サインインが作る利用者の行(ADR-0024)—— 作成の入口の宣言(H1・J2・A10・R2)の**効き目の証明**。
 *
 * 無改変の題材は、`auth.md` の `no_patron_after_desk` の行が `runs: [patron.create]` を持ち、actions の README の `scans` が
 * 同じ id の行を持つ。fixture 本体は書き換えず、`verifySample` が一時ツリーの写しを 1 か所だけ壊して本物の
 * `runAllVerifications` を通す(生成と型検査はしない軽い入口)。1 つの `it` で 1 か所だけを壊す。
 */

import { describe, expect, it } from 'vitest';
import { verifySample } from './harness.js';
import type { Finding } from '../../lib/kernel/finding.js';

const AUTH = 'docs/specs/backend/auth.md';
const README = 'docs/specs/backend/actions/README.md';
const RUNS_LINE = '    runs: [patron.create]\n';
const SCANS_BLOCK = '  - event: patron.create\n    implementation: app/src/operation/patron/create.ts\n';

/** その検査 ID の error(`message`)。 */
function errorsOf(findings: readonly Finding[], id: string): readonly string[] {
  return findings.filter((finding) => finding.verifier === id && finding.severity === 'error').map((finding) => finding.message);
}

/** 本文の 1 か所を置き換える書き換え(置き換えが効かなければ harness が throw する)。 */
function replace(from: string, to: string): (text: string) => string {
  return (text) => text.replace(from, to);
}

/** README の scans の行を外す書き換え(キーは空の並びで残す)。 */
function withoutScans(text: string): string {
  return text.replace(SCANS_BLOCK, '').replace('scans:\n', 'scans: []\n');
}

describe('library: サインインが作る利用者の行(作成の runs と scans)', () => {
  it('無改変の題材は、runs と scans の組で通す(H1・J2・A10・R2 が 0 件)', async () => {
    const findings = await verifySample('library');

    for (const id of ['H1', 'J2', 'A10', 'R2']) expect(errorsOf(findings, id)).toEqual([]);
  });

  it('決定表の行から runs を外すと、scans の行の発火元が無いとして J2 が鳴る', async () => {
    const findings = await verifySample('library', { [AUTH]: replace(RUNS_LINE, '') });

    expect(errorsOf(findings, 'J2')).toEqual([expect.stringContaining('patron.create')]);
    expect(errorsOf(findings, 'H1')).toEqual([]);
  });

  it('scans の行を外すと、入口の無い内部実行の作成として A10 が鳴る', async () => {
    const findings = await verifySample('library', { [README]: withoutScans });

    expect(errorsOf(findings, 'A10')).toEqual([expect.stringContaining('patron.create')]);
  });

  it('主語の軸がカードを持つ行の runs に利用者の作成を書くと、その行を名指して H1 が鳴る', async () => {
    const findings = await verifySample('library', { [AUTH]: replace('  - id: card_valid\n    card: valid\n', '  - id: card_valid\n    card: valid\n    runs: [patron.create]\n') });
    const named = errorsOf(findings, 'H1').filter((message) => message.includes('card_valid'));

    expect(named).toHaveLength(1);
    expect(named[0]).toContain('patron.create');
    expect(named[0]).toContain('none');
  });

  it('入口の宣言を全部外すと、利用者の作成が決める司書の欄を R2 が止める(claim の欄も作成の経路に数える)', async () => {
    const findings = await verifySample('library', {
      [AUTH]: replace(RUNS_LINE, ''),
      [README]: withoutScans,
    });

    expect(errorsOf(findings, 'R2')).toEqual([expect.stringContaining('patron.is_librarian')]);
  });
});
