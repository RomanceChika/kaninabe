/**
 * ブラウザ側の守りの見張りテスト(`code-browser-defense-tests`)の、実装の範囲(`implemented`)に対する印と前提。
 *
 * このテストは、cookie で認証する口と出口の関所の口(送信の連携の endpoints・認証の開始・ログアウト)を `import()` で読む。
 * **手書きの口を import する section は、持ち主の印でも支えの印でも、その口を持つカタログを前提(`requires`)に宣言する**
 * (頼る辺の確認は出す section の全部に行う。C33)。保証台帳の有無で分岐する 2 つの形が、同じ式(読み込む口を持つカタログ)から前提を作ることを固定する。
 *
 *   - 保証台帳が無い: 支え(`supports` = request gate を使う側)で、前提を持つ
 *   - 保証台帳がある: 持ち主 = 保証台帳で、前提を持つ(同じ前提)
 *   - 口の本文(`routeSources`)がある文脈で、範囲に画面しか無ければ頼る辺の error(口を持つカタログを名指す)。カタログを入れれば出て、
 *     読み込む手書きの口は宣言した口だけ
 *   - 読む口が 1 本も無い製品は前提を持たず、画面だけの範囲でも出る
 */

import { describe, expect, it } from 'vitest';
import { specModel, stubGuards } from '../../../../helpers/model-builder.js';
import { TEST_ROOTS } from '../../../../helpers/product-roots.js';
import { TEST_LAYOUT, TEST_PLATFORM } from '../../../../helpers/platform.js';
import { NO_GATES } from '../../../../helpers/generate-context.js';
import { externalModel, integration } from '../../../../helpers/external-builder.js';
import { authEntry, authLogout, authModel } from '../../../../helpers/auth-builder.js';
import { guaranteeModel } from '../../../../helpers/guarantee-builder.js';
import type { GenerateContext, GeneratedSection } from '../../../../../lib/gen-kit/generator.js';
import type { ScopeOwner } from '../../../../../lib/kernel/scope-owner.js';
import { layoutPath } from '../../../../../lib/model/product/layout.js';
import type { LayoutRole } from '../../../../../lib/model/product/layout.js';
import { AUTH_FLOW_ID } from '../../../../../lib/model/auth/parse-auth.js';
import { EXTERNAL_CATALOG_ID } from '../../../../../lib/model/external/parse-external.js';
import { GUARANTEE_CATALOG_ID } from '../../../../../lib/model/guarantee/namespace.js';
import { JOB_CATALOG_ID } from '../../../../../lib/model/job/parse-jobs.js';
import { composeGenerationScope, GenerationDependencyError } from '../../../../../lib/scope/generation.js';
import { REQUEST_GATE_CONSUMERS } from '../../../../../lib/targets/nextjs/generate/code-browser-defense.js';
import { browserDefenseTestsGenerator } from '../../../../../lib/targets/nextjs/generate/code-browser-defense-tests.js';

const SCREEN: ScopeOwner = { kind: 'screen', id: 'item-list' };
const AUTH: ScopeOwner = { kind: 'catalog', id: AUTH_FLOW_ID };
const EXTERNAL_OWNER: ScopeOwner = { kind: 'catalog', id: EXTERNAL_CATALOG_ID };
const GUARANTEES: ScopeOwner = { kind: 'catalog', id: GUARANTEE_CATALOG_ID };
const JOBS: ScopeOwner = { kind: 'catalog', id: JOB_CATALOG_ID };
const UNIVERSE: readonly ScopeOwner[] = [SCREEN, AUTH, EXTERNAL_OWNER, GUARANTEES, JOBS];
const ROOTS = { app: TEST_ROOTS.app, generated: TEST_ROOTS.generated };

/** 宣言した cookie の口(送信の連携 2 本と、認証の開始・ログアウト)。 */
const EXTERNAL = externalModel([integration('chat', { service: 'anthropic', effect: 'read', endpoints: ['/api/ai/a', '/api/ai/b'] })]);
const DECLARED_ROUTES = ['@/app/api/ai/a/route', '@/app/api/ai/b/route', '@/app/api/auth/sign-in/route', '@/app/api/auth/logout/route'];

