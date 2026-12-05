/**
 * R2(役の根拠の欄の書き手)の単体テスト。
 *
 * 根拠の欄の 3 種(claim・binding・actor.{欄})× 経路(編集・作成の初期値・遷移・内部実行の入口)の組を 1 つずつ固定し、
 * 「その役を持つか含意する書き手は通る」「持たない書き手は止まる」「self_assign を書けば通る」「腐った受け入れは止まる」
 * 「内部実行は追える入口があるときだけ通る」を見る。
 */

import { describe, expect, it } from 'vitest';
import { verifyGroundWriters, type GroundWritersInput } from '../../../lib/risk/verifiers/r2-ground-writers.js';
import type { AccessSpec, AggregateSpecs, CreateRule, EffectDef, EventDef, FieldDef, RoleDef, SelfAssignDecl, SpecModel } from '../../../lib/model/types.js';
import type { ActionSpecModel } from '../../../lib/model/trace/types.js';
import type { IntegrationDecl } from '../../../lib/model/external/types.js';
import type { TraceCatalogs } from '../../../lib/risk/verifiers/r2-trace.js';
import {
  accessSpec,
  aggregate,
  create,
  effect,
  entitySpec,
  event,
  field,
  loc,
  machine,
  read,
  role,
  roleSpec,
  specModel,
  write,
} from '../../helpers/model-builder.js';
import { actionSpec } from '../../helpers/trace-builder.js';
import { authBranch, authFlow } from '../../helpers/auth-builder.js';
import { integration, externalCatalog } from '../../helpers/external-builder.js';
import { jobCatalog, scheduledJob } from '../../helpers/job-builder.js';
import { dataTable, dataTableModel } from '../../helpers/data-builder.js';

/** 役の一式(状態の claim・boolean の claim・本人の役・所有者の役)。 */
const ROLES: readonly RoleDef[] = [
  role('anonymous'),
  { ...role('member'), claim: 'member.state', claimValues: ['active'], implies: ['anonymous'] },
  { ...role('staff', undefined, ['member']), claim: 'member.is_staff' },
  role('system'),
  role('self', 'member.id == actor.id', ['anonymous']),
  role('owner', 'thing.owner_id == actor.id', ['member']),
];

/** メンバーの状態機械(guest → active が役を与える)。 */
function membership(events: readonly EventDef[]) {
  return machine('membership', { states: ['guest', 'active', 'suspended'], initial: 'guest', events });
}

/** 既定の遷移(どれも役を与えないか、役を持つ人が起こす)。 */
const SAFE_EVENTS: readonly EventDef[] = [
  event('activate', { from: ['guest'], to: 'active', by: ['staff'] }),
  event('suspend', { from: ['active'], to: 'suspended', by: ['self', 'staff'] }),
];

/** 材料を組む。 */
function input(opts: {
  readonly memberAccess?: Partial<AccessSpec>;
  readonly thingAccess?: Partial<AccessSpec>;
  readonly events?: readonly EventDef[];
  readonly actions?: ActionSpecModel;
  readonly catalogs?: Partial<TraceCatalogs>;
  readonly blockedSources?: readonly string[];
  readonly roles?: readonly RoleDef[];
  /** thing に必須の 2 本目の実行者への参照 `reviewer_id` を足す(持ち主の欄の候補が 2 本の形。A8-1)。 */
  readonly reviewer?: boolean;
  /** member に足す欄(enum の claim の形。A11-1)。 */
  readonly memberFields?: readonly FieldDef[];
  /** thing の `owner_id` を差し替える欄(`supplied_by: db` の binding の欄など)。 */
  readonly thingFields?: readonly FieldDef[];
}): GroundWritersInput {
  const member: AggregateSpecs = aggregate('member', {
    entity: entitySpec('member', {
      fields: [
        field('id', { kind: 'uuid' }, { auto: true }),
        field('is_staff', { kind: 'boolean' }, { session: true, required: true }),
        field('state', { kind: 'state', machine: 'membership' }, { session: true }),
        field('tenant_id', { kind: 'uuid' }, { session: true }),
        ...(opts.memberFields ?? []),
      ],
    }),
    stateMachines: [membership(opts.events ?? SAFE_EVENTS)],
    access: { ...accessSpec('member'), ...opts.memberAccess },
  });
  const thing: AggregateSpecs = aggregate('thing', {
    entity: entitySpec('thing', {
      fields: [
        field('id', { kind: 'uuid' }, { auto: true }),
        ...(opts.thingFields ?? [field('owner_id', { kind: 'ref', entity: 'member' }, { required: true })]),
        ...(opts.reviewer === true ? [field('reviewer_id', { kind: 'ref', entity: 'member' }, { required: true })] : []),
        field('tenant_id', { kind: 'uuid' }),
      ],
    }),
    access: { ...accessSpec('thing', { reads: [read('member', 'all', { tenant_id: 'tenant_id' })] }), ...opts.thingAccess },
  });
  const model: SpecModel = specModel([member, thing], roleSpec(opts.roles ?? ROLES));
  return {
    model,
    actions: opts.actions,
    dataTables: opts.catalogs?.dataTables,
    catalogs: { auth: undefined, external: undefined, jobs: undefined, dataTables: undefined, ...opts.catalogs },
    blockedSources: opts.blockedSources ?? [],
  };
}

/** R2 の指摘の message。 */
function messages(value: GroundWritersInput): readonly string[] {
  return verifyGroundWriters(value).findings.map((finding) => finding.message);
}

/** 受け入れ 1 要素(欄 × 役 × 書き手を名指す)。 */
function sa(qualified: string, role: string | undefined, by: readonly string[], reason: string): SelfAssignDecl {
  const [entity = '', name = ''] = qualified.split('.');
  return { entity, field: name, ...(role === undefined ? {} : { role }), by, reason, location: { file: 'access.md', pointer: `self_assign.${qualified}` } };
}

/** 1 つのモデルの actions。 */
function actions(...specs: ReturnType<typeof actionSpec>[]): ActionSpecModel {
  return { actions: specs, unhandled: [], scans: [], unscanned: [], testTagBaseline: [] };
}

