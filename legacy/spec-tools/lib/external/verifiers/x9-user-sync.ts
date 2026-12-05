/**
 * X9 同期の書き込みの接地(`invocation: user_sync` の行だけが対象。ADR-0025)。
 *
 * 外部の呼び出しはドメインの書き込みと同じトランザクションに入らないので、二重・孤児・曖昧な失敗に歯止めを置く 5 つの宣言
 * (予約の行・利用者の再操作・掃除・冪等の根拠・呼び出しの境界)を、**実在する別の宣言**に接地させる。
 *
 *   - (a) `reservation` の entity・state・event・列が実在し、対応していること
 *   - (b) `confirm` / `fail` / `expire` / `recover` が `by: [system]` だけで、`from` が `pending` だけであること。
 *     予約を作る action_spec の `owner` が `owner_field` で、`input` に `owner_field` が無いこと(作成のとき実行者の欄から入る)
 *   - (c) 予約の entity に業務キーの `uniqueness` があり、`where` が `pending` と `confirmed` だけに絞られていること
 *     (主キーの一意は二重を止めない・`failed` で閉じれば枠が開く)
 *   - (d) `cleanup` の 2 本の job が job_spec に実在し、`fires` が `recover` / `expire`・`due_from` が `reconcile_field` / `expires_field`
 *   - (e)(f) 期限の算術(`B = timeout_ms + request_budget_ms`・`S = receive_ms + settle_ms`・`W = list_visibility_ms`。`external_key` は `W = 0`):
 *     `reconcile_after_ms > B` かつ `> B + S + W`・`expires_after_ms > reconcile_after_ms + interval_ms`・`external_key` なら `key_ttl_ms > expires_after_ms`。
 *     **境界は等号で落ちる**。呼び直しの窓が空(`reconcile_after_ms <= 2B + S + W`)でも違反にしない(掃除に任せる形として受け入れる)
 *   - (g) 結果の欄(`result_fields`)・`checked_field`・`released_field`・`inflight_field` を書ける人間のロールの規則が無いこと
 *   - (h) `scheduler: host` の掃除の job は、`cleanup.interval_ms` が cron 式の周期と食い違わないこと(それ以外は宣言の値を見る)
 *   - (i) `pending` の行で `reconcile_field` / `expires_field` が null にならないこと — **宣言(両方の列が実在し、`*_after_ms` が正の整数)は
 *     (a) と X0 が見る。実体の check 制約は生成される表の DDL が持つ**(data_table はここに渡さない)
 *
 * 責任の分け方: X9 は宣言の接地であり、実行の順序の証明ではない。順序は 2 つの期限の大小として見て、実行時は掃除が守る。
 */

import type { ActionSpec } from '../../model/trace/types.js';
import type { Finding } from '../../kernel/finding.js';
import { isUserSync } from '../../model/external/types.js';
import { systemRoleId } from '../../model/role-hierarchy.js';
import { isHumanRole, listEvents, type EventEntry } from '../../semantics/domain-index.js';
import { report, type Ctx, type UserSyncInput } from './x9-ctx.js';
import { checkArithmetic, checkJobs } from './x9-timing.js';

export { VERIFIER_ID, type UserSyncInput } from './x9-ctx.js';

/**
 * 同期の書き込みの行を接地させる。
 *
 * @param input カタログ・ドメイン・action_spec・job_spec
 * @returns 違反のリスト(`user_sync` でない行は何も見ない)
 */
export function verifyUserSync(input: UserSyncInput): Finding[] {
  const findings: Finding[] = [];
  for (const row of input.catalog.integrations.filter(isUserSync)) {
    const ctx: Ctx = { row, input, findings };
    checkGrounding(ctx);
    checkSystemOnly(ctx);
    checkOwner(ctx);
    checkUniqueness(ctx);
    checkJobs(ctx);
    checkArithmetic(ctx);
    checkHumanWrites(ctx);
  }
  return findings;
}

/** `{entity}.{列}` の列名を返す(entity が予約の entity でなければ null)。 */
function columnOf(ctx: Ctx, ref: string): string | null {
  const [entity = '', ...rest] = ref.split('.');
  return entity === ctx.row.reservation.entity && rest.length > 0 ? rest.join('.') : null;
}

/** 予約の entity の欄名(entity が無ければ null)。 */
function entityFields(ctx: Ctx): readonly string[] | null {
  const { entity } = ctx.row.reservation;
  for (const [aggregate, specs] of ctx.input.domain.aggregates) {
    const spec = specs.entity;
    if (spec !== undefined && (spec.entity === entity || aggregate === entity)) return spec.fields.map((field) => field.name);
  }
  return null;
}

/** 予約の entity の集約名(無ければ null)。 */
function aggregateOf(ctx: Ctx): string | null {
  const { entity } = ctx.row.reservation;
  for (const [aggregate, specs] of ctx.input.domain.aggregates) {
    if (specs.entity !== undefined && (specs.entity.entity === entity || aggregate === entity)) return aggregate;
  }
  return null;
}

