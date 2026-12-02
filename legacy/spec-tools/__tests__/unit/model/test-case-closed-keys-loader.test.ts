/**
 * 知らない test case の鍵が、**各仕様種のローダーの検査 ID**(A0 / Q0 / S0 / T0 / Y0 / H0 / X0 / Z0 / J0 / N0)で error になること。
 *
 * `test-case-closed-keys.test.ts` は共通の読み口(`parseTestCases`)の表で、検査 ID を持たない。ここは実際のローダーを
 * 通して、指摘が「その仕様種自身の検査」の名前で出ること(別の検査や無名で出ないこと)を 1 つずつ固定する。
 * 材料は、デモ製品の仕様 1 件を一時のツリーへ写し、先頭の test case に鍵 `need` を足したもの。
 * X0(外部連携)はデモ製品に仕様が無いので、材料は題材の見本(`fixtures/samples/stores`)の外部連携カタログ(test case は空なので 1 件足す)。
 */

import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Finding } from '../../../lib/kernel/finding.js';
import { loadAuthSpecModel } from '../../../lib/model/auth/loader.js';
import { loadDataTableSpecModel } from '../../../lib/model/data/loader.js';
import { loadExternalSpecModel } from '../../../lib/model/external/loader.js';
import { loadGuaranteeSpecModel } from '../../../lib/model/guarantee/loader.js';
import { loadJobSpecModel } from '../../../lib/model/job/loader.js';
import { loadNotificationSpecModel } from '../../../lib/model/notification/loader.js';
import { loadQuerySpecModel } from '../../../lib/model/query/loader.js';
import { loadScreenSpecModel } from '../../../lib/model/screen/loader.js';
import { loadActionSpecModel } from '../../../lib/model/trace/loader.js';
import { loadUsecaseSpecModel } from '../../../lib/model/usecase/loader.js';
import { readMatter, stringifyMatter } from '../../helpers/front-matter.js';
import { TEST_LAYOUT } from '../../helpers/platform.js';
import { TEST_ROOTS } from '../../helpers/product-roots.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../..');
const SPECS = 'docs/specs';
const SAMPLE_SPECS = 'legacy/spec-tools/__tests__/fixtures/samples/stores/docs/specs';
const scratch = mkdtempSync(path.join(tmpdir(), 'closed-keys-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

interface LoaderCase {
  readonly check: string;
  /** デモ製品の仕様 1 件(`docs/specs` からの相対)。 */
  readonly spec: string;
  /** 材料の置き場(リポジトリの根からの相対)。省略はデモ製品の `docs/specs`。 */
  readonly base?: string;
  /** 一時のツリーのうち、ローダーに渡す根(`docs/specs` からの相対。単一ファイルのローダーは仕様自身)。 */
  readonly load: (tree: string) => readonly Finding[];
}

const options = { repoRoot: REPO_ROOT };
const CASES: readonly LoaderCase[] = [
  { check: 'A0', spec: 'backend/actions/loan/report_overdue.md', load: (t) => loadActionSpecModel(path.join(t, 'backend/actions'), options).findings },
  { check: 'Q0', spec: 'backend/queries/item/item_list.md', load: (t) => loadQuerySpecModel(path.join(t, 'backend/queries'), options).findings },
  { check: 'S0', spec: 'frontend/screens/catalog/item_list.md', load: (t) => loadScreenSpecModel(path.join(t, 'frontend'), { ...options, roots: TEST_ROOTS, layout: TEST_LAYOUT }).findings },
  { check: 'T0', spec: 'backend/data/tables/loans.md', load: (t) => loadDataTableSpecModel(path.join(t, 'backend/data/tables'), options).findings },
  { check: 'Y0', spec: 'frontend/usecases/borrow_self.md', load: (t) => loadUsecaseSpecModel(path.join(t, 'frontend/usecases'), options).findings },
  { check: 'H0', spec: 'backend/auth.md', load: (t) => loadAuthSpecModel(path.join(t, 'backend/auth.md'), options).findings },
  { check: 'X0', spec: 'backend/external.md', base: SAMPLE_SPECS, load: (t) => loadExternalSpecModel(path.join(t, 'backend/external.md'), options).findings },
  { check: 'Z0', spec: 'backend/guarantees.md', load: (t) => loadGuaranteeSpecModel(path.join(t, 'backend/guarantees.md'), options).findings },
  { check: 'J0', spec: 'backend/jobs.md', load: (t) => loadJobSpecModel(path.join(t, 'backend/jobs.md'), options).findings },
  { check: 'N0', spec: 'backend/notifications.md', load: (t) => loadNotificationSpecModel(path.join(t, 'backend/notifications.md'), options).findings },
];

/** デモの仕様 1 件を一時のツリーへ写す。`extra` があれば先頭の test case に足す。 */
function copyTo(tree: string, spec: string, extra: Readonly<Record<string, unknown>>, base = SPECS): void {
  const { data, content } = readMatter(readFileSync(path.join(REPO_ROOT, base, spec), 'utf8'));
  const existing = data['test_cases'] as readonly Record<string, unknown>[];
  const cases = existing.length > 0 ? existing : [{ id: 'TC-EXTERNAL-CATALOG-001', type: 'unit', covers: ['success'], spec_ids: [String(data['id'])], implementation: 'app/src/infrastructure/__tests__/x.test.ts::送れる' }];
  const next = Object.keys(extra).length === 0 && existing.length > 0 ? data : { ...data, test_cases: [{ ...cases[0], ...extra }, ...cases.slice(1)] };
  const target = path.join(tree, spec);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, stringifyMatter(content, next));
}

describe.each(CASES)('$check: 知らない test case の鍵は、そのローダー自身の検査 ID の error', ({ check, spec, base, load }) => {
  it('鍵を足さなければ、ローダーは error を出さない', () => {
    const tree = mkdtempSync(path.join(scratch, 'ok-'));
    copyTo(tree, spec, {}, base);

    expect(load(tree).filter((f) => f.severity === 'error')).toEqual([]);
  });

  it('鍵 need を足すと、検査 ID が一致する error が 1 件出る', () => {
    const tree = mkdtempSync(path.join(scratch, 'bad-'));
    copyTo(tree, spec, { need: ['job-catalog'] }, base);

    const hits = load(tree).filter((f) => f.severity === 'error' && f.message.includes('need は書けません'));
    expect(hits.map((f) => f.verifier)).toEqual([check]);
  });
});
