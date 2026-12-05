/**
 * X6(実行時の約束の接地)の user_sync の拡張(ADR-0025)のユニットテスト。
 *
 * 規約網羅(external-spec-writing.md §検証 X6 (c)):
 *   - `idempotency_source: reconcile` の接地先は、`reconcile_port` が `find` と `revoke` を持つこと
 *   - `external_key` の user_sync の行は、アダプタの `issue` が**予約の行の id**(`reservationId`)を仮引数で受けること(署名だけ。
 *     冪等キーとして外部へ渡すことはアダプタの契約テストが担保する)。`find` も持つ
 *   - `issue` の戻りが `rejected` / `unknown` を含む型(`kind` のリテラルの和)であること
 *
 * **アダプタの形の約束(テストが固定するもの)**: アダプタのソースは AST で読む。**署名だけ**を見て、`issue` の本体は読まない。
 *   - `issue` は予約の行の id を、port の署名の語 `reservationId` の仮引数で受ける(分割代入・改名した分割代入 `{ reservationId: rid }` も可)。
 *     X6 はコードの接地であって外部の振る舞いの保証ではない(素通しは契約テストの役目)
 *   - 宣言した port は 1 つの実装の単位(`implements` のクラス / 戻りの型が port のファクトリ・`export { create }`)を通して数え、
 *     メソッドはその単位の本体から読む(クラスをまたいで合算しない・死んだクラスは数えない)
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

describe('X6(c): user_sync の external_key — issue が予約の行の id(reservationId)を仮引数で受ける署名', () => {
  it('issue が reservationId を受け、find / revoke を持ち、issue が型で失敗を返していれば通る', () => {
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

/** issue の宣言(第 1 引数の形・本体・戻りの型)を差し替えたアダプタ(find / revoke は健全)。 */
function withIssue(issue: string): string {
  return [
    ...TIMEOUT_PART,
    'export class RoomPassAdapter implements RoomPassIssuer, RoomPassReconciler {',
    `  ${issue}`,
    `  async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`,
    '  async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }',
    '}',
  ].join('\n');
}

describe('X6(c): issue は reservationId の仮引数を受ける(署名だけを見る。本体は読まない)', () => {
  it('分割代入の引数({ reservationId })で受けていれば通る', () => {
    writeAdapter(withIssue(`async issue({ reservationId, idempotencyKey }: { reservationId: string; idempotencyKey: string }): ${ISSUE_OUTCOME} { return send(idempotencyKey); }`));

    expect(messages()).toEqual([]);
  });

  it('改名した分割代入の引数({ reservationId: rid })でも通る(属性の名前が reservationId)', () => {
    writeAdapter(withIssue(`async issue({ reservationId: rid, idempotencyKey }: { reservationId: string; idempotencyKey: string }): ${ISSUE_OUTCOME} { return send(rid, idempotencyKey); }`));

    expect(messages()).toEqual([]);
  });

  it('本体は読まない: 受けた reservationId を本体で使っていなくても X6 は通す(素通しはアダプタの契約テストの役目)', () => {
    writeAdapter(withIssue(`async issue(reservationId: string, idempotencyKey: string): ${ISSUE_OUTCOME} { return send(idempotencyKey); }`));

    expect(messages()).toEqual([]);
  });

  it('reconcile でも同じ(reservationId の仮引数があれば通る)', () => {
    writeAdapter(withIssue(`async issue(reservationId: string, idempotencyKey: string): ${ISSUE_OUTCOME} { return send(idempotencyKey); }`));

    expect(messages({ idempotencySource: 'reconcile' })).toEqual([]);
  });

  it('本体の中のコメントや文字列にだけ reservationId が出ていて、仮引数が無ければエラー', () => {
    writeAdapter(withIssue(`async issue(jobId: string): ${ISSUE_OUTCOME} { /* reservationId */ return send('reservationId'); }`));

    expect(messages().some((m) => m.includes('reservationId'))).toBe(true);
  });
});

