/**
 * 6 題材の**生成コードに、空のオブジェクト型が出ない**(メンバーを一覧から作る生成器の、一覧が空の製品での出力)。
 *
 * 点検の発端は送信の上限の期待の表(`export interface SendLimitWords {}`。送信の上限を 1 つも宣言しない製品で出て、
 * 製品の lint の `no-empty-object-type` が落とした)。1 つの生成器の直しで終わらせず、**種類で閉じる**:
 * メンバーを一覧から作る宣言は gen-kit の 1 本の道具(`lib/gen-kit/member-list-type.ts`)を通し、一覧が空なら lint を通る形になる。
 * この test は、その道具を通らない宣言が将来足されても、6 題材の出力に空の型が出れば赤にする(題材は送信の上限・セッションの欄・
 * 通知・外部連携など、空の一覧になりうる宣言をそれぞれ持たない)。
 * 見るのは 2 通り: 全ジェネレーターを**空のカタログ**(仕様が空・表が 1 枚だけ)で回した出力(速い。セッションの欄が 0 件の製品もここで見える)と、
 * 6 題材の通し実行の出力(送信の上限を持たない実在の構成)。
 * 走査は字面の近似ではなく、製品の lint の推奨に入っている規則(`@typescript-eslint/no-empty-object-type`)そのものを生成コードに当てる。
 *
 * 走査の仕組み自身(正例・負例)も、この test が固定する。
 */

import { describe, expect, it } from 'vitest';
import { emptyObjectTypes, emptyObjectTypesIn } from '../helpers/empty-object-types.js';
import type { GenerateContext } from '../../lib/gen-kit/generator.js';
import { renderScreenDetailBody } from '../../lib/generate/render/screen-detail-body.js';
import { renderScreenTableBody } from '../../lib/generate/render/screen-table-body.js';
import { buildScreenReads } from '../../lib/generate/render/screen-read-plan.js';
import { createGuardServices } from '../../lib/guard/services.js';
import { aggregate, entitySpec, field } from '../helpers/model-builder.js';
import { querySpec } from '../helpers/query-builder.js';
import { screenSpec, type ComponentInit } from '../helpers/screen-builder.js';
import { TEST_BODY_MODULES, TEST_LAYOUT, TEST_PLATFORM } from '../helpers/platform.js';
import { TEST_ROOTS } from '../helpers/product-roots.js';
import { dataTable, dataTableModel } from '../helpers/data-builder.js';
import { GEN_CTX, NO_GATES, UNSCOPED } from '../helpers/generate-context.js';
import { testGenerators } from '../helpers/generators.js';
import { specModel } from '../helpers/model-builder.js';
import { runSampleSystem } from './harness.js';

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;

describe('空のオブジェクト型の走査(仕組み自身)', () => {
  const found = (text: string, file = 'x.ts'): readonly string[] => emptyObjectTypesIn(file, text).map((entry) => `${entry.problem}: ${entry.line}`);
  const RULE = '@typescript-eslint/no-empty-object-type';

  it('メンバーの無い interface・型の別名・型の位置の {} を見つける(改行・型引数があっても)', () => {
    expect(found('export interface SendLimitWords {\n}')).toEqual([`${RULE}: export interface SendLimitWords {`]);
    expect(found('export interface Box<T> {}')).toEqual([`${RULE}: export interface Box<T> {}`]);
    expect(found('export type SessionProfile = {\n};')).toEqual([`${RULE}: export type SessionProfile = {`]);
    expect(found('export const x: Readonly<{}> = {};')).toHaveLength(1);
  });

  it('メンバーがあれば見つけない', () => {
    expect(found('export interface A {\n  readonly a: string;\n}')).toEqual([]);
    expect(found('export type B = {\n  readonly b: number;\n};')).toEqual([]);
  });

  it('lint を通る空の形(Record<never, never>)は見つけない。値の空のオブジェクトも見つけない', () => {
    expect(found('export type SendLimitWords = Record<never, never>;')).toEqual([]);
    expect(found('type NoRow = Readonly<Record<string, never>>;\nconst NO_ROW: NoRow = {};')).toEqual([]);
    expect(found('export const x = deepFreeze({});')).toEqual([]);
  });

  it('コメントの中は見ない', () => {
    expect(found('/** 例: `interface X {}` は書かない */\n// type Y = {};\nexport type Z = Record<never, never>;')).toEqual([]);
  });

  it('構文を読めない本文は黙らず 1 件として報告する', () => {
    expect(found('export interface {')).toHaveLength(1);
    expect(found('export interface {')[0]).toContain('parse error');
  });

  it('.tsx は JSX も読める。.ts / .tsx 以外(SQL・markdown)は見ない', () => {
    expect(found('export const A = () => <div />;\nexport interface Props {}', 'a.tsx')).toHaveLength(1);
    const files = new Map([
      ['a.sql', 'interface X {}'],
      ['b.md', 'type Y = {};'],
      ['c.tsx', 'interface Z {}'],
    ]);
    expect(emptyObjectTypes(files).map((entry) => entry.file)).toEqual(['c.tsx']);
  });
});

