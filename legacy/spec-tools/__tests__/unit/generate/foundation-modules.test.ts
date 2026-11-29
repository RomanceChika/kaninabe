/**
 * 手書きの module の分類(`foundationFilesOf` / `classifyHandWritten`)— 土台か、持ち主のあるものか。
 *
 * 生成物は、製品が手で書く module を import する。そのうち**仕様の持ち主を持たず、範囲(`implemented`)に入れる id が無いもの**が土台で、
 * 頼る辺(`requires`)では表せない。範囲の最初の単位までに製品が用意するもので、無ければ製品の型検査が落とす(`generate` は見ない。floor)。
 * 残りは持ち主のある module(操作の hooks = その操作の action_spec、認証基盤の配線先 = 認証フロー、など)。一覧を引く 1 か所は `lib/generate/body-modules.ts` で、次を固定する。
 *
 *   - 土台の一覧の中身(置き場の配置から引く。綴りを持たない)
 *   - 生成物が import する手書きの口の全部(`BodyModules` の口)が、土台か持ち主のどちらかに分類される(掃引)。どちらでもなければ null で、呼び手が止める
 *   - リクエスト前段とハーネスのアダプタ(支えの印)が import する手書きの module は、土台だけ(それ以外の手書きを足したら、この test が落ちる)
 *   - 支えの印は前提(`requires`)を持たない(土台は前提の表現ではない)
 */

import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { bodyModulesOf, classifyHandWritten, foundationFilesOf, FOUNDATION_COMPONENTS, type HandWrittenClass, type HandWrittenKeys } from '../../../lib/generate/body-modules.js';
import type { GeneratedScope } from '../../../lib/gen-kit/scope-mark.js';
import type { ScopeOwner } from '../../../lib/kernel/scope-owner.js';
import { AUTH_FLOW_ID } from '../../../lib/model/auth/parse-auth.js';
import { EXTERNAL_CATALOG_ID } from '../../../lib/model/external/parse-external.js';
import { JOB_CATALOG_ID } from '../../../lib/model/job/parse-jobs.js';
import { harnessAdapterSections } from '../../../lib/generate/render/code-harness-adapters.js';
import { layoutModule, layoutPath } from '../../../lib/model/product/layout.js';
import { browserDefenseGenerator } from '../../../lib/targets/nextjs/generate/code-browser-defense.js';
import { importRefusal } from '../../helpers/closed-world.js';
import { importClosure } from '../../helpers/import-closure.js';
import { NO_GATES } from '../../helpers/generate-context.js';
import { specModel, stubGuards } from '../../helpers/model-builder.js';
import { TEST_LAYOUT, TEST_PLATFORM } from '../../helpers/platform.js';
import { TEST_ROOTS } from '../../helpers/product-roots.js';

const APP = TEST_ROOTS.app ?? '';
const withoutExtension = (file: string | null): string => (file ?? '').replace(/\.tsx?$/u, '');
const OPTIONS = { aliasModule: layoutModule(TEST_LAYOUT, 'source-root') ?? '', aliasRoot: layoutPath(TEST_LAYOUT, APP, 'source-root') ?? '' };

