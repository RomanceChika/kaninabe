/**
 * `conditionalObjects` の `inScope` は「手書きの表が範囲の中」であって、「ガードが流れたときに表が在った」ではない。
 *
 * 存在ガードは、それを持つ migration を流した**その 1 回**だけ表の有無を見る。手書きの表を作る migration が、ガードを持つ生成
 * migration より**後ろの番号**なら、文は二度と流れない(表の DDL を作る側は手書きで、仕様に番号の宣言が無い)。この契約を、
 * 生成器の本物の出力(DDL の生成器・権限の組み立て・範囲の表の生成器)を小さな製品で順に流す形で固定する:
 *   - 手書きの表の migration が先 → 範囲の表が載せた文の全部が、順に流したあとの DB に在る
 *   - 後ろ(または間)→ 範囲の表は同じ `inScope: true` を言うが、DB に無い文がある(順序は製品の責務。検査は製品の突合の赤)
 * どの題材にも手書きの表は無いので、題材の突合は空どうしである。ここが空でない集合で「範囲の表 = 出した SQL の存在ガード」を見る。
 */

import { describe, expect, it } from 'vitest';
import { ddlGenerator } from '../../../../lib/generate/render/code-ddl.js';
import { implementedScopeGenerator } from '../../../../lib/generate/render/code-implemented-scope.js';
import type { GenerateContext } from '../../../../lib/gen-kit/generator.js';
import { buildGrantsMigration, grantPlans, NO_EXPOSURE_SECTION } from '../../../../lib/sql/grants-migration.js';
import { aggregate, entitySpec, field, specModel, stubGuards } from '../../../helpers/model-builder.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { TEST_PLATFORM, TEST_LAYOUT } from '../../../helpers/platform.js';
import { NO_GATES } from '../../../helpers/generate-context.js';
import { scopeOf } from '../../../helpers/implemented-scope-eval.js';

const DDL_NAME = '20260101000000_ddl_entries.sql';
const GRANTS_NAME = '20260301000000_grants.sql';
const LEDGER = dataTable('ledger', { internal: true });
const ENTRIES = dataTable('entries', {
  entity: 'entry',
  ddlMigration: DDL_NAME,
  foreignKeys: [{ column: 'ledger_id', references: 'ledger', onDelete: 'restrict' }],
});
const TABLES = [LEDGER, ENTRIES];
const MODEL = specModel([aggregate('entry', { entity: entitySpec('entry', { fields: [field('id', { kind: 'uuid' }), field('ledger_id', { kind: 'uuid' })] }) })]);
const OWNERS = TABLES.map((table) => ({ kind: 'table' as const, id: table.id }));

function contextOf(ids: readonly string[]): GenerateContext {
  return {
    roots: TEST_ROOTS,
    platform: TEST_PLATFORM,
    layout: TEST_LAYOUT,
    gates: NO_GATES,
    guards: stubGuards(),
    dataTables: dataTableModel(TABLES),
    // 権限の migration を宣言した surface(`carriedBy` が生成器の配線を通って出ることを、出力のファイルで見る)
    surface: {
      available: true,
      spec: { id: 'surface', grantsMigration: GRANTS_NAME, handWrittenViews: [], location: { file: 'docs/specs/backend/surface.md', pointer: '' } },
    },
    implementedScope: { implemented: { declared: true, ids }, owners: OWNERS },
  };
}

/** 存在ガードの下の文(待つ表と、外部キーか権限かの鍵)。 */
function guardedBlocks(sql: string): { tables: string[]; object: string }[] {
  const blocks: { tables: string[]; object: string }[] = [];
  for (const found of sql.matchAll(/if ((?:to_regclass\('public\.[a-z_]+'\) is not null(?: and )?)+) then([\s\S]*?)\n\s*end if;/gu)) {
    const tables = [...(found[1] ?? '').matchAll(/public\.([a-z_]+)/gu)].map((match) => match[1] ?? '');
    const body = found[2] ?? '';
    const fk = /alter table public\.([a-z_]+) add constraint ([a-z_]+)/u.exec(body);
    const grant = /grant [a-z, ]+ on public\.([a-z_]+) to/u.exec(body);
    if (fk !== null) blocks.push({ tables, object: `foreign-key:${fk[1] ?? ''}.${fk[2] ?? ''}` });
    else if (grant !== null) blocks.push({ tables, object: `grant:${grant[1] ?? ''}` });
  }
  return blocks;
}

/** 生成器が出した migration と、手書きの表の migration を番号順に流して、**流した時点で表が揃っていた**文の鍵を返す。 */
function appliedObjects(handWrittenName: string): { applied: string[]; emitted: string[] } {
  const ctx = contextOf(['table-entries', 'table-ledger']);
  const ddl = ddlGenerator.generate(MODEL, ctx).find((section) => section.file.endsWith(DDL_NAME));
  expect(ddl, '表の DDL の migration が出ている').toBeDefined();
  const files: { name: string; sql: string }[] = [
    { name: DDL_NAME, sql: ddl?.content ?? '' },
    { name: GRANTS_NAME, sql: buildGrantsMigration(grantPlans(TABLES, TEST_PLATFORM), undefined, NO_EXPOSURE_SECTION) },
    { name: handWrittenName, sql: 'create table public.ledger (id uuid primary key);' },
  ].sort((a, b) => (a.name < b.name ? -1 : 1));
  const existing = new Set<string>();
  const applied: string[] = [];
  const emitted: string[] = [];
  for (const file of files) {
    // 表を作る文は、同じ migration の外部キー・権限より前にある(生成 DDL の並び)。先に数えてからガードを見る。
    for (const created of file.sql.matchAll(/create table (?:if not exists )?public\.([a-z_]+)/gu)) existing.add(created[1] ?? '');
    for (const block of guardedBlocks(file.sql)) {
      emitted.push(block.object);
      if (block.tables.every((table) => existing.has(table))) applied.push(block.object);
    }
  }
  return { applied: applied.sort(), emitted: emitted.sort() };
}