describe('R2 claim の欄', () => {
  it('役を持つ書き手(staff が is_staff を書く)は通る', () => {
    expect(messages(input({ memberAccess: { writes: [write('staff', ['is_staff'])] } }))).toEqual([]);
  });

  it('役を持たない書き手(既定のログインロールが is_staff を書く)は自己昇格として止まる', () => {
    expect(messages(input({ memberAccess: { writes: [write('member', ['is_staff'])] } }))).toEqual([
      expect.stringContaining('役 staff の根拠の欄 member.is_staff(claim)をその役を持たない member が書ける形です'),
    ]);
  });

  it('本人が状態を役の立つ状態へ戻す遷移は止まる', () => {
    const events = [...SAFE_EVENTS, event('resume', { from: ['suspended'], to: 'active', by: ['self'] })];

    expect(messages(input({ events }))).toEqual([expect.stringContaining('遷移 membership.resume(by: self)')]);
  });

  it('その遷移に self_assign の理由を書けば通る', () => {
    const events = [...SAFE_EVENTS, { ...event('resume', { from: ['suspended'], to: 'active', by: ['self'] }), selfAssign: [sa('member.state', 'member', ['self'], '休会は本人の申し出なので復帰も本人ができる')] }];

    expect(messages(input({ events }))).toEqual([]);
  });

  it('役を与えない遷移の self_assign は腐った受け入れとして止まる', () => {
    const events = [SAFE_EVENTS[0] as EventDef, { ...(SAFE_EVENTS[1] as EventDef), selfAssign: [sa('member.state', 'member', ['self'], '理由')] }];

    expect(messages(input({ events }))).toEqual([expect.stringContaining('遷移 membership.suspend の self_assign は member.state(役 member) を書き手 self について名指していますが')]);
  });

  it('理由の空の self_assign は止まる(受け入れにならない)', () => {
    const rule = { ...write('member', ['is_staff']), selfAssign: [sa('member.is_staff', 'staff', ['member'], ' ')] };

    expect(messages(input({ memberAccess: { writes: [rule] } }))).toEqual([
      expect.stringContaining('その役を持たない member が書ける形です'),
      expect.stringContaining('self_assign(member.is_staff(役 staff))の理由が空です'),
    ]);
  });

  it('作成の既定値が役を与える(is_staff の既定が true)なら、作成者は役を持たなければ止まる', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: 'true' } })]);

    expect(messages(input({ memberAccess: { creates: [create('member')] }, catalogs: { dataTables } }))).toEqual([
      expect.stringContaining('既定値 true'),
    ]);
  });

  // 点検 11 回目 A11-1: 値を小文字に潰さない(比較を無視するのは boolean だけ)・読めない式は supplied_by: db と同じく経路を立てる。
  describe('既定値の式の読み方(A11-1)', () => {
    /** enum の欄 tier を持つ member と、claim のロール paid(値は引数)。 */
    function tiered(values: readonly string[], raw: string): GroundWritersInput {
      const tier = field('tier', { kind: 'enum', values: [...values, 'other'] } as FieldDef['type'], { session: true });
      const paid: RoleDef = { ...role('paid'), claim: 'member.tier', claimValues: values };
      return input({
        roles: [...ROLES, paid],
        memberFields: [tier],
        memberAccess: { creates: [create('member')] },
        catalogs: { dataTables: dataTableModel([dataTable('members', { entity: 'member', defaults: { tier: raw } })]) },
      });
    }

    it.each([
      { name: '対照(小文字 + text)', values: ['pro'], raw: "'pro'::text" },
      { name: '先頭が大文字の値(探り台本 D1)', values: ['Pro'], raw: "'Pro'::text" },
      { name: '全部大文字の値', values: ['PRO'], raw: "'PRO'::text" },
      { name: '下線のある型(探り台本 D2)', values: ['pro'], raw: "'pro'::account_tier" },
      { name: '長さつきの型(探り台本 D3)', values: ['pro'], raw: "'pro'::character varying(10)" },
      { name: '括弧(探り台本 D4)', values: ['pro'], raw: "('pro'::text)" },
    ])('役を与える既定値は経路が立つ: $name', ({ values, raw }) => {
      expect(messages(tiered(values, raw))).toEqual([expect.stringContaining(`既定値 ${raw}`)]);
    });

    it.each([
      { name: '関数', raw: 'pick_tier()' },
      { name: '連結', raw: "'p'::text || 'ro'::text" },
      { name: '関数を通した大文字', raw: "lower('PRO'::text)" },
      { name: '引用符の無い綴り', raw: 'Pro' },
    ])('読めない式は「役を与えない」に倒さず経路が立つ(supplied_by: db と同じ): $name', ({ raw }) => {
      expect(messages(tiered(['pro'], raw))).toEqual([expect.stringContaining('式を読めない値は仕様から追えない')]);
    });

    it.each([
      { name: '別の値', raw: "'free'::text" },
      { name: '綴りの違う値(実行時の比較も綴りのまま)', raw: "'PRO'::text" },
      { name: 'NULL', raw: 'null' },
    ])('読めて役を与えない既定値は経路が立たない: $name', ({ raw }) => {
      expect(messages(tiered(['pro'], raw))).toEqual([]);
    });

    it.each([
      { raw: 'nextval_flag()', hit: '式を読めない値' },
      { raw: "'t'::boolean", hit: '式を読めない値' },
      { raw: 'TRUE', hit: '既定値 TRUE' },
    ])('boolean の claim: $raw は経路が立つ', ({ raw, hit }) => {
      const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: raw } })]);

      expect(messages(input({ memberAccess: { creates: [create('member')] }, catalogs: { dataTables } }))).toEqual([expect.stringContaining(hit)]);
    });

    it('読めない式でも、役を持つ書き手・理由つきの受け入れは通る', () => {
      const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: 'pick()' } })]);

      expect(messages(input({ memberAccess: { creates: [create('staff')] }, catalogs: { dataTables } }))).toEqual([]);
      expect(
        messages(
          input({
            memberAccess: { creates: [{ ...create('member'), selfAssign: [sa('member.is_staff', 'staff', ['member'], '登録の既定は DB の関数が決める')] }] },
            catalogs: { dataTables },
          }),
        ),
      ).toEqual([]);
    });
  });

  it('作成の既定値が役を与えない(false)なら作成者を問わない', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: "'false'::boolean" } })]);

    expect(messages(input({ memberAccess: { creates: [create('member')] }, catalogs: { dataTables } }))).toEqual([]);
  });

  it('作成の入力で claim の欄を受けると、作成者は役を持たなければ止まる', () => {
    const value = input({ memberAccess: { creates: [create('member')] }, actions: actions(actionSpec({ handles: 'member.create', input: ['member.is_staff'] })) });

    expect(messages(value)).toEqual([expect.stringContaining('経路: input member.is_staff')]);
  });
});

describe('受け入れは名指した書き手にだけ効く(点検 10 回目 A10-1)', () => {
  const REASON = '休会は本人の申し出なので復帰も本人ができる';
  /** 復帰の遷移(suspended → active。member の claim を満たす状態へ動かす)を by と受け入れつきで足す。 */
  function resume(by: readonly string[], decls: readonly SelfAssignDecl[]): GroundWritersInput {
    const resumeEvent = { ...event('resume', { from: ['suspended'], to: 'active', by: [...by] }), ...(decls.length === 0 ? {} : { selfAssign: decls }) };
    return input({ events: [...SAFE_EVENTS, resumeEvent] });
  }
  const selfFinding = expect.stringContaining('遷移 membership.resume(by: self) は、役 member の根拠の欄 member.state(claim)をその役を持たない self が書ける形です');
  const anonymousFinding = expect.stringContaining('遷移 membership.resume(by: anonymous) は、役 member の根拠の欄 member.state(claim)をその役を持たない anonymous が書ける形です');

  it.each([
    { name: '探り台本 E0: by: [self] + self の受け入れは通る(基準)', by: ['self'], decls: [sa('member.state', 'member', ['self'], REASON)], expected: [] },
    {
      name: '探り台本 E1: 同じ受け入れのまま by に anonymous を足すと、anonymous の自己昇格は受け入れず止まる(回帰)',
      by: ['self', 'anonymous'],
      decls: [sa('member.state', 'member', ['self'], REASON)],
      expected: [anonymousFinding],
    },
    { name: '探り台本 E1c: 受け入れ無しなら 2 人とも止まる(対照)', by: ['self', 'anonymous'], decls: [], expected: [selfFinding, anonymousFinding] },
    {
      name: '2 人とも名指せば通る(理由が両方に当てはまると書き手が判断した形)',
      by: ['self', 'anonymous'],
      decls: [sa('member.state', 'member', ['self', 'anonymous'], REASON)],
      expected: [],
    },
    {
      name: '書き手ごとに別の要素で名指しても通る',
      by: ['self', 'anonymous'],
      decls: [sa('member.state', 'member', ['self'], REASON), sa('member.state', 'member', ['anonymous'], '別の理由')],
      expected: [],
    },
    {
      name: '遷移の by から外した書き手を名指した組は、腐った受け入れとして止まる(by を替えた後の取り残し)',
      by: ['self'],
      decls: [sa('member.state', 'member', ['self', 'anonymous'], REASON)],
      expected: [expect.stringContaining('遷移 membership.resume の self_assign(member.state(役 member))は書き手 anonymous を名指していますが、anonymous はこの宣言の by にいません')],
    },
    {
      name: '役を含意する書き手(staff)を名指した組は、何も受け入れないので腐った受け入れとして止まる(境界)',
      by: ['self', 'staff'],
      decls: [sa('member.state', 'member', ['self', 'staff'], REASON)],
      expected: [expect.stringContaining('遷移 membership.resume の self_assign は member.state(役 member) を書き手 staff について名指していますが')],
    },
    {
      name: '書き手が合っても欄 × 役が違えば受け入れない(欄 × 役 × 書き手の 3 つが要る)',
      by: ['self'],
      decls: [sa('member.is_staff', 'staff', ['self'], REASON)],
      expected: [selfFinding, expect.stringContaining('member.is_staff(役 staff) を書き手 self について名指していますが')],
    },
  ])('$name', ({ by, decls, expected }) => {
    expect(messages(resume(by, decls))).toEqual(expected);
  });

  it('writes / creates も規則の by に無い書き手を名指した組は腐った受け入れとして止まる(規則の by を替えた後の取り残し)', () => {
    const value = input({
      thingAccess: { creates: [{ ...create('member'), selfAssign: [sa('thing.owner_id', 'owner', ['staff'], '作る人が所有者を指名する')] }] },
      actions: actions(actionSpec({ handles: 'thing.create', input: ['thing.owner_id'] })),
    });

    expect(messages(value)).toEqual([
      expect.stringContaining('thing の creates[0](by: member) は、役 owner の根拠の欄 thing.owner_id(binding)をその役を持たない member が書ける形です'),
      expect.stringContaining('thing の creates[0](by: member) の self_assign(thing.owner_id(役 owner))は書き手 staff を名指していますが、staff はこの宣言の by にいません'),
    ]);
  });

  it('直し方は、止まった書き手を名指した受け入れの書き方を示す', () => {
    const run = verifyGroundWriters(resume(['self', 'anonymous'], [sa('member.state', 'member', ['self'], REASON)]));

    expect(run.findings[0]?.suggestion).toContain('by: [anonymous]');
  });
});

