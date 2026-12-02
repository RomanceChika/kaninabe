/**
 * P15: test case の `needs`(ADR-0021 D3)の形を見る。
 *
 * 当たる場合は D3 の表の 4 行(持ち主の一覧に無い・種類が `uses` に無い / 4 つのカタログでない持ち主 / test case 自身の持ち主 /
 * 仕組み自身の台帳の行)と、読めなかった種類(`unloaded`)の場合。次を固定する:
 *   - P15 は error で、印(`absentFor`)を持たない(範囲で外れない)
 *   - `implemented` の宣言にも `tests.available` にも依らず回る(入力は台帳のエントリと持ち主の文脈だけ)
 *   - P15 が error にする id と、仕分けが「範囲の外」と数える id は、1 つの関数(`eligibleNeed`)が決める(第 2 の判定を持たない)
 */

import { describe, expect, it } from 'vitest';
import { classifyNeed, eligibleNeed, NEED_CATALOG_IDS } from '../../../lib/scope/needs.js';
import { SCOPE_CHECKS } from '../../../lib/scope/checks.js';
import { runImplementedScope } from '../../../lib/scope/run.js';
import { P15_VERIFIER_ID, verifyTestCaseNeeds } from '../../../lib/scope/verifiers/p15-test-case-needs.js';
import {
  ALL_USES,
  AUTH_FLOW,
  CHECK_OUT,
  CONFIG_CATALOG,
  DESIGN_TOKENS,
  EXTERNAL_CATALOG,
  GUARANTEE_CATALOG,
  ITEM_LIST,
  JOB_CATALOG,
  LOANS_TABLE,
  NEED_CATALOGS,
  NOTIFICATION_CATALOG,
  OWNERS,
  REPORT_OVERDUE,
  frameworkEntry,
  needContext,
  needingEntry,
  tcEntry,
} from '../../helpers/needs-fixture.js';

const TC = 'TC-LOAN-REPORT_OVERDUE-901';

/** 1 件の test case の `needs` を見て、出た文面の並びを返す。 */
function messagesOf(needs: readonly string[], context = needContext(), overrides = {}): string[] {
  return verifyTestCaseNeeds({ entries: [needingEntry(TC, needs, overrides)], context }).map((finding) => finding.message);
}

describe('P15: 書ける needs は黙って通る', () => {
  it.each(NEED_CATALOGS.map((owner) => [owner.id]))('入口の持ち主と別の 4 つのカタログのうち %s は指摘が出ない', (id) => {
    expect(messagesOf([id])).toEqual([]);
  });

  it('4 つ全部・needs を持たないエントリも指摘が出ない', () => {
    expect(messagesOf(NEED_CATALOGS.map((owner) => owner.id))).toEqual([]);
    expect(verifyTestCaseNeeds({ entries: [tcEntry('TC-LOAN-REPORT_OVERDUE-001')], context: needContext() })).toEqual([]);
  });

  it('4 つのカタログの id の集合は、仕様が決めたとおり(job / notification / auth-flow / external)', () => {
    expect([...NEED_CATALOG_IDS].sort()).toEqual(['auth-flow', 'external-catalog', 'job-catalog', 'notification-catalog']);
  });
});