/** 生成器が書いた `implemented-scope.ts` を読んで、範囲の表を取り出す(配線を通した本物の出力)。 */
function generatedScope(ids: readonly string[]) {
  return scopeOf(implementedScopeGenerator.generate(MODEL, contextOf(ids))[0]?.content ?? '');
}

/**
 * 出力した `implemented-scope.ts` の `carriedBy` と `dependsOn` だけから、順序で在る文を予測する(後の検査・消費側が使える形)。
 * 手書きの表の migration の名前は仕様に無いので、呼び手が表ごとに渡す。待つ表が全部、`carriedBy` より前に作られるときだけ在る。
 * 表に載らない文(待つ表が生成物だけ)は、流した SQL に出たものから導く(載せない = 常に在る)。
 */
function predicted(migrationOf: Readonly<Record<string, string>>, emitted: readonly string[]): string[] {
  const conditional = generatedScope(['table-entries', 'table-ledger']).conditionalObjects;
  const waiting = Object.entries(conditional)
    .filter(([, object]) => object.carriedBy !== null && object.dependsOn.every((table) => (migrationOf[table] ?? '\uffff') < (object.carriedBy ?? '')))
    .map(([key]) => key);
  return [...waiting, ...emitted.filter((object) => conditional[object] === undefined)].sort();
}

describe('conditionalObjects — 手書きの表の migration の順序', () => {
  it('carriedBy は生成器の配線を通って出る(外部キーは制約を張る表の ddl_migration・権限は surface の grants_migration)。出力から導いた予測は流した結果と一致する(先・間・後)', () => {
    const conditional = generatedScope([]).conditionalObjects;

    expect(conditional['foreign-key:entries.entries_ledger_id_fkey']?.carriedBy).toBe(DDL_NAME);
    expect(conditional['grant:ledger']?.carriedBy).toBe(GRANTS_NAME);
    expect(Object.values(conditional).filter((object) => object.carriedBy === null)).toEqual([]);
    for (const name of ['20251231000000_ledger.sql', '20260201000000_ledger.sql', '20260401000000_ledger.sql']) {
      const { applied, emitted } = appliedObjects(name);
      expect(predicted({ ledger: name }, emitted), name).toEqual(applied);
    }
  });

  const scope = generatedScope;

  it('範囲の表は、手書きの表が範囲の中なら外部キーも権限も inScope: true と言い、出した SQL の存在ガードの下の文と同じ集合になる(空でない)', () => {
    const table = scope(['table-entries', 'table-ledger']);
    const { emitted } = appliedObjects('20251231000000_ledger.sql');
    const waiting = emitted.filter((object) => object !== 'grant:entries');

    expect(Object.keys(table.conditionalObjects).sort()).toEqual(['foreign-key:entries.entries_ledger_id_fkey', 'grant:ledger']);
    expect(Object.values(table.conditionalObjects).every((object) => object.inScope)).toBe(true);
    expect(waiting.sort()).toEqual(Object.keys(table.conditionalObjects).sort());
    expect(emitted).toContain('grant:entries');
  });

  it('範囲の外なら同じ 2 つが inScope: false(表も手書きのオブジェクトとして false)', () => {
    const table = scope(['table-entries']);

    expect(Object.values(table.conditionalObjects).map((object) => object.inScope)).toEqual([false, false]);
    expect(table.handWrittenObjects['table:ledger']?.inScope).toBe(false);
  });

  it('(i) 手書きの表の migration が先: 範囲の表が載せた文の全部が、番号順に流したあとの DB に在る', () => {
    const { applied } = appliedObjects('20251231000000_ledger.sql');

    expect(applied).toEqual(['foreign-key:entries.entries_ledger_id_fkey', 'grant:entries', 'grant:ledger']);
  });

  it('(ii) 手書きの表の migration が後ろ: 範囲の表は inScope: true のままだが、ガードが流れた時点で表が無かった文は DB に無い(順序は製品の責務)', () => {
    const { applied } = appliedObjects('20260401000000_ledger.sql');

    expect(scope(['table-entries', 'table-ledger']).conditionalObjects['foreign-key:entries.entries_ledger_id_fkey']?.inScope).toBe(true);
    // 外部キーも手書きの表の権限も、二度と流れない。生成物の表の権限だけが在る
    expect(applied).toEqual(['grant:entries']);
  });

  it('(iii) 手書きの表が表の DDL の後・権限の前: 権限だけが在り、外部キーは無い(文ごとに、担う migration との前後が効く)', () => {
    const { applied } = appliedObjects('20260201000000_ledger.sql');

    expect(applied).toEqual(['grant:entries', 'grant:ledger']);
  });
});