describe('R2 binding の欄', () => {
  it('誰でも既存の行の所有者の欄を書ける形は止まる(所有者のすり替え)', () => {
    expect(messages(input({ thingAccess: { writes: [write('member', ['owner_id'])] } }))).toEqual([
      expect.stringContaining('役 owner の根拠の欄 thing.owner_id(binding)をその役を持たない member が書ける形です'),
    ]);
  });

  it('所有者が譲る(所有者自身が書く)のは通る', () => {
    expect(messages(input({ thingAccess: { writes: [write('owner', ['owner_id'])] } }))).toEqual([]);
  });

  it('owner の宣言が無ければ、必須で入力に無い実行者への参照を作成者で埋める経路は無い(推測しない。値の出どころは実行計画が止める)', () => {
    const value = input({ thingAccess: { creates: [create('member')] }, actions: actions(actionSpec({ handles: 'thing.create', input: ['thing.tenant_id'] })) });

    expect(messages(value)).toEqual([]);
  });

  it('作成の入力で所有者の欄を受ける(他人を所有者に据えられる)形は止まり、欄 × 役を名指した self_assign を書けば通る', () => {
    const withInput = actions(actionSpec({ handles: 'thing.create', input: ['thing.owner_id'] }));
    const accepted = { ...create('member'), selfAssign: [sa('thing.owner_id', 'owner', ['member'], '作る人が所有者を指名する')] };

    expect(messages(input({ thingAccess: { creates: [create('member')] }, actions: withInput }))).toEqual([expect.stringContaining('経路: input thing.owner_id')]);
    expect(messages(input({ thingAccess: { creates: [accepted] }, actions: withInput }))).toEqual([]);
  });

  it('何も書かせない作成の規則に書いた self_assign は、要素ごとに腐った受け入れとして止まる', () => {
    const rule = { ...create('member'), selfAssign: [sa('thing.owner_id', 'owner', ['member'], '作った人がその行の所有者になる')] };
    const value = input({ thingAccess: { creates: [rule] }, actions: actions(actionSpec({ handles: 'thing.create', input: ['thing.tenant_id'] })) });

    expect(messages(value)).toEqual([expect.stringContaining('thing の creates[0](by: member) の self_assign は thing.owner_id(役 owner) を書き手 member について名指していますが')]);
  });

  describe('明示の持ち主の欄(action_spec の owner)は作成の書き手として数える(点検 9 回目 A9-1)', () => {
    const roles = [...ROLES, role('reviewer', 'thing.reviewer_id == actor.id', ['member'])];
    const ownerFinding = expect.stringContaining('役 owner の根拠の欄 thing.owner_id(binding)をその役を持たない member が書ける形です');
    const reviewerFinding = expect.stringContaining('役 reviewer の根拠の欄 thing.reviewer_id(binding)をその役を持たない member が書ける形です');

    it.each([
      { name: 'owner の欄は作成の書き手として数え、受け入れが無ければ止まる', owner: 'thing.owner_id', input: ['thing.tenant_id'], rule: create('member'), expected: [ownerFinding] },
      {
        name: '欄 × 役を名指した受け入れで通る',
        owner: 'thing.owner_id',
        input: ['thing.tenant_id'],
        rule: { ...create('member'), selfAssign: [sa('thing.owner_id', 'owner', ['member'], '作った人がその行の所有者になる')] },
        expected: [],
      },
      {
        name: '役を持つ書き手(owner を含意する役)なら受け入れは要らない(境界)',
        owner: 'thing.owner_id',
        input: ['thing.tenant_id'],
        rule: create('owner'),
        expected: [],
      },
      {
        name: '査閲者の欄を owner にすると、その役(reviewer)の根拠として止まる(D3 の形を明示しても名指しの受け入れが要る)',
        owner: 'thing.reviewer_id',
        input: ['thing.owner_id'],
        rule: { ...create('member'), selfAssign: [sa('thing.owner_id', 'owner', ['member'], '起案者を指名して代わりに起案する')] },
        expected: [reviewerFinding],
      },
      {
        name: '別の役を名指した受け入れでは owner の欄は通らない(役まで一致が要る)',
        owner: 'thing.owner_id',
        input: ['thing.tenant_id'],
        rule: { ...create('member'), selfAssign: [sa('thing.owner_id', 'reviewer', ['member'], '理由')] },
        expected: [ownerFinding, expect.stringContaining('thing.owner_id(役 reviewer) を書き手 member について名指していますが')],
      },
      {
        name: 'owner の宣言が別の集約を指すなら数えない',
        owner: 'member.id',
        input: ['thing.tenant_id'],
        rule: create('member'),
        expected: [],
      },
    ])('$name', ({ owner, input: fields, rule, expected }) => {
      const value = input({ roles, reviewer: true, thingAccess: { creates: [rule] }, actions: actions(actionSpec({ handles: 'thing.create', input: fields, owner })) });

      expect(messages(value)).toEqual(expected);
    });
  });

  describe('受け入れは名指した欄 × 役にだけ効く(点検 9 回目 A9-2)', () => {
    const roles = [...ROLES, role('auditor', 'thing.auditor_id == actor.id', ['member'])];
    /** thing に監査担当の欄を足し、同じ編集の規則が owner_id と auditor_id の両方を書く(探り台本 S0 / S1 の形)。 */
    function audited(selfAssign: readonly SelfAssignDecl[]): GroundWritersInput {
      const base = input({ roles, thingAccess: { writes: [{ ...write('member', ['owner_id', 'auditor_id']), ...(selfAssign.length === 0 ? {} : { selfAssign }) }] } });
      const thing = base.model.aggregates.get('thing');
      const entity = thing?.entity;
      if (thing === undefined || entity === undefined) throw new Error('thing が無い');
      const fields = [...entity.fields, field('auditor_id', { kind: 'ref', entity: 'member' })];
      const aggregates = new Map(base.model.aggregates);
      aggregates.set('thing', { ...thing, entity: { ...entity, fields } });
      return { ...base, model: { ...base.model, aggregates } };
    }
    const owner = expect.stringContaining('役 owner の根拠の欄 thing.owner_id');
    const auditor = expect.stringContaining('役 auditor の根拠の欄 thing.auditor_id');

    it.each([
      { name: 'S0: 受け入れ無しなら 2 欄とも止まる', decls: [], expected: [owner, auditor] },
      { name: 'S1: 責任者の欄のための受け入れは、後から足した監査担当の欄を受け入れない', decls: [sa('thing.owner_id', 'owner', ['member'], '管理者が責任者を任免する')], expected: [auditor] },
      {
        name: '2 欄とも名指せば通る',
        decls: [sa('thing.owner_id', 'owner', ['member'], '責任者を任免する'), sa('thing.auditor_id', 'auditor', ['member'], '監査担当を任免する')],
        expected: [],
      },
      {
        name: '役を書き忘れた要素は役のある根拠を受け入れず、腐った受け入れとしても止まる',
        decls: [sa('thing.owner_id', undefined, ['member'], '理由')],
        expected: [owner, auditor, expect.stringContaining('self_assign は thing.owner_id を書き手 member について名指していますが')],
      },
      {
        name: '腐った要素は、同じ規則の別の要素が受け入れていても要素ごとに止まる',
        decls: [sa('thing.owner_id', 'owner', ['member'], '理由'), sa('thing.auditor_id', 'auditor', ['member'], '理由'), sa('thing.tenant_id', 'owner', ['member'], '理由')],
        expected: [expect.stringContaining('thing.tenant_id(役 owner) を書き手 member について名指していますが')],
      },
    ])('$name', ({ decls, expected }) => {
      expect(messages(audited(decls))).toEqual(expected);
    });
  });

  it('binding の形が読めない役は、根拠の欄を追えないので止まる', () => {
    const roles = [...ROLES, role('odd', 'thing.owner_id != actor.id', ['member'])];

    expect(messages(input({ roles }))).toEqual([expect.stringContaining('役 odd の binding を')]);
  });
});

