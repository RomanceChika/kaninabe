/**
 * 生成物の test case の表が `needs` を表示する形(ADR-0021 D6)。
 *
 * `needs` がある行にだけ、`spec_ids` の欄の後ろに ` (needs: a, b)` を足す。列は足さない。`needs` を持たない test case の出力は
 * 1 byte も変わらない。表を出す 7 つの本文(action / query / screen が共有する `testCaseTable`・data_table・通知・ジョブ・認証・外部連携・保証台帳)が
 * 全部同じ形になること。生成器は仕様の YAML に `needs` を**書き足さない**(人が書いた `needs` を表に出すだけ)。
 */

import { describe, expect, it } from 'vitest';
import type { ActionTestCase } from '../../../../lib/testcase/types.js';
import { testCaseTable } from '../../../../lib/generate/render/spec-body.js';
import { dataTableBodyGenerator } from '../../../../lib/generate/render/data-table-body.js';
import { notificationBodyGenerator } from '../../../../lib/generate/render/notification-body.js';
import { jobBodyGenerator } from '../../../../lib/generate/render/job-body.js';
import { authBodyGenerator } from '../../../../lib/generate/render/auth-body.js';
import { externalBodyGenerator } from '../../../../lib/generate/render/external-body.js';
import { guaranteeBodyGenerator } from '../../../../lib/generate/render/guarantee-body.js';
import { specModel, stubGuards } from '../../../helpers/model-builder.js';
import { authModel } from '../../../helpers/auth-builder.js';
import { dataTable, dataTableModel } from '../../../helpers/data-builder.js';
import { externalModel, integration } from '../../../helpers/external-builder.js';
import { guaranteeModel } from '../../../helpers/guarantee-builder.js';
import { jobModel, outboxJob } from '../../../helpers/job-builder.js';
import { notification, notificationModel } from '../../../helpers/notification-builder.js';
import { NO_GATES } from '../../../helpers/generate-context.js';
import { TEST_LAYOUT, TEST_PLATFORM } from '../../../helpers/platform.js';
import { TEST_ROOTS } from '../../../helpers/product-roots.js';
import { testCase } from '../../../helpers/trace-builder.js';

const BASE_CTX = { guards: stubGuards(), roots: TEST_ROOTS, platform: TEST_PLATFORM, layout: TEST_LAYOUT, gates: NO_GATES };
const NEEDS = ['job-catalog', 'notification-catalog'] as const;
const SPEC_IDS = ['loan.report_overdue'] as const;

/** 2 件の test case(1 件目だけが `needs` を持てる)。 */
function cases(withNeeds: boolean): readonly ActionTestCase[] {
  return [
    testCase({
      id: 'TC-LOAN-REPORT_OVERDUE-901',
      implementation: 'app/src/composition/__tests__/loan/report-overdue-reminder.test.ts::延滞の報告のあと督促を処理する',
      specIds: SPEC_IDS,
      covers: ['success'],
      ...(withNeeds ? { needs: NEEDS } : {}),
    }),
    testCase({ id: 'TC-LOAN-REPORT_OVERDUE-902', implementation: 'app/src/operation/__tests__/loan/report-overdue.test.ts::延滞を記録できる', specIds: SPEC_IDS, covers: ['success'] }),
  ];
}

/** 7 つの本文。test case の並びを渡すと、それを載せた本文(文字列)を返す。 */
const RENDERERS: readonly (readonly [string, (list: readonly ActionTestCase[]) => string])[] = [
  ['testCaseTable(action / query / screen 共通)', (list) => testCaseTable(list)],
  [
    'data-table-body',
    (list) =>
      dataTableBodyGenerator.generate(specModel([]), { ...BASE_CTX, dataTables: dataTableModel([dataTable('loans', { testCases: list })]) })[0]?.content ?? '',
  ],
  [
    'notification-body',
    (list) => {
      const model = notificationModel([notification('notify_staff_member_left')]);
      const catalog = model.catalog === null ? null : { ...model.catalog, testCases: list };
      return notificationBodyGenerator.generate(specModel([]), { ...BASE_CTX, notifications: { ...model, catalog } })[0]?.content ?? '';
    },
  ],
  [
    'job-body',
    (list) => {
      const model = jobModel([outboxJob('notify_staff_member_left')]);
      const catalog = model.catalog === null ? null : { ...model.catalog, testCases: list };
      return jobBodyGenerator.generate(specModel([]), { ...BASE_CTX, jobs: { ...model, catalog } })[0]?.content ?? '';
    },
  ],
  ['auth-body', (list) => authBodyGenerator.generate(specModel([]), { ...BASE_CTX, auth: authModel({ testCases: list }) })[0]?.content ?? ''],
  [
    'external-body',
    (list) => externalBodyGenerator.generate(specModel([]), { ...BASE_CTX, external: externalModel([integration('discord_webhook')], { testCases: list }) })[0]?.content ?? '',
  ],
  ['guarantee-body', (list) => guaranteeBodyGenerator.generate(specModel([]), { ...BASE_CTX, guarantees: guaranteeModel([], { testCases: list }) })[0]?.content ?? ''],
];

const rowOf = (content: string, tcId: string): string => content.split('\n').find((line) => line.includes(tcId)) ?? '';

describe.each(RENDERERS)('%s', (_name, render) => {
  const without = render(cases(false));
  const withNeeds = render(cases(true));

  it('needs がある行にだけ、spec_ids の欄の後ろに " (needs: a, b)" が付く', () => {
    expect(rowOf(withNeeds, 'TC-LOAN-REPORT_OVERDUE-901')).toContain('loan.report_overdue (needs: job-catalog, notification-catalog) |');
  });

  it('needs の無い行と、表のそれ以外の部分は 1 byte も変わらない(列も増えない)', () => {
    const before = without.split('\n');
    const after = withNeeds.split('\n');

    expect(after).toHaveLength(before.length);
    const changed = after.map((line, index) => [line, before[index]] as const).filter(([a, b]) => a !== b);
    expect(changed).toHaveLength(1);
    expect(changed[0]?.[0]).toBe((changed[0]?.[1] ?? '').replace('loan.report_overdue', 'loan.report_overdue (needs: job-catalog, notification-catalog)'));
    expect(rowOf(withNeeds, 'TC-LOAN-REPORT_OVERDUE-902')).toBe(rowOf(without, 'TC-LOAN-REPORT_OVERDUE-902'));
  });

  it('needs を持たない test case だけなら、出力に needs の語は出ない', () => {
    expect(without).not.toContain('needs');
  });
});

describe('生成器は仕様の YAML に needs を書き足さない', () => {
  it('test case の行(YAML)を書き出す生成器(action-unit-tests と計算の例の 2 本)のソースは needs を参照しない', async () => {
    const { readFileSync } = await import('node:fs');
    const path = await import('node:path');
    const { walkFiles } = await import('../../../../lib/io/paths.js');
    const generate = path.resolve(import.meta.dirname, '../../../../lib/generate');
    const writers = walkFiles(generate, (name) => name.endsWith('.ts')).filter((file) => readFileSync(file, 'utf-8').includes("'    type: unit'"));

    expect(writers.map((file) => path.basename(file)).sort()).toEqual(['action-compute-example-cases.ts', 'action-test-cases.ts']);
    for (const file of writers) expect(readFileSync(file, 'utf-8'), file).not.toMatch(/\bneeds\b/u);
  });
});