function placeOf(role: LayoutRole, key: string): string {
  return layoutPath(TEST_LAYOUT, TEST_ROOTS.app, role, key) ?? '';
}

/** 口の本文がある文脈(手書きの口を数えるには本文が要る。これが無い文脈では口の表は cookie の口の POST 既定だけになる)。 */
const ROUTE_SOURCES = new Map([
  [placeOf('http-entry', '/api/ai/a'), 'export const POST = guardRoute(async () => new Response());'],
  [placeOf('http-entry', '/api/ai/b'), 'export const POST = guardRoute(async () => new Response());'],
  [placeOf('http-entry', '/api/auth/sign-in'), 'export const POST = guardRoute(async () => new Response());'],
  [placeOf('http-entry', '/api/auth/logout'), 'export const POST = guardRoute(async () => new Response());'],
]);

function context(extra: Partial<GenerateContext> = {}): GenerateContext {
  return { guards: stubGuards(), roots: TEST_ROOTS, platform: TEST_PLATFORM, layout: TEST_LAYOUT, gates: NO_GATES, ...extra };
}

/** 保証台帳が無い・口の本文がある文脈。 */
const WITHOUT_CATALOG = (): GenerateContext => context({ external: EXTERNAL, auth: authModel({ start: authEntry('start'), logout: authLogout() }), routeSources: ROUTE_SOURCES });
/** 同じ文脈に保証台帳だけを足したもの。 */
const WITH_CATALOG = (): GenerateContext => ({ ...WITHOUT_CATALOG(), guarantees: guaranteeModel([]) });

const sectionsOf = (ctx: GenerateContext): readonly GeneratedSection[] => browserDefenseTestsGenerator.generate(specModel([]), ctx);
const byFileOf = (ctx: GenerateContext): Map<string, readonly GeneratedSection[]> => new Map(sectionsOf(ctx).map((section) => [section.file, [section]]));
const idsOf = (owners: readonly ScopeOwner[] | undefined): string[] => (owners ?? []).map((owner) => owner.id).sort();
const only = (...ids: readonly string[]): { readonly declared: true; readonly ids: readonly string[] } => ({ declared: true, ids });