describe('R2 実行者の属性(actor.{欄})', () => {
  it('本人が自分の境界の欄を書ける形は止まる(境界の乗り換え)', () => {
    expect(messages(input({ memberAccess: { writes: [write('self', ['tenant_id'])] } }))).toEqual([
      expect.stringContaining('実行者の属性 member.tenant_id(actor.tenant_id の欄)'),
    ]);
  });

  it('境界の欄には役が無いので、特権の役(staff)が書いても止まる', () => {
    const thingAccess = { creates: [create('member', 'thing.tenant_id == actor.tenant_id')] };
    const value = input({ thingAccess, memberAccess: { writes: [write('staff', ['tenant_id'])] }, actions: actions(actionSpec({ handles: 'thing.create' })) });

    expect(messages(value)).toEqual([expect.stringContaining('実行者の属性 member.tenant_id')]);
  });
});

describe('R2 内部実行の入口', () => {
  const systemGrant = [...SAFE_EVENTS, event('auto_activate', { from: ['guest'], to: 'active', by: ['system'] })];

  it('入口の宣言が無い内部実行の役の付与は止まる(kind: system を無条件で許さない)', () => {
    expect(messages(input({ events: systemGrant }))).toEqual([expect.stringContaining('誰の指示で書くのかが仕様から追えません')]);
  });

  it('サインインの決定表が主語以外の軸の条件つきで起こすなら通る', () => {
    const auth = authFlow({ branches: [authBranch('guest_ok', { values: { member: 'guest', guild: 'joined' }, runs: ['membership.auto_activate'] })] });

    expect(messages(input({ events: systemGrant, catalogs: { auth } }))).toEqual([]);
  });

  it('主語の軸だけで役を立てる決定表の行は追えたことにしない', () => {
    const auth = authFlow({ branches: [authBranch('guest_any', { values: { member: 'guest' }, runs: ['membership.auto_activate'] })] });

    expect(messages(input({ events: systemGrant, catalogs: { auth } }))).toHaveLength(1);
  });

  it('受信 Webhook の emits が起こすなら通る', () => {
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'membership.auto_activate', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-x' })]);

    expect(messages(input({ events: systemGrant, catalogs: { external } }))).toEqual([]);
  });

  it('発火時刻の供給元つきの走査なら通り、供給元の無い走査は追えない', () => {
    const traced = jobCatalog([scheduledJob('scan', { fires: 'membership.auto_activate', dueFrom: 'member.created_at' })]);
    const untraced = jobCatalog([scheduledJob('scan', { fires: 'membership.auto_activate' })]);

    expect(messages(input({ events: systemGrant, catalogs: { jobs: traced } }))).toEqual([]);
    expect(messages(input({ events: systemGrant, catalogs: { jobs: untraced } }))).toHaveLength(1);
  });

  it('入口の材料が阻害なら判定を出さず、見ていない書き込みとして返す', () => {
    const run = verifyGroundWriters(input({ events: systemGrant, blockedSources: ['auth'] }));

    expect(run.findings).toEqual([]);
    expect(run.withheld).toEqual([expect.stringContaining('membership.auto_activate')]);
  });

  describe('内部実行の編集の規則(writes)は、入口の追える内部実行の遷移が同じ欄を書くときだけ通る', () => {
    const thingWithMachine = (events: readonly EventDef[], catalogs?: Partial<TraceCatalogs>): GroundWritersInput => {
      const base = input({ thingAccess: { writes: [write('system', ['owner_id'])] }, ...(catalogs === undefined ? {} : { catalogs }) });
      const thing = base.model.aggregates.get('thing') as AggregateSpecs;
      const aggregates = new Map(base.model.aggregates);
      aggregates.set('thing', { ...thing, stateMachines: [machine('thing_flow', { states: ['guest'], initial: 'guest', events })] });
      return { ...base, model: { ...base.model, aggregates } };
    };
    const systemWriteUntraced = expect.stringContaining('thing の writes[0](by: system) は、内部実行が役 owner の根拠の欄 thing.owner_id(binding)を書く形');

    it('同じ欄を書く遷移が無ければ止まる', () => {
      expect(messages(thingWithMachine([]))).toEqual([systemWriteUntraced]);
    });

    it('同じ欄を書くのが人の別の遷移だけなら(書き手が許可された所有者でも)、内部実行の入口は追えないので止まる', () => {
      const human = [event('hand_over', { from: ['guest'], to: 'guest', by: ['owner'], recordsActor: ['owner_id'] })];

      expect(messages(thingWithMachine(human))).toEqual([systemWriteUntraced]);
      expect(verifyGroundWriters(thingWithMachine(human)).findings[0]?.suggestion).toContain('transition_writes へ移す');
    });

    it('同じ欄を書く内部実行の遷移があっても、その遷移の入口が追えなければ止まる(遷移も編集の規則も)', () => {
      const untraced = [event('assign', { from: ['guest'], to: 'guest', by: ['system'], recordsActor: ['owner_id'] })];

      expect(messages(thingWithMachine(untraced))).toEqual([
        systemWriteUntraced,
        expect.stringContaining('遷移 thing_flow.assign(by: system) は、内部実行が役 owner の根拠の欄 thing.owner_id(binding)を書く形'),
      ]);
    });

    it('同じ欄を書く内部実行の遷移に追える入口(発火時刻の供給元つきの走査)があれば通る', () => {
      const traced = [event('assign', { from: ['guest'], to: 'guest', by: ['system'], recordsActor: ['owner_id'] })];
      const jobs = jobCatalog([scheduledJob('scan', { fires: 'thing_flow.assign', dueFrom: 'thing.created_at' })]);

      expect(messages(thingWithMachine(traced, { jobs }))).toEqual([]);
    });
  });

  it('内部実行が作る行の境界の欄は、受信の記録の表なら追える', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member' })]);
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'membership.activate', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-members' })]);
    const base = { memberAccess: { creates: [create('system')] } };

    // 入口の無い内部実行の作成は、行を作ることが役を立てる欄(自分を指す binding の id・必須の claim の欄・境界の欄)をすべて経路に数える。
    const found = messages(input({ ...base, catalogs: { dataTables } }));

    expect(found).toEqual(expect.arrayContaining([expect.stringContaining('member.tenant_id'), expect.stringContaining('member.id'), expect.stringContaining('member.is_staff')]));
    for (const line of found) expect(line).toContain('member の creates[0](by: system)');
    expect(messages(input({ ...base, catalogs: { dataTables, external } }))).toEqual([]);
  });
});