describe('全ジェネレーターを空のカタログで回しても、空のオブジェクト型は出ない', () => {
  it('仕様が空(集約も宣言も無い)で data_table が 1 枚だけの最小の製品。出た生成物の全部に規則を当てて 0 件、投げる生成器も 0', () => {
    const ctx = { ...GEN_CTX, implementedScope: UNSCOPED, dataTables: dataTableModel([dataTable('jobs', { internal: true })]) };
    const files = new Map<string, string>();
    const threw: string[] = [];
    for (const generator of testGenerators()) {
      try {
        for (const section of generator.generate(specModel([]), ctx)) files.set(section.file, section.content);
      } catch (cause) {
        threw.push(`${generator.id}: ${cause instanceof Error ? cause.message : String(cause)}`);
      }
    }
    expect(files.size, '生成物が出ていること(空の出力で緑にならない)').toBeGreaterThan(0);
    expect(threw, '空のカタログで投げる生成器が増えたら、その生成器の空の出力を点検する(黙って飛ばさない)').toEqual([]);
    expect(emptyObjectTypes(files)).toEqual([]);
  });
});

/** 見せる欄が 0 個になる読みの題材: 欄は `id` と ref だけ(`shows` を省くと「id と ref を除く全欄」= 空)。 */
const ONLY_ID_AND_REF = specModel([
  aggregate('booking', {
    entity: entitySpec('booking', {
      fields: [field('id', { kind: 'uuid' }, { auto: true }), field('room_id', { kind: 'ref', entity: 'room' })],
    }),
  }),
  aggregate('room', { entity: entitySpec('room', { fields: [field('id', { kind: 'uuid' }, { auto: true })] }) }),
]);

/** 詳細(`returns: one`)と一覧が、どちらも `id` と ref だけを射影する読みを持つ画面 1 枚の文脈。 */
function onlyIdAndRefContext(components: readonly ComponentInit[]): GenerateContext {
  return {
    guards: createGuardServices(),
    roots: TEST_ROOTS,
    platform: TEST_PLATFORM,
    layout: TEST_LAYOUT,
    gates: NO_GATES,
    implementedScope: UNSCOPED,
    queries: {
      available: true,
      queries: [
        querySpec({
          name: 'booking_detail',
          source: 'booking',
          for: ['member'],
          scopeUsed: 'all',
          returns: 'one',
          params: [{ name: 'booking_id', ref: 'booking.id' }],
          projection: ['id', 'room_id'],
        }),
        querySpec({ name: 'booking_list', source: 'booking', for: ['member'], scopeUsed: 'all', projection: ['id', 'room_id'] }),
      ],
    },
    screens: {
      available: true,
      screens: [screenSpec({ name: 'booking_detail', reads: ['query-booking-detail', 'query-booking-list'], slots: [{ slot: 'body.center', components }] })],
      chromes: [],
      unexposed: [],
      unreachableStates: [],
      unseenStates: [],
    },
  };
}

describe('見せる欄が 0 個の画面の部品の行の型は空のオブジェクト型にならない', () => {
  const SPEC_FILE = 'docs/specs/frontend/screens/booking/booking_detail.md';

  it('`kind: detail` で `shows` が無く、`returns: one` の読みが id と ref だけを射影する: 行の型が空にならない', () => {
    const component: ComponentInit = { name: 'booking_summary', kind: 'detail', reads: 'query-booking-detail' };
    const plan = buildScreenReads(ONLY_ID_AND_REF, onlyIdAndRefContext([component]))[0];
    if (plan === undefined) throw new Error('計画が導かれませんでした');
    expect(plan.columns, '見せる欄が 0 個(この題材の前提)').toEqual([]);
    const text = renderScreenDetailBody(plan, SPEC_FILE, TEST_BODY_MODULES).join('\n');
    expect(emptyObjectTypesIn('detail.tsx', text)).toEqual([]);
  });

  it('`kind: table` は行が `id` を必ず持つので、同じ射影でも空にならない(対照)', () => {
    const component: ComponentInit = { name: 'booking_table', kind: 'table', reads: 'query-booking-list', label: '予約' };
    const plan = buildScreenReads(ONLY_ID_AND_REF, onlyIdAndRefContext([component]))[0];
    if (plan === undefined) throw new Error('計画が導かれませんでした');
    const text = renderScreenTableBody(plan, SPEC_FILE, TEST_BODY_MODULES).join('\n');
    expect(emptyObjectTypesIn('table.tsx', text)).toEqual([]);
  });
});

describe('6 題材の生成コードに空のオブジェクト型は出ない', () => {
  it.each(SAMPLES)(
    '題材 %s',
    async (name) => {
      const run = await runSampleSystem(name, { skipTypecheck: true });
      expect(run.generatedFiles.size, '生成物が出ていること(空の出力で緑にならない)').toBeGreaterThan(0);
      expect(emptyObjectTypes(run.generatedFiles)).toEqual([]);
    },
    600_000,
  );
});
