/**
 * ESLint の配線は生成物の表のとおりに揃っている保証の見張り(`fw_lint_wiring`。F20)。
 *
 * 製品の `eslint.config.mjs` は生成物の表を手で配線する。配線を外す・古い表を渡すと、検査だけが黙って緩む。
 * 対策は 2 段ある: 層の境界の設定を、表を渡さないと手に入らない形にする(`boundarySetup`。001・002)。
 * 生成した見張りテスト(`lint-wiring.unit.test.ts`)が、ESLint の実効の設定を表と突き合わせる(003・004・005)。
 *
 *   001 表の無い呼び出しは投げ、空の表は通る。設定は既定 disallow・checkAllOrigins・基盤のポリシーを持つ
 *   002 `@kaninabe/lint-config/policies` の公開面に、表を要らない境界の設定の定数は無い
 *   003 見張りテストの生成: 実装の木のある全題材が表 3 つを読む形で出し(本文は置き場のとおりに製品の lint を両方の形で通る)、実装の木が無ければ出さない
 *   004 突き合わせ: 正しく配線した設定は通り、分類を落とす・古い outbound・checkAllOrigins を落とす・免除の配線漏れ・境界の設定が無いは、名指しで落ちる
 *   005 外へ送る口の規則: SDK の置き場・クライアント UI のファイルも、outbound.homes の外では効いていること(切れていれば赤)を見る。outbound.homes の中は免除で、
 *       中にある代表(置き場の直下の代表だけでなく、中のクライアント UI のファイル・深い階層の SDK の置き場)で効いていれば赤
 */

import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ESLint } from 'eslint';
import type { Linter } from 'eslint';
import { lintWiringTestGenerator } from '../../lib/generate/render/code-lint-wiring-test.js';
import { EMPTY_SDK_HOMES, LAYOUT_KINDS, POLICIES, buildProduct, frameworkPackages, lintProbe, makeScratch, missingDist, packList } from '../helpers/lint-layout.js';
import type { LayoutKind, ProductTree, SdkHomesTableShape } from '../helpers/lint-layout.js';
import { runSampleSystem } from '../samples/harness.js';

const require = createRequire(import.meta.url);

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
const SCRATCH = makeScratch();
const TREES = new Map<LayoutKind, ProductTree>();
let tree: ProductTree;

beforeAll(() => {
  const packages = frameworkPackages();
  expect(missingDist(packages), '仕組みのパッケージの dist が無い(npm run build:framework で作ってから)').toEqual([]);
  const packs = new Map(packages.map((pkg) => [pkg.name, packList(pkg)] as const));
  for (const kind of LAYOUT_KINDS) TREES.set(kind, buildProduct(kind, SCRATCH, packages, packs));
  tree = TREES.get('checkout') as ProductTree;
});

afterAll(() => {
  rmSync(SCRATCH, { recursive: true, force: true });
});