describe('R2 計算値の経路(writes に行を持たない computes)', () => {
  // 計算で決まる値は writes に並べない(V18。2026-10-20 の裁定)。編集の computes と別の集約の操作の computes は
  // 編集の経路に現れないので、その操作を起こせるロールを書き手として数える(以前は by: system の行が拾っていた)。
  it('編集の computes が所有者の欄を書く形は、その編集の規則の書き手を見て止まる', () => {
    const value = input({
      thingAccess: { writes: [write('member', ['tenant_id'])] },
      actions: actions(actionSpec({ handles: 'thing.update', input: ['thing.tenant_id'], computes: { 'thing.owner_id': 'pickOwner' } })),
    });

    expect(messages(value)).toEqual([
      expect.stringMatching(/thing の writes\[0\]\(by: member\) は、役 owner の根拠の欄 thing\.owner_id\(binding\).*経路: computes thing\.owner_id/u),
    ]);
  });

  it('編集の computes でも、書き手が役を持つ(所有者の編集)なら通る', () => {
    const value = input({
      thingAccess: { writes: [write('owner', ['tenant_id'])] },
      actions: actions(actionSpec({ handles: 'thing.update', input: ['thing.tenant_id'], computes: { 'thing.owner_id': 'pickOwner' } })),
    });

    expect(messages(value)).toEqual([]);
  });

  it('別の集約の遷移の computes が根拠の欄を書く形は、その遷移の書き手を見る(自分の集約の遷移の外でも取り逃がさない)', () => {
    const events = [...SAFE_EVENTS, event('reassign', { from: ['active'], to: 'active', by: ['self'] })];
    const value = input({ events, actions: actions(actionSpec({ handles: 'membership.reassign', computes: { 'thing.owner_id': 'pickOwner' } })) });

    expect(messages(value)).toEqual([expect.stringContaining('遷移 membership.reassign(by: self)')]);
  });
});

