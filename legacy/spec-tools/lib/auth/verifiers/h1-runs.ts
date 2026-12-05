/**
 * H1 `runs` の値の接地(サインインの行が起こす操作の実在と、内部実行が起こせること)。
 *
 * `runs` に書けるのは、状態機械のイベント(`by` に内部実行のロールがあるもの)と、作成の予約 ID
 * `{entity}.create`(その entity の `creates` に内部実行の規則があるもの)だけである(ADR-0024 D1)。
 * 主語の集約の作成は、主語の軸が `absent` の値の行だけが書ける —— 行の無い人の行を作る操作だからである。
 * 主語でない集約の作成は主語の値に依らない。削除・編集の予約 ID は書けない。
 * 純関数であり throw しない。**アプリの語彙は 1 語も持たない。**
 */

import type { SpecModel } from '../../model/types.js';
import type { Finding } from '../../kernel/finding.js';
import type { AuthFlowSpec, SignInBranchDecl } from '../../model/auth/types.js';
import { absentValue, subjectAxis } from '../../model/auth/types.js';
import { systemRoleId } from '../../model/role-hierarchy.js';
import { entityNameOfAggregate, isDeleteId, isUpdateId } from '../../semantics/domain-index.js';
import { groundOperation } from '../../semantics/operation-ground.js';
import { VERIFIER_ID } from './h1-id.js';

/** H1 の指摘を組み立てる。 */
function h1(args: Omit<Finding, 'verifier' | 'severity'>): Finding {
  return { verifier: VERIFIER_ID, severity: 'error', ...args };
}

/** 主語の entity(主語が状態機械ならその機械を持つ集約の entity、enum の欄なら欄の持ち主)。 */
function subjectEntity(domain: SpecModel, subject: string): string | null {
  for (const specs of domain.aggregates.values()) {
    if (specs.stateMachines.some((machine) => machine.machine === subject)) return entityNameOfAggregate(domain, specs.name);
  }
  const dot = subject.lastIndexOf('.');
  return dot > 0 ? subject.slice(0, dot) : null;
}

/** 作成の予約 ID を行が書いてよいか(主語の集約の作成は absent の行だけ)の指摘。書いてよければ空。 */
function subjectCreateFindings(flow: AuthFlowSpec, domain: SpecModel, branch: SignInBranchDecl, id: string, entity: string): Finding[] {
  if (subjectEntity(domain, flow.subject) !== entity) return [];
  const axis = subjectAxis(flow);
  if (axis === undefined) return [];
  const absent = absentValue(flow);
  const value = branch.values[axis.id] ?? '';
  if (absent !== '' && value === absent) return [];
  const reason =
    absent === ''
      ? '主語の軸が absent を宣言していないので、どの行も主語の集約の行を作れません'
      : `主語の集約の行を作れるのは、主語の軸が ${absent} の行だけです`;
  return [
    h1({
      message: `分岐 ${branch.id} は主語の軸 ${axis.id} が ${value} の行なのに、主語の集約の作成 ${id} を runs に書いています(${reason})`,
      location: branch.location,
      suggestion: `この行の runs から ${id} を外す。行の無い人の行を作るなら、主語の軸が ${absent === '' ? 'absent' : absent} の行の runs に書く`,
      counterexample: { branch: branch.id, event: id, [axis.id]: value },
    }),
  ];
}

/**
 * `runs` の各 id を接地して検証する。
 *
 * @param flow 認証フロー仕様
 * @param domain ドメイン仕様モデル
 * @returns 違反のリスト
 */
export function checkRuns(flow: AuthFlowSpec, domain: SpecModel): Finding[] {
  const systemRole = systemRoleId(domain.roles.roles);
  return flow.branches.flatMap((branch) =>
    branch.runs.flatMap((id) => {
      if (isDeleteId(id) || isUpdateId(id)) {
        return [
          h1({
            message: `分岐 ${branch.id} の runs ${id} は削除・編集の予約 ID で、runs に書けません`,
            location: branch.location,
            suggestion: 'runs に書けるのは状態機械のイベントと作成の予約 ID({entity}.create)だけ',
            counterexample: { branch: branch.id, event: id },
          }),
        ];
      }
      const grounding = groundOperation(domain, id);
      if (grounding.kind === 'create') {
        const entry = grounding.entry;
        if (systemRole === undefined || !entry.rules.some((rule) => rule.by === systemRole)) {
          return [
            h1({
              message: `分岐 ${branch.id} が実行する ${id} は、${entry.entity} の creates に内部実行(role_spec の kind: system)の規則がありません`,
              location: branch.location,
              suggestion: `access_spec の creates に by: ${systemRole ?? 'system'} の規則を足すか、この行から runs を外す`,
              counterexample: { branch: branch.id, event: id, by: entry.rules.map((rule) => rule.by).join(', ') },
            }),
          ];
        }
        return subjectCreateFindings(flow, domain, branch, id, entry.entity);
      }
      if (grounding.kind !== 'transition') {
        return [
          h1({
            message: `分岐 ${branch.id} の runs ${id} に対応するイベントも作成もありません`,
            location: branch.location,
            suggestion: 'state_spec のイベント ID(`{状態機械}.{イベント}`)か、内部実行の規則を持つ作成の予約 ID({entity}.create)を書く',
            counterexample: { branch: branch.id, event: id },
          }),
        ];
      }
      if (systemRole === undefined || !grounding.entry.event.by.includes(systemRole)) {
        return [
          h1({
            message: `分岐 ${branch.id} が実行する ${id} は内部実行(role_spec の kind: system)が実行できません`,
            location: branch.location,
            suggestion: `state_spec の ${id} の by に内部実行のロールを足すか、この行から runs を外す(サインインの段取りは人ではなくシステムが実行する)`,
            counterexample: { branch: branch.id, event: id, by: grounding.entry.event.by.join(', ') },
          }),
        ];
      }
      return [];
    }),
  );
}