/** 生成した本文が `import()` で読む route の指定(手書きの口)。 */
function importedRoutes(content: string): string[] {
  return [...content.matchAll(/import\('(@\/app\/[^']+\/route)'\)/gu)].map((match) => match[1] ?? '');
}

describe('browser-defense のテストの印: 2 つの形が同じ前提を持つ', () => {
  it('保証台帳が無ければ支え(request gate を使う側)で、読む口を持つカタログを前提にする', () => {
    const scope = sectionsOf(WITHOUT_CATALOG())[0]?.scope;

    expect(scope).toMatchObject({ supports: REQUEST_GATE_CONSUMERS });
    expect(scope).toHaveProperty('requires');
    expect(idsOf(scope !== undefined && 'requires' in scope ? scope.requires : undefined)).toEqual([AUTH_FLOW_ID, EXTERNAL_CATALOG_ID].sort());
  });

  it('保証台帳があれば持ち主 = 保証台帳で、同じ前提を持つ', () => {
    const scope = sectionsOf(WITH_CATALOG())[0]?.scope;

    expect(scope).toMatchObject({ owned: [GUARANTEES] });
    expect(idsOf(scope !== undefined && 'requires' in scope ? scope.requires : undefined)).toEqual([AUTH_FLOW_ID, EXTERNAL_CATALOG_ID].sort());
  });

  it('2 つの形の前提は同じ(式が 1 つ)。口の本文が無い文脈でも、前提は宣言した cookie の口から決まる', () => {
    const requires = (ctx: GenerateContext): string[] => {
      const scope = sectionsOf(ctx)[0]?.scope;
      return idsOf(scope !== undefined && 'requires' in scope ? scope.requires : undefined);
    };
    const { routeSources: _omitted, ...noSources } = WITHOUT_CATALOG();

    expect(requires(WITH_CATALOG())).toEqual(requires(WITHOUT_CATALOG()));
    expect(requires({ ...noSources, guarantees: guaranteeModel([]) })).toEqual(requires(noSources));
    expect(requires(noSources)).toEqual([AUTH_FLOW_ID, EXTERNAL_CATALOG_ID].sort());
  });
});

describe('browser-defense のテストと範囲(口を持つカタログが範囲の外なら頼る辺の error)', () => {
  it('保証台帳が無く、画面だけを範囲に入れると、口を持つ 2 つのカタログを名指して止まる(手書きの口の import を黙って出さない)', () => {
    const run = (): unknown => composeGenerationScope(byFileOf(WITHOUT_CATALOG()), only('item-list'), UNIVERSE, ROOTS);

    expect(run).toThrow(GenerationDependencyError);
    try {
      run();
    } catch (error) {
      if (!(error instanceof GenerationDependencyError)) throw error;
      expect(error.findings).toHaveLength(2);
      expect(error.findings.every((finding) => finding.verifier === 'C33')).toBe(true);
      const text = error.findings.map((finding) => finding.message).join('\n');
      expect(text).toContain(AUTH_FLOW_ID);
      expect(text).toContain(EXTERNAL_CATALOG_ID);
      expect(text).toContain(placeOf('browser-defense-test', ''));
    }
  });

  it('保証台帳があり、台帳だけを範囲に入れても、同じ 2 つのカタログを名指して止まる(2 つの形で同じ振る舞い)', () => {
    expect(() => composeGenerationScope(byFileOf(WITH_CATALOG()), only(GUARANTEE_CATALOG_ID), UNIVERSE, ROOTS)).toThrow(GenerationDependencyError);
  });

  it('1 つだけ範囲に入れても、残りのカタログを名指して止まる', () => {
    try {
      composeGenerationScope(byFileOf(WITHOUT_CATALOG()), only('item-list', AUTH_FLOW_ID), UNIVERSE, ROOTS);
      throw new Error('止まりませんでした');
    } catch (error) {
      if (!(error instanceof GenerationDependencyError)) throw error;
      expect(error.findings).toHaveLength(1);
      expect(error.findings[0]?.message).toContain(EXTERNAL_CATALOG_ID);
    }
  });

  it('口を持つカタログを範囲に入れれば出て、読み込む手書きの口は宣言した口だけ(どちらの形でも)', () => {
    const withoutCatalog = composeGenerationScope(byFileOf(WITHOUT_CATALOG()), only('item-list', AUTH_FLOW_ID, EXTERNAL_CATALOG_ID), UNIVERSE, ROOTS);
    const withCatalog = composeGenerationScope(byFileOf(WITH_CATALOG()), only(GUARANTEE_CATALOG_ID, AUTH_FLOW_ID, EXTERNAL_CATALOG_ID), UNIVERSE, ROOTS);

    for (const result of [withoutCatalog, withCatalog]) {
      expect(result.kept.size).toBe(1);
      const content = [...result.kept.values()][0]?.[0]?.content ?? '';
      const imported = importedRoutes(content);
      expect(imported.length).toBeGreaterThan(0);
      expect(imported.every((route) => DECLARED_ROUTES.includes(route))).toBe(true);
      expect(new Set(imported)).toEqual(new Set(DECLARED_ROUTES));
    }
  });

  it('使う側が範囲に無ければ落ち、前提は数えない(範囲が表だけなら error も出も無い)', () => {
    const universe = [...UNIVERSE, { kind: 'table', id: 'table-items' } as const];
    const result = composeGenerationScope(byFileOf(WITHOUT_CATALOG()), only('table-items'), universe, ROOTS);

    expect(result.kept.size).toBe(0);
    expect(result.dropped).toEqual([placeOf('browser-defense-test', '')]);
  });

  it('読む口が 1 本も無い製品は前提を持たず、画面だけの範囲でも出る(口の無い製品に前提を作らない)', () => {
    const ctx = context();
    const scope = sectionsOf(ctx)[0]?.scope;

    expect(scope).toMatchObject({ supports: REQUEST_GATE_CONSUMERS });
    expect(idsOf(scope !== undefined && 'requires' in scope ? scope.requires : undefined)).toEqual([]);
    expect(composeGenerationScope(byFileOf(ctx), only('item-list'), UNIVERSE, ROOTS).kept.size).toBe(1);
  });
});
