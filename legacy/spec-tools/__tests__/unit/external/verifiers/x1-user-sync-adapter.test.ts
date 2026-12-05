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

describe('X1: 宣言した口は本体を持つ実装だけが数えられ、find の戻りの kind は最上位の和から読む', () => {
  const ISSUE = `async issue(reservationId: string): ${ISSUE_OUTCOME} { return send(reservationId); }`;
  const FIND = `async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`;
  const REVOKE = 'async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }';

  it('interface の署名だけの find(クラスに本体が無い)は数えずエラー', () => {
    const body = [
      `export interface RoomPassReconciler { find(reservationId: string): ${FIND_OUTCOME}; revoke(reservationId: string): Promise<void> }`,
      'export class RoomPassAdapter implements RoomPassIssuer, RoomPassReconciler {',
      `  ${ISSUE}`,
      '}',
    ].join('\n');

    expect(messages(body).some((m) => m.includes('find'))).toBe(true);
  });

  it('コメントや文字列の中の port 名は実装として数えない(クラスが reconcile_port を実装していなければエラー)', () => {
    const body = [
      '// implements RoomPassReconciler',
      "export const NOTE = 'RoomPassReconciler';",
      'export class RoomPassAdapter implements RoomPassIssuer {',
      `  ${ISSUE}`,
      `  ${FIND}`,
      `  ${REVOKE}`,
      '}',
    ].join('\n');

    expect(messages(body).some((m) => m.includes('RoomPassReconciler'))).toBe(true);
  });

  it('export したファクトリ関数が返すオブジェクトの本体つきメソッドは数える', () => {
    const body = [
      'export function createRoomPassAdapter(): RoomPassIssuer & RoomPassReconciler {',
      '  return {',
      `    ${ISSUE.replace('{ return send(reservationId); }', '{ return send(reservationId); },')}`,
      `    ${FIND.replace('{ return lookup(reservationId); }', '{ return lookup(reservationId); },')}`,
      `    ${REVOKE.replace('{ await cancel(reservationId); }', '{ await cancel(reservationId); },')}`,
      '  };',
      '}',
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });

  it('find の戻りの indeterminate が入れ子のプロパティの型にだけあっても数えない(最上位に無ければエラー)', () => {
    const find = "Promise<{ kind: 'found'; code: string } | { kind: 'absent'; detail: { kind: 'indeterminate' } }>";

    expect(messages(adapter({ find })).some((m) => m.includes('find') && m.includes('indeterminate'))).toBe(true);
  });

  it("引用符つきのキー({ 'kind': 'found' })でも最上位の和として読む", () => {
    const find = "Promise<{ 'kind': 'found'; code: string } | { 'kind': 'absent' } | { 'kind': 'indeterminate' }>";

    expect(messages(adapter({ find }))).toEqual([]);
  });

  it('分割代入の引数({ reservationId })を受ける find / revoke も実装として数える', () => {
    const body = [
      'export class RoomPassAdapter implements RoomPassIssuer, RoomPassReconciler {',
      `  ${ISSUE}`,
      `  async find({ reservationId }: { reservationId: string }): ${FIND_OUTCOME} { return lookup(reservationId); }`,
      '  async revoke({ reservationId }: { reservationId: string }): Promise<void> { await cancel(reservationId); }',
      '}',
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });
});

describe('X1: 宣言した port は 1 つの実装の単位を通して数え、メソッドはその単位の本体から読む', () => {
  const ISSUE = `async issue(reservationId: string): ${ISSUE_OUTCOME} { return send(reservationId); }`;
  const FIND = `async find(reservationId: string): ${FIND_OUTCOME} { return lookup(reservationId); }`;
  const REVOKE = 'async revoke(reservationId: string): Promise<void> { await cancel(reservationId); }';

  it('どこにも使われない(implements の無い)クラスに全メソッドがあり、無関係な export が隣にあるだけならエラー', () => {
    const body = [`class Dead { ${ISSUE} ${FIND} ${REVOKE} }`, 'export const unrelated = 1;'].join('\n');

    expect(messages(body).some((m) => m.includes('がありません'))).toBe(true);
  });

  it('port と reconcile_port を別のクラスが実装し、reconcile_port のクラスが find / revoke を持てば通る', () => {
    const body = [
      `export class Issuer implements RoomPassIssuer { ${ISSUE} }`,
      `export class Reconciler implements RoomPassReconciler { ${FIND} ${REVOKE} }`,
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });

  it('別のクラスのメソッドは合算しない: reconcile_port のクラスに find / revoke が無く、port のクラスだけが持てばエラー', () => {
    const body = [`export class Issuer implements RoomPassIssuer { ${ISSUE} ${FIND} ${REVOKE} }`, 'export class Reconciler implements RoomPassReconciler {}'].join('\n');

    const found = messages(body);

    expect(found.some((m) => m.includes('find'))).toBe(true);
    expect(found.some((m) => m.includes('revoke'))).toBe(true);
  });

  it('export しない死んだクラス(implements あり・全メソッドあり)と export したファクトリ: 本物に find が無ければ死んだクラスが完全でも落ちる', () => {
    const body = [
      `class Dead implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
      'export function create(): RoomPassIssuer & RoomPassReconciler {',
      `  return { ${ISSUE.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
      '}',
    ].join('\n');

    expect(messages(body).some((m) => m.includes('find'))).toBe(true);
  });

  it('export しない死んだクラス(壊れている)と export した本物のファクトリ: 本物が揃っていれば通る', () => {
    const body = [
      'class Dead implements RoomPassIssuer, RoomPassReconciler {}',
      'export function create(): RoomPassIssuer & RoomPassReconciler {',
      `  return { ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
      '}',
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });

  it('同じ port を export した 2 つのクラスが実装していれば曖昧でエラー', () => {
    const body = [
      `export class A implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
      `export class B implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`,
    ].join('\n');

    expect(messages(body).some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('ファクトリが 2 つのオブジェクトを返す(return の分岐が複数)なら曖昧でエラー', () => {
    const object = `{ ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} }`;
    const body = ['export function create(flag: boolean): RoomPassIssuer & RoomPassReconciler {', `  if (flag) return ${object};`, `  return ${object};`, '}'].join('\n');

    expect(messages(body).some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('ファクトリが直接のオブジェクトと変数経由の戻りを混ぜて返すなら、読めない戻りを無視せず曖昧でエラー', () => {
    const object = `{ ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} }`;
    const body = [
      'export function create(flag: boolean): RoomPassIssuer & RoomPassReconciler {',
      `  const other = ${object};`,
      '  if (flag) return other;',
      `  return ${object};`,
      '}',
    ].join('\n');

    expect(messages(body).some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('ファクトリに式の無い `return;` の分岐が混ざるなら、戻りが 1 つに決まらず曖昧でエラー', () => {
    const object = `{ ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} }`;
    const body = ['export function create(flag: boolean): RoomPassIssuer & RoomPassReconciler {', '  if (flag) return;', `  return ${object};`, '}'].join('\n');

    expect(messages(body).some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('ファクトリが変数経由の戻りだけを返す形は読めないので、本体なしの扱いではなく曖昧でエラー', () => {
    const object = `{ ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} }`;
    const body = ['export function create(): RoomPassIssuer & RoomPassReconciler {', `  const made = ${object};`, '  return made;', '}'].join('\n');

    expect(messages(body).some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('`return new X()` で別のクラスへ委ねるファクトリは読まない: export したクラスと重ねれば曖昧、単独でも曖昧でエラー', () => {
    const impl = `class Impl implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`;
    const factory = ['export function create(): RoomPassIssuer & RoomPassReconciler {', '  return new Impl();', '}'].join('\n');

    expect(messages([`export ${impl}`, factory].join('\n')).some((m) => m.includes('曖昧'))).toBe(true);
    expect(messages([impl, factory].join('\n')).some((m) => m.includes('曖昧'))).toBe(true);
  });

  it('`return await …`・式の本体の `=> new X()` も読めない戻りで曖昧、式の本体の `=> ({ … })` は 1 本の戻りとして通る', () => {
    const object = `{ ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} }`;
    const awaited = ['export async function create(): Promise<RoomPassIssuer & RoomPassReconciler> {', `  return await build(${object});`, '}'].join('\n');
    const arrowNew = 'export const create = (): RoomPassIssuer & RoomPassReconciler => new Impl();';
    const arrowObject = `export const create = (): RoomPassIssuer & RoomPassReconciler => (${object});`;

    expect(messages(awaited).some((m) => m.includes('曖昧'))).toBe(true);
    expect(messages(arrowNew).some((m) => m.includes('曖昧'))).toBe(true);
    expect(messages(arrowObject)).toEqual([]);
  });

  it('入れ子の関数の `return` はファクトリの戻りに数えない', () => {
    const body = [
      'export function create(): RoomPassIssuer & RoomPassReconciler {',
      '  const helper = () => { return 1; };',
      '  helper();',
      `  return { ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
      '}',
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });

  it('`export default class` と `export { A as B }` はどちらも単位として数える', () => {
    const impl = `implements RoomPassIssuer, RoomPassReconciler { ${ISSUE} ${FIND} ${REVOKE} }`;

    expect(messages(`export default class Impl ${impl}`)).toEqual([]);
    expect(messages([`class Impl ${impl}`, 'export { Impl as Adapter };'].join('\n'))).toEqual([]);
  });

  it('戻りの型が `ns.Port` の形でも port として読める', () => {
    const body = [
      'export function create(): ns.RoomPassIssuer & ns.RoomPassReconciler {',
      `  return { ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} };`,
      '}',
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });

  it('名前のない `export default () => …` は単位として数えない(port が実装されていない扱いでエラー)', () => {
    const body = [`export default (): RoomPassIssuer & RoomPassReconciler => ({ ${ISSUE.replace(/\}$/, '},')} ${FIND.replace(/\}$/, '},')} ${REVOKE.replace(/\}$/, '},')} });`].join('\n');

    expect(messages(body).some((m) => m.includes('がありません'))).toBe(true);
  });

  it('function create(): P & R { … }; export { create } の形は実装の単位として通る', () => {
    const body = [
      'function create(): RoomPassIssuer & RoomPassReconciler {',
      '  return {',
      `    ${ISSUE.replace(/\}$/, '},')}`,
      `    ${FIND.replace(/\}$/, '},')}`,
      `    ${REVOKE.replace(/\}$/, '},')}`,
      '  };',
      '}',
      'export { create };',
    ].join('\n');

    expect(messages(body)).toEqual([]);
  });
});