const CTX = { layout: TEST_LAYOUT, roots: TEST_ROOTS };
const ORIGIN = { what: '土台の掃引', location: { file: 'specs' } };
const ACTION_A: ScopeOwner = { kind: 'action', id: 'loan-checkout-action' };
const ACTION_B: ScopeOwner = { kind: 'action', id: 'loan-return-action' };
const USECASE: ScopeOwner = { kind: 'usecase', id: 'borrow_book' };
const JOB: ScopeOwner = { kind: 'catalog', id: JOB_CATALOG_ID };
const EXTERNAL: ScopeOwner = { kind: 'catalog', id: EXTERNAL_CATALOG_ID };
const AUTH: ScopeOwner = { kind: 'catalog', id: AUTH_FLOW_ID };
const KEYS: HandWrittenKeys = {
  opOwners: new Map([
    ['loan.checkout', ACTION_A],
    ['loan.return', ACTION_B],
  ]),
  adapters: ['app/src/infrastructure/sample/adapter.ts'],
  entries: [
    { url: '/api/jobs/tick', owner: JOB },
    { url: '/api/partner/ping', owner: EXTERNAL },
    { url: '/api/auth/start', owner: AUTH },
  ],
  computeOwners: new Map<string, readonly ScopeOwner[]>([
    ['dueDate', [ACTION_A, USECASE]],
    ['lateFee', [ACTION_B]],
  ]),
  bindingPorts: ['SamplePort'],
};
const classify = (module: string): HandWrittenClass | null => classifyHandWritten(CTX, KEYS, module);
/** 指定子(`@/…`)を、リポジトリルート相対のパスに直す(`importClosure` が引くのと同じ別名の読み)。 */
const resolve = (specifier: string): string => {
  const alias = OPTIONS.aliasModule;
  return specifier.startsWith(`${alias}/`) ? `${OPTIONS.aliasRoot}/${specifier.slice(alias.length + 1)}` : specifier;
};
const placeOf = (role: Parameters<typeof layoutPath>[2], key?: string): string => withoutExtension(layoutPath(TEST_LAYOUT, APP, role, key));

describe('土台の一覧', () => {
  it('持ち主を持たない手書きの口の全部(認証・時計・DB の口・セッション更新・入場判定・ハーネスの口・UI 部品 5 本・操作テストの土台 2 本)で、置き場は配置から引く(綴りを持たない)', () => {
    const foundation = foundationFilesOf(CTX);
    const testsDir = path.posix.dirname(path.posix.dirname(layoutPath(TEST_LAYOUT, APP, 'operation-test', 'agg.go') ?? ''));

    expect([...foundation].sort()).toEqual(
      [
        placeOf('auth-composition'),
        placeOf('system-clock'),
        placeOf('db-ports'),
        placeOf('session-refresh'),
        placeOf('preflight-module'),
        placeOf('harness-adapter', 'harness-ports'),
        ...FOUNDATION_COMPONENTS.map((name) => placeOf('shared-component', name)),
        `${path.posix.dirname(testsDir)}/plan-harness`,
        `${path.posix.dirname(testsDir)}/plan-property`,
      ].sort(),
    );
    expect(FOUNDATION_COMPONENTS).toHaveLength(5);
    expect(foundation.every((file) => !/\.tsx?$/u.test(file))).toBe(true);
  });

  it('生成器が import する手書きの UI 部品の名前は、一覧の 5 本だけ(`nav-link` は説明文の綴りで import ではない)', () => {
    const root = path.join(import.meta.dirname, '../../../lib');
    const used = new Set<string>();
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) walk(path.join(dir, entry.name));
        else if (entry.name.endsWith('.ts')) for (const match of readFileSync(path.join(dir, entry.name), 'utf-8').matchAll(/\.component\('([a-z-]+)'\)/gu)) used.add(match[1] ?? '');
      }
    };
    walk(root);
    used.delete('nav-link');

    expect([...used].sort()).toEqual([...FOUNDATION_COMPONENTS].sort());
  });
});