describe('境界の設定は表を渡さないと手に入らない', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-001
  it('表の無い呼び出し・形の違う表は投げ、空の表は通り、設定は既定 disallow・checkAllOrigins・基盤のポリシーを持つ', () => {
    const missing = (table: unknown): (() => unknown) => () => (POLICIES.boundarySetup as (t: unknown) => unknown)(table);
    const empty = POLICIES.boundarySetup(EMPTY_SDK_HOMES);
    const sdk = POLICIES.boundarySetup({ homes: [{ owner: 'service:mail', dir: 'src/infrastructure/mail', packages: ['@example-sdk/mail'] }], clientUi: [] });

    expect(missing(undefined)).toThrow(TypeError);
    expect(missing(null)).toThrow(TypeError);
    expect(missing({})).toThrow(TypeError);
    expect(missing({ homes: [] })).toThrow(TypeError);
    expect(empty.options).toEqual({ default: 'disallow', checkAllOrigins: true, policies: [...POLICIES.BOUNDARY_POLICIES, POLICIES.NODE_MODULES_WALK_POLICY] });
    expect(empty.files).toEqual([]);
    expect(sdk.files).toEqual([{ category: 'sdk-home:service:mail', pattern: 'src/infrastructure/mail/**' }]);
    expect(sdk.options.policies.length).toBe(POLICIES.BOUNDARY_POLICIES.length + 2);
    expect(Object.isFrozen(sdk.options)).toBe(true);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-002
  it('`@kaninabe/lint-config/policies` の公開面に、表を要らない境界の設定の定数は無い', () => {
    const exported = Object.entries(POLICIES as unknown as Record<string, unknown>);
    const constants = exported.filter(([, value]) => typeof value === 'object' && value !== null && !Array.isArray(value) && 'checkAllOrigins' in value).map(([name]) => name);

    expect(Object.keys(POLICIES)).not.toContain('BOUNDARY_RULE_OPTIONS');
    expect(constants).toEqual([]);
    expect(typeof POLICIES.boundarySetup).toBe('function');
  });
});

describe('配線の見張りテストの生成', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-003
  it('実装の木があり範囲に持ち主が入る題材(SDK の表が空の題材も)が表 3 つを読んで突き合わせる見張りを出し(出した本文は置き場のとおりに、チェックアウトとコピーの両方の形で製品の lint を通る)、実装の木が無ければ出さない', async () => {
    const files = await Promise.all(SAMPLES.map(async (name) => [name, [...(await runSampleSystem(name)).generatedFiles].filter(([file]) => file.endsWith('/lint-wiring.unit.test.ts'))] as const));
    const none = lintWiringTestGenerator.generate({} as never, { roots: { app: null }, layout: {} } as never);

    expect(files.map(([name, found]) => `${name}:${String(found.length)}`)).toEqual(SAMPLES.map((name) => `${name}:1`));
    for (const [, found] of files) {
      const text = found[0]?.[1] ?? '';
      expect(found[0]?.[0]).toBe('app/src/infrastructure/__tests__/generated/lint-wiring.unit.test.ts');
      for (const table of ['src/domain/generated/sdk-homes.json', 'src/domain/generated/lint-exceptions.json', 'src/domain/generated/framework-structure.json']) expect(text).toContain(`table('${table}')`);
      expect(text).toContain("import { lintWiringProblems } from '@kaninabe/lint-config/wiring';");
      expect(text).toContain('expect(problems).toEqual([]);');
      expect(text).toContain("fileURLToPath(new URL('../../../../', import.meta.url))");
      expect(text).not.toContain('process.cwd');
    }
    expect(none).toEqual([]);

    // 生成した本文を、置き場のとおりの製品の木(チェックアウトの形とコピーの形)に置いて lint する: 製品の lint で import が通ること(置き場の分類が import を許すこと)
    const placed = files.find(([name]) => name === 'library')?.[1][0];
    const rel = (placed?.[0] ?? '').replace(/^app\//, '');
    const linted = await Promise.all(LAYOUT_KINDS.map(async (kind) => [kind, (await lintProbe(TREES.get(kind) as ProductTree, { [rel]: placed?.[1] ?? '' })).get(rel)] as const));
    expect(Object.fromEntries(linted)).toEqual({ checkout: [], copy: [] });
  });
});

describe('配線の見張りテストの注釈', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-006
  it('生成した見張りテストは仕組みの台帳の id の注釈を `it` の直前の行に持つ(製品の台帳に行を書かせない)', async () => {
    const run = await runSampleSystem('library', { skipTypecheck: true });
    const text = [...run.generatedFiles].find(([file]) => file.endsWith('/lint-wiring.unit.test.ts'))?.[1] ?? '';
    const lines = text.split('\n');
    const at = lines.findIndex((line) => line.trimStart().startsWith('it('));
    const ledger = readFileSync(new URL('../../../../framework/guarantees.md', import.meta.url), 'utf-8');

    expect(at).toBeGreaterThan(0);
    expect(lines[at - 1]?.trim()).toBe('// @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-007');
    // 生成したテストの id は generated_role の行で宣言する(実装の行にすると、仕組みの根と製品の木の両方に同じ id が現れる)。
    expect(ledger).toMatch(/- id: TC-FW-LINTWIRE-007\n(?: {4}.*\n)*? {4}generated_role: lint-wiring-test\n/u);
    expect(ledger).not.toMatch(/- id: TC-FW-LINTWIRE-007\n(?: {4}.*\n)*? {4}implementation:/u);
    expect(text.split('@tc ').length - 1).toBe(1);
  });
});

