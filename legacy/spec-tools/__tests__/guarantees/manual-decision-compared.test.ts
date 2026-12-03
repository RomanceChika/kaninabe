/**
 * 手書きの操作(`runner: manual`)の判定は、共用の定型 RPC が下すなら engine と突き合わせる(`lib/world/eq-catalog.ts`)。
 *
 * 一致の証明(engine ⇔ RPC)は、実行計画で走る操作だけを数えていた。手書きの操作は計画を持たないので、同じ RPC を
 * 共用する兄弟の操作が比べられていても、その判定は誰にも比べられず、何も言わずに落ちていた。いまは次のとおりである。
 *   - ジョブカタログの `realized_by` が遷移の RPC(`shape: transition`)に結んだ手書きの操作は、その RPC で接地・引数・事実の
 *     3 段まで計画が組めれば、判定だけを比べる操作として目録に入る(副作用の段は通さない。導出できるか・計画だけで足りるかも問わない)
 *   - 結べない・組めない手書きの操作は目録に入らず、止まった段と理由つきで除外の一覧に載る(黙って落とさない。
 *     命名規約で見つかる RPC を、手書きの操作が呼ぶ RPC と読まない。結びの詳細は `manual-decision-binding.test.ts`)
 *   - 手書きの操作は全部、判定だけを比べる側か除外の一覧のどちらか 1 つにだけ載る
 *   - 判定だけの操作の計画は設計図(`eq-worlds.ts`)にだけ載り、実行コードには載らない(`manual-decision-generated.test.ts`)
 *
 * 材料は、題材 `library` の仕様を一時のツリーで書き換えたもの(本物のローダーが読んだモデル。world が組める)と、
 * world を組めない最小の `widget`(計画の組み立てと T11 の数え方だけを見る)。
 */

import { describe, expect, it } from 'vitest';
import { buildOperationPlans } from '../../lib/usecase/operation-plan.js';
import { eqCatalog, eqCatalogWithExclusions } from '../../lib/world/index.js';
import { enforcementOf } from '../../lib/world/eq-catalog.js';
import type { EqCatalogEntry } from '../../lib/world/index.js';
import { eqTestSuites } from '../../lib/generate/render/code-equivalence-tests.js';
import { manualRows } from '../../lib/generate/render/book/actions-lower.js';
import { verifyEqWorlds } from '../../lib/data/verifiers/t11-eq-world.js';
import type { GenerateContext } from '../../lib/gen-kit/generator.js';
import { dataTable, dataTableModel } from '../helpers/data-builder.js';
import { GEN_CTX } from '../helpers/generate-context.js';
import { EQ_BINDING_WORDS, EQ_COMPARISON_WORDS } from '../../lib/messages/messages-eq.js';
import { manualFixture, widgetTables } from '../helpers/manual-decision-fixture.js';
import { declareManual, sampleEq } from '../helpers/sample-eq-input.js';
import type { SampleEq } from '../helpers/sample-eq-input.js';

const LOAN_RETURN = 'backend/actions/loan/return_item.md';
const ITEM_TRANSITIONS = ['lend', 'shelve', 'report_lost'];
const ITEM_ACTIONS = ['create', ...ITEM_TRANSITIONS].map((event) => `backend/actions/item/${event}.md`);

/** `widget.send` を、同一トランザクションの効果の `realized_by` で規約の遷移 RPC に結んだ手書きの操作にする。 */
const SEND_BOUND = { inTransaction: true, realizedBy: { 'widget.send': 'apply_widget_transition' } } as const;
/** `widget.send` と `widget.touch` の両方を結ぶ。 */
const BOTH_BOUND = {
  inTransaction: true,
  effectEvents: ['send', 'touch'],
  realizedBy: { 'widget.send': 'apply_widget_transition', 'widget.touch': 'apply_widget_transition' },
} as const;