describe('生成物が import する手書きの口の全部が、土台か持ち主のどちらかに分類される(掃引)', () => {
  const modules = bodyModulesOf(CTX, ORIGIN);
  const FOUNDATION = { foundation: true };

  it.each([
    ['認証の組み立て', modules.auth(), FOUNDATION],
    ['時計', modules.clock(), FOUNDATION],
    ['DB への口の束', modules.dbPorts(), FOUNDATION],
    ['セッションの更新', modules.sessionRefresh(), FOUNDATION],
    ['入場判定', modules.preflight(), FOUNDATION],
    ...FOUNDATION_COMPONENTS.map((name) => [`手書きの UI 部品 ${name}`, modules.component(name), FOUNDATION] as const),
    ['操作 loan.checkout の hooks', modules.operationHooks('loan.checkout'), { ownedBy: [ACTION_A] }],
    ['操作 loan.return の hooks', modules.operationHooks('loan.return'), { ownedBy: [ACTION_B] }],
    ['computes の純関数(複数の持ち主が宣言)', modules.computes('dueDate'), { ownedBy: [ACTION_A, USECASE] }],
    ['computes の純関数(1 つの持ち主)', modules.computes('lateFee'), { ownedBy: [ACTION_B] }],
    ['認証基盤の配線先', modules.platformBinding('SamplePort'), { ownedBy: [AUTH] }],
    ['認証基盤の配線先の場面', modules.platformScenario('SamplePort'), { ownedBy: [AUTH] }],
    ['ジョブの口', placeOf('http-entry', '/api/jobs/tick'), { ownedBy: [JOB] }],
    ['送信の連携の口', placeOf('http-entry', '/api/partner/ping'), { ownedBy: [EXTERNAL] }],
    ['サインイン開始の口', placeOf('http-entry', '/api/auth/start'), { ownedBy: [AUTH] }],
    ['外部連携のアダプタ', 'app/src/infrastructure/sample/adapter', { ownedBy: [EXTERNAL] }],
  ] as const)('%s', (_label, specifier, expected) => {
    expect(classify(resolve(specifier))).toEqual(expected);
  });

  it('一覧にも持ち主の決まるキーにも当たらない手書きの module は null(閉じた世界の外)', () => {
    expect(classify(`${APP}/src/lib/unlisted-helper`)).toBeNull();
    expect(classify(`${APP}/src/infrastructure/unlisted/adapter`)).toBeNull();
    // UI 部品の置き場の根の下でも、一覧の 5 本以外は当たらない
    expect(classify(resolve(modules.component('unlisted-widget')))).toBeNull();
    // 置き場だけが同じで、仕様が名指していない口・純関数・配線先も当たらない
    expect(classify(placeOf('http-entry', '/api/unlisted/route'))).toBeNull();
    expect(classify(placeOf('computes-module', 'unlistedCompute'))).toBeNull();
    expect(classify(placeOf('platform-binding', 'UnlistedPort'))).toBeNull();
    expect(classify(resolve(modules.operationHooks('loan.unlisted')))).toBeNull();
  });
});

describe('閉世界の規則は、別の持ち主の module への辺を許さない', () => {
  const IN_SCOPE = [ACTION_A, ACTION_B, USECASE, JOB, EXTERNAL, AUTH].map((owner) => owner.id);
  const modules = bodyModulesOf(CTX, ORIGIN);
  const ownedSection = (owner: ScopeOwner, requires: readonly ScopeOwner[] = []): Exclude<GeneratedScope, { readonly ownerless: true }> => ({ owned: [owner], ...(requires.length === 0 ? {} : { requires }) });
  const refusal = (module: string, mark: Exclude<GeneratedScope, { readonly ownerless: true }>): string | null => importRefusal(classify(resolve(module)), mark, IN_SCOPE);

  it('口: 送信の連携を前提にする section は、認証の口(サインイン開始)も、ジョブの口も import できない。自分のカタログの口は import できる', () => {
    const section = ownedSection(ACTION_A, [EXTERNAL]);

    expect(refusal(placeOf('http-entry', '/api/auth/start'), section)).not.toBeNull();
    expect(refusal(placeOf('http-entry', '/api/jobs/tick'), section)).not.toBeNull();
    expect(refusal(placeOf('http-entry', '/api/partner/ping'), section)).toBeNull();
    expect(refusal(placeOf('http-entry', '/api/auth/start'), ownedSection(ACTION_A, [AUTH]))).toBeNull();
  });

  it('computes: 参照を宣言した持ち主の section だけが import できる(同じ種類の別の持ち主は import できない)', () => {
    expect(refusal(modules.computes('lateFee'), ownedSection(ACTION_A))).not.toBeNull();
    expect(refusal(modules.computes('lateFee'), ownedSection(ACTION_B))).toBeNull();
    expect(refusal(modules.computes('dueDate'), ownedSection(ACTION_B))).not.toBeNull();
    expect(refusal(modules.computes('dueDate'), ownedSection(ACTION_A))).toBeNull();
    expect(refusal(modules.computes('dueDate'), ownedSection(USECASE))).toBeNull();
    expect(refusal(modules.computes('dueDate'), ownedSection(ACTION_B, [ACTION_A]))).toBeNull();
  });

  it('hooks: 別の操作の hooks は import できない', () => {
    expect(refusal(modules.operationHooks('loan.return'), ownedSection(ACTION_A))).not.toBeNull();
    expect(refusal(modules.operationHooks('loan.return'), ownedSection(ACTION_B))).toBeNull();
  });

  it('範囲の外の前提では許さない / 一覧に無い UI 部品・土台は分類が無いので許さない / 土台はどの section も import できる', () => {
    expect(importRefusal(classify(resolve(modules.computes('lateFee'))), ownedSection(ACTION_A, [ACTION_B]), [ACTION_A.id])).not.toBeNull();
    expect(refusal(modules.component('unlisted-widget'), ownedSection(ACTION_A))).not.toBeNull();
    expect(refusal(modules.clock(), ownedSection(ACTION_A))).toBeNull();
    expect(importRefusal(classify(resolve(modules.component('form-row'))), { supports: [{ kind: 'screen' }] }, [])).toBeNull();
  });
});

