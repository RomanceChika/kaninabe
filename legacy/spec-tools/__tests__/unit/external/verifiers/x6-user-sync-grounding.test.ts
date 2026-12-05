/**
 * X6(実行時の約束の接地)の user_sync の拡張(ADR-0025)のユニットテスト。
 *
 * 規約網羅(external-spec-writing.md §検証 X6 (c)):
 *   - `idempotency_source: reconcile` の接地先は、`reconcile_port` が `find` と `revoke` を持つこと
 *   - `external_key` の user_sync の行は、アダプタが**予約の行の id**(`reservationId`)を冪等キー(`idempotencyKey`)として渡していること
 *     (ジョブ id ではない)。`find` も持つ
 *   - `issue` の戻りが `rejected` / `unknown` を含む型(`kind` のリテラルの和)であること
 *
 * **アダプタの形の約束(テストが固定するもの)**: アダプタのソースは AST で読む。
 *   - `issue` / `find` / `revoke` は予約の行の id を、port の署名の語 `reservationId` の引数で受ける。`issue` は**その引数を**
 *     冪等キー(または目印)として外部へ渡す(`find` だけが `reservationId` を持っていても、`issue` がジョブ id などを
 *     キーにしていれば接地と認めない。識別子がファイルのどこかに出ていることでは足りない)
 *   - `issue` メソッドの戻り値の型注釈が `kind: 'rejected'` と `kind: 'unknown'` のリテラルの両方を含む和型であること
 *     (`Promise<...>` の中で直に書く。**型の別名は解決しない** — インラインで書く規約。標準にもそう書く)
 *   - コメントに書いてあるだけでは接地と認めない(他の X6 の段と同じ)
 * テストの照合は識別子(`reservationId` / `issue` / `find` / `revoke` / `rejected` / `unknown`)だけで、文言の他の語は固定しない。
 *
 * この検証器は実装のソースを読むので、一時ディレクトリに実ファイルを置く(x6-runtime-grounding.test.ts と同じ扱い)。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { verifyRuntimeGrounding } from '../../../../lib/external/verifiers/x6-runtime-grounding.js';
import { externalCatalog, userSyncIntegration } from '../../../helpers/external-builder.js';
import type { UserSyncOpts } from '../../../helpers/external-builder.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { TEST_LAYOUT } from '../../../helpers/platform.js';

/** ビルダーの既定のアダプタの置き場。 */
const ADAPTER = 'app/src/infrastructure/discord/webhook.ts';

const ISSUE_OUTCOME = "Promise<{ kind: 'issued'; code: string } | { kind: 'rejected' } | { kind: 'unknown' }>";
const FIND_OUTCOME = "Promise<{ kind: 'found'; code: string } | { kind: 'absent' } | { kind: 'indeterminate' }>";

/** 待ち時間を生成物から読む定型(待ち時間の接地は他の段が見る)。 */
const TIMEOUT_PART = [
  "import { EXTERNAL_EXPECTATIONS } from '@/domain/generated/external-expectations';",
  'const TIMEOUT_MS = EXTERNAL_EXPECTATIONS.room_pass_access.timeoutMs;',
  'export const signal = AbortSignal.timeout(TIMEOUT_MS);',
];

/** アダプタのソースを組み立てる(健全な external_key の形が既定)。 */
function adapter(
  init: {
    readonly issue?: string | null;
    readonly find?: string | null;
    readonly revoke?: boolean;
    readonly keyArg?: string;
    /** issue の第 1 引数の宣言(既定は keyArg)。find / revoke は常に reservationId を受ける。 */
    readonly issueParams?: string;
  } = {},
): string {
  const keyArg = init.keyArg ?? 'reservationId';
  const issueReturn = init.issue === undefined ? ISSUE_OUTCOME : init.issue;
  const findReturn = init.find === undefined ? FIND_OUTCOME : init.find;
  return [
    ...TIMEOUT_PART,
    'export class RoomPassAdapter implements RoomPassIssuer, RoomPassReconciler {',
    `  async issue(${init.issueParams ?? `${keyArg}: string, idempotencyKey: string`})${issueReturn === null ? '' : `: ${issueReturn}`} { return send(${init.issueParams === undefined ? `${keyArg}, ` : ''}idempotencyKey); }`,
    ...(findReturn === 'none' ? [] : [`  async find(reservationId: string)${findReturn === null ? '' : `: ${findReturn}`} { return lookup(reservationId); }`]),
    ...(init.revoke === false ? [] : ['  async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }']),
    '}',
  ].join('\n');
}

let root = '';