/** 題材 `library` の返却を、手書きでない普通の操作に戻す(効果の宣言を外す)。手書きにしたときの組み合わせの数と比べる基準になる。 */
const PLAIN_RETURN: Readonly<Record<string, (text: string) => string>> = {
  [LOAN_RETURN]: (text) => text.replace(/runner:\n  kind: manual\n  reason: [^\n]*\n\n/u, ''),
  'domain/loan/states.md': (text) => text.replace('  - on: return_item\n    do: [record_loan_return]\n', ''),
};

/**
 * 題材 `library` の蔵書の 3 つの遷移に、同一トランザクションの効果を足して `apply_item_transition` に結び、手書きの操作にする
 * (作成は結ばない。手書きにしても、結びの宣言が無いので比べられない。`bindCreate` を渡すと作成も同じ RPC に結ぶ — 遷移でない操作の形)。
 */
function itemTransitionsBound(manual: readonly string[], bindCreate = false): Readonly<Record<string, (text: string) => string>> {
  const events = [...(bindCreate ? ['item.create'] : []), ...ITEM_TRANSITIONS.map((event) => `item.${event}`)].map((op) => `${op}: apply_item_transition`).join('\n      ');
  return {
    'backend/jobs.md': (text) => text.replace('      loan.return_item: apply_loan_transition\n', `      loan.return_item: apply_loan_transition\n  - id: record_item_change\n    source: outbox\n    kind: transaction_effect\n    on_failure: not_queued\n    summary: 蔵書の遷移の記録を同じトランザクションで残す\n    realized_by:\n      ${events}\n`),
    'domain/item/states.md': (text) => text.replace('二重に記録しない\n---', `二重に記録しない\neffects:\n${ITEM_TRANSITIONS.map((event) => `  - on: ${event}\n    do: [record_item_change]\n`).join('')}---`),
    ...Object.fromEntries(manual.map((event) => [`backend/actions/item/${event}.md`, declareManual()])),
  };
}

/** 題材の中の 1 集約の目録の行。 */
function entryOf(sample: SampleEq, aggregate: string): EqCatalogEntry {
  const found = eqCatalog(sample.input).find((entry) => entry.aggregate === aggregate);
  if (found === undefined) throw new Error(`集約 ${aggregate} が目録にありません`);
  return found;
}

/** 目録の入力から、生成テストの宣言(集約ごと)を組む。 */
function suitesOf(sample: SampleEq) {
  const { actions, dataTables, jobs } = sample.input;
  const ctx: GenerateContext = {
    ...GEN_CTX,
    ...(actions === undefined ? {} : { actions }),
    ...(dataTables === undefined ? {} : { dataTables }),
    ...(jobs === undefined ? {} : { jobs }),
  };
  return eqTestSuites(sample.model, ctx);
}