describe('支えの section が import する手書きの module は、土台だけ', () => {
  const foundation = new Set(foundationFilesOf({ layout: TEST_LAYOUT, roots: TEST_ROOTS }));
  /** 生成物の根の下(出す側の file)は手書きではない。 */
  const generatedRoot = (file: string): boolean => file.startsWith(`${TEST_ROOTS.generated}/`);

  it('リクエスト前段: 手書きの import はセッションの更新だけで、支えの印は前提を持たない', () => {
    const sections = browserDefenseGenerator.generate(specModel([]), { guards: stubGuards(), roots: TEST_ROOTS, platform: TEST_PLATFORM, layout: TEST_LAYOUT, gates: NO_GATES });
    const gate = sections.find((section) => section.file.endsWith('/proxy.ts'));
    const closure = importClosure(new Map(sections.map((section) => [section.file, section.content])), OPTIONS);
    const handWritten = closure.handWritten.filter((edge) => !generatedRoot(edge.resolved ?? ''));

    expect(gate?.scope).toBeDefined();
    expect(gate?.scope !== undefined && 'supports' in gate.scope).toBe(true);
    expect(gate?.scope).not.toHaveProperty('requires');
    expect(handWritten.map((edge) => edge.resolved)).toEqual([withoutExtension(layoutPath(TEST_LAYOUT, APP, 'session-refresh'))]);
    expect(handWritten.every((edge) => foundation.has(edge.resolved ?? ''))).toBe(true);
  });

  it('ハーネスのアダプタ: 手書きの import は土台(口の実装)だけ。どれも支えの印で、前提を持たない', () => {
    const sections = harnessAdapterSections(TEST_ROOTS, TEST_LAYOUT);
    const closure = importClosure(new Map(sections.map((section) => [section.file, section.content])), OPTIONS);
    const handWritten = closure.handWritten.filter((edge) => !generatedRoot(edge.resolved ?? ''));

    expect(sections.length).toBeGreaterThan(0);
    for (const section of sections) {
      expect(section.scope !== undefined && 'supports' in section.scope).toBe(true);
      expect(section.scope).not.toHaveProperty('requires');
    }
    expect(handWritten.length).toBeGreaterThan(0);
    expect(handWritten.filter((edge) => !foundation.has(edge.resolved ?? '')).map((edge) => `${edge.from} → ${edge.specifier}`)).toEqual([]);
  });
});