describe('R2 内部実行の入口は入口ごとに判定する(ADR-0024 D4)', () => {
  const systemGrant = [...SAFE_EVENTS, event('auto_activate', { from: ['guest'], to: 'active', by: ['system'] })];
  const OP = 'membership.auto_activate';
  const conditioned = authBranch('guest_ok', { values: { member: 'guest', guild: 'joined' }, runs: [OP] });
  const unconditioned = authBranch('guest_any', { values: { member: 'guest' }, runs: [OP] });
  const hook = (emits: string) => externalCatalog([integration('hook', { direction: 'inbound', emits, signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-x' })]);
  const untracedTail = 'が追えません(入口は 1 つずつ判定します。追える入口が別にあっても、追えない入口から役を立てられます)';

  it('条件つきの行と条件の無い行の両方が同じ遷移を runs に持つと、条件の無い行を名指して止まる', () => {
    const auth = authFlow({ branches: [conditioned, unconditioned] });
    const found = messages(input({ events: systemGrant, catalogs: { auth } }));

    expect(found).toHaveLength(1);
    // 入口の文は、固定の前後(場所・根拠の欄・「入口のうち」・結びの括弧)を一字一句で見て、間に並ぶ入口の名前は要素で見る。
    expect(found[0]).toMatch(/^遷移 membership\.auto_activate\(by: system\) は、内部実行が役 member の根拠の欄 member\.state\(claim\)を書く形ですが、入口のうち /u);
    expect(found[0]?.endsWith(untracedTail)).toBe(true);
    expect(found[0]).toContain('guest_any');
    expect(found[0]).not.toContain('guest_ok');
  });

  it('追えない入口だけ(条件の無い行 1 本)でも、その行を名指して止まる', () => {
    const auth = authFlow({ branches: [unconditioned] });
    const found = messages(input({ events: systemGrant, catalogs: { auth } }));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('入口のうち');
    expect(found[0]).toContain('guest_any');
  });

  it('条件つきの行だけが runs に持つなら通る', () => {
    const auth = authFlow({ branches: [conditioned] });

    expect(messages(input({ events: systemGrant, catalogs: { auth } }))).toEqual([]);
  });

  it('due_from の無い job と受信の emits の両方が起こすと、その job を名指して止まり、追える受信は並べない', () => {
    const jobs = jobCatalog([scheduledJob('scan', { fires: OP })]);
    const found = messages(input({ events: systemGrant, catalogs: { jobs, external: hook(OP) } }));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('走査 scan');
    expect(found[0]).toContain('due_from');
    expect(found[0]).not.toContain('受信 hook');
  });

  it('due_from つきの job と受信の emits の両方なら通る', () => {
    const jobs = jobCatalog([scheduledJob('scan', { fires: OP, dueFrom: 'member.created_at' })]);

    expect(messages(input({ events: systemGrant, catalogs: { jobs, external: hook(OP) } }))).toEqual([]);
  });

  it('追えない入口の指摘は、直し方に入口ごとの直しを書く', () => {
    const auth = authFlow({ branches: [conditioned, unconditioned] });
    const jobs = jobCatalog([scheduledJob('scan', { fires: OP })]);
    const byRow = verifyGroundWriters(input({ events: systemGrant, catalogs: { auth } })).findings;
    const byJob = verifyGroundWriters(input({ events: systemGrant, catalogs: { jobs, external: hook(OP) } })).findings;

    expect(byRow).toHaveLength(1);
    expect(byJob).toHaveLength(1);
    expect(byRow[0]?.suggestion).toContain('主語以外の軸の条件を足す');
    expect(byJob[0]?.suggestion).toContain('due_from を宣言する');
  });

  it('入口の材料が阻害されていて見える入口が 0 本なら、判定を出さず見ていない書き込みに回す', () => {
    const run = verifyGroundWriters(input({ events: systemGrant, catalogs: {}, blockedSources: ['auth'] }));

    expect(run.findings).toEqual([]);
    expect(run.withheld).toEqual([expect.stringContaining(OP)]);
  });

  it('入口の材料が全部読めていて入口が 0 本なら、今までどおり「誰の指示で書くのかが追えない」の error', () => {
    const found = messages(input({ events: systemGrant, catalogs: {} }));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('誰の指示で書くのかが仕様から追えません');
  });

  it('outbound の連携は emits を持っても入口に数えない(inbound だけ)', () => {
    const outbound = { ...integration('hook', {}), emits: OP } as unknown as IntegrationDecl;
    const found = messages(input({ events: systemGrant, catalogs: { external: externalCatalog([outbound]) } }));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('誰の指示で書くのかが仕様から追えません');
  });

  it('追えない入口は経路ごとに 1 件で、全部並べる(入口ごとに件数を増やさず、追える受信は並べない)', () => {
    const auth = authFlow({ branches: [authBranch('guest_a', { values: { member: 'guest' }, runs: [OP] }), authBranch('guest_b', { values: { member: 'guest' }, runs: [OP] })] });
    const jobs = jobCatalog([scheduledJob('scan', { fires: OP })]);
    const found = messages(input({ events: systemGrant, catalogs: { auth, jobs, external: hook(OP) } }));

    expect(found).toHaveLength(1);
    for (const name of ['guest_a', 'guest_b', '走査 scan']) expect(found[0]).toContain(name);
    expect(found[0]).not.toContain('受信 hook');
  });

  describe('編集の規則は、追える入口を持つ遷移の入口を今までどおり借りる', () => {
    const thingWithMachine = (events: readonly EventDef[], catalogs: Partial<TraceCatalogs>): GroundWritersInput => {
      const base = input({ thingAccess: { writes: [write('system', ['owner_id'])] }, catalogs });
      const thing = base.model.aggregates.get('thing') as AggregateSpecs;
      const aggregates = new Map(base.model.aggregates);
      aggregates.set('thing', { ...thing, stateMachines: [machine('thing_flow', { states: ['guest'], initial: 'guest', events })] });
      return { ...base, model: { ...base.model, aggregates } };
    };

    it('借りる先の遷移に追えない入口が混じっても、借りる側は通り、その遷移自身が名指される', () => {
      const assign = [event('assign', { from: ['guest'], to: 'guest', by: ['system'], recordsActor: ['owner_id'] })];
      const auth = authFlow({
        branches: [authBranch('row_ok', { values: { member: 'guest', guild: 'joined' }, runs: ['thing_flow.assign'] }), authBranch('row_any', { values: { member: 'guest' }, runs: ['thing_flow.assign'] })],
      });
      const found = messages(thingWithMachine(assign, { auth }));

      expect(found).toHaveLength(1);
      expect(found[0]).toContain('遷移 thing_flow.assign(by: system)');
      expect(found[0]).toContain('thing.owner_id');
      expect(found[0]).toContain('row_any');
      expect(found[0]).not.toContain('writes[0]');
    });
  });

  it('入口の材料が阻害のとき、追えない入口が見えれば error、見えている入口がどれも追えるなら見ていない書き込みに回す', () => {
    const untraced = verifyGroundWriters(input({ events: systemGrant, catalogs: { auth: authFlow({ branches: [unconditioned] }) }, blockedSources: ['external'] }));
    const traced = verifyGroundWriters(input({ events: systemGrant, catalogs: { auth: authFlow({ branches: [conditioned] }) }, blockedSources: ['external'] }));

    expect(untraced.findings).toHaveLength(1);
    expect(untraced.withheld).toEqual([]);
    expect(traced.findings).toEqual([]);
    expect(traced.withheld).toEqual([expect.stringContaining(OP)]);
  });
});

describe('R2 内部実行の作成は役の根拠の auto の欄も数える(ADR-0024 D4 の (3))', () => {
  const base = { memberAccess: { creates: [create('system')] } };

  /** 作成の経路の指摘が名指す欄(`{集約}.{欄}`)。 */
  function createGrounds(value: GroundWritersInput): readonly string[] {
    return verifyGroundWriters(value).findings.filter((finding) => finding.counterexample?.['path'] === 'create_system').map((finding) => finding.counterexample?.['field'] ?? '');
  }

  it('自分を指す binding の id(auto)を持つ行を、入口の無い内部実行が作ると止まる', () => {
    const found = messages(input(base));

    expect(found.some((line) => line.includes('member.id(binding)') && line.includes('役 self'))).toBe(true);
  });

  it('同じ作成を受信の記録の表が作るなら通る', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member' })]);
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'membership.activate', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-members' })]);

    expect(messages(input({ ...base, catalogs: { dataTables, external } }))).toEqual([]);
  });

  it('根拠でない auto の欄は今までどおり経路にならない', () => {
    const roles = ROLES.filter((candidate) => candidate.id !== 'self');

    expect(createGrounds(input({ ...base, roles }))).not.toContain('member.id');
  });
});

describe('R2 内部実行の作成は claim の欄も数える(ADR-0024 D4 の (3) の補遺)', () => {
  const base = { memberAccess: { creates: [create('system')] } };
  const created = (value: GroundWritersInput) => verifyGroundWriters(value).findings.map((finding) => finding.counterexample).filter((counterexample) => counterexample?.['field'] === 'member.is_staff');

  it('必須で既定値の無い claim の欄を内部実行の作成が決める形は、入口が無ければ create_system の経路で止まる', () => {
    const found = created(input(base));

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: 'claim', path: 'create_system' });
  });

  it('同じ作成を受信の記録の表が作るなら通る', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member' })]);
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'membership.activate', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-members' })]);

    expect(created(input({ ...base, catalogs: { dataTables, external } }))).toEqual([]);
  });

  it('state の種類の claim の欄は create_system に数えない(初期状態は状態機械が決めるので create_initial だけが判定する)', () => {
    const states = verifyGroundWriters(input(base)).findings.filter((finding) => finding.counterexample?.['field'] === 'member.state');

    expect(states).toEqual([]);
  });

  it('役を立てない既定値を持つ claim の欄も、入口が無ければ create_system の経路で止まる(既定値は内部実行の実装が別の値を書ける)', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: 'false' } })]);
    const found = created(input({ ...base, catalogs: { dataTables } }));

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: 'claim', path: 'create_system' });
  });

  it('役を立てない既定値を持つ claim の欄は、追える入口(受信の記録の表)があれば通る', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: 'false' } })]);
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'membership.activate', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-members' })]);

    expect(created(input({ ...base, catalogs: { dataTables, external } }))).toEqual([]);
  });

  it('既定値が役を立てる claim の欄は create_initial で数え、create_system と二重にしない', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member', defaults: { is_staff: 'true' } })]);
    const found = created(input({ ...base, catalogs: { dataTables } }));

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ path: 'create_initial' });
  });
});

describe('R2 supplied_by: db の claim の欄は create_initial だけが数える(ADR-0024 D4 の (3) の補遺。C32)', () => {
  /** DB が供給する enum の claim の欄 tier(役 paid の根拠)を持つ member を、内部実行が作る。 */
  function dbSupplied(catalogs: Partial<TraceCatalogs> = {}): GroundWritersInput {
    const tier: FieldDef = { ...field('tier', { kind: 'enum', values: ['pro', 'other'] } as FieldDef['type'], { session: true }), suppliedBy: 'db' };
    const paid: RoleDef = { ...role('paid'), claim: 'member.tier', claimValues: ['pro'] };
    return input({ roles: [...ROLES, paid], memberFields: [tier], memberAccess: { creates: [create('system')] }, catalogs });
  }
  const tierFindings = (value: GroundWritersInput) => verifyGroundWriters(value).findings.map((finding) => finding.counterexample).filter((counterexample) => counterexample?.['field'] === 'member.tier');

  it('入口の無い内部実行の作成が作ると、create_initial の経路の指摘が 1 件で、create_system の指摘は出ない(二重にしない)', () => {
    const found = tierFindings(dbSupplied());

    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: 'claim', path: 'create_initial' });
  });

  it('追える入口(受信の記録の表)があれば通る', () => {
    const dataTables = dataTableModel([dataTable('members', { entity: 'member' })]);
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'membership.activate', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-members' })]);

    expect(tierFindings(dbSupplied({ dataTables, external }))).toEqual([]);
  });
});