describe('手書きの操作の判定の突合(目録)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-001
  it('realized_by が遷移の RPC に結んだ runner: manual の遷移は、同じ RPC を共用する計画で走る操作と同じ集約の目録に、判定だけの操作として入る(組み合わせの数は計画で走るときと同じ)', () => {
    const before = entryOf(sampleEq('library', PLAIN_RETURN), 'loan');
    const after = entryOf(sampleEq('library'), 'loan');
    const countOf = (entry: EqCatalogEntry) => (entry.result.ok ? entry.result.operations.find((operation) => operation.op === 'loan.return_item')?.count : undefined);

    expect(after.ops).toEqual(before.ops);
    expect(before.decisionOnly).toEqual([]);
    expect(after.decisionOnly).toEqual(['loan.return_item']);
    expect(countOf(after)).toBeGreaterThan(0);
    expect(countOf(after)).toBe(countOf(before));
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-002
  it('手書きの理由が同一トランザクションの副作用でも、realized_by が結んだ遷移の RPC で判定の計画は副作用の段を通さず組まれて目録に入る(ジョブカタログが読めないときは名指しを確かめられず、比べない)', () => {
    const rows = [false, true].map((jobsBlocked) => {
      // 阻害は、カタログを読めずに渡せない形(`jobs` が無い)で来る。
      const open = manualFixture({ manual: ['widget.send'], ...SEND_BOUND });
      const fixture = jobsBlocked ? { ...open, jobs: undefined, jobsBlocked } : open;
      const built = buildOperationPlans(fixture);
      const entry = eqCatalog(fixture).find((candidate) => candidate.aggregate === 'widget');
      return {
        planned: built.operations.map((operation) => operation.op),
        problems: built.problems,
        decision: built.decisionOnly.map((operation) => operation.op),
        ops: entry?.ops,
        compared: entry?.decisionOnly,
        excluded: eqCatalogWithExclusions(fixture).excluded.map((row) => [row.op, row.stage, row.message]),
      };
    });

    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      planned: ['widget.touch'],
      problems: [],
      decision: ['widget.send'],
      ops: ['widget.send', 'widget.touch'],
      compared: ['widget.send'],
      excluded: [],
    });
    // 阻害のとき、効果を持つイベントの名指しの有無は見えない。「名指しが無い」とは読まず、決められないと言う。
    expect(rows[1]).toEqual({
      planned: ['widget.touch'],
      problems: [],
      decision: [],
      ops: ['widget.touch'],
      compared: [],
      excluded: [['widget.send', 'binding', EQ_BINDING_WORDS.undetermined]],
    });
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-003
  it('外の API の失敗を契約にする操作と、計画だけでは足りない印を持つ操作も、段が通れば目録に入る(入れる条件は導出できるかではなく段である)', () => {
    const fixture = manualFixture({ manual: ['widget.send', 'widget.touch'], externalFailure: ['widget.touch'], crossAggregate: true, ...BOTH_BOUND });
    const built = buildOperationPlans(fixture);
    const entry = eqCatalog(fixture).find((candidate) => candidate.aggregate === 'widget');

    expect(built.manual.map((operation) => [operation.op, operation.derivable])).toEqual([
      ['widget.send', false],
      ['widget.touch', false],
    ]);
    expect(built.operations).toEqual([]);
    expect(built.decisionOnly.map((operation) => operation.op)).toEqual(['widget.send', 'widget.touch']);
    expect(entry?.decisionOnly).toEqual(['widget.send', 'widget.touch']);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-004
  it('呼ぶ RPC が宣言されていない・RPC が規約に乗らず判定まで組めない手書きの操作は、目録に入らず、止まった段と理由つきで除外の一覧に載る', () => {
    const noEvent = manualFixture({ extraManual: ['widget.reorder'] });
    const extraParams = manualFixture({ manual: ['widget.send'], extraParams: ['p_whatever'], ...SEND_BOUND });

    const grounded = eqCatalogWithExclusions(noEvent);
    const parameters = eqCatalogWithExclusions(extraParams);

    expect(grounded.entries.flatMap((entry) => entry.decisionOnly)).toEqual([]);
    // 宣言が無い操作は「宣言の段」で止まる(命名規約で RPC を探しに行かない)。
    expect(grounded.excluded.map((row) => [row.op, row.stage, row.message])).toEqual([['widget.reorder', 'binding', EQ_BINDING_WORDS.unbound]]);
    expect(parameters.entries).toEqual([]);
    expect(parameters.excluded.map((row) => [row.op, row.stage])).toEqual([['widget.send', 'params']]);
    expect(parameters.excluded[0]?.message).toContain('p_whatever');

    // 事実の段(手順を認める役がドメインに立たない)で止まる手書きの操作も、段と理由つきで除外の一覧と欄に載る。
    const unresolvable = manualFixture({ manual: ['widget.touch'], touchBy: 'ghost', inTransaction: true, effectEvents: ['touch'], realizedBy: { 'widget.touch': 'apply_widget_transition' } });
    const facts = eqCatalogWithExclusions(unresolvable);

    expect(facts.entries.flatMap((entry) => entry.decisionOnly)).toEqual([]);
    expect(facts.excluded.map((row) => [row.op, row.stage])).toEqual([['widget.touch', 'facts']]);
    expect(facts.excluded[0]?.message).toContain('widget.touch');
    expect(comparisonColumn(unresolvable).get('widget.touch')).toBe(`比べない(事実の段で止まった: ${facts.excluded[0]?.message ?? ''})`);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-007
  it('判定だけの操作の拒否の返し方は RPC の宣言から決まる(生成物の本文は named・手書きの本文は unnamed・複合は none)', () => {
    const generated = widgetTables();
    const handwritten = widgetTables({ handwritten: '述語は手で写してある' });
    const composite = dataTableModel([
      dataTable('widgets', {
        entity: 'widget',
        functions: [{ name: 'save_widget', args: [], params: [], kind: 'rpc', shape: 'composite', alsoWrites: [] }],
      }),
    ]);

    expect(enforcementOf(generated.tables, 'apply_widget_transition')).toBe('named');
    expect(enforcementOf(handwritten.tables, 'apply_widget_transition')).toBe('unnamed');
    expect(enforcementOf(composite.tables, 'save_widget')).toBe('none');
    // 目録の行は、判定だけの操作にも計画で走る兄弟と同じ宣言の読みを当てる。
    const entry = entryOf(sampleEq('library'), 'loan');
    const enforcements = entry.result.ok ? entry.result.operations.map((operation) => [operation.op, operation.enforcement]) : [];
    expect(enforcements).toContainEqual(['loan.return_item', 'named']);
    expect(new Set(enforcements.map(([, enforcement]) => enforcement))).toEqual(new Set(['named']));
    // 共用する RPC の本文が手書きと宣言されたら、判定だけの操作の行も `unnamed` になる(1 つの enforcement に決め打ちしない)。
    const sample = sampleEq('library');
    const tables = sample.input.dataTables;
    if (tables === undefined) throw new Error('data_table がありません');
    const handwrittenInput = {
      ...sample.input,
      dataTables: {
        ...tables,
        tables: tables.tables.map((table) => ({
          ...table,
          functions: table.functions.map((fn) => (fn.name === 'apply_loan_transition' ? { ...fn, handwritten: '述語は手で写してある' } : fn)),
        })),
      },
    };
    const loan = eqCatalog(handwrittenInput).find((candidate) => candidate.aggregate === 'loan');
    const rows = loan?.result.ok ? loan.result.operations.map((operation) => [operation.op, operation.enforcement]) : [];
    expect(rows).toContainEqual(['loan.return_item', 'unnamed']);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-008
  it('比べられる操作が全部 runner: manual の集約も目録の行と生成テストを持つ(結べない手書きの作成は比べない)', () => {
    const sample = sampleEq('library', itemTransitionsBound(['create', ...ITEM_TRANSITIONS]));
    const entry = entryOf(sample, 'item');
    const suite = suitesOf(sample).find((candidate) => candidate.aggregate === 'item');
    const excluded = eqCatalogWithExclusions(sample.input).excluded.map((row) => [row.op, row.stage]);

    expect(ITEM_ACTIONS).toHaveLength(ITEM_TRANSITIONS.length + 1);
    expect(entry.result.ok).toBe(true);
    expect(entry.decisionOnly).toEqual(entry.ops);
    expect(entry.ops).toEqual(ITEM_TRANSITIONS.map((event) => `item.${event}`).sort());
    // 作成は結びの宣言が無いので、除外の一覧に載る(理由は「宣言されていない」)。
    expect(excluded).toEqual([['item.create', 'binding']]);
    expect(eqCatalogWithExclusions(sample.input).excluded.map((row) => row.message)).toEqual([EQ_BINDING_WORDS.unbound]);

    // 作成を遷移の RPC に結んでも、作成は遷移ではないので比べない(理由は「この操作は遷移ではない」)。
    const bound = sampleEq('library', itemTransitionsBound(['create', ...ITEM_TRANSITIONS], true));
    const boundExcluded = eqCatalogWithExclusions(bound.input).excluded.map((row) => [row.op, row.stage, row.message]);

    expect(boundExcluded).toEqual([['item.create', 'binding', EQ_BINDING_WORDS.notTransition('apply_item_transition')]]);
    // 操作ごとに 1 本 + world の検算 1 本。
    expect(suite?.cases).toHaveLength(ITEM_TRANSITIONS.length + 1);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-009
  it('判定だけの操作のテスト名はそれと分かり、作成の送り直しは出さず、番号は操作 ID 順の 1 本の並びで決まる', () => {
    const sample = sampleEq('library', itemTransitionsBound(['lend', 'create']));
    const suites = suitesOf(sample);
    const item = suites.find((suite) => suite.aggregate === 'item');
    const loan = suites.find((suite) => suite.aggregate === 'loan');
    const entry = entryOf(sample, 'item');
    const operations = entry.result.ok ? entry.result.operations.map((operation) => operation.op) : [];

    expect(operations).toEqual([...operations].sort((a, b) => a.localeCompare(b)));
    expect(item?.cases.map((entryCase) => entryCase.index)).toEqual(item?.cases.map((_, position) => position + 1));
    const lend = item?.cases.find((entryCase) => entryCase.body.includes("'item.lend'"));
    expect(lend?.title.startsWith('item.lend(手書きの操作。判定だけ)の全 ')).toBe(true);
    expect(lend?.title).toContain(' 通りで engine の判定と RPC の結末が一致する');
    // 手書きの作成は結べず比べないので、テストも送り直しのテストも出ない。計画で走る作成には今までどおり出す。
    expect(item?.cases.some((entryCase) => entryCase.body.includes("'item.create'"))).toBe(false);
    expect(item?.cases.filter((entryCase) => entryCase.body.includes('expectResend'))).toEqual([]);
    expect(loan?.cases.filter((entryCase) => entryCase.body.includes('expectResend')).length).toBeGreaterThan(0);
    // 番号は操作 ID 順で決まる(同じ入力から同じ並びが出る)。
    expect(JSON.stringify(suitesOf(sample))).toBe(JSON.stringify(suites));
    const returned = loan?.cases.find((entryCase) => entryCase.body.includes("'loan.return_item'"));
    expect(returned?.title.startsWith('loan.return_item(手書きの操作。判定だけ)の全 ')).toBe(true);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-010
  it('手書きの操作は全部、判定だけを比べる側か除外の一覧のどちらか 1 つにだけ載る', () => {
    const inputs = [
      manualFixture({ manual: ['widget.send'], extraManual: ['widget.reorder'], ...SEND_BOUND }),
      manualFixture({ manual: ['widget.send', 'widget.touch'], extraParams: ['p_whatever'], ...BOTH_BOUND }),
      manualFixture({ manual: ['widget.send'], extraManual: ['widget.reorder'] }),
      sampleEq('library', { 'backend/actions/item/create.md': declareManual() }).input,
    ];
    const rows = inputs.map((input) => {
      const { entries, excluded } = eqCatalogWithExclusions(input);
      const manual = buildOperationPlans(input).manual.map((operation) => operation.op);
      const compared = entries.flatMap((entry) => entry.decisionOnly);
      const named = excluded.map((row) => row.op);
      return {
        manual: manual.length,
        // 手書きの操作ごとに、比べる側に載る数と除外の一覧に載る数(足して 1)。
        placed: manual.map((op) => compared.filter((candidate) => candidate === op).length + named.filter((candidate) => candidate === op).length),
        both: manual.map((op) => compared.includes(op) && named.includes(op)),
        union: [...compared, ...named].sort(),
        all: [...manual].sort(),
      };
    });

    expect(rows).toHaveLength(inputs.length);
    expect(rows.map((row) => row.manual > 0)).toEqual(inputs.map(() => true));
    expect(rows.flatMap((row) => row.placed).every((count) => count === 1)).toBe(true);
    expect(rows.flatMap((row) => row.both)).not.toContain(true);
    expect(rows.map((row) => row.union)).toEqual(rows.map((row) => row.all));
  });
});

/** 手書きの操作の行を、操作 ID → 「判定の突合」の欄の文にする(ハンドブックの「生成に乗らない操作」の表と同じ組み立て)。 */
function comparisonColumn(input: Parameters<typeof eqCatalogWithExclusions>[0]): ReadonlyMap<string, string> {
  const actions = input.actions?.actions ?? [];
  const rows = manualRows(
    actions.map((action) => ({ action })),
    eqCatalogWithExclusions(input),
  );
  return new Map(rows.map((row) => [(row[0] ?? '').split('`').join(''), row[2] ?? '']));
}

describe('ハンドブックの「判定の突合」の列', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-011
  it('比べる操作は「判定だけ比べる」と比べる RPC、宣言が無い操作は理由、world を組めない集約の操作は T11 を指す', () => {
    const fixture = manualFixture({ manual: ['widget.send'], extraManual: ['widget.reorder'], ...SEND_BOUND });
    const widget = comparisonColumn(fixture);
    const library = comparisonColumn(sampleEq('library').input);
    const stopped = eqCatalogWithExclusions(fixture).excluded.find((row) => row.op === 'widget.reorder');

    expect(stopped?.stage).toBe('binding');
    expect(widget.get('widget.reorder')).toBe(EQ_COMPARISON_WORDS.notBound(EQ_BINDING_WORDS.unbound));
    // この題材の widget は world を宣言から組めない(計画は組める)ので、比べる側に入っても欄は T11 を指す(宣言が結ぶ RPC は名指す)。
    expect(widget.get('widget.send')).toContain('T11 が理由を出す');
    expect(widget.get('widget.send')).toContain('`apply_widget_transition`');
    expect(widget.get('widget.send')).not.toContain('判定だけ比べる');
    // world を組める集約の手書きの操作は、判定だけ比べると言い、比べる RPC の名前を名指す。
    expect(library.get('loan.return_item')).toBe('判定だけ比べる(`apply_loan_transition`。効果は比べない)');
  });
});

/** 欄の文が、4 つの形(判定だけ比べる / 止まった段と理由 / world を組めない / 決められない旨と理由)のどれかか。 */
function isOneOfFour(text: string): boolean {
  return ['判定だけ比べる', '比べない(', '比べるかを決められない('].some((head) => text.startsWith(head)) && text !== '比べない';
}

describe('data_table のモデルが読めないときの「判定の突合」の列', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-012
  it('data_table のモデルが読めないときは、手書きの操作の欄が決められない旨と理由を言い、理由の無い「比べない」は 1 行も出ない(どの欄も 4 つの文のどれか)', () => {
    const base = manualFixture({ manual: ['widget.send'], extraManual: ['widget.reorder'], ...SEND_BOUND });
    const unreadable = comparisonColumn({ ...base, dataTables: dataTableModel([], false) });
    const missing = comparisonColumn({ ...base, dataTables: undefined });
    const library = comparisonColumn(sampleEq('library').input);
    const bulk = comparisonColumn(manualFixture({ manual: ['widget.send', 'widget.touch'], extraParams: ['p_whatever'], ...BOTH_BOUND }));
    const everyRow = [unreadable, missing, library, bulk].flatMap((column) => [...column.values()]);
    const reason = '比べるかを決められない(data_table のモデルが読めない)';

    expect([...unreadable.keys()]).toEqual(['widget.reorder', 'widget.send']);
    expect([...unreadable.values()]).toEqual([reason, reason]);
    expect([...missing.values()]).toEqual([reason, reason]);
    expect(everyRow.length).toBeGreaterThan(4);
    expect(everyRow.map(isOneOfFour)).toEqual(everyRow.map(() => true));
    expect(everyRow).not.toContain('比べない');
  });
});

describe('T11 は判定だけを比べる操作も数える', () => {
  it('world を組めない集約の警告の「N 操作」に、判定だけの手書きの操作が入る', () => {
    const findings = verifyEqWorlds(manualFixture({ manual: ['widget.send'], ...SEND_BOUND }));

    expect(findings).toHaveLength(1);
    expect(findings[0]?.message).toContain('(2 操作の一致の証明を生成しません)');
  });
});
