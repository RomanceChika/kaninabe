/**
 * X1(アダプタの閉世界)の user_sync の拡張(ADR-0025)のユニットテスト。
 *
 * 規約網羅(external-spec-writing.md §検証 X1 (c)):
 *   - `user_sync` の行のアダプタは `port`(書き込みの口 `issue`)と `reconcile_port`(`find` / `revoke`)の **2 つの IF** を実装する
 *     (どちらの名前もアダプタのファイルに現れる)
 *   - **どちらの方式(external_key / reconcile)でも** `find` と `revoke` を持つ
 *   - `find` の戻りは `found` / `absent` / `indeterminate` の 3 値(`kind` のリテラルの和をインラインで書く)
 *
 * 実ファイルを一時ディレクトリに置いて回す(x6 のテストと同じ流儀)。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyAdapterClosedWorld } from '../../../../lib/external/verifiers/x1-adapter-closed-world.js';
import { aggregate, entitySpec, specModel } from '../../../helpers/model-builder.js';
import { externalCatalog, userSyncIntegration } from '../../../helpers/external-builder.js';
import type { UserSyncOpts } from '../../../helpers/external-builder.js';
import { dataTableModel } from '../../../helpers/data-builder.js';
import { TEST_LAYOUT } from '../../../helpers/platform.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { loadedInput } from '../../../helpers/verify-inputs.js';

const ADAPTER = 'app/src/infrastructure/discord/webhook.ts';
const FIND_OUTCOME = "Promise<{ kind: 'found'; code: string } | { kind: 'absent' } | { kind: 'indeterminate' }>";
const ISSUE_OUTCOME = "Promise<{ kind: 'issued'; code: string } | { kind: 'rejected' } | { kind: 'unknown' }>";

/** アダプタのソース(健全な形が既定)。 */
function adapter(
  init: { readonly implementsClause?: string; readonly find?: string | null; readonly revoke?: boolean } = {},
): string {
  const find = init.find === undefined ? FIND_OUTCOME : init.find;
  return [
    `export class RoomPassAdapter ${init.implementsClause ?? 'implements RoomPassIssuer, RoomPassReconciler'} {`,
    `  async issue(reservationId: string, idempotencyKey: string): ${ISSUE_OUTCOME} { return send(reservationId, idempotencyKey); }`,
    ...(find === null ? [] : [`  async find(reservationId: string): ${find} { return lookup(reservationId); }`]),
    ...(init.revoke === false ? [] : ['  async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }']),
    '}',
  ].join('\n');
}

let root = '';

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'x1-user-sync-'));
  mkdirSync(path.join(root, 'app/src/infrastructure/discord'), { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

/** 検証して、この連携についての違反の文を返す。 */
function messages(body: string, opts: UserSyncOpts = {}): readonly string[] {
  writeFileSync(path.join(root, ADAPTER), body);
  const base = externalCatalog([userSyncIntegration('room_pass_access', opts)]);
  return verifyAdapterClosedWorld({
    roots: TEST_ROOTS,
    layout: TEST_LAYOUT,
    domain: specModel([aggregate('room_pass', { entity: entitySpec('room_pass') })]),
    dataTables: loadedInput(dataTableModel([])),
    catalog: base,
    repoRoot: root,
  })
    .filter((finding) => finding.verifier === 'X1' && finding.message.includes('room_pass_access'))
    .map((finding) => finding.message);
}

describe('X1: user_sync のアダプタは 2 つの IF を実装し、find と revoke を持つ', () => {
  it.each(['external_key', 'reconcile'] as const)('%s: port と reconcile_port の両方・find(3 値)・revoke があれば通る', (source) => {
    expect(messages(adapter(), { idempotencySource: source })).toEqual([]);
  });

  it('reconcile_port の名前がアダプタに無ければエラー(IF を 1 つしか実装していない)', () => {
    const found = messages(adapter({ implementsClause: 'implements RoomPassIssuer' }));

    expect(found.some((m) => m.includes('RoomPassReconciler'))).toBe(true);
  });

  it('port の名前がアダプタに無ければエラー(従来の (a) と同じ。reconcile_port だけでは足りない)', () => {
    const found = messages(adapter({ implementsClause: 'implements RoomPassReconciler' }));

    expect(found.some((m) => m.includes('RoomPassIssuer'))).toBe(true);
  });

  it.each(['external_key', 'reconcile'] as const)('%s: find が無ければエラー', (source) => {
    expect(messages(adapter({ find: null }), { idempotencySource: source }).some((m) => m.includes('find'))).toBe(true);
  });

  it.each(['external_key', 'reconcile'] as const)('%s: revoke が無ければエラー', (source) => {
    expect(messages(adapter({ revoke: false }), { idempotencySource: source }).some((m) => m.includes('revoke'))).toBe(true);
  });

  it('find の戻りが indeterminate を含まなければエラー(確かな不在を言えない場合の行き場が無い)', () => {
    const found = messages(adapter({ find: "Promise<{ kind: 'found'; code: string } | { kind: 'absent' }>" }));

    expect(found.some((m) => m.includes('find') && m.includes('indeterminate'))).toBe(true);
  });

  it('find の戻りが boolean のような型ならエラー(found / absent / indeterminate を返していない)', () => {
    const found = messages(adapter({ find: 'Promise<boolean>' }));

    expect(found.some((m) => m.includes('find') && m.includes('absent'))).toBe(true);
  });
});