describe('R2 supplied_by: db の根拠の欄は create_system に数えない(ADR-0024 D4 の (3))', () => {
  it('binding の根拠の欄が supplied_by: db のとき、入口の無い内部実行の作成でも create_system の指摘は出ない', () => {
    const owner: FieldDef = { ...field('owner_id', { kind: 'ref', entity: 'member' }, { required: true }), suppliedBy: 'db' };
    const value = input({ thingAccess: { creates: [create('system')] }, thingFields: [owner] });
    const found = verifyGroundWriters(value).findings.map((finding) => finding.counterexample).filter((counterexample) => counterexample?.['field'] === 'thing.owner_id');

    expect(found.filter((counterexample) => counterexample?.['path'] === 'create_system')).toEqual([]);
  });
});

describe('R2 作成の入口は行ごとに判定する(ADR-0024 D1・D4)', () => {
  const base = { memberAccess: { creates: [create('system')] } };
  const OP = 'member.create';
  const conditioned = authBranch('desk_ok', { values: { member: 'none', guild: 'joined' }, runs: [OP] });
  const subjectOnly = authBranch('desk_any', { values: { member: 'none' }, runs: [OP] });
  const withAuth = (...branches: ReturnType<typeof authBranch>[]) => input({ ...base, catalogs: { auth: authFlow({ branches }) } });

  it('作成を、主語以外の軸の条件つきの runs の行で起こすなら通る', () => {
    expect(messages(withAuth(conditioned))).toEqual([]);
  });

  it('同じ作成を条件つきの行と条件の無い行が runs に持つと、条件の無い行を名指して止まる(根拠の欄ごとに 1 件)', () => {
    const found = messages(withAuth(conditioned, subjectOnly));

    expect(found).toHaveLength(3);
    for (const line of found) {
      expect(line).toContain('desk_any');
      expect(line).not.toContain('desk_ok');
    }
  });

  it('主語の軸だけの行の runs で作成を起こすと、その行を名指して止まる', () => {
    const found = messages(withAuth(subjectOnly));

    expect(found).toHaveLength(3);
    for (const line of found) expect(line).toContain('desk_any');
  });
});

describe('R2 の直し方の文(ADR-0024 D1・D4。入口の宣言の値域に作成の runs が入る)', () => {
  const pathOf = (value: GroundWritersInput, path: string) => verifyGroundWriters(value).findings.find((finding) => finding.counterexample?.['path'] === path)?.suggestion ?? '';

  it('作成の経路: 入口が無いときは、受信の event_id_table と sign_in の runs(主語の集約は absent の行)を案内する', () => {
    const suggestion = pathOf(input({ memberAccess: { creates: [create('system')] } }), 'create_system');

    expect(suggestion).toContain('event_id_table');
    expect(suggestion).toContain('runs');
    expect(suggestion).toContain('absent');
    expect(suggestion).not.toContain('emits');
    expect(suggestion).not.toContain('due_from');
    expect(suggestion).not.toContain('この版');
  });

  it('遷移の経路: 入口が無いときは、今までどおり runs・emits・due_from を案内する', () => {
    const events = [...SAFE_EVENTS, event('auto_activate', { from: ['guest'], to: 'active', by: ['system'] })];
    const suggestion = pathOf(input({ events }), 'transition');

    for (const word of ['runs', 'emits', 'due_from']) expect(suggestion).toContain(word);
  });
});

