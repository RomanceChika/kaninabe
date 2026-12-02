/**
 * 手書きの操作(`runner: manual`)の判定の突合の試験が使う材料(`widget` 集約: 遷移 `send` と `touch`)。
 *
 * `eqCatalog` が world を組める最小の形で、遷移 RPC は 1 本を 2 つの遷移が共用する(共用の RPC を手書きの操作が
 * 通る形がこの試験の主題)。ジョブ・追加の失敗・追加の RPC の引数は、呼ぶ側が足す。
 */

import type { GuardServices } from '../../lib/guard/ast.js';
import type { EqCatalogInput } from '../../lib/world/index.js';
import type { ActionSpec, ActionSpecModel } from '../../lib/model/trace/types.js';
import type { DataTableSpecModel } from '../../lib/model/data/types.js';
import type { JobSpecModel } from '../../lib/model/job/types.js';
import type { SpecModel } from '../../lib/model/types.js';
import { dataTable, dataTableModel } from './data-builder.js';
import { jobModel, outboxJob } from './job-builder.js';
import { accessSpec, aggregate, entitySpec, event, field, invariant, invariantSpec, machine, role, specModel, stubContext } from './model-builder-v8plus.js';
import { actionSpec } from './trace-builder.js';

/** 規約に載る遷移 RPC の引数(`p_amount` は遷移が書く列)。 */
export const WIDGET_PARAMS = ['p_widget_id', 'p_expected_state', 'p_next_state', 'p_effects', 'p_event_id', 'p_actor_id', 'p_amount'] as const;

/** `widget.send` を執行点に持つ `application` の不変条件で、自集約の外(`gadget`)を参照する(計画だけでは足りない印になる)。 */
const CROSS_AGGREGATE_INVARIANT = invariantSpec([
  invariant({
    id: 'INV-WIDGET-001',
    entities: ['widget', 'gadget'],
    enforcedBy: [
      { kind: 'application', ref: 'assertGadget', location: { file: 'docs/specs/domain/widget/invariants.md', pointer: 'enforced_by' } },
      { kind: 'guard', ref: 'widget.send', location: { file: 'docs/specs/domain/widget/invariants.md', pointer: 'enforced_by' } },
    ],
  }),
]);

/** `widget.send`(副作用 `notify` を持つ)と `widget.touch` の 2 遷移を持つドメイン。 */
export function widgetDomain(init: { readonly crossAggregate?: boolean; readonly touchBy?: string } = {}): SpecModel {
  return specModel({
    roles: [role('anonymous'), role('member'), role('system')],
    aggregates: [
      aggregate({
        name: 'widget',
        entity: entitySpec('widget', [
          field('state', { kind: 'state', machine: 'widget' }, { required: true }),
          field('amount', { kind: 'integer' }),
        ]),
        stateMachines: [
          {
            ...machine({
              machine: 'widget',
              states: ['draft', 'sent'],
              initial: 'draft',
              events: [
                event({ id: 'send', from: ['draft'], to: 'sent', by: ['member'] }),
                event({ id: 'touch', from: ['sent'], to: 'sent', by: [init.touchBy ?? 'member'] }),
              ],
            }),
            effects: [{ on: 'send', do: ['notify'], location: { file: 'docs/specs/domain/widget/states.md' } }],
          },
        ],
        access: accessSpec('widget', { transitionWrites: ['amount'] }),
        ...(init.crossAggregate === true ? { invariants: CROSS_AGGREGATE_INVARIANT } : {}),
      }),
    ],
  });
}

/** 遷移 RPC 1 本を持つ data_table。`handwritten` を渡すと本文を手書きと宣言する。 */
export function widgetTables(init: { readonly extraParams?: readonly string[]; readonly handwritten?: string } = {}): DataTableSpecModel {
  const params = [...WIDGET_PARAMS, ...(init.extraParams ?? [])];
  return dataTableModel([
    dataTable('widgets', {
      entity: 'widget',
      functions: [
        {
          name: 'apply_widget_transition',
          args: params.map(() => 'text'),
          params,
          kind: 'rpc',
          shape: 'transition',
          alsoWrites: [],
          ...(init.handwritten === undefined ? {} : { handwritten: init.handwritten }),
        },
      ],
    }),
  ]);
}

/** 追加の失敗(実行器が返せない種類)を契約にした action_spec。 */
function withExternalFailure(base: ActionSpec): ActionSpec {
  return {
    ...base,
    errors: {
      inherits: 'common',
      additional: [{ kind: 'external_unavailable', when: '外の API が応答しない', location: { file: 'x.md', pointer: 'errors.additional[0]' } }],
    },
  };
}

/** 操作 1 本の action_spec(`manual` に載る ID には `runner: manual` を付ける)。 */
function actionOf(handles: string, init: { readonly manual: ReadonlySet<string>; readonly externalFailure: ReadonlySet<string> }): ActionSpec {
  const base = actionSpec({
    handles,
    input: ['widget.id'],
    ...(init.manual.has(handles) ? { runner: { reason: '定型に乗らない' } } : {}),
  });
  return init.externalFailure.has(handles) ? withExternalFailure(base) : base;
}

/** 一致の証明の目録の入力に要る全部(`catalog` を作る側と、計画を組む側が同じものを渡す)。 */
export interface ManualFixture extends EqCatalogInput {
  readonly guards: GuardServices;
  readonly actions: ActionSpecModel;
  readonly dataTables: DataTableSpecModel;
  readonly jobs: JobSpecModel | undefined;
}

/** 手書きの操作を含む入力を組み立てる。 */
export function manualFixture(
  init: {
    /** `runner: manual` を宣言する操作 ID(既定は無し)。 */
    readonly manual?: readonly string[];
    /** 実行器が返せない失敗を契約にする操作 ID。 */
    readonly externalFailure?: readonly string[];
    /** 全部のイベントの外に、手書きの操作として足す ID(遷移に無いイベント = 一括の操作の形)。 */
    readonly extraManual?: readonly string[];
    /** 副作用 `notify` が同一トランザクションで実現される種別か(既定はキューに積む)。 */
    readonly inTransaction?: boolean;
    readonly crossAggregate?: boolean;
    readonly extraParams?: readonly string[];
    readonly handwritten?: string;
    readonly jobsBlocked?: boolean;
    /** `widget.touch` の `by` に、ドメインに無い役を書く(計画の事実の段で止まる形)。 */
    readonly touchBy?: string;
  } = {},
): ManualFixture {
  const manual = new Set([...(init.manual ?? []), ...(init.extraManual ?? [])]);
  const externalFailure = new Set(init.externalFailure ?? []);
  const ids = ['widget.send', 'widget.touch', ...(init.extraManual ?? [])];
  return {
    domain: widgetDomain({
      ...(init.crossAggregate === undefined ? {} : { crossAggregate: init.crossAggregate }),
      ...(init.touchBy === undefined ? {} : { touchBy: init.touchBy }),
    }),
    guards: stubContext().guards,
    actions: {
      actions: ids.map((id) => actionOf(id, { manual, externalFailure })),
      unhandled: [],
      scans: [],
      unscanned: [],
      testTagBaseline: [],
    },
    dataTables: widgetTables({ ...(init.extraParams === undefined ? {} : { extraParams: init.extraParams }), ...(init.handwritten === undefined ? {} : { handwritten: init.handwritten }) }),
    jobs: jobModel([outboxJob('notify', init.inTransaction === true ? { kind: 'transaction_effect', inTransaction: true } : {})]),
    ...(init.jobsBlocked === true ? { jobsBlocked: true } : {}),
  };
}
