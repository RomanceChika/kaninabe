/**
 * **層の境界は、仕組みのパッケージがチェックアウトにあってもコピーとして入っていても、その import を同じに判定する**ことの見張り
 * (ADR-0013 の細目 7。保証 fw_lint_install_layout)。
 *
 * 仕様: docs/rules/decisions/common/ADR-0013-framework-runtime-package.md
 *
 * 製品は仕組みを `install-links=true` のコピーで入れる。コピーへの import は `node_modules/@kaninabe/<名前>/…` に解決され、lint の設定が
 * 置き場をチェックアウトのパスだけで名指していると、(1) どの要素にも当たらず全部が素の外部モジュールになり、(2) 要素を直しても、コピーは
 * 外部モジュールなので「外部モジュールを広く許す」ポリシー(型だけの import・テストの軸の緩和)が、チェックアウトでは赤の import を通す。
 * 1 は 001、2 は 002 と 003 が見る。004 は、置き場が前提にしているパッケージの名前(ルートの `workspaces` が閉世界)と、置き場のパターンが両方の形に当たることを見る。005 は、チェックアウトの形で `src/<層>` に解決された import が製品の層に化けないことを見る(道具は `helpers/lint-layout.ts`)。
 *
 * 当てるのは本物の要素とポリシーと ESLint で、レジストリは要らない(コピーは `npm pack --dry-run` の一覧どおりに作る)。DB は使わない。
 * 作った `dist` を読むので、無ければ(`npm run build:framework`)名指しのメッセージで落ちる。
 */

import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  EMPTY_SDK_HOMES,
  LAYOUT_KINDS,
  NON_FRAMEWORK_EXTERNAL,
  POLICIES,
  boundariesMatcher,
  buildProduct,
  frameworkPackages,
  lintProbe,
  makeScratch,
  missingDist,
  CATEGORY_PROBE_PLACES,
  FILE_CATEGORIES,
  PRODUCTION_PLACES,
  packList,
} from '../helpers/lint-layout.js';
import type { FrameworkPackage, LayoutKind, ProductTree } from '../helpers/lint-layout.js';

/** ポリシーの `source` とパターンの照合に使う、eslint-plugin-boundaries 自身の matcher。 */
const isMatch = boundariesMatcher();

const PACKAGES = frameworkPackages();
const SCRATCH = makeScratch();
const TREES = new Map<LayoutKind, ProductTree>();
const SHIPPED = new Map<string, ReadonlySet<string>>();

beforeAll(() => {
  expect(missingDist(PACKAGES), '仕組みのパッケージの dist が無い(npm run build:framework で作ってから)').toEqual([]);
  const packs = new Map(PACKAGES.map((pkg) => [pkg.name, packList(pkg)] as const));
  for (const [name, files] of packs) SHIPPED.set(name, new Set(files));
  for (const kind of LAYOUT_KINDS) TREES.set(kind, buildProduct(kind, SCRATCH, PACKAGES, packs));
});

afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true });
});

/** `dist/<dir>` の `<dir>` → 実行時パッケージの要素(ADR-0013。層は依存で決まる)。 */
const DIST_DIR_ELEMENT: Readonly<Record<string, string>> = {
  domain: POLICIES.RUNTIME_ELEMENTS.domain,
  plan: POLICIES.RUNTIME_ELEMENTS.domain,
  sql: POLICIES.RUNTIME_ELEMENTS.domain,
  http: POLICIES.RUNTIME_ELEMENTS.domain,
  operation: POLICIES.RUNTIME_ELEMENTS.operation,
  inbound: POLICIES.RUNTIME_ELEMENTS.infrastructure,
  refusal: POLICIES.RUNTIME_ELEMENTS.infrastructure,
  navigation: POLICIES.RUNTIME_ELEMENTS.navigation,
  testing: POLICIES.RUNTIME_ELEMENTS.testing,
};