describe('R2 写しの snapshot は未対応として止める(ADR-0024 D4 の (4))', () => {
  const MIRROR_ROLES: readonly RoleDef[] = [
    role('anonymous'),
    { ...role('member'), implies: ['anonymous'] },
    role('staff', undefined, ['member']),
    role('system'),
    role('copy_owner', 'copy.owner_id == actor.id', ['member']),
  ];
  /** 写しの集約 1 つ(役の根拠の欄 owner_id。access は引数)。 */
  function mirrorAggregate(name: string, extraFields: readonly FieldDef[], creates: readonly CreateRule[] | 'no_access', more: { readonly writes?: AccessSpec['writes']; readonly mirror?: boolean } = {}): AggregateSpecs {
    return aggregate(name, {
      entity: { ...entitySpec(name, { fields: [field('id', { kind: 'uuid' }, { auto: true }), field('owner_id', { kind: 'ref', entity: 'member' }, { required: true }), ...extraFields] }), ...(more.mirror === false ? {} : { mirror: true }) },
      ...(creates === 'no_access' ? {} : { access: accessSpec(name, { creates, ...(more.writes === undefined ? {} : { writes: more.writes }) }) }),
    });
  }
  /** 遷移の effect(snapshot が写す先の列は引数)。 */
  function snapshotEffect(on: string, to: string, fields: readonly string[]): EffectDef {
    return {
      ...effect(on, []),
      snapshot: { to, fields: fields.map((target) => ({ from: `source.${target}`, to: target, location: loc('docs/specs/domain/source/states.md', `snapshot.${to}.${target}`) })), location: loc('docs/specs/domain/source/states.md', `effects.${on}.${to}.snapshot`) },
    };
  }
  /** 写しを作る遷移を持つ集約 source と、写し copy(役の根拠の欄 owner_id)の小さな world。 */
  function mirrorWorld(opts: {
    readonly copyCreates?: readonly CreateRule[] | 'no_access';
    readonly snapshotFields?: readonly string[];
    readonly snapshotOn?: readonly string[];
    readonly ownerRole?: boolean;
    readonly claim?: boolean;
    readonly second?: boolean;
    /** 写しの writes に by: system の行を足す。 */
    readonly copyWrites?: boolean;
    /** false なら写像先の集約に mirror: true を宣言しない。 */
    readonly mirror?: boolean;
    /** 別の集約 other の作成(by: system)が computes で写しの欄を書く。 */
    readonly otherCreate?: boolean;
    readonly catalogs?: Partial<TraceCatalogs>;
    readonly blockedSources?: readonly string[];
  } = {}): GroundWritersInput {
    const snapshotOn = opts.snapshotOn ?? ['publish'];
    const snapshotFields = opts.snapshotFields ?? ['owner_id'];
    const effects: EffectDef[] = [
      ...['publish', 'republish'].map((on) => (snapshotOn.includes(on) ? snapshotEffect(on, 'copy', snapshotFields) : effect(on, []))),
      ...(opts.second === true ? [snapshotEffect('publish', 'archive', ['owner_id'])] : []),
    ];
    const source = aggregate('source', {
      entity: entitySpec('source', { fields: [field('id', { kind: 'uuid' }, { auto: true }), field('owner_id', { kind: 'ref', entity: 'member' })] }),
      stateMachines: [
        machine('source_flow', {
          states: ['draft', 'published'],
          initial: 'draft',
          events: [event('publish', { from: ['draft'], to: 'published', by: ['staff'] }), event('republish', { from: ['published'], to: 'published', by: ['staff'] })],
          effects,
        }),
      ],
      access: accessSpec('source'),
    });
    const member = aggregate('member', {
      entity: entitySpec('member', { fields: [field('id', { kind: 'uuid' }, { auto: true }), field('tenant_id', { kind: 'uuid' }, { session: true })] }),
      access: accessSpec('member'),
    });
    const copy = mirrorAggregate('copy', opts.claim === true ? [field('is_active', { kind: 'boolean' }, { required: true })] : [], opts.copyCreates ?? [create('system')], { ...(opts.copyWrites === true ? { writes: [write('system', ['owner_id'])] } : {}), ...(opts.mirror === false ? { mirror: false } : {}) });
    const other = aggregate('other', { entity: entitySpec('other', { fields: [field('id', { kind: 'uuid' }, { auto: true })] }), access: accessSpec('other', { creates: [create('system')] }) });
    const archive = mirrorAggregate('archive', [], [create('system')]);
    const extraRoles: RoleDef[] = [
      ...(opts.claim === true ? [{ ...role('copy_staff'), claim: 'copy.is_active' } as RoleDef] : []),
      ...(opts.second === true ? [role('archive_owner', 'archive.owner_id == actor.id', ['member'])] : []),
    ];
    const roles = [...MIRROR_ROLES.filter((candidate) => opts.ownerRole !== false || candidate.id !== 'copy_owner'), ...extraRoles];
    return {
      model: specModel([source, member, copy, ...(opts.second === true ? [archive] : []), ...(opts.otherCreate === true ? [other] : [])], roleSpec(roles)),
      actions: opts.otherCreate === true ? actions(actionSpec({ handles: 'other.create', computes: { 'copy.owner_id': 'pickOwner' } })) : undefined,
      dataTables: opts.catalogs?.dataTables,
      catalogs: { auth: undefined, external: undefined, jobs: undefined, dataTables: undefined, ...opts.catalogs },
      blockedSources: opts.blockedSources ?? [],
    };
  }
  const publishFinding =
    '遷移 source_flow.publish の effects[].snapshot が作る写し copy は、役の根拠の欄(copy.owner_id)を持ちます。R2 は snapshot の入口(この遷移を起こす発火元)をまだ確かめないので、この形を未対応として止めます' +
    '(ほかに追える入口があっても、snapshot がその欄に値を写さなくても通しません)';
  /** 全文は 1 本だけで固定し、ほかは要素(遷移・写し・欄・「未対応」)と件数で見る。 */
  function expectUnsupported(found: readonly string[], event = 'source_flow.publish', mirror = 'copy'): void {
    expect(found).toHaveLength(1);
    expect(found[0]).toContain(event);
    expect(found[0]).toContain(`写し ${mirror} は`);
    expect(found[0]).toContain(`${mirror}.owner_id`);
    expect(found[0]).toContain('未対応');
  }

  it('役の根拠の欄を持つ写しを snapshot が作ると、遷移と写しを名指して 1 件止まる', () => {
    expect(messages(mirrorWorld())).toEqual([publishFinding]);
  });

  it('creates に規則の無い写しでも止まる', () => {
    expectUnsupported(messages(mirrorWorld({ copyCreates: [] })));
  });

  it('access_spec の無い写しでも止まる', () => {
    expectUnsupported(messages(mirrorWorld({ copyCreates: 'no_access' })));
  });

  it('写しの表が受信の記録の表を兼ねても止まる', () => {
    const dataTables = dataTableModel([dataTable('copies', { entity: 'copy' })]);
    const external = externalCatalog([integration('hook', { direction: 'inbound', emits: 'source_flow.publish', signature: 'hmac_sha256', signatureKey: 'K', eventIdTable: 'table-copies' })]);

    expectUnsupported(messages(mirrorWorld({ catalogs: { dataTables, external } })));
  });

  it('snapshot が根拠の欄に値を写さなくても止まる', () => {
    expectUnsupported(messages(mirrorWorld({ snapshotFields: [] })));
  });

  it('2 つの遷移が同じ写しを作ると、組ごとに 1 件ずつ止まる', () => {
    const found = messages(mirrorWorld({ snapshotOn: ['publish', 'republish'] }));

    expect(found).toHaveLength(2);
    expect(found[0]).toContain('source_flow.publish');
    expect(found[1]).toContain('source_flow.republish');
    for (const line of found) expect(line).toContain('写し copy は');
  });

  it('1 つの遷移が 2 つの写しを作ると、組ごとに 1 件ずつ止まる', () => {
    const found = messages(mirrorWorld({ second: true }));

    expect(found).toHaveLength(2);
    for (const line of found) expect(line).toContain('source_flow.publish');
    expect(found.some((line) => line.includes('写し copy は') && line.includes('copy.owner_id'))).toBe(true);
    expect(found.some((line) => line.includes('写し archive は') && line.includes('archive.owner_id'))).toBe(true);
  });

  it('claim の根拠の欄を持つ写し(既定値が役を立てる形)も、snapshot の未対応 1 件に置き換わり、初期値の経路の指摘は出ない', () => {
    const dataTables = dataTableModel([dataTable('copies', { entity: 'copy', defaults: { is_active: 'true' } })]);
    const found = messages(mirrorWorld({ ownerRole: false, claim: true, catalogs: { dataTables } }));

    expect(found).toHaveLength(1);
    expect(found[0]).toContain('source_flow.publish');
    expect(found[0]).toContain('写し copy は');
    expect(found[0]).toContain('copy.is_active');
    expect(found[0]).toContain('未対応');
    // 抑制が効いていれば、初期値の経路(create_initial)の指摘は出ない。
    const paths = verifyGroundWriters(mirrorWorld({ ownerRole: false, claim: true, catalogs: { dataTables } })).findings.map((finding) => finding.counterexample?.['path']);
    expect(paths).not.toContain('create_initial');
    expect(paths).not.toContain('create_system');
  });

  it('入力に阻害があっても、写しの未対応は見ていない書き込みに回さず error で出す', () => {
    const run = verifyGroundWriters(mirrorWorld({ blockedSources: ['auth', 'external', 'jobs'] }));

    expect(run.withheld).toEqual([]);
    expectUnsupported(run.findings.map((finding) => finding.message));
  });

  it('写しに追えない writes の by: system があると、写しの未対応に加えて、その writes は今までどおり名指される(作成の経路だけを抑制する)', () => {
    const found = messages(mirrorWorld({ copyWrites: true }));

    expect(found).toHaveLength(2);
    expect(found.filter((line) => line.includes('未対応'))).toHaveLength(1);
    expect(found.filter((line) => line.includes('copy の writes[0](by: system)'))).toHaveLength(1);
  });

  it('snapshot.to が mirror: true でない集約を指すなら、写しの未対応は出さず、作成の経路の error も抑制しない', () => {
    const found = messages(mirrorWorld({ mirror: false }));

    expect(found).toEqual([expect.stringContaining('copy の creates[0](by: system)')]);
    expect(found[0]).toContain('copy.owner_id');
  });

  it('別の集約の作成が computes で写しの欄を書く経路は、写しの作成の経路ではないので抑制せず、作る側として名指される', () => {
    const found = messages(mirrorWorld({ otherCreate: true }));

    expect(found).toHaveLength(2);
    expect(found.filter((line) => line.includes('未対応'))).toHaveLength(1);
    expect(found.filter((line) => line.includes('other の creates[0](by: system)') && line.includes('copy.owner_id'))).toHaveLength(1);
  });

  it('写しの未対応の直し方: runs の行と event_id_table を作成の追える入口として案内し、「この版で…だけ」の句は無い', () => {
    const suggestion = verifyGroundWriters(mirrorWorld()).findings[0]?.suggestion ?? '';

    expect(suggestion).toContain('runs');
    expect(suggestion).toContain('event_id_table');
    expect(suggestion).toContain('mirror: true');
    expect(suggestion).not.toContain('この版');
  });

  it('snapshot を外したあと、別の入口に独立した不備があれば、その入口として名指される', () => {
    const subjectOnly = authBranch('desk_any', { values: { member: 'none' }, runs: ['copy.create'] });
    const found = messages(mirrorWorld({ snapshotOn: [], catalogs: { auth: authFlow({ branches: [subjectOnly] }) } }));

    expect(found).toEqual([expect.stringContaining('desk_any')]);
    expect(found[0]).toContain('copy.owner_id');
    expect(found[0]).not.toContain('未対応');
  });

  it('役の根拠の欄を持たない写しは対象にならない', () => {
    expect(messages(mirrorWorld({ ownerRole: false }))).toEqual([]);
  });

  it('snapshot を外すと抑制は残らず、写しの作成の経路は通常の入口の検査で名指される', () => {
    const found = messages(mirrorWorld({ snapshotOn: [] }));

    expect(found).toEqual([expect.stringContaining('copy の creates[0](by: system)')]);
    expect(found[0]).toContain('copy.owner_id');
    expect(found[0]).not.toContain('effects[].snapshot');
  });
});