/** 予約の 4 つの遷移の宣言(YAML のキーと参照)。 */
function transitionRefs(ctx: Ctx): readonly (readonly [key: 'confirm' | 'fail' | 'expire' | 'recover', ref: string])[] {
  const r = ctx.row.reservation;
  return [
    ['confirm', r.confirm],
    ['fail', r.fail],
    ['expire', r.expire],
    ['recover', r.recover],
  ];
}

/** (a) entity・state・event・列の実在と対応。 */
function checkGrounding(ctx: Ctx): void {
  const r = ctx.row.reservation;
  const fields = entityFields(ctx);
  const aggregate = aggregateOf(ctx);
  if (fields === null || aggregate === null) {
    report(ctx, `reservation.entity ${r.entity} が entity_spec にありません`, 'reservation.entity に予約の行を表す entity(ドメインの集約)を書く', { entity: r.entity });
    return;
  }
  const columns: readonly (readonly [string, string])[] = [
    ['owner_field', r.ownerField],
    ['reconcile_field', r.reconcileField],
    ['checked_field', r.checkedField],
    ['released_field', r.releasedField],
    ['inflight_field', r.inflightField],
    ['expires_field', r.expiresField],
    ...r.resultFields.map((ref): readonly [string, string] => ['result_fields', ref]),
  ];
  for (const [key, ref] of columns) {
    const column = columnOf(ctx, ref);
    if (column === null || !fields.includes(column)) {
      report(ctx, `reservation.${key} ${ref} は予約の entity ${r.entity} の欄にありません`, `reservation.${key} に ${r.entity}.{欄名}(entity_spec に実在する欄)を書く`, { [key]: ref });
    }
  }
  const events = resolvedEvents(ctx, aggregate);
  const machines = new Set(events.map((entry) => entry.machine));
  if (machines.size === 0) {
    for (const [name, specs] of ctx.input.domain.aggregates) if (name === aggregate) for (const machine of specs.stateMachines) machines.add(machine);
  }
  if (![...machines].some((machine) => machine.states.includes(r.pending)) || [...machines].some((machine) => !machine.states.includes(r.pending))) {
    report(ctx, `reservation.pending ${r.pending} が状態機械の state にありません`, 'reservation.pending に予約が最初に取る state(状態機械に実在するもの)を書く', { pending: r.pending });
  }
}

/** 予約の 4 つの遷移を引く(実在しないものは指摘して除く)。 */
function resolvedEvents(ctx: Ctx, aggregate: string): readonly EventEntry[] {
  const all = listEvents(ctx.input.domain);
  const found: EventEntry[] = [];
  for (const [key, ref] of transitionRefs(ctx)) {
    const entry = all.find((candidate) => candidate.id === ref && candidate.aggregate === aggregate);
    if (entry === undefined) {
      report(ctx, `reservation.${key} ${ref} は予約の entity ${ctx.row.reservation.entity} の状態機械にありません`, `reservation.${key} に {machine}.{event}(state_spec に実在する遷移)を書く`, { [key]: ref });
    } else found.push(entry);
  }
  return found;
}

/** (b) 遷移は system だけが起こし、from は pending だけ。 */
function checkSystemOnly(ctx: Ctx): void {
  const system = systemRoleId(ctx.input.domain.roles.roles);
  const { pending } = ctx.row.reservation;
  const all = listEvents(ctx.input.domain);
  for (const [key, ref] of transitionRefs(ctx)) {
    const entry = all.find((candidate) => candidate.id === ref);
    if (entry === undefined) continue;
    if (system === undefined || entry.event.by.length !== 1 || entry.event.by[0] !== system) {
      report(
        ctx,
        `${ref} は reservation.${key} ですが、by が [system] だけではありません(${entry.event.by.join(', ')})`,
        `${ref} の by を system だけにする(結果の確定・失敗・期限切れ・回収は生成された実行が内部の実行者として起こす。利用者が結果の欄を書ける口を作らない)`,
        { event: ref, by: entry.event.by.join(', ') },
      );
    }
    if (entry.event.from.length !== 1 || entry.event.from[0] !== pending) {
      report(
        ctx,
        `${ref} は reservation.${key} ですが、from が ${pending} だけではありません(${entry.event.from.join(', ')})`,
        `${ref} の from を ${pending} だけにする(条件付きの遷移。結果は ${pending} のまま残っている行にだけ効く)`,
        { event: ref, from: entry.event.from.join(', ') },
      );
    }
  }
}

/** 予約を作る(この連携を `external` で指す)action_spec。 */
function creatingActions(ctx: Ctx): readonly ActionSpec[] {
  return (ctx.input.actions?.actions ?? []).filter((spec) => spec.external === ctx.row.id);
}

