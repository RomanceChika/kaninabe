/**
 * テストケースの鍵の集合が閉じていること(ADR-0021 D8 の最初の組)。
 *
 * `test_cases` の 1 件は、どの仕様種でも同じ読み口(`parseTestCases`)を通る。書ける鍵は
 * id / type / covers / by_role / spec_ids / needs / implementation だけで、綴りの違い(`need` / `requires` など)や
 * 知らない鍵は、黙って捨てずに各仕様種の読み込みの検査(A0 / Q0 / S0 / T0 / Y0 / H0 / X0 / Z0 / J0 / N0)の error にする。
 * 黙って捨てると、後から足す `needs` を書き間違えても何の指摘も出ず、不在の指摘を免れる宣言が静かに効かなくなる。
 *
 * 材料は、このリポジトリのデモ製品(図書館)の仕様の 1 件ずつ(外部連携だけは、デモに無いので最小の宣言を組む)。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Finding } from '../../../lib/kernel/finding.js';
import { SpecReporter } from '../../../lib/model/parse-common.js';
import { parseSafeFrontmatter } from '../../../lib/model/safe-frontmatter.js';
import { parseActionSpec } from '../../../lib/model/trace/parse-action.js';
import { parseQuerySpec } from '../../../lib/model/query/parse-query.js';
import { parseScreenSpec } from '../../../lib/model/screen/parse-screen.js';
import { parseDataTableSpec } from '../../../lib/model/data/parse-data-table.js';
import { parseUsecaseSpec } from '../../../lib/model/usecase/parse-usecase.js';
import { parseAuthFlow } from '../../../lib/model/auth/parse-auth.js';
import { parseExternalCatalog } from '../../../lib/model/external/parse-external.js';
import { parseGuaranteeCatalog } from '../../../lib/model/guarantee/parse-guarantee.js';
import { parseJobCatalog } from '../../../lib/model/job/parse-jobs.js';
import { parseNotificationCatalog } from '../../../lib/model/notification/parse-notifications.js';
import { TEST_LAYOUT } from '../../helpers/platform.js';
import { TEST_ROOTS } from '../../helpers/product-roots.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../../../..');

type Doc = Record<string, unknown>;

/** デモ製品の仕様 1 件のフロントマターを読む。 */
function demoSpec(relPath: string): Doc {
  const reporter = new SpecReporter(relPath);
  const data = parseSafeFrontmatter(readFileSync(path.join(REPO_ROOT, relPath), 'utf8'), reporter);
  expect(reporter.findings(), `${relPath} のフロントマターが読めること`).toEqual([]);
  return { ...(data as Doc) };
}

/** 外部連携カタログの最小の宣言(デモ製品は外部連携を持たない)。 */
function externalSpec(): Doc {
  return {
    doc_type: 'external_spec',
    scope: 'backend',
    id: 'external-catalog',
    vocabulary: { service: [{ id: 'discord', label: 'Discord', adapter_root: 'app/src/infrastructure/discord' }] },
    integrations: [
      {
        id: 'discord_webhook',
        service: 'discord',
        direction: 'outbound',
        effect: 'write',
        port: 'DeliveryPort',
        adapter: 'app/src/infrastructure/discord/webhook.ts',
        config: ['DISCORD_NOTICE_WEBHOOK_URL'],
        degrade: 'not_configured',
        degrade_summary: '送らずに not_configured の結果を返す',
        timeout_ms: 5000,
        retry: 'none',
        idempotency: 'job id を冪等キーにする',
        idempotency_source: 'external_key',
        sends: { text: '通知の本文', neutralize: ['control_chars'] },
        summary: 'Discord Webhook へ POST する',
      },
    ],
    test_cases: [
      {
        id: 'TC-EXTERNAL-CATALOG-001',
        type: 'unit',
        covers: ['success'],
        spec_ids: ['external-catalog'],
        implementation: 'app/src/infrastructure/__tests__/discord.test.ts::送れる',
      },
    ],
  };
}

/** 1 つの仕様種の読み口。`doc` の `test_cases` の 1 件目に鍵を足した版を渡して、指摘を返す。 */
interface KindCase {
  readonly kind: string;
  readonly check: string;
  readonly doc: () => Doc;
  readonly parse: (doc: Doc, reporter: SpecReporter) => void;
}