/** 配線した設定の見本が読む生成物の表(外へ送る口・免除・構造を含む)。 */
const TABLE: SdkHomesTableShape & { readonly outbound: { readonly primitives: readonly string[]; readonly homes: readonly string[] } } = {
  homes: [{ owner: 'service:mail', dir: 'src/infrastructure/mail', packages: ['@example-sdk/mail'] }],
  clientUi: [{ owner: 'service:chat', file: 'src/components/chat.tsx', packages: ['example-chat-ui'] }],
  outbound: { primitives: ['node:https'], homes: ['src/infrastructure/mail'] },
};
const EXEMPTIONS = { $generated: 'x', 'src/operation/order/create.ts': { 'layer/no-raw-html': 'reason' } };
const LAYERS = ['domain', 'operation', 'infrastructure', 'composition', 'components', 'app'].map((name) => ({ name }));
const STRUCTURE = { layers: LAYERS, auxFiles: [], baseDirs: [{ root: 'product', path: 'src/operation/_template', layout: 'flat' }] };

/** 見本の設定の崩し方(どれも 1 か所だけ配線を外す)。 */
interface Wiring {
  readonly withCategories?: boolean;
  readonly outbound?: { readonly primitives: readonly string[]; readonly homes: readonly string[] };
  readonly withCheckAllOrigins?: boolean;
  readonly withExemptions?: boolean;
  readonly withBoundaries?: boolean;
  /** 末尾に足す設定(層のフォルダだけを狙う緩め・無視)。 */
  readonly extra?: readonly Linter.Config[];
  /** 許可を 1 つ足したポリシーを渡す(足し引きしない)。 */
  readonly extraPolicy?: boolean;
}

/** 製品の `eslint.config.mjs` が組む形の見本(表を `boundarySetup` と `layer` プラグインへ配線する)。 */
function productConfig(table: SdkHomesTableShape & { readonly outbound: Wiring['outbound'] }, wiring: Wiring): Linter.Config[] {
  const setup = POLICIES.boundarySetup(table);
  const layer = (require('@kaninabe/lint-config/rules') as { createLayerPlugin: (structure: unknown) => ESLint.Plugin }).createLayerPlugin(STRUCTURE);
  const base = wiring.withCheckAllOrigins === false ? { ...setup.options, checkAllOrigins: false } : setup.options;
  const options = wiring.extraPolicy === true ? { ...base, policies: [...base.policies, { from: { type: '*' }, allow: { to: { type: '*' } } }] } : base;
  const outbound = wiring.outbound ?? table.outbound;
  return [
    {
      files: ['src/**/*.{ts,tsx}'],
      languageOptions: { parser: require('@typescript-eslint/parser') as Linter.Parser },
      plugins: { boundaries: require('eslint-plugin-boundaries') as ESLint.Plugin, layer },
      settings: { 'boundaries/elements': [{ type: 'domain', pattern: 'src/domain' }], 'boundaries/files': wiring.withCategories === false ? [] : setup.files },
      rules: {
        ...(wiring.withBoundaries === false ? {} : { 'boundaries/dependencies': ['error', options] }),
        'layer/outbound-primitive-home': ['error', outbound],
        'layer/no-external-network': 'error',
        'layer/no-raw-html': 'error',
        'layer/operation-naming': 'error',
      },
    },
    ...((table.outbound?.homes.length ?? 0) > 0 ? [{ files: (table.outbound?.homes ?? []).map((home) => `${home}/**`), rules: { 'layer/no-external-network': 'off' } } as Linter.Config] : []),
    ...(wiring.withExemptions === false ? [] : [{ files: ['src/operation/order/create.ts'], rules: { 'layer/no-raw-html': 'off' } } as Linter.Config]),
    ...(wiring.extra ?? []),
  ];
}

