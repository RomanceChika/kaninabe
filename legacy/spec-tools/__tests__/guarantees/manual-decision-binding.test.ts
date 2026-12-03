/**
 * 手書きの操作(`runner: manual`)の判定は、**宣言が名指す RPC** でだけ比べる(命名規約で見つかる RPC を、その操作が呼ぶ RPC と読まない)。
 *
 * 手書きの操作は専用の RPC を自分で呼びうる(T6 の入力の到達が手書きの遷移を見ないのと同じ事実)。以前は命名規約で見つかる遷移 RPC を
 * 呼ぶ RPC と読んだので、専用の RPC を呼ぶ操作の判定が、呼ばない RPC と突き合わされていた(呼ばない RPC が操作のイベントを通すよう
 * 迫られ、遷移の RPC が専用の RPC の仕事を迂回する道が開く)。いまは次のとおりである。
 *   - 判定だけの計画が出るのは、ジョブカタログの `realized_by` が操作のイベントを `shape: transition` の RPC に結んだときだけで、その RPC で組む
 *   - 結べない操作(宣言が無い・複数の RPC・複合 RPC・遷移でない操作)は比べず、除外の一覧と欄に理由を言う
 *   - 設計図の計画の RPC は宣言が結ぶ RPC と同じで、欄は比べる RPC の名前か理由を言う
 *
 * 材料は、world を組めない最小の `widget`(計画の組み立てだけを見る)と、題材 `library`(結べる)・`expenses`(結べない)の通し実行。
 */

import { describe, expect, it } from 'vitest';
import { buildOperationPlans } from '../../lib/usecase/operation-plan.js';
import { eqCatalog, eqCatalogWithExclusions } from '../../lib/world/index.js';
import { manualRows } from '../../lib/generate/render/book/actions-lower.js';
import { EQ_BINDING_WORDS, EQ_COMPARISON_WORDS } from '../../lib/messages/messages-eq.js';
import type { JobCatalogSpec, JobSpecModel } from '../../lib/model/job/types.js';
import { outboxJob } from '../helpers/job-builder.js';
import { compositeFunction, manualFixture, namedTransitionFunction } from '../helpers/manual-decision-fixture.js';
import { sampleEq } from '../helpers/sample-eq-input.js';
import type { EqCatalogInput } from '../../lib/world/index.js';
import { runSampleSystem } from '../samples/harness.js';
import { SpecReporter } from '../../lib/model/parse-common.js';
import { parseJobCatalog } from '../../lib/model/job/parse-jobs.js';

const CONVENTION = 'apply_widget_transition';
const WORLDS = 'app/src/domain/generated/eq-worlds.ts';
const BOOK = 'docs/book/actions.html';

/** 手書きの操作の行を、操作 ID → 「判定の突合」の欄の文にする(ハンドブックの表と同じ組み立て)。 */
function columnOf(input: EqCatalogInput): ReadonlyMap<string, string> {
  const rows = manualRows(
    (input.actions?.actions ?? []).map((action) => ({ action })),
    eqCatalogWithExclusions(input),
  );
  return new Map(rows.map((row) => [(row[0] ?? '').split('`').join(''), row[2] ?? '']));
}

/** ジョブカタログから、その操作のイベントを結ぶ RPC を**別に**引く(結びの読みと独立の読み。ちょうど 1 本のときだけ)。 */
function declaredRpc(jobs: JobSpecModel | undefined, op: string): string | undefined {
  const names = new Set((jobs?.catalog?.jobs ?? []).flatMap((job) => job.realizedBy?.[op] ?? []));
  return names.size === 1 ? [...names][0] : undefined;
}

