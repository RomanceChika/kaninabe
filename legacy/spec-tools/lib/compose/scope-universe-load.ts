/**
 * 持ち主の一覧(`implemented` に書ける id の正)を、**検証を回さずに**仕様の木から読む。
 *
 * `verify` は読み込みのついでに同じ一覧を作る(`verify-pipeline.ts`)。ここは同じ読み込み関数(`verify/load-specs.ts`)と同じ取り出し
 * (`scopeOwnerInputOf` → `scopeUniverseOf`)を呼ぶだけで、ビルドの関所(z3 を起こさない道)が `supportNeeded` に渡す一覧を、
 * 検証と同じ源から得る。画面しか知らない部分的な一覧を関所が自作すると、生成が出す支えと関所の要否が食い違う。
 */

import path from 'node:path';
import type { Finding } from '../kernel/finding.js';
import { loadDesignTokens } from '../model/design/loader.js';
import type { ProductLayout } from '../model/product/layout.js';
import type { ProductRoots } from '../model/product/types.js';
import type { ProductUses } from '../model/product/uses.js';
import { selectionOf } from '../model/product/uses.js';
import { loadSpecModel } from '../model/loader.js';
import type { ScopeOwner } from '../kernel/scope-owner.js';
import { loadActions, loadAuth, loadConfig, loadDataTables, loadExternal, loadGuarantees, loadJobs, loadNotifications, loadQueries, loadScreens, loadUsecases } from '../verify/load-specs.js';
import { scopeOwnerInputOf } from './scope-owner-input.js';
import { scopeUniverseOf } from '../scope/universe.js';

/**
 * 全種類の持ち主の一覧を読む(読めなかった種類の持ち主は載らない = 外さない側。読み込みの指摘はここでは数えない)。
 *
 * @param domainRoot ドメイン仕様の木(その隣に backend / frontend がある)
 * @param repoRoot リポジトリルート
 * @param roots 製品の根
 * @param uses 製品が採る種類
 * @param layout 置き場の配置
 * @returns 持ち主の一覧。ドメイン仕様を読めなければ null
 */
export function loadScopeOwners(
  domainRoot: string,
  repoRoot: string,
  roots: ProductRoots,
  uses: ProductUses,
  layout: ProductLayout,
): readonly ScopeOwner[] | null {
  const sink: Finding[] = [];
  const { model } = loadSpecModel(domainRoot);
  if (model === null) return null;
  const actions = selectionOf(uses, 'actions') === 'selected' ? loadActions(domainRoot, sink).model : null;
  const queries = loadQueries(domainRoot, sink).model;
  const screens = loadScreens(domainRoot, sink, roots, layout).model;
  const dataTables = loadDataTables(domainRoot, sink).model;
  const jobs = loadJobs(domainRoot, sink).model;
  const notifications = loadNotifications(domainRoot, sink).model;
  const config = loadConfig(domainRoot, sink).model;
  const auth = loadAuth(domainRoot, sink).model;
  const guarantees = loadGuarantees(domainRoot, sink);
  const usecases = loadUsecases(domainRoot, sink).model;
  const external = loadExternal(domainRoot, sink).model;
  const design = loadDesignTokens(path.join(path.dirname(domainRoot), 'frontend', 'design'), { repoRoot });
  const input = scopeOwnerInputOf(uses, model, actions, queries, screens, dataTables, usecases, jobs, notifications, auth, guarantees, external, config, design.model.spec !== null);
  return scopeUniverseOf({ ...input, domainClean: true, clean: {} }).owners;
}