/** 配線の見本を ESLint にかけて、突き合わせの食い違いを返す。 */
async function problemsOf(table: SdkHomesTableShape & { readonly outbound: Wiring['outbound'] }, wiring: Wiring = {}): Promise<readonly string[]> {
  const { lintWiringProblems } = (await import('@kaninabe/lint-config/wiring')) as { lintWiringProblems: (input: unknown) => Promise<string[]> };
  const eslint = new ESLint({ cwd: tree.app, overrideConfigFile: true, overrideConfig: productConfig(table, wiring) });
  return lintWiringProblems({ eslint, root: tree.app, sdkHomes: table, lintExceptions: EXEMPTIONS, frameworkStructure: STRUCTURE });
}

/** 層のフォルダだけを狙った緩め(`files` の下で規則を切る)。 */
const off = (dir: string, rule: string): Linter.Config => ({ files: [`${dir}/**`], rules: { [rule]: 'off' } });

describe('実効の設定の突き合わせ', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-004
  it('正しく配線した設定(表が空の製品も)は通り、配線の外し方(分類・outbound・checkAllOrigins・免除・境界の設定・層のフォルダだけの緩め・無視・足したポリシー)は名指しで落ちる', async () => {
    const empty = { ...EMPTY_SDK_HOMES, outbound: { primitives: [], homes: [] } };
    const cases: readonly (readonly [string, Promise<readonly string[]>, string])[] = [
      ['分類を落とす', problemsOf(TABLE, { withCategories: false }), 'boundaries/files に分類 sdk-home:service:mail が無い'],
      ['クライアント UI の分類を落とす', problemsOf(TABLE, { withCategories: false }), 'boundaries/files に分類 sdk-client-ui:src/components/chat.tsx が無い'],
      ['古い outbound', problemsOf(TABLE, { outbound: { primitives: ['node:https'], homes: [] } }), 'layer/outbound-primitive-home のオプションが sdk-homes.json の outbound と違う'],
      ['checkAllOrigins を落とす', problemsOf(TABLE, { withCheckAllOrigins: false }), 'checkAllOrigins が true でない'],
      ['免除の配線漏れ', problemsOf(TABLE, { withExemptions: false }), '免除した規則 layer/no-raw-html が効いている'],
      ['境界の設定が無い', problemsOf(TABLE, { withBoundaries: false }), 'boundaries/dependencies が効いていない'],
      ['src/app だけ境界を切る', problemsOf(TABLE, { extra: [off('src/app', 'boundaries/dependencies')] }), 'src/app: boundaries/dependencies が効いていない'],
      ['src/operation だけ境界を切る', problemsOf(TABLE, { extra: [off('src/operation', 'boundaries/dependencies')] }), 'src/operation: boundaries/dependencies が効いていない'],
      ['SDK の置き場がある製品で src/domain だけ境界を切る', problemsOf(TABLE, { extra: [off('src/domain', 'boundaries/dependencies')] }), 'src/domain: boundaries/dependencies が効いていない'],
      ['表が空の製品で src/infrastructure だけ境界を切る', problemsOf(empty, { extra: [off('src/infrastructure', 'boundaries/dependencies')] }), 'src/infrastructure: boundaries/dependencies が効いていない'],
      ['src/app を ignores に入れる', problemsOf(TABLE, { extra: [{ ignores: ['src/app/**'] }] }), 'src/app/wiring-probe.ts: ESLint の設定が解けない'],
      ['全部を許すポリシーを足す', problemsOf(TABLE, { extraPolicy: true }), '足し引きしない'],
      ['src/operation だけ外へ送る口の規則を切る', problemsOf(TABLE, { extra: [off('src/operation', 'layer/no-external-network')] }), 'src/operation: layer/no-external-network が効いていない'],
    ];
    const good = await problemsOf(TABLE);
    const emptyTable = await problemsOf(empty);
    const found = await Promise.all(cases.map(async ([name, problems, text]) => [name, (await problems).join('\n').includes(text)] as const));

    expect(good).toEqual([]);
    expect(emptyTable).toEqual([]);
    expect(Object.fromEntries(found)).toEqual(Object.fromEntries(cases.map(([name]) => [name, true])));
  });

  // @spec framework-guarantee-catalog @tc TC-FW-LINTWIRE-005
  it('外へ送る口の規則は、どの代表でも outbound.homes の外で切れていれば赤・中で効いていれば赤で、中で切れているのは免除として赤にしない', async () => {
    const wide = {
      homes: [...TABLE.homes, { owner: 'service:pay', dir: 'src/infrastructure/pay', packages: ['@example-sdk/pay'] }, { owner: 'service:relay', dir: 'src/infrastructure/mail/relay', packages: ['@example-sdk/relay'] }],
      clientUi: [...TABLE.clientUi, { owner: 'service:widget', file: 'src/infrastructure/mail/widget.tsx', packages: ['example-widget-ui'] }],
      outbound: TABLE.outbound,
    };
    const offFile = (file: string): Linter.Config => ({ files: [file], rules: { 'layer/no-external-network': 'off' } });
    const on = (files: string): Linter.Config => ({ files: [files], rules: { 'layer/no-external-network': 'error' } });
    const inside = 'layer/no-external-network が置き場の下でも効いている';
    const cases: readonly (readonly [string, Promise<readonly string[]>, string | null])[] = [
      ['outbound.homes の外の SDK の置き場で切る', problemsOf(wide, { extra: [off('src/infrastructure/pay', 'layer/no-external-network')] }), 'src/infrastructure/pay(service:pay): layer/no-external-network が効いていない'],
      ['outbound.homes の外のクライアント UI のファイルで切る', problemsOf(wide, { extra: [offFile('src/components/chat.tsx')] }), 'src/components/chat.tsx(service:chat): layer/no-external-network が効いていない'],
      ['outbound.homes の中の SDK の置き場は免除(切れていて正しい)', problemsOf(wide), null],
      ['outbound.homes の中のクライアント UI のファイルは免除(切れていて正しい)', problemsOf(wide), null],
      ['outbound.homes の中のクライアント UI のファイルだけで効かせる', problemsOf(wide, { extra: [on('src/infrastructure/mail/widget.tsx')] }), `src/infrastructure/mail/widget.tsx(service:widget): ${inside}`],
      ['outbound.homes の中の深い階層の SDK の置き場だけで効かせる', problemsOf(wide, { extra: [on('src/infrastructure/mail/relay/**')] }), `src/infrastructure/mail/relay(service:relay): ${inside}`],
      ['outbound.homes の置き場の全体で効かせる(免除の配線漏れ)', problemsOf(wide, { extra: [on('src/infrastructure/mail/**')] }), `src/infrastructure/mail(service:mail): ${inside}`],
    ];
    const results = await Promise.all(cases.map(async ([name, problems, text]) => [name, text === null ? (await problems).filter((line) => line.includes('mail')).length === 0 : (await problems).join('\n').includes(text)] as const));

    expect(await problemsOf(wide)).toEqual([]);
    expect(Object.fromEntries(results)).toEqual(Object.fromEntries(cases.map(([name]) => [name, true])));
  });
});