/** (b) owner_field は作成のとき実行者の欄から入る(action_spec の owner で宣言し、input に持たない)。 */
function checkOwner(ctx: Ctx): void {
  const { ownerField } = ctx.row.reservation;
  for (const spec of creatingActions(ctx)) {
    if (spec.owner === undefined || spec.owner.raw !== ownerField) {
      report(
        ctx,
        `${spec.handles.raw} の owner が owner_field ${ownerField} ではありません(${spec.owner?.raw ?? '宣言なし'})`,
        `action_spec に "owner: ${ownerField}" を書く(予約を作る利用者の識別は作成のとき実行者の欄から入る)`,
        { action: spec.handles.raw, owner_field: ownerField },
      );
    }
    if (spec.input.some((ref) => ref.raw === ownerField)) {
      report(
        ctx,
        `${spec.handles.raw} の input に owner_field ${ownerField} があります(利用者が値を渡せてしまう)`,
        `input から ${ownerField} を外す(owner で宣言した欄は実行者から入る)`,
        { action: spec.handles.raw, owner_field: ownerField },
      );
    }
  }
}

/** `where` が `state in [...]` の形のとき、その状態の並び。他の形は null。 */
function whereStates(where: string, entity: string): readonly string[] | null {
  const match = /^\s*(?:([a-z][a-z0-9_]*)\.)?state\s+in\s*\[([^\]]*)\]\s*$/u.exec(where);
  if (match === null || (match[1] !== undefined && match[1] !== entity)) return null;
  return (match[2] ?? '').split(',').map((state) => state.trim()).filter((state) => state !== '');
}

/** (c) 二重を止めるのは業務キーの uniqueness(where は pending と confirmed だけ)。 */
function checkUniqueness(ctx: Ctx): void {
  const aggregate = aggregateOf(ctx);
  if (aggregate === null) return;
  const { entity, pending } = ctx.row.reservation;
  const confirmed = confirmedState(ctx);
  const invariants = ctx.input.domain.aggregates.get(aggregate)?.invariants?.invariants ?? [];
  const candidates = invariants.flatMap((invariant) =>
    invariant.formal?.kind === 'uniqueness' && !(invariant.formal.keys.length === 1 && invariant.formal.keys[0] === 'id')
      ? [{ id: invariant.id, where: invariant.formal.where }]
      : [],
  );
  const suggestion = `${entity} に業務キーの uniqueness(例: keys [利用者, 対象]・where: state in [${pending}, ${confirmed}])を宣言する(主キーの一意は二重を止めない)`;
  if (candidates.length === 0) {
    report(ctx, `予約の entity ${entity} に業務キーの uniqueness がありません(二重の発行を止めるのは業務キーの一意)`, suggestion, { entity });
    return;
  }
  const wanted = [pending, confirmed].sort().join(',');
  const complaints = candidates.map((candidate) => {
    if (candidate.where === undefined) return `${candidate.id} は where が無く、failed の行も枠を取り続けます(uniqueness の where を ${pending} と ${confirmed} に絞る)`;
    const states = whereStates(candidate.where, entity);
    if (states === null) return `${candidate.id} の where(${candidate.where})を state in [...] として読めません`;
    if (states.slice().sort().join(',') === wanted) return null;
    const missing = [pending, confirmed].filter((state) => !states.includes(state));
    const extra = states.filter((state) => state !== pending && state !== confirmed);
    return `${candidate.id} の where が ${pending} と ${confirmed} に絞られていません(${[...missing.map((s) => `${s} が無い`), ...extra.map((s) => `${s} を含む`)].join(' / ')})`;
  });
  if (complaints.some((complaint) => complaint === null)) return;
  report(ctx, `予約の entity ${entity} の uniqueness が二重を止めていません: ${complaints.join(' ; ')}`, suggestion, { entity });
}

/** confirm の遷移の行き先(`confirmed` に当たる state)。 */
function confirmedState(ctx: Ctx): string {
  const entry = listEvents(ctx.input.domain).find((candidate) => candidate.id === ctx.row.reservation.confirm);
  return entry?.event.to ?? 'confirmed';
}

/** (g) 結果の欄と取り残しの記録の欄を書ける人間のロールの規則が無い。 */
function checkHumanWrites(ctx: Ctx): void {
  const aggregate = aggregateOf(ctx);
  if (aggregate === null) return;
  const r = ctx.row.reservation;
  const guarded = new Map<string, string>();
  for (const ref of [...r.resultFields, r.checkedField, r.releasedField, r.inflightField]) {
    const column = columnOf(ctx, ref);
    if (column !== null) guarded.set(column, ref);
  }
  const system = systemRoleId(ctx.input.domain.roles.roles);
  for (const rule of ctx.input.domain.aggregates.get(aggregate)?.access?.writes ?? []) {
    if (!isHumanRole(rule.by, system)) continue;
    for (const column of rule.fields.filter((field) => guarded.has(field))) {
      report(
        ctx,
        `${r.entity}.${column} を人間のロール ${rule.by} が書けます(access_spec の writes)。結果の欄・取り残しの記録の欄は system だけが書く`,
        `${r.entity} の writes から ${rule.by} の ${column} を外す(生成された external の段と掃除だけが system として書く)`,
        { column: `${r.entity}.${column}`, role: rule.by },
      );
    }
  }
}
