/**
 * 手書きの module の持ち主を引くキー(`classifyHandWritten` の入力)を、生成の文脈から組み立てる。
 *
 * 持ち主は**仕様が名指したものだけ**から決める(置き場の綴りの一致では決めない): 操作の hooks は操作を `handles` に宣言する action_spec、`computes` の純関数は
 * その参照を計画の手順に宣言する持ち主(操作の action_spec・保存点のユースケース・例の表を持つ action_spec。母集合は生成器が参照を数えるのと同じ `computeRefsOf`)、
 * 手書きの口は宣言の出どころのカタログ、外部連携のアダプタは外部連携のカタログ、認証基盤の配線先は認証フロー。
 */

import type { SpecModel } from '../../model/types.js';
import type { GenerateContext } from '../../gen-kit/generator.js';
import type { ScopeOwner } from '../../kernel/scope-owner.js';
import { catalogOwnerOfOrigin, entryDeclarationsOf, isHandwrittenOrigin, isMalformedEndpoint } from '../../job/entry-declarations.js';
import { buildSavePlans } from '../../usecase/plan-build.js';
import { buildOperationPlans } from '../../usecase/operation-plan.js';
import type { HandWrittenKeys } from '../body-modules.js';
import { computeRefsOf } from './operation-computes-names.js';
import { actionOwnerOfOp, computeExamplesByAction } from './scope-owners.js';

/**
 * 手書きの module の持ち主を引くキーを組み立てる。
 *
 * @param model ドメイン仕様
 * @param ctx 生成の文脈
 */
export function handWrittenKeysOf(model: SpecModel, ctx: GenerateContext): HandWrittenKeys {
  const operations = buildOperationPlans({ domain: model, guards: ctx.guards, actions: ctx.actions, dataTables: ctx.dataTables, jobs: ctx.jobs }).operations;
  const saves = buildSavePlans({ domain: model, guards: ctx.guards, actions: ctx.actions ?? null, dataTables: ctx.dataTables, usecases: ctx.usecases }).saves;
  const opOwners = new Map<string, ScopeOwner>();
  const computeOwners = new Map<string, ScopeOwner[]>();
  const declare = (ref: string, owner: ScopeOwner): void => {
    const known = computeOwners.get(ref) ?? [];
    if (!known.some((candidate) => candidate.kind === owner.kind && candidate.id === owner.id)) computeOwners.set(ref, [...known, owner]);
  };
  for (const operation of operations) {
    const owner = actionOwnerOfOp(ctx.actions, operation.op);
    if (owner === undefined) continue;
    opOwners.set(operation.op, owner);
    for (const ref of computeRefsOf(operation.plan.steps)) declare(ref, owner);
  }
  for (const save of saves) for (const ref of computeRefsOf(save.plan.steps)) declare(ref, { kind: 'usecase', id: save.usecase.id });
  for (const { action, sets } of computeExamplesByAction(ctx.actions?.actions ?? [])) for (const set of sets) declare(set.decl.ref, { kind: 'action', id: action.id });
  const external = ctx.external?.catalog ?? undefined;
  const entries = entryDeclarationsOf(ctx.jobs ?? { available: false, catalog: null }, external, ctx.auth)
    .filter((decl) => isHandwrittenOrigin(decl.origin) && !isMalformedEndpoint(decl.url))
    .map((decl) => ({ url: decl.url, owner: catalogOwnerOfOrigin(decl.origin) }));
  return {
    opOwners,
    adapters: (external?.integrations ?? []).map((integration) => integration.adapter),
    entries,
    computeOwners,
    bindingPorts: (ctx.auth?.flow?.platformOps?.ports ?? []).map((port) => port.name),
  };
}
