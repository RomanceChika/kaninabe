/**
 * 権限の生成器(`code-grants.ts`)が出す**公開面の閉世界**: 権限の migration の節と、ACL の期待表の `exposureExpectation`。
 *
 * 規約網羅(surface-spec-writing.md §いまの後段では / enforcement-matrix D20):
 *   - 期待表の `exposureExpectation` は、設定の接続ロール・設定名・`exposedSchema` 1 つ・無いべき拡張を持つ(製品の parity テストが DB のカタログと突き合わせる)
 *   - **`grants_migration` を宣言しない系でも期待表は出す**(誰も閉じていない状態が突合から消えない)
 *   - 公開面を外へ出さない構成では、migration にも節は無く、期待は `null` と言う(値を発明しない)
 *   - 別の設定では、期待の綴りも設定から引かれる
 *   - 権限の migration の末尾に、期待と同じ値の節が出る(migration と期待は同じ設定から出る)
 */

import { describe, expect, it } from 'vitest';
import { grantsGenerator } from '../../../../lib/generate/render/code-grants.js';
import type { GenerateContext } from '../../../../lib/gen-kit/generator.js';
import type { PlatformProfile } from '../../../../lib/model/product/platform-profile.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { aggregate, entitySpec, field, specModel, stubGuards } from '../../../helpers/model-builder.js';
import { accessSpec } from '../../../helpers/model-builder-v8plus.js';
import { NO_GATES } from '../../../helpers/generate-context.js';
import { FOREIGN_PLATFORM, TEST_LAYOUT, TEST_PLATFORM } from '../../../helpers/platform.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';

const model = specModel([
  aggregate('shelf', {
    entity: entitySpec('shelf', { fields: [field('id', { kind: 'uuid' })] }),
    access: accessSpec('shelf'),
  }),
]);

/** 権限の migration を宣言するか(`false` なら宣言の無い系)を選べる生成の入力。 */
function contextOf(platform: PlatformProfile, declared = true): GenerateContext {
  return {
    roots: TEST_ROOTS,
    platform,
    layout: TEST_LAYOUT,
    gates: NO_GATES,
    guards: stubGuards(),
    dataTables: dataTableModel([dataTable('shelves', { entity: 'shelf', surfaceMigration: '20260101000001_api_view_shelves.sql' })]),
    surface: {
      available: true,
      spec: {
        id: 'surface',
        surfaceBaseMigration: '20260101000000_api_base.sql',
        ...(declared ? { grantsMigration: '20260101000002_grants.sql' } : {}),
        handWrittenViews: [],
        location: { file: 'docs/specs/backend/surface.md' },
      },
    },
  };
}

/** 生成の出力から、期待表と権限の migration を取り出す。 */
function outputsOf(context: GenerateContext): { readonly expectations: string; readonly migration: string | undefined } {
  const sections = grantsGenerator.generate(model, context);
  return {
    expectations: sections.find((section) => section.file.endsWith('acl-expectations.ts'))?.content ?? '',
    migration: sections.find((section) => section.file.endsWith('_grants.sql'))?.content,
  };
}

describe('exposureExpectation(ACL の期待表)', () => {
  it('接続ロール・設定名・公開スキーマ 1 つ・無いべき拡張を、設定から出す', () => {
    const { expectations } = outputsOf(contextOf(TEST_PLATFORM));
    expect(expectations).toContain('export const exposureExpectation');
    expect(expectations).toMatch(/apiRole: 'authenticator'/u);
    expect(expectations).toMatch(/setting: 'pgrst\.db_schemas'/u);
    expect(expectations).toMatch(/schemas: \[\s*'api',?\s*\]/u);
    expect(expectations).toMatch(/absentExtensions: \[\s*'pg_graphql',?\s*\]/u);
    expect(expectations).toMatch(/databaseSpecificSetting: 'absent'/u);
  });

  it('期待の型(ExposureExpectation)を宣言し、値は凍結される', () => {
    const { expectations } = outputsOf(contextOf(TEST_PLATFORM));
    expect(expectations).toContain('export interface ExposureExpectation');
    expect(expectations).toMatch(/exposureExpectation: ExposureExpectation \| null = deepFreeze\(/u);
  });

  it('権限の migration を宣言しない系でも期待は出る(誰も閉じていない状態が突合から消えない)', () => {
    const { expectations, migration } = outputsOf(contextOf(TEST_PLATFORM, false));
    expect(migration).toBeUndefined();
    expect(expectations).toMatch(/apiRole: 'authenticator'/u);
  });

  it('公開面を外へ出さない構成では、期待は null で、migration にも節は無い(期待の値を発明しない)', () => {
    const unsupported: PlatformProfile = { ...TEST_PLATFORM, surfaceExposure: { kind: 'unsupported', reason: '権限が SQL の外にある API 層' } };
    const { expectations, migration } = outputsOf(contextOf(unsupported));
    expect(expectations).toMatch(/exposureExpectation: ExposureExpectation \| null = null;/u);
    expect(migration).not.toContain('pg_graphql');
  });

  it('別の設定では、期待の綴りが全部設定から引かれ、Supabase の綴りが残らない', () => {
    const { expectations } = outputsOf(contextOf(FOREIGN_PLATFORM));
    expect(expectations).toMatch(/apiRole: 'gateway'/u);
    expect(expectations).toMatch(/setting: 'gw\.schemas'/u);
    expect(expectations).toMatch(/schemas: \[\s*'edge',?\s*\]/u);
    expect(expectations).toMatch(/absentExtensions: \[\s*'gql_ext',\s*'rest_ext',?\s*\]/u);
    expect(expectations).not.toMatch(/authenticator|pgrst|pg_graphql/u);
  });
});

describe('権限の migration の公開面の節', () => {
  it('migration の末尾に、期待と同じ値の節が出る', () => {
    const { migration } = outputsOf(contextOf(TEST_PLATFORM));
    expect(migration).toContain('drop extension if exists pg_graphql;');
    expect(migration).toContain("alter role authenticator set pgrst.db_schemas = 'api';");
    expect(migration?.trimEnd().split('\n').pop()).toBe("notify pgrst, 'reload schema';");
  });
});