describe('P15: D3 の表の行', () => {
  it('持ち主の一覧に無い id: 持ち主ではないと言う', () => {
    expect(messagesOf(['job-catlog'])).toEqual([`${TC} の needs の job-catlog は実装の範囲の持ち主ではありません`]);
  });

  it('カタログの種類が uses に無い(一覧にも載らない): 同じ行(job-catalog だが jobs を採っていない)', () => {
    const context = needContext({
      owners: OWNERS.filter((owner) => owner.id !== JOB_CATALOG.id),
      uses: ALL_USES.filter((kind) => kind !== 'jobs'),
    });

    expect(messagesOf([JOB_CATALOG.id], context)).toEqual([`${TC} の needs の job-catalog は実装の範囲の持ち主ではありません`]);
  });

  it('一覧に載っていても、その種類を uses に採っていなければ同じ行(P13 と同じ受理の規則)', () => {
    const context = needContext({ uses: ALL_USES.filter((kind) => kind !== 'notifications') });

    expect(messagesOf([NOTIFICATION_CATALOG.id], context)).toEqual([`${TC} の needs の notification-catalog は実装の範囲の持ち主ではありません`]);
  });

  it.each([
    ['別の操作', CHECK_OUT.id],
    ['表', LOANS_TABLE.id],
    ['画面', ITEM_LIST.id],
    ['保証台帳(見張りテストの台帳)', GUARANTEE_CATALOG.id],
    ['設定のカタログ(環境の値)', CONFIG_CATALOG.id],
    ['デザイントークン(見た目の値)', DESIGN_TOKENS.id],
  ])('4 つのカタログでない持ち主(%s): カタログではないと言い、書ける 4 つを案内する', (_label, id) => {
    expect(messagesOf([id])).toEqual([
      `${TC} の needs の ${id} は、入口のあとに走る実装を持つカタログではありません(needs に書けるのは job-catalog・notification-catalog・auth-flow・external-catalog だけです)`,
    ]);
  });

  it('その test case 自身の持ち主: 自身の持ち主が入っていると言う(カタログ 1 枚の持ち主の test case)', () => {
    const own = needingEntry('TC-JOB-CATALOG-901', [JOB_CATALOG.id], { specKind: 'job_spec', specId: JOB_CATALOG.id, specIds: [JOB_CATALOG.id] });

    const findings = verifyTestCaseNeeds({ entries: [own], context: needContext() });

    expect(findings.map((finding) => finding.message)).toEqual(['TC-JOB-CATALOG-901 の needs に、この test case 自身の持ち主 job-catalog が入っています']);
  });

  it('自身の持ち主でない 4 つのカタログを書いたジョブの test case は、自身の分だけが指摘される', () => {
    const own = needingEntry('TC-JOB-CATALOG-901', [JOB_CATALOG.id, NOTIFICATION_CATALOG.id], { specKind: 'job_spec', specId: JOB_CATALOG.id, specIds: [JOB_CATALOG.id] });

    expect(verifyTestCaseNeeds({ entries: [own], context: needContext() }).map((finding) => finding.message)).toEqual([
      'TC-JOB-CATALOG-901 の needs に、この test case 自身の持ち主 job-catalog が入っています',
    ]);
  });

  it('仕組み自身の台帳の行: 仕組みの台帳の行なので書けないと言う(needs の id の数に依らず 1 件)', () => {
    const findings = verifyTestCaseNeeds({ entries: [frameworkEntry('TC-FW-001', [JOB_CATALOG.id, AUTH_FLOW.id])], context: needContext() });

    expect(findings.map((finding) => finding.message)).toEqual(['TC-FW-001 は仕組みの台帳の行なので needs を書けません']);
  });

  it('仕組み自身の台帳の行でも、needs が無ければ何も言わない', () => {
    expect(verifyTestCaseNeeds({ entries: [frameworkEntry('TC-FW-001', [])], context: needContext() })).toEqual([]);
  });

  it('読めなかった種類(unloaded)のカタログ: 知らない id とは言わず、読めなかったため確かめられなかったと言う', () => {
    const context = needContext({ owners: OWNERS.filter((owner) => owner.id !== JOB_CATALOG.id), unloaded: ['jobs'] });

    expect(messagesOf([JOB_CATALOG.id], context)).toEqual([`${TC} の needs の job-catalog は、jobs が読めなかったため確かめられませんでした`]);
  });

  it('読めなかった種類のカタログが持ち主の一覧に載っている(実際の状態)ときも、読めなかったと言う(知らない id とは言わない)', () => {
    const context = needContext({ unloaded: ['jobs'] });

    expect(messagesOf([JOB_CATALOG.id], context)).toEqual([`${TC} の needs の job-catalog は、jobs が読めなかったため確かめられませんでした`]);
  });

  it('読めなかった種類があっても、別の種類のカタログの判定は変わらない', () => {
    const context = needContext({ unloaded: ['jobs'] });

    expect(messagesOf([NOTIFICATION_CATALOG.id], context)).toEqual([]);
  });

  it('複数の id は 1 つずつ判定され、書いた順に並ぶ', () => {
    expect(messagesOf(['ghost', JOB_CATALOG.id, CHECK_OUT.id])).toEqual([
      `${TC} の needs の ghost は実装の範囲の持ち主ではありません`,
      `${TC} の needs の ${CHECK_OUT.id} は、入口のあとに走る実装を持つカタログではありません(needs に書けるのは job-catalog・notification-catalog・auth-flow・external-catalog だけです)`,
    ]);
  });
});