describe('X6(c): 実装の単位(export した 1 つのクラス / ファクトリ)を通して数える', () => {
  const ISSUE = `async issue(reservationId: string, idempotencyKey: string): ${ISSUE_OUTCOME} { return send(reservationId, idempotencyKey); }`;
  const FIND = `async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`;
  const REVOKE = 'async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }';

  it('どこにも使われない(implements の無い)クラスに全メソッドがあり、無関係な export が隣にあるだけならエラー', () => {
    writeAdapter([...TIMEOUT_PART, `class Dead { ${ISSUE} ${FIND} ${REVOKE} }`, 'export const unrelated = 1;'].join('\n'));

    expect(messages().length).toBeGreaterThan(0);
  });

  it('2 つの port を 1 つのクラスが実装していれば通る', () => {
    writeAdapter([...TIMEOUT_PART, `export class A implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`].join('\n'));

    expect(messages()).toEqual([]);
  });

  it('port と reconcile_port を別のクラスが実装し、それぞれが自分のメソッドを持てば通る', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `export class Issuer implements RoomPassIssuer { ${ISSUE} }`,
        `export class Reconciler implements RoomPassReconciler { ${FIND} ${REVOKE} }`,
      ].join('\n'),
    );

    expect(messages()).toEqual([]);
  });

  it('別のクラスのメソッドは合算しない: issue を port のクラスが持たず、reconcile_port のクラスだけが持てばエラー', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        'export class Issuer implements RoomPassIssuer {}',
        `export class Reconciler implements RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('issue'))).toBe(true);
  });

  it('別のクラスのメソッドは合算しない: find / revoke を reconcile_port のクラスが持たず、port のクラスだけが持てばエラー', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `export class Issuer implements RoomPassIssuer { ${ISSUE} ${FIND} ${REVOKE} }`,
        'export class Reconciler implements RoomPassReconciler {}',
      ].join('\n'),
    );

    const found = messages({ idempotencySource: 'reconcile' });

    expect(found.some((m) => m.includes('find'))).toBe(true);
    expect(found.some((m) => m.includes('revoke'))).toBe(true);
  });

  it('宣言と別に、implements の無い死んだクラスの find は数えない', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `export class Issuer implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${REVOKE} }`,
        `class Dead { ${FIND} }`,
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('find'))).toBe(true);
  });

  it('export しない死んだクラス(implements あり・メソッドが全部ある)と export したファクトリ: 本物が足りなければ死んだクラスが完全でも落ちる', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `class Dead implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
        'export function create(): RoomPassIssuer & RoomPassReconciler {',
        `  return { ${ISSUE.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
        '}',
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('find'))).toBe(true);
  });

  it('export しない死んだクラス(メソッドが壊れている)と export した本物のファクトリ: 本物が揃っていれば通る', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        'class Dead implements RoomPassIssuer, RoomPassReconciler {}',
        'export function create(): RoomPassIssuer & RoomPassReconciler {',
        `  return { ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
        '}',
      ].join('\n'),
    );

    expect(messages()).toEqual([]);
  });

  it('同じ port を export した 2 つのクラスが実装していれば曖昧でエラー(どちらが本物か決められない)', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `export class A implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
        `export class B implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('ファクトリが 2 つのオブジェクトを返す(return の分岐が複数)なら曖昧でエラー', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        'export function create(flag: boolean): RoomPassIssuer & RoomPassReconciler {',
        `  if (flag) return { ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
        `  return { ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
        '}',
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('function create(): P & R { … }; export { create } の形は実装の単位として通る', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        'function create(): RoomPassIssuer & RoomPassReconciler {',
        '  return {',
        `    ${ISSUE.replace(/\}$/, '},')}`,
        `    ${FIND.replace(/\}$/, '},')}`,
        `    ${REVOKE.replace(/\}$/, '},')}`,
        '  };',
        '}',
        'export { create };',
      ].join('\n'),
    );

    expect(messages()).toEqual([]);
  });
});

describe('X6(c): 宣言した口は本体を持つ実装だけが数えられる', () => {
  it('interface の署名だけに issue があり、クラスに issue の本体が無ければエラー', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `export interface RoomPassIssuer { issue(reservationId: string): ${ISSUE_OUTCOME}; }`,
        'export class RoomPassAdapter implements RoomPassReconciler {',
        `  async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`,
        '  async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }',
        '}',
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('issue'))).toBe(true);
  });

  it('型リテラルの署名だけの find は数えない(本体のある find が無ければエラー)', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        `type Finder = { find(reservationId: string): ${FIND_OUTCOME} };`,
        'export class RoomPassAdapter implements RoomPassIssuer, RoomPassReconciler {',
        `  async issue(reservationId: string): ${ISSUE_OUTCOME} { return send(reservationId); }`,
        '  async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }',
        '}',
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('find'))).toBe(true);
  });

  it('クラスの中の本体の無い宣言(オーバーロードの署名だけ)の revoke は数えない', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        'export abstract class RoomPassAdapter implements RoomPassIssuer, RoomPassReconciler {',
        `  async issue(reservationId: string): ${ISSUE_OUTCOME} { return send(reservationId); }`,
        `  async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`,
        '  abstract revoke(reservationId: string): Promise<void>;',
        '}',
      ].join('\n'),
    );

    expect(messages({ idempotencySource: 'reconcile' }).some((m) => m.includes('revoke'))).toBe(true);
  });

  it('コメントや文字列の中に書いた issue(...) { } は数えない', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        '// async issue(reservationId: string) { return send(reservationId); }',
        "export const NOTE = 'async issue(reservationId) { send(reservationId) }';",
        'export class RoomPassAdapter implements RoomPassReconciler {',
        `  async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`,
        '  async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }',
        '}',
      ].join('\n'),
    );

    expect(messages().some((m) => m.includes('issue'))).toBe(true);
  });

  it('export したファクトリ関数が返すオブジェクトの本体つきメソッドは実装として数える', () => {
    writeAdapter(
      [
        ...TIMEOUT_PART,
        'export function createRoomPassAdapter(): RoomPassIssuer & RoomPassReconciler {',
        '  return {',
        `    async issue(reservationId: string): ${ISSUE_OUTCOME} { return send({ idempotencyKey: reservationId }); },`,
        `    async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); },`,
        '    async revoke(reservationId: string): Promise<void> { await cancel(reservationId); },',
        '  };',
        '}',
      ].join('\n'),
    );

    expect(messages()).toEqual([]);
  });
});

describe('X6(c): 戻りの kind のリテラルは戻りの型の最上位の和だけから読む', () => {
  it('入れ子のプロパティの型にだけ rejected / unknown があっても数えない(最上位に無ければエラー)', () => {
    writeAdapter(
      withIssue(
        `async issue(reservationId: string): Promise<{ kind: 'issued'; detail: { kind: 'rejected' } | { kind: 'unknown' } }> { return send(reservationId); }`,
      ),
    );

    expect(messages().some((m) => m.includes('issue') && m.includes('rejected'))).toBe(true);
  });

  it("引用符つきのキー({ 'kind': 'rejected' })でも最上位の和として読む", () => {
    writeAdapter(
      withIssue(
        `async issue(reservationId: string): Promise<{ 'kind': 'issued'; code: string } | { 'kind': 'rejected' } | { 'kind': 'unknown' }> { return send({ idempotencyKey: reservationId }); }`,
      ),
    );

    expect(messages()).toEqual([]);
  });
});