beforeEach(() => {
  root = mkdtempSync(path.join(tmpdir(), 'x6-user-sync-'));
  mkdirSync(path.join(root, 'app/src'), { recursive: true });
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function writeAdapter(body: string): void {
  const absolute = path.join(root, ADAPTER);
  mkdirSync(path.dirname(absolute), { recursive: true });
  writeFileSync(absolute, body);
}

function messages(opts: UserSyncOpts = {}): readonly string[] {
  return verifyRuntimeGrounding({
    roots: TEST_ROOTS,
    layout: TEST_LAYOUT,
    catalog: externalCatalog([userSyncIntegration('room_pass_access', opts)]),
    repoRoot: root,
  }).map((finding) => finding.message);
}

describe('X6(c): user_sync の external_key — 予約の行の id を冪等キーとして渡す', () => {
  it('アダプタが予約の行の id を冪等キーに渡し、find / revoke を持ち、issue が型で失敗を返していれば通る', () => {
    writeAdapter(adapter());

    expect(messages()).toEqual([]);
  });

  it('issue がジョブ id をキーに受けていればエラー(find が reservationId を持っていても接地と認めない)', () => {
    writeAdapter(adapter({ keyArg: 'jobId' }));

    expect(messages().some((m) => m.includes('reservationId'))).toBe(true);
  });

  it('issue が予約の行の id を受けていなければエラー(冪等キーの引数だけで、行の id が無い)', () => {
    writeAdapter(adapter({ issueParams: 'idempotencyKey: string' }));

    expect(messages().some((m) => m.includes('reservationId'))).toBe(true);
  });

  it('reservationId がコメントや文字列にだけ出ていても接地と認めない', () => {
    writeAdapter(`// issue は reservationId を受ける\n${adapter({ keyArg: 'jobId' })}\nexport const NOTE = 'reservationId';`);

    expect(messages().some((m) => m.includes('reservationId'))).toBe(true);
  });

  it('find が無ければエラー(external_key の行も find を持つ。掃除が行の id で問い合わせる)', () => {
    writeAdapter(adapter({ find: 'none' }));

    expect(messages().some((m) => m.includes('find'))).toBe(true);
  });
});

describe('X6(c): reconcile — reconcile_port が find と revoke を持つ', () => {
  it('find と revoke が両方あれば通る', () => {
    writeAdapter(adapter());

    expect(messages({ idempotencySource: 'reconcile' })).toEqual([]);
  });

  it('revoke が無ければエラー(取り消せないと孤児が片づかない)', () => {
    writeAdapter(adapter({ revoke: false }));

    expect(messages({ idempotencySource: 'reconcile' }).some((m) => m.includes('revoke'))).toBe(true);
  });

  it('find が無ければエラー(一覧を引いて目印の行 id と突き合わせられない)', () => {
    writeAdapter(adapter({ find: 'none' }));

    expect(messages({ idempotencySource: 'reconcile' }).some((m) => m.includes('find'))).toBe(true);
  });

  it('目印に載せる予約の行の id(reservationId)を issue が受けていなければエラー', () => {
    writeAdapter(adapter({ keyArg: 'ticketId' }));

    expect(messages({ idempotencySource: 'reconcile' }).some((m) => m.includes('reservationId'))).toBe(true);
  });
});

describe('X6(c): issue の戻りは rejected / unknown の型である', () => {
  it('戻りの型注釈が無ければエラー', () => {
    writeAdapter(adapter({ issue: null }));

    expect(messages().some((m) => m.includes('issue') && m.includes('rejected'))).toBe(true);
  });

  it('戻りが string のような型ならエラー(失敗を型で返していない)', () => {
    writeAdapter(adapter({ issue: 'Promise<string>' }));

    expect(messages().some((m) => m.includes('issue') && m.includes('rejected'))).toBe(true);
  });

  it('rejected だけで unknown が無ければエラー(判断がつかない失敗の行き場が無い)', () => {
    writeAdapter(adapter({ issue: "Promise<{ kind: 'issued'; code: string } | { kind: 'rejected' }>" }));

    expect(messages().some((m) => m.includes('issue') && m.includes('unknown'))).toBe(true);
  });

  it('unknown だけで rejected が無ければエラー(枠を開けてよい失敗を言えない)', () => {
    writeAdapter(adapter({ issue: "Promise<{ kind: 'issued'; code: string } | { kind: 'unknown' }>" }));

    expect(messages().some((m) => m.includes('issue') && m.includes('rejected'))).toBe(true);
  });

  it('コメントにだけ rejected / unknown と書いてあっても接地と認めない', () => {
    writeAdapter(`// 戻りは rejected / unknown の型\n${adapter({ issue: 'Promise<string>' })}`);

    expect(messages().some((m) => m.includes('issue'))).toBe(true);
  });
});