/** 設計図の `eqDecisionPlans` の、操作 ID → 計画が呼ぶ RPC。 */
function decisionPlanRpcs(worlds: string): ReadonlyMap<string, string> {
  const start = worlds.indexOf('export const eqDecisionPlans');
  const rest = worlds.slice(start + 1);
  const next = rest.search(/\nexport /u);
  const block = next < 0 ? rest : rest.slice(0, next);
  return new Map([...block.matchAll(/^ {2}'([a-z_]+\.[a-z_]+)': \{\n(?: {4}[^\n]*\n)*? {4}rpc: '([a-z_]+)'/gmu)].map((match) => [match[1] ?? '', match[2] ?? '']));
}

describe('手書きの操作の判定は、宣言が名指す RPC でだけ比べる', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-013
  it('realized_by が結ばない手書きの操作は、命名規約の RPC があっても比べず、宣言が無いと言う(設計図にも生成テストにも出ない)', async () => {
    // 外の API を挟む手書きの操作(効果はキューに積む形で、realized_by は無い)。命名規約の遷移 RPC は標準の引数で実在する。
    const fixture = manualFixture({ manual: ['widget.send'], externalFailure: ['widget.send'] });
    const built = buildOperationPlans(fixture);

    expect(fixture.dataTables.tables.flatMap((table) => table.functions.map((fn) => fn.name))).toContain(CONVENTION);
    expect(built.decisionOnly).toEqual([]);
    expect(built.decisionExcluded.map((row) => [row.op, row.stage, row.problem.message])).toEqual([['widget.send', 'binding', EQ_BINDING_WORDS.unbound]]);
    expect(eqCatalog(fixture).flatMap((entry) => entry.decisionOnly)).toEqual([]);
    expect(columnOf(fixture).get('widget.send')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.unbound));

    // 実物: 経費の題材の支払いは、外部連携を挟んで標準の遷移 RPC を呼ぶが、宣言が無いので比べない(計画にも、生成テストにも、設計図にも出ない)。
    const run = await runSampleSystem('expenses', { skipTypecheck: true });
    const worlds = run.generatedFiles.get(WORLDS) ?? '';
    const book = run.generatedFiles.get(BOOK) ?? '';
    const test = run.generatedFiles.get('app/src/infrastructure/__tests__/generated/equivalence/claim.eq.test.ts') ?? '';

    expect(worlds).toContain('export const eqDecisionPlans = {}');
    expect(test).not.toContain('claim.pay');
    expect(test).toContain('claim.approve');
    expect(book).toContain('claim.pay');
    expect(book).toContain('呼ぶ RPC が宣言されていない');
    expect(book).not.toContain('判定だけ比べる(');
  }, 600_000);

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-014
  it('realized_by が遷移の RPC に結んだ操作は、その名指された RPC で比べる(命名規約と別の名前でも)', () => {
    const named = manualFixture({
      manual: ['widget.send'],
      inTransaction: true,
      realizedBy: { 'widget.send': 'widget_send_transition' },
      extraFunctions: [namedTransitionFunction('widget_send_transition')],
    });
    const conventional = manualFixture({ manual: ['widget.send'], inTransaction: true, realizedBy: { 'widget.send': CONVENTION } });

    const cases = [[named, 'widget_send_transition'], [conventional, CONVENTION]] as const;

    expect(cases).toHaveLength(2);
    for (const [input, rpc] of cases) {
      const built = buildOperationPlans(input);
      const entry = eqCatalog(input).find((candidate) => candidate.aggregate === 'widget');

      expect(built.decisionOnly.map((operation) => [operation.op, operation.plan.rpcName, operation.plan.steps[0]?.fn.name])).toEqual([['widget.send', rpc, rpc]]);
      expect(built.decisionExcluded).toEqual([]);
      expect(entry?.decisionOnly).toEqual(['widget.send']);
      expect(entry?.built.map((operation) => operation.plan.rpcName)).toContain(rpc);
    }
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-015
  it('realized_by が専用の複合 RPC に結んだ操作は、命名規約の遷移 RPC に戻らず、比べないと言う(返却の専用 RPC の形)', () => {
    const composite = manualFixture({
      manual: ['widget.send'],
      inTransaction: true,
      realizedBy: { 'widget.send': 'save_widget' },
      extraFunctions: [compositeFunction('save_widget')],
    });
    const built = buildOperationPlans(composite);

    // 命名規約の遷移 RPC は実在し標準の引数を持つ(戻れば比べられてしまう形)が、その RPC では組まれない。
    expect(composite.dataTables.tables.flatMap((table) => table.functions.map((fn) => fn.name))).toContain(CONVENTION);
    expect(built.decisionOnly).toEqual([]);
    expect(built.decisionExcluded.map((row) => [row.op, row.stage, row.problem.message])).toEqual([['widget.send', 'binding', EQ_BINDING_WORDS.composite('save_widget')]]);
    expect(eqCatalog(composite).flatMap((entry) => entry.decisionOnly)).toEqual([]);
    expect(columnOf(composite).get('widget.send')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.composite('save_widget')));

    // 名指された RPC がどの表にも宣言されていないときは、その名前を言って比べない(T19 が error にする宣言の誤り)。
    const missing = manualFixture({ manual: ['widget.send'], inTransaction: true, realizedBy: { 'widget.send': 'no_such_rpc' } });

    expect(buildOperationPlans(missing).decisionOnly).toEqual([]);
    expect(columnOf(missing).get('widget.send')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.missing('no_such_rpc')));

    // 題材の返却を専用の複合 RPC に結ぶ。共用の `apply_loan_transition` には、返却の判定を突き合わせない。
    const sample = sampleEq('library', {
      'backend/jobs.md': (text) => text.replace('loan.return_item: apply_loan_transition', 'loan.return_item: return_loan'),
      'backend/data/tables/loans.md': (text) =>
        text.replace(
          '\n# residue:',
          '\n  - name: return_loan\n    args: [uuid]\n    params: [p_loan_id]\n    kind: rpc\n    shape: composite\n    returns: rows\n    self_writes: [update]\n    also_writes: {items: [update], domain_events: [insert]}\n\n# residue:',
        ),
    });
    const loan = eqCatalogWithExclusions(sample.input);

    expect(loan.entries.flatMap((entry) => entry.decisionOnly)).toEqual([]);
    expect(loan.excluded.map((row) => [row.op, row.stage, row.message])).toEqual([['loan.return_item', 'binding', EQ_BINDING_WORDS.composite('return_loan')]]);
    expect(columnOf(sample.input).get('loan.return_item')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.composite('return_loan')));
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-018
  it('realized_by が別の集約の表に宣言された遷移の RPC に結んだ操作は、その RPC で比べず、操作の集約の表の RPC ではないと言う(名前が規約でも)', () => {
    const other = manualFixture({
      manual: ['widget.send'],
      inTransaction: true,
      realizedBy: { 'widget.send': 'apply_gadget_transition' },
      otherTableFunctions: [namedTransitionFunction('apply_gadget_transition')],
    });
    const built = buildOperationPlans(other);

    // 名指された RPC は実在し、遷移の形で、標準の引数を持つ(表を見なければ比べられてしまう)が、この操作の集約の表の RPC ではない。
    expect(other.dataTables.tables.find((table) => table.table === 'gadgets')?.functions.map((fn) => fn.shape)).toEqual(['transition']);
    expect(built.decisionOnly).toEqual([]);
    expect(built.decisionExcluded.map((row) => [row.op, row.stage, row.problem.message])).toEqual([['widget.send', 'binding', EQ_BINDING_WORDS.otherTable('apply_gadget_transition')]]);
    expect(eqCatalog(other).flatMap((entry) => entry.decisionOnly)).toEqual([]);
    expect(columnOf(other).get('widget.send')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.otherTable('apply_gadget_transition')));
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-016
  it('同じイベントに別々の RPC が名指されたら、どれも選ばず比べない(同じ RPC を 2 つの効果が名指すのは 1 つに数える)', () => {
    const audit = (rpc: string) => outboxJob('audit', { kind: 'transaction_effect', inTransaction: true, realizedBy: { 'widget.send': rpc } });
    const different = manualFixture({
      manual: ['widget.send'],
      inTransaction: true,
      realizedBy: { 'widget.send': CONVENTION },
      extraFunctions: [namedTransitionFunction('widget_send_transition')],
      extraJobs: [audit('widget_send_transition')],
    });
    const same = manualFixture({ manual: ['widget.send'], inTransaction: true, realizedBy: { 'widget.send': CONVENTION }, extraJobs: [audit(CONVENTION)] });

    expect(buildOperationPlans(different).decisionOnly).toEqual([]);
    expect(eqCatalogWithExclusions(different).excluded.map((row) => [row.op, row.stage, row.message])).toEqual([
      ['widget.send', 'binding', EQ_BINDING_WORDS.several([CONVENTION, 'widget_send_transition'])],
    ]);
    expect(columnOf(different).get('widget.send')).toContain('複数の RPC');
    expect(buildOperationPlans(same).decisionOnly.map((operation) => operation.plan.rpcName)).toEqual([CONVENTION]);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-017
  it('設計図の計画の RPC は宣言が結ぶ RPC と同じで、欄は比べる RPC か理由を言い、手書きの操作は全部ちょうど 1 つの側に載る', async () => {
    const library = await runSampleSystem('library', { skipTypecheck: true });
    const inputs: readonly { readonly name: string; readonly input: EqCatalogInput }[] = [
      { name: 'library', input: sampleEq('library').input },
      { name: 'expenses', input: sampleEq('expenses').input },
      { name: 'named', input: manualFixture({ manual: ['widget.send'], inTransaction: true, realizedBy: { 'widget.send': 'widget_send_transition' }, extraFunctions: [namedTransitionFunction('widget_send_transition')] }) },
      { name: 'composite', input: manualFixture({ manual: ['widget.send'], extraManual: ['widget.reorder'], inTransaction: true, realizedBy: { 'widget.send': 'save_widget' }, extraFunctions: [compositeFunction('save_widget')] }) },
    ];
    let compared = 0;

    for (const { name, input } of inputs) {
      const built = buildOperationPlans(input);
      const catalog = eqCatalogWithExclusions(input);
      const column = columnOf(input);
      const comparedOps = catalog.entries.flatMap((entry) => entry.decisionOnly);
      const excludedOps = catalog.excluded.map((row) => row.op);

      expect(built.manual.length, `${name} に手書きの操作が無い`).toBeGreaterThan(0);
      for (const { op } of built.manual) {
        expect(comparedOps.filter((candidate) => candidate === op).length + excludedOps.filter((candidate) => candidate === op).length, `${name} の ${op} は、ちょうど 1 つの側に載る`).toBe(1);
        const plan = built.decisionOnly.find((operation) => operation.op === op)?.plan;
        const declared = declaredRpc(input.jobs, op);
        if (plan === undefined) {
          expect(column.get(op), `${name} の ${op} は、比べない理由を言う`).toMatch(/^比べない\(.+\)$/u);
          continue;
        }
        compared += 1;
        expect(plan.rpcName, `${name} の ${op} の計画が呼ぶ RPC は、宣言が結ぶ RPC`).toBe(declared);
        expect(column.get(op), `${name} の ${op} の欄は、比べる RPC を名指す`).toContain(`\`${declared ?? ''}\``);
      }
    }
    expect(compared, '比べる側の操作の数(題材の返却と、名指しの名前が規約と別の遷移)').toBe(2);

    // 生成物: 設計図の `eqDecisionPlans` の RPC は、宣言が結ぶ RPC と同じで、ハンドブックの欄が同じ RPC を名指す。
    const plans = decisionPlanRpcs(library.generatedFiles.get(WORLDS) ?? '');
    const declared = new Map(['loan.return_item'].map((op) => [op, declaredRpc(sampleEq('library').input.jobs, op)] as const));

    expect([...plans.keys()]).toEqual(['loan.return_item']);
    expect(plans).toEqual(new Map([['loan.return_item', declared.get('loan.return_item')]]));
    expect(library.generatedFiles.get(BOOK) ?? '').toContain(`判定だけ比べる(`);
    expect(library.generatedFiles.get(BOOK) ?? '').toContain(declared.get('loan.return_item') ?? '(結びが読めない)');
  }, 600_000);
});

/** 読めた行を 1 つ持つ、同一トランザクションの効果のカタログの入力(`rows` は読めた行と読めない行を足す)。 */
function catalogFrontmatter(rows: readonly unknown[]): Record<string, unknown> {
  return {
    doc_type: 'job_spec',
    scope: 'backend',
    id: 'job-catalog',
    vocabulary: {
      kind: [{ id: 'transaction_effect', in_transaction: true }],
      on_failure: [{ id: 'not_queued', means: 'never_queued' }],
    },
    jobs: rows,
  };
}

/** 1 行(同一トランザクションの効果。`realized_by` は widget.send を `rpc` に結ぶ)。 */
function row(id: string, realizedBy: unknown): Record<string, unknown> {
  return { id, source: 'outbox', kind: 'transaction_effect', on_failure: 'not_queued', summary: `${id} の説明`, realized_by: realizedBy };
}

/** フロントマターをローダーと同じ読み方で読む(カタログを構築できなければ投げる)。 */
function parseCatalog(data: Record<string, unknown>): JobCatalogSpec {
  const parsed = parseJobCatalog(data, new SpecReporter('docs/specs/backend/jobs.md'));
  if (parsed.value === null) throw new Error('カタログを構築できませんでした');
  return parsed.value;
}

/** 行の並びをローダーと同じ読み方で読み、`widget.send` を手書きの操作にした入力に載せる。 */
function withParsedCatalog(rows: readonly unknown[]): { readonly input: ReturnType<typeof manualFixture>; readonly unreadRows: number } {
  const catalog = parseCatalog(catalogFrontmatter(rows));
  return { input: { ...manualFixture({ manual: ['widget.send'] }), jobs: { available: true, catalog } }, unreadRows: catalog.unreadRows };
}

describe('カタログの一部の行が読めていないとき、残った 1 つの名指しだけでは比べない', () => {
  const GOOD = row('record_send', { 'widget.send': CONVENTION });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-019
  it('読めない行(realized_by の形が違う・realized_by に文字列でない名指しがある・id が不正・行がマッピングでない・jobs がリストでない)があるとき、読めた名指しが 1 つでも、比べず「確かめられない」と言う(生成の一覧にもハンドブックの欄にも)', () => {
    const control = withParsedCatalog([GOOD]);
    const lost: readonly (readonly [string, readonly unknown[]])[] = [
      ['realized_by の形が違う行', [GOOD, row('record_other', {})]],
      // 名指しの一部だけが読めた行(読めなかった名指しが、同じイベントに別の RPC を名指していたかもしれない)。行ごと落ちて数える。
      ['realized_by に文字列でない名指しを持つ行', [GOOD, row('record_other', { 'widget.send': ['other_rpc'], 'widget.other': 'other_rpc' })]],
      ['realized_by のキーが写像を値に持つ行(`<<`)', [GOOD, row('record_other', { '<<': { 'widget.send': 'other_rpc' }, 'widget.other': 'other_rpc' })]],
      ['id がスネークケースでない行', [GOOD, row('Bad Id', { 'widget.send': 'other_rpc' })]],
      ['マッピングでない行', [GOOD, 'not a mapping']],
    ];

    // 対照: 全部の行が読めているときは、同じ名指しで比べる(読めない行があるときだけ変わる)。
    expect(control.unreadRows).toBe(0);
    expect(buildOperationPlans(control.input).decisionOnly.map((operation) => operation.plan.rpcName)).toEqual([CONVENTION]);

    expect(lost).toHaveLength(5);
    for (const [name, rows] of lost) {
      const { input, unreadRows } = withParsedCatalog(rows);

      expect(unreadRows, `${name}: 読めない行の数`).toBeGreaterThan(0);
      expect(buildOperationPlans(input).decisionOnly, `${name}: 計画`).toEqual([]);
      expect(eqCatalog(input).flatMap((entry) => entry.decisionOnly), `${name}: 生成の一覧`).toEqual([]);
      expect(eqCatalogWithExclusions(input).excluded.map((entry) => [entry.op, entry.stage, entry.message]), `${name}: 除外の一覧`).toEqual([['widget.send', 'binding', EQ_BINDING_WORDS.incomplete]]);
      expect(columnOf(input).get('widget.send'), `${name}: ハンドブックの欄`).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.incomplete));
    }
    // `jobs` がリストでない書き方は、行の数が分からないので、読めない行があるものとして数える。
    expect(parseCatalog({ ...catalogFrontmatter([GOOD]), jobs: { id: 'record_send' } }).unreadRows).toBeGreaterThan(0);
    // 「カタログが丸ごと無い」(TC-FW-EQMANUAL-002)とは別の言い方で言う。
    expect(EQ_BINDING_WORDS.incomplete).not.toBe(EQ_BINDING_WORDS.undetermined);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-020
  it('id が重複して落ちた行(先の行が残る)も、読めない行として数え、残った名指しだけでは比べない', () => {
    // 後ろの行は同じ id で別の RPC を名指しているが、先の行だけが残る(落とした行の中身は分からない)。
    const { input, unreadRows } = withParsedCatalog([row('record_send', { 'widget.send': CONVENTION }), row('record_send', { 'widget.send': 'other_rpc' })]);

    expect(unreadRows).toBe(1);
    expect(buildOperationPlans(input).decisionOnly).toEqual([]);
    expect(columnOf(input).get('widget.send')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.incomplete));
  });
});