describe('P15 の登録', () => {
  it('実装の範囲の検査の登録(全検査の表が読む)に、P13・P14 と並んで載る', () => {
    expect(SCOPE_CHECKS.map((check) => check.id)).toEqual(['P13', 'P14', 'P15']);
  });
});

describe('P15 の指摘の性質', () => {
  const findings = verifyTestCaseNeeds({ entries: [needingEntry(TC, ['ghost'])], context: needContext() });

  it('error で、検査 ID は P15、位置は test case の宣言、印を持たない(範囲で外れない)', () => {
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({ verifier: P15_VERIFIER_ID, severity: 'error', location: { file: 'docs/specs/backend/actions/loan/report_overdue.md', pointer: `test_cases.${TC}` } });
    expect(findings[0]?.absentFor).toBeUndefined();
    expect(P15_VERIFIER_ID).toBe('P15');
  });

  it('対処と反例を持つ(何が・どこで・どう直すか)', () => {
    expect(findings[0]?.suggestion.length).toBeGreaterThan(0);
    expect(findings[0]?.counterexample).toMatchObject({ test_case: TC, id: 'ghost' });
  });
});

describe('P15 の実行口: implemented にも tests.available にも依らず回る', () => {
  const entries = [needingEntry(TC, ['ghost'])];
  const base = { uses: ALL_USES, owners: OWNERS, unloaded: [], invariantsUnloaded: false, testCases: entries } as const;

  it('implemented を宣言していなくても P15 の指摘が出る(P13 は何も言わない)', () => {
    const result = runImplementedScope({ ...base, scope: { declared: false } });

    expect(result.findings.map((finding) => finding.verifier)).toEqual(['P15']);
  });

  it('implemented: [] でも、範囲を宣言していても P15 は同じ指摘を出す', () => {
    for (const scope of [{ declared: true, ids: [] }, { declared: true, ids: [REPORT_OVERDUE.id] }] as const) {
      expect(runImplementedScope({ ...base, scope }).findings.filter((finding) => finding.verifier === 'P15')).toHaveLength(1);
    }
  });

  it('入力に実装の木の走査結果(tests.available)は無い: 台帳のエントリと持ち主の文脈だけで決まる', () => {
    expect(Object.keys(base).sort()).toEqual(['invariantsUnloaded', 'owners', 'testCases', 'unloaded', 'uses']);
  });

  it('needs を書いた test case が無ければ何も増えない', () => {
    expect(runImplementedScope({ ...base, testCases: [tcEntry('TC-LOAN-REPORT_OVERDUE-001')], scope: { declared: false } }).findings).toEqual([]);
  });
});

describe('P15 と仕分けは 1 つの関数(eligibleNeed)を共有する', () => {
  const own = { kind: 'action', id: REPORT_OVERDUE.id } as const;
  const cases: readonly (readonly [string, string, ReturnType<typeof needContext>])[] = [
    ['4 つのカタログ(job)', JOB_CATALOG.id, needContext()],
    ['4 つのカタログ(external)', EXTERNAL_CATALOG.id, needContext()],
    ['一覧に無い id', 'ghost', needContext()],
    ['uses に無い種類', JOB_CATALOG.id, needContext({ owners: OWNERS.filter((o) => o.id !== JOB_CATALOG.id), uses: ALL_USES.filter((k) => k !== 'jobs') })],
    ['読めなかった種類(一覧には載っている)', JOB_CATALOG.id, needContext({ unloaded: ['jobs'] })],
    ['読めなかった種類', AUTH_FLOW.id, needContext({ owners: OWNERS.filter((o) => o.id !== AUTH_FLOW.id), unloaded: ['auth'] })],
    ['自分自身の持ち主', REPORT_OVERDUE.id, needContext()],
    ['4 つのカタログでない実在の持ち主(表)', LOANS_TABLE.id, needContext()],
    ['4 つのカタログでない実在の持ち主(保証台帳)', GUARANTEE_CATALOG.id, needContext()],
  ];

  it.each(cases)('%s: P15 が error にしない id だけが eligibleNeed を通る', (_label, id, context) => {
    const flagged = verifyTestCaseNeeds({ entries: [needingEntry(TC, [id])], context }).length > 0;

    expect(eligibleNeed(id, own, context)).toBe(!flagged);
    expect(classifyNeed(id, own, context).state === 'eligible').toBe(!flagged);
  });
});