const FILE = 'docs/specs/example.md';
const KINDS: readonly KindCase[] = [
  { kind: 'action_spec', check: 'A0', doc: () => demoSpec('docs/specs/backend/actions/loan/report_overdue.md'), parse: (d, r) => void parseActionSpec(d, FILE, 'loan/report_overdue.md').findings.forEach((f) => r.error(f.location.pointer, f.message, f.suggestion, f.counterexample)) },
  { kind: 'query_spec', check: 'Q0', doc: () => demoSpec('docs/specs/backend/queries/item/item_list.md'), parse: (d, r) => void parseQuerySpec(d, FILE, 'item/item_list.md').findings.forEach((f) => r.error(f.location.pointer, f.message, f.suggestion, f.counterexample)) },
  { kind: 'screen_spec', check: 'S0', doc: () => demoSpec('docs/specs/frontend/screens/catalog/item_list.md'), parse: (d, r) => void parseScreenSpec(d, FILE, 'catalog/item_list.md', TEST_ROOTS, TEST_LAYOUT).findings.forEach((f) => r.error(f.location.pointer, f.message, f.suggestion, f.counterexample)) },
  { kind: 'data_table', check: 'T0', doc: () => demoSpec('docs/specs/backend/data/tables/loans.md'), parse: (d, r) => void parseDataTableSpec(d, 'loans.md', r) },
  { kind: 'usecase_spec', check: 'Y0', doc: () => demoSpec('docs/specs/frontend/usecases/borrow_self.md'), parse: (d, r) => void parseUsecaseSpec(d, FILE, 'borrow_self.md').findings.forEach((f) => r.error(f.location.pointer, f.message, f.suggestion, f.counterexample)) },
  { kind: 'auth_spec', check: 'H0', doc: () => demoSpec('docs/specs/backend/auth.md'), parse: (d, r) => void parseAuthFlow(d, r) },
  { kind: 'external_spec', check: 'X0', doc: externalSpec, parse: (d, r) => void parseExternalCatalog(d, r) },
  { kind: 'guarantee_spec', check: 'Z0', doc: () => demoSpec('docs/specs/backend/guarantees.md'), parse: (d, r) => void parseGuaranteeCatalog(d, r) },
  { kind: 'job_spec', check: 'J0', doc: () => demoSpec('docs/specs/backend/jobs.md'), parse: (d, r) => void parseJobCatalog(d, r) },
  { kind: 'notification_spec', check: 'N0', doc: () => demoSpec('docs/specs/backend/notifications.md'), parse: (d, r) => void parseNotificationCatalog(d, r) },
];

/** `test_cases` の 1 件目に鍵を足した版で読み、出た指摘を返す。 */
function findingsWith(kind: KindCase, extra: Readonly<Record<string, unknown>>): readonly Finding[] {
  const doc = kind.doc();
  const cases = doc['test_cases'] as readonly Record<string, unknown>[];
  doc['test_cases'] = [{ ...cases[0], ...extra }, ...cases.slice(1)];
  const reporter = new SpecReporter(FILE);
  kind.parse(doc, reporter);
  return reporter.findings();
}

const unknownKeyErrors = (findings: readonly Finding[], key: string): Finding[] =>
  findings.filter((f) => f.severity === 'error' && f.message.includes(`${key} は書けません`));

describe.each(KINDS)('$kind($check): テストケースの鍵の集合は閉じている', (kind) => {
  it('デモの仕様はそのまま読める(鍵を足さなければ指摘が出ない)', () => {
    expect(findingsWith(kind, {}).filter((f) => f.severity === 'error')).toEqual([]);
  });

  it.each(['need', 'requires'])('綴りの違う鍵 %s は error になり、書ける鍵の一覧が対処に出る', (key) => {
    const hits = unknownKeyErrors(findingsWith(kind, { [key]: ['job-catalog'] }), key);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.counterexample?.['allowed']).toBe('id, type, covers, by_role, spec_ids, needs, implementation');
  });

  it('知らない鍵 note も error になる', () => {
    expect(unknownKeyErrors(findingsWith(kind, { note: 'x' }), 'note')).toHaveLength(1);
  });

  it('書ける鍵(needs を含む)は未知の鍵としては落とされない', () => {
    expect(unknownKeyErrors(findingsWith(kind, { needs: ['job-catalog'] }), 'needs')).toEqual([]);
  });
});