/** 公開の入口が指す実体(`types` を先に・無ければ `default`)。 */
function targetOf(value: unknown): string {
  if (typeof value === 'string') return value.replace(/^\.\//u, '');
  const record = value as { readonly types?: string; readonly default?: string };
  return (record.types ?? record.default ?? '').replace(/^\.\//u, '');
}

/** 実体の置き場から、その入口が属するはずの要素を決める(決められなければ投げる = 新しい置き場は表に足す)。 */
function expectedElement(pkg: FrameworkPackage, key: string, target: string): string {
  if (pkg.name === '@kaninabe/lint-config') return 'lint-config';
  if (pkg.name.startsWith('@kaninabe/adapter-')) return POLICIES.RUNTIME_ELEMENTS.adapter;
  // `./testing/*` の入口は、実体がどこに住んでいても(`testing/` でも配布物の `dist/testing/` でも)テスト基盤の要素である
  if (key.startsWith('./testing/')) return POLICIES.RUNTIME_ELEMENTS.testing;
  const [root, dir] = target.split('/');
  if (root === 'testing') return POLICIES.RUNTIME_ELEMENTS.testing;
  const element = root === 'dist' && dir !== undefined ? DIST_DIR_ELEMENT[dir] : undefined;
  if (element === undefined) throw new Error(`${pkg.name} の入口の実体 ${target} がどの要素か決まらない(このテストの表に足す)`);
  return element;
}

/** 配るファイルを指す公開の入口の全部(指定子・期待する要素)。配らない実体を指す入口(`files` の外の `testing/` など)は製品から引けないので除く。 */
function shippedEntries(pkg: FrameworkPackage): { specifier: string; element: string }[] {
  const shipped = SHIPPED.get(pkg.name) ?? new Set<string>();
  return Object.entries(pkg.exports)
    .map(([key, value]) => ({ key, target: targetOf(value) }))
    .filter(({ target }) => shipped.has(target))
    .map(({ key, target }) => ({ specifier: key === '.' ? pkg.name : `${pkg.name}${key.slice(1)}`, element: expectedElement(pkg, key, target) }));
}

/** 判定の一覧の 1 行(期待は仕様どおりの判定)。 */
interface MatrixCase {
  readonly id: string;
  readonly file: string;
  readonly source: string;
  readonly typeOnly?: boolean;
  readonly red: boolean;
}

/** 層とテストの軸の import の判定。正しいもの(緑)と誤ったもの(赤)。後ろの 4 つは「外部モジュールを広く許す」ポリシーの穴を突く。 */
const MATRIX: readonly MatrixCase[] = [
  { id: 'domain→engine', file: 'src/domain/probe.ts', source: '@kaninabe/runtime/engine', red: false },
  { id: 'domain→result', file: 'src/domain/probe-result.ts', source: '@kaninabe/runtime/result', red: false },
  { id: 'operation→template', file: 'src/operation/probe.ts', source: '@kaninabe/runtime/template', red: false },
  { id: 'infrastructure→adapter', file: 'src/infrastructure/probe.ts', source: '@kaninabe/adapter-postgrest', red: false },
  { id: 'infrastructure→inbound', file: 'src/infrastructure/probe-inbound.ts', source: '@kaninabe/runtime/inbound', red: false },
  { id: 'components→navigation/client', file: 'src/components/probe.ts', source: '@kaninabe/runtime/navigation/client', red: false },
  { id: 'composition→session adapter', file: 'src/composition/probe.ts', source: '@kaninabe/adapter-supabase-session', red: false },
  { id: 'components type→result', file: 'src/components/probe-type.ts', source: '@kaninabe/runtime/result', typeOnly: true, red: false },
  { id: 'rule test→lint-config', file: 'src/components/eslint-rule.test.ts', source: '@kaninabe/lint-config/policies', red: false },
  // 仕組みでない外部モジュールは、元から許していた分が両方の形で緑のまま(許可の行を消すと赤になる)。1 行が選択子 1 本に対応する。
  { id: 'components type→non-framework external', file: 'src/components/probe-external-type.ts', source: NON_FRAMEWORK_EXTERNAL, typeOnly: true, red: false },
  { id: 'session harness→non-framework external', file: 'src/app/__tests__/external.test.ts', source: NON_FRAMEWORK_EXTERNAL, red: false },
  { id: 'infrastructure test support→non-framework external', file: 'src/infrastructure/__tests__/external-support.ts', source: NON_FRAMEWORK_EXTERNAL, red: false },
  { id: 'static scan→non-framework external', file: 'src/operation/structure-static-scan.test.ts', source: NON_FRAMEWORK_EXTERNAL, red: false },
  { id: 'domain→template', file: 'src/domain/probe-template.ts', source: '@kaninabe/runtime/template', red: true },
  { id: 'domain→testing', file: 'src/domain/probe-testing.ts', source: '@kaninabe/runtime/testing/scope', red: true },
  { id: 'components→adapter', file: 'src/components/probe-adapter.ts', source: '@kaninabe/adapter-postgrest', red: true },
  { id: 'components type→server side', file: 'src/components/probe-secret.ts', source: '@kaninabe/runtime/secret', typeOnly: true, red: true },
  { id: 'session harness→operation layer', file: 'src/app/__tests__/session.test.ts', source: '@kaninabe/runtime/template', red: true },
  { id: 'infrastructure test support→operation layer', file: 'src/infrastructure/__tests__/support.ts', source: '@kaninabe/runtime/template', red: true },
  { id: 'static scan→server side', file: 'src/components/structure-static-scan.test.ts', source: '@kaninabe/runtime/inbound', red: true },
];

/** 判定の一覧を 1 つの木で回し、案の id → 'red' | 'green'。 */
async function verdicts(kind: LayoutKind, options?: unknown): Promise<Record<string, 'red' | 'green'>> {
  const tree = TREES.get(kind);
  if (tree === undefined) throw new Error(`${kind} の木が無い`);
  const files = Object.fromEntries(MATRIX.map((c) => [c.file, `import${c.typeOnly === true ? ' type' : ''} { x } from '${c.source}';\n`]));
  const found = await lintProbe(tree, files, options);
  return Object.fromEntries(MATRIX.map((c) => [c.id, (found.get(c.file) ?? []).length > 0 ? 'red' : 'green'] as const));
}

/** 探索で見つけた ポリシーの `to.module` の選択子(`origin` に external を含むもの)を全部集める。 */
function externalSelectors(node: unknown, path: string, out: { path: string; source: unknown }[]): void {
  if (Array.isArray(node)) {
    node.forEach((child, i) => externalSelectors(child, `${path}[${i}]`, out));
    return;
  }
  if (node === null || typeof node !== 'object') return;
  const record = node as Record<string, unknown>;
  const module = record['module'];
  if (module !== null && typeof module === 'object') {
    const { origin, source } = module as { origin?: string | string[]; source?: unknown };
    if ([origin ?? []].flat().includes('external')) out.push({ path: `${path}.module`, source });
  }
  for (const [key, child] of Object.entries(record)) if (key !== 'module') externalSelectors(child, `${path}.${key}`, out);
}

const TEST_PLACES_WALK = [
  'src/domain/probe-door.test.ts',
  'src/app/__tests__/probe-door.test.ts',
  'src/infrastructure/__tests__/probe-door.test.ts',
];

describe('層の境界はチェックアウトでもコピーでも仕組みの import を同じに判定する(ADR-0013 の細目 7)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-001
  it('どちらの置き場の形でも、公開の入口の全部が期待する要素に分類される(素の外部モジュールが残らない)', async () => {
    const entries = PACKAGES.flatMap(shippedEntries);
    expect(entries.length, '公開の入口が 1 つも読めていない').toBeGreaterThan(50);
    const lines = entries.map((e, i) => `import '${e.specifier}'; // ${String(i + 1)}`).join('\n');
    for (const kind of LAYOUT_KINDS) {
      const tree = TREES.get(kind);
      expect(tree, `${kind} の木が無い`).toBeDefined();
      const found = await lintProbe(tree as ProductTree, { 'src/probe/entries.ts': `${lines}\n` });
      const messages = found.get('src/probe/entries.ts') ?? [];
      const wrong = entries.flatMap((e, i) => {
        const message = messages.find((m) => m.line === i + 1)?.message ?? '(違反なし)';
        const element = /elements of type "([^"]+)"[^"]*$/u.exec(message)?.[1];
        return element === e.element ? [] : [`${e.specifier}: 期待 ${e.element} / 実際 ${element ?? message.replace(/^.* to /u, '')}`];
      });
      expect(wrong, `${kind} の形で、入口が期待する要素に分類されない`).toEqual([]);
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-002
  it('層とテストの軸の import の判定の一覧は、2 つの置き場の形で同じで、誤った import は両方で赤、元から許していた仕組み以外の外部モジュールの import は両方で緑のまま', async () => {
    const expected = Object.fromEntries(MATRIX.map((c) => [c.id, c.red ? 'red' : 'green']));
    expect(Object.values(expected).filter((v) => v === 'red').length, '誤った import の行が無い').toBeGreaterThan(4);
    const checkout = await verdicts('checkout');
    const copy = await verdicts('copy');
    expect(checkout, 'チェックアウトの形の判定が仕様の判定と違う').toEqual(expected);
    expect(copy, 'コピーの形の判定が仕様の判定と違う(チェックアウトと同じでなければならない)').toEqual(expected);
    // 製品が自分のポリシーを足すときの組み方(README)。定数は凍結されていてもスプレッドで組め、足したポリシーは効き、ほかの判定は変わらない。
    // 足すのは「domain 層から仕組みでない外部モジュール 1 つの値 import」だけ(標準の domain のポリシーは外部モジュールを何も許さない)。
    const extra = { from: { element: { type: 'domain' } }, allow: { to: { module: { origin: 'external', source: NON_FRAMEWORK_EXTERNAL } } } };
    const base = POLICIES.boundarySetup(EMPTY_SDK_HOMES).options;
    const composed = { ...base, policies: [...base.policies, extra] };
    const probe = { 'src/domain/probe-extra-external.ts': `import { x } from '${NON_FRAMEWORK_EXTERNAL}';\n` };
    for (const kind of LAYOUT_KINDS) {
      const tree = TREES.get(kind) as ProductTree;
      const refused = (await lintProbe(tree, probe)).get('src/domain/probe-extra-external.ts') ?? [];
      const accepted = (await lintProbe(tree, probe, composed)).get('src/domain/probe-extra-external.ts') ?? [];
      expect(refused.length, `${kind} の形で、標準の設定は domain から外部モジュールを許してはならない`).toBeGreaterThan(0);
      expect(accepted, `${kind} の形で、足したポリシーが効かない(組んだ設定でも赤のまま)`).toEqual([]);
      expect(await verdicts(kind, composed), `${kind} の形で、ポリシーを足して組んだ設定の判定が定数のままと違う`).toEqual(expected);
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-003
  it('外部モジュールを許すポリシーの選択子は全部 source を持ち、仕組みのパッケージに当たらない', () => {
    const sdk = POLICIES.sdkHomeBoundaries({
      homes: [{ owner: 'mail', dir: 'src/infrastructure/mail', packages: ['@example-sdk/mail', 'example-mailer'] }],
      clientUi: [{ owner: 'chat', file: 'src/components/chat.tsx', packages: ['example-chat-ui'] }],
    });
    const selectors: { path: string; source: unknown }[] = [];
    externalSelectors(POLICIES.BOUNDARY_POLICIES, 'BOUNDARY_POLICIES', selectors);
    externalSelectors(sdk.policies, 'sdkHomeBoundaries', selectors);
    expect(selectors.length, '外部モジュールを許す選択子が 1 つも見つからない').toBeGreaterThan(5);
    const noSource = selectors.filter((s) => s.source === undefined).map((s) => s.path);
    expect(noSource, 'source の無い選択子(コピーした仕組みのパッケージも外部モジュールとして通す)').toEqual([]);
    const names = PACKAGES.map((p) => p.name);
    const matching = selectors
      .filter((s) => s.source !== undefined)
      .flatMap((s) => names.filter((name) => isMatch(name, s.source as string | string[])).map((name) => `${s.path} が ${name} に当たる`));
    expect(matching, '仕組みのパッケージに当たる source').toEqual([]);
    expect(POLICIES.boundarySetup(EMPTY_SDK_HOMES).options, '製品に渡す設定は checkAllOrigins を true にして BOUNDARY_POLICIES を持つ').toEqual({
      default: 'disallow',
      checkAllOrigins: true,
      policies: [...POLICIES.BOUNDARY_POLICIES, POLICIES.NODE_MODULES_WALK_POLICY],
    });
    // 製品の SDK の置き場のポリシーが足されても、`node_modules` の中へ歩き込む指定子の拒否は最後に残る(最後に当たったものが勝つ)
    const withSdk = POLICIES.boundarySetup({ homes: [{ owner: 'mail', dir: 'src/infrastructure/mail', packages: ['@example-sdk/mail'] }], clientUi: [] }).options.policies as readonly unknown[];
    expect(withSdk.length, 'SDK の置き場のポリシーが足されていない').toBeGreaterThan(POLICIES.BOUNDARY_POLICIES.length + 1);
    expect(withSdk.at(-1), 'node_modules の拒否が最後のポリシーでない').toBe(POLICIES.NODE_MODULES_WALK_POLICY);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-005
  it('チェックアウトの形では、パッケージの src/<層> に解決された import も仕組みの要素に分類される(製品の層に化けない)', async () => {
    const tree = TREES.get('checkout');
    expect(tree, 'checkout の木が無い').toBeDefined();
    const source = '../../node_modules/@kaninabe/runtime/src';
    const cases = [
      { path: `${source}/domain/engine/create`, element: POLICIES.RUNTIME_ELEMENTS.domain },
      { path: `${source}/operation/commit-outcome`, element: POLICIES.RUNTIME_ELEMENTS.operation },
      { path: `${source}/inbound/run-inbound`, element: POLICIES.RUNTIME_ELEMENTS.infrastructure },
    ];
    const found = await lintProbe(tree as ProductTree, { 'src/probe/x.ts': `${cases.map((c) => `import '${c.path}';`).join('\n')}\n` });
    const actual = cases.map((c, i) => {
      const message = (found.get('src/probe/x.ts') ?? []).find((m) => m.line === i + 1)?.message ?? '(違反なし)';
      return `${c.path.slice(source.length)} → ${/elements of type "([^"]+)"[^"]*$/u.exec(message)?.[1] ?? message}`;
    });
    expect(actual, 'src に解決された import の分類(製品の src/<層> の要素に化けていないこと)').toEqual(cases.map((c) => `${c.path.slice(source.length)} → ${c.element}`));
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-004
  it('仕組みの全パッケージが置き場の表に載っている(新しいパッケージや adapter の改名で閉じる)', () => {
    const rows = PACKAGES.map((p) => `${p.dir} = ${p.name}`).sort();
    const adapters = PACKAGES.filter((p) => p.dir.startsWith('adapters/'));
    expect(adapters.length, 'adapter が 1 つも見つからない').toBeGreaterThan(0);
    const others = PACKAGES.filter((p) => !p.dir.startsWith('adapters/')).map((p) => `${p.dir} = ${p.name}`).sort();
    expect(others, 'runtime と lint-config のほかにパッケージがある(置き場の表と、このテストの表に足す)').toEqual(['lint-config = @kaninabe/lint-config', 'runtime = @kaninabe/runtime']);
    const wrongNames = adapters.filter((p) => p.name !== `@kaninabe/adapter-${p.dir.slice('adapters/'.length)}`).map((p) => `${p.dir} = ${p.name}`);
    expect(wrongNames, 'adapter の名前が @kaninabe/adapter-<ディレクトリ名> でない').toEqual([]);
    expect(rows.length, '読めたパッケージの数').toBe(adapters.length + 2);
    for (const pkg of PACKAGES) {
      const home = pkg.name === '@kaninabe/runtime' ? 'runtime' : pkg.name === '@kaninabe/lint-config' ? 'lintConfig' : 'adapters';
      const pattern = `${POLICIES.frameworkPackagePattern(home)}/dist`;
      for (const place of [`framework/${pkg.dir}/dist`, `node_modules/${pkg.name}/dist`, `${SCRATCH}/app/node_modules/${pkg.name}/dist`]) {
        expect(isMatch(place, pattern), `${pkg.name} の置き場 ${place} が置き場の表のパターンに当たらない`).toBe(true);
      }
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-006
  it('runtime の ./testing/* の入口は全部、実体がどこに住んでいても(src と dist の形・2 つの置き場の形で)テスト基盤の要素で、製品のテストは引け、本番のコードは引けない', async () => {
    const runtime = PACKAGES.find((p) => p.name === '@kaninabe/runtime');
    expect(runtime, 'runtime のパッケージが読めない').toBeDefined();
    const entries = Object.entries(runtime?.exports ?? {}).filter(([key]) => key.startsWith('./testing/'));
    expect(entries.length, './testing/* の入口が読めていない').toBeGreaterThan(30);
    // 入口が指す先の全部(型の宣言 `.d.ts` を含む。下の import の確認は宣言のファイルを引かないので、置き場はここで見る)が、
    // テスト基盤の要素の 3 つの置き場のどれかに住む。
    const misplaced = entries.flatMap(([key, value]) =>
      (typeof value === 'string' ? [value] : Object.values(value as Record<string, string>))
        .filter((f) => !/^\.\/(?:testing|src\/testing|dist\/testing)\//u.test(f))
        .map((f) => `${key} → ${f}`),
    );
    expect(misplaced, './testing/* の入口が指す先(型の宣言を含む)が testing/・src/testing/・dist/testing/ の外にある').toEqual([]);
    // テストの軸の置き場(文書が使ってよいと言うもの): テスト本体(`test`)・セッションのハーネス(`src/app/__tests__`。integration.md が
    // `runInNextRequestContext` を使うと言う)・基盤の層のテストと支援コード(`src/infrastructure/__tests__`。server-actions.md が、リポジトリの
    // 単体テストが `testing/identity` を使うと言う)。どちらも、`.test.ts` でない支援コード(セッションの補助・seed)を含む。
    const TEST_PLACES = [
      'src/domain/probe-door.test.ts',
      'src/app/__tests__/probe-door.test.ts',
      'src/app/__tests__/probe-door-support.ts',
      'src/infrastructure/__tests__/probe-door.test.ts',
      'src/infrastructure/__tests__/probe-door-support.ts',
    ];
    // ファイル分類(ポリシーの `from.file.categories` の全部)ごとに、テスト基盤を引いてよいかを**決める**。決定は文書とポリシーの文言に基づく:
    // テスト本体・ハーネスのアダプタ(生成テストが呼ぶ住所。口を渡す層)・world の設計図(生成物。型の再輸出)・セッションのハーネス・基盤のテスト支援は引ける。
    // それ以外(リクエスト前段 `proxy` は本番の側・ブラウザ側の守りの見張り・画面の静的走査・規則の単体テスト・期待の木の静的走査)は、
    // 引く理由が無く、ポリシーも許さない。分類が増えたのに決定が無いと、下の閉世界の確認が赤になる(許す側にも許さない側にも入れない)。
    const MAY_IMPORT_TESTING = ['test', 'harness-adapter', 'test-world-declaration', 'session-harness', 'infrastructure-test-support'];
    const MAY_NOT_IMPORT_TESTING = ['proxy', 'browser-defense-wiring-test', 'screen-static-scan', 'eslint-rule-test', 'structure-static-scan'];
    expect(FILE_CATEGORIES.length, 'ファイル分類の一覧が読めていない').toBeGreaterThan(5);
    expect([...MAY_IMPORT_TESTING, ...MAY_NOT_IMPORT_TESTING].sort(), 'ファイル分類の決定が、ポリシーの分類の全部と 1 対 1 でない(増えた分類に決定が無い・消えた分類の決定が残っている・両方に入っている)').toEqual(FILE_CATEGORIES);
    // 本番の置き場は層の一覧(後段の配置の宣言)から導く。手で挙げた一覧は、層が増えたとき黙って古くなる。
    expect(PRODUCTION_PLACES.length, '層の一覧が読めていない').toBeGreaterThan(5);
    const categoryPlace = (category: string): string => CATEGORY_PROBE_PLACES.get(category) ?? '(分類の置き場が無い)';
    for (const kind of LAYOUT_KINDS) {
      // 入口の指定子と、入口が指す実体のファイルの全部(src の形は配らないので、チェックアウトの形だけ)を、そのまま引く。置き場の深さで相対の指定子を変える。
      const probesFor = (place: string): string[] => {
        const up = '../'.repeat(place.split('/').length - 1);
        return entries.flatMap(([key, value]) => {
          const files = (typeof value === 'string' ? [value] : Object.values(value as Record<string, string>)).map((f) => f.replace(/^\.\//u, '')).filter((f) => !f.endsWith('.d.ts'));
          // 実体のファイルを相対パスで指す形は、チェックアウトの形でだけここで見る(実体の要素で判定される)。コピーの形では、`node_modules` の中へ歩き込む指定子は
          // どの置き場からも赤で、その見張りは 007 が持つ。
          const reachable = kind === 'checkout' ? files : [];
          return [`@kaninabe/runtime${key.slice(1)}`, ...reachable.map((f) => `${up}node_modules/@kaninabe/runtime/${f}`)];
        });
      };
      const textFor = (place: string): string => `${probesFor(place).map((spec) => `import '${spec}';`).join('\n')}\n`;
      const places = [...TEST_PLACES, ...PRODUCTION_PLACES, ...FILE_CATEGORIES.map(categoryPlace)];
      const found = await lintProbe(TREES.get(kind) as ProductTree, Object.fromEntries(places.map((place) => [place, textFor(place)])));
      for (const place of [...TEST_PLACES, ...MAY_IMPORT_TESTING.map(categoryPlace)]) expect(found.get(place), `${kind} の形で、${place} の製品のテストが ./testing/* を引けない`).toEqual([]);
      // 引けない置き場(本番の層の代表と、引けないと決めた分類)は、全部の入口がテスト基盤の要素として赤になる。
      const wrong = [...PRODUCTION_PLACES, ...MAY_NOT_IMPORT_TESTING.map(categoryPlace)].flatMap((place) => {
        const production = found.get(place) ?? [];
        return probesFor(place).flatMap((spec, i) => {
          const message = production.find((m) => m.line === i + 1)?.message ?? '(違反なし)';
          const element = [...message.matchAll(/elements of type "([^"]+)"/gu)].at(-1)?.[1];
          return element === POLICIES.RUNTIME_ELEMENTS.testing ? [] : [`${place} ${spec}: 期待 ${POLICIES.RUNTIME_ELEMENTS.testing} の赤 / 実際 ${element ?? message}`];
        });
      });
      expect(wrong, `${kind} の形で、引けない置き場が ./testing/* を引いても赤にならない、またはテスト基盤の要素に分類されない`).toEqual([]);
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTLAYOUT-007
  it('node_modules の中へ歩き込む指定子は、どの置き場からも(型だけの import も、テストの分類も)、仕組みの全入口でも仕組み以外のモジュールでも赤になる', async () => {
    const WALK = '`node_modules` の中へ歩き込む指定子は使えない';
    const places = [...TEST_PLACES_WALK, ...PRODUCTION_PLACES, ...FILE_CATEGORIES.map((category) => CATEGORY_PROBE_PLACES.get(category) ?? '(分類の置き場が無い)')];
    expect(places.length, '置き場の一覧が読めていない').toBeGreaterThan(15);
    // コピーの形だけ: コピーの中のファイルを相対パスで指すと、プラグインは出どころを外部モジュールの `..` と数え、パッケージ名でないので仕組みを除く `source` に当たらず素通りになった
    // 。チェックアウトの形は、同じ指定子が実体(シンボリックリンクの先)の要素に解決され、要素のポリシーが判定する(001〜006 が見る)ので、穴ではない。
    for (const kind of LAYOUT_KINDS.filter((candidate) => candidate === 'copy')) {
      const tree = TREES.get(kind) as ProductTree;
      const runtimeFiles = PACKAGES.filter((pkg) => pkg.name.startsWith('@kaninabe/')).flatMap((pkg) =>
        Object.values(pkg.exports)
          .map((value) => targetOf(value))
          .filter((target) => target !== '' && !target.endsWith('.d.ts') && (SHIPPED.get(pkg.name) ?? new Set<string>()).has(target))
          .map((target) => `node_modules/${pkg.name}/${target}`),
      );
      expect(runtimeFiles.length, '仕組みの入口の実体が読めていない').toBeGreaterThan(30);
      const targets = [...new Set([...runtimeFiles, `node_modules/${NON_FRAMEWORK_EXTERNAL}/index.js`])];
      // 行の並び: 相対の指定子(値・型だけ)を全部、そのあとに絶対パスの指定子(値・型だけ)を全部。絶対パスの指定子は出どころが空になり、最後のポリシーの
      // 対象にならない(known-gaps 52)。要素のポリシーが許す置き場(テストの置き場・要素で許す分類)では、パッケージ名で書いたときと同じに通り、それ以外では
      // 許可に当たらず赤になる。ここでは、後者(本番の層と、引けない分類)が赤のままであることを見る。
      const ABSOLUTE_BY_ELEMENT = new Set([...TEST_PLACES_WALK, ...['test', 'harness-adapter', 'test-world-declaration', 'session-harness', 'infrastructure-test-support', 'eslint-rule-test'].map((category) => CATEGORY_PROBE_PLACES.get(category) ?? '')]);
      const textFor = (place: string): string => {
        const up = '../'.repeat(place.split('/').length - 1);
        const relative = targets.flatMap((target) => [`import '${up}${target}';`, `import type {} from '${up}${target}';`]);
        const absolute = targets.flatMap((target) => [`import '${tree.app}/${target}';`, `import type {} from '${tree.app}/${target}';`]);
        return `${[...relative, ...absolute].join('\n')}\n`;
      };
      const found = await lintProbe(tree, Object.fromEntries(places.map((place) => [place, textFor(place)])));
      const quiet = places.flatMap((place) => {
        const rows = found.get(place) ?? [];
        const relativeQuiet = Array.from({ length: targets.length * 2 }, (_, i) => i + 1).flatMap((line) => (rows.some((m) => m.line === line && m.message.includes(WALK)) ? [] : [`${place}:${line}`]));
        const absoluteQuiet = ABSOLUTE_BY_ELEMENT.has(place) ? [] : Array.from({ length: targets.length * 2 }, (_, i) => targets.length * 2 + i + 1).flatMap((line) => (rows.some((m) => m.line === line) ? [] : [`${place}:${line} (絶対パス)`]));
        return [...relativeQuiet, ...absoluteQuiet];
      });
      expect(quiet.slice(0, 20), `${kind} の形で、node_modules の中へ歩き込む指定子が(この置き場・この行で)赤にならない(全 ${quiet.length} 件)`).toEqual([]);
    }
  });
});

