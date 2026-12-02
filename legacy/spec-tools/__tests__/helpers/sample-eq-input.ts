/**
 * 題材(`fixtures/samples/{name}`)の仕様を読み、一致の証明の目録の入力に組む(生成も検証もしない軽い入口)。
 *
 * 一時のツリーへ仕様を写してから `rewrite`(仕様の根からの相対パス → 書き換え)を当てるので、題材に**まだ無い宣言**
 * (例: ある操作を `runner: manual` にする)を足した形で、本物のローダーが読んだモデルを得られる。ツリーは読み終えたら消す。
 */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGuardServices } from '../../lib/guard/services.js';
import { PRODUCT_DECL_FILE } from '../../lib/io/paths.js';
import { loadSpecModel } from '../../lib/model/loader.js';
import { loadActionSpecModel } from '../../lib/model/trace/loader.js';
import { loadDataTableSpecModel } from '../../lib/model/data/loader.js';
import { loadJobSpecModel } from '../../lib/model/job/loader.js';
import { loadProductRoots } from '../../lib/model/product/loader.js';
import type { SpecModel } from '../../lib/model/types.js';
import type { EqCatalogInput } from '../../lib/world/index.js';

const SAMPLES_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../fixtures/samples');

/** 目録の入力と、それを読んだドメイン仕様。 */
export interface SampleEq {
  readonly model: SpecModel;
  readonly input: EqCatalogInput;
}

/**
 * 題材 1 つを読む。
 *
 * @param name 題材のディレクトリ名
 * @param rewrite 仕様の根(`docs/specs`)からの相対パス → 書き換え(本文が変わらなければ throw する)
 * @returns ドメイン仕様と目録の入力
 */
export function sampleEq(name: string, rewrite: Readonly<Record<string, (text: string) => string>> = {}): SampleEq {
  const root = mkdtempSync(path.join(tmpdir(), `sample-eq-${name}-`));
  try {
    const sample = path.join(SAMPLES_ROOT, name);
    cpSync(path.join(sample, PRODUCT_DECL_FILE), path.join(root, PRODUCT_DECL_FILE));
    const roots = loadProductRoots(root).model.roots;
    if (roots === null) throw new Error(`${name} の ${PRODUCT_DECL_FILE} を読めません`);
    cpSync(path.join(sample, roots.specs), path.join(root, roots.specs), { recursive: true });
    const specs = path.join(root, roots.specs);
    for (const [relative, edit] of Object.entries(rewrite)) {
      const target = path.join(specs, relative);
      const before = existsSync(target) ? readFileSync(target, 'utf-8') : '';
      const after = edit(before);
      if (after === before) throw new Error(`rewrite が ${relative} を変えませんでした`);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, after);
    }
    const options = { repoRoot: root } as const;
    const { model } = loadSpecModel(path.join(specs, 'domain'), options);
    if (model === null) throw new Error(`${name} のドメイン仕様を読めません`);
    const actions = loadActionSpecModel(path.join(specs, 'backend/actions'), options).model;
    const dataTables = loadDataTableSpecModel(path.join(specs, 'backend/data/tables'), options).model;
    const jobs = loadJobSpecModel(path.join(specs, 'backend/jobs.md'), options).model;
    return {
      model,
      input: { domain: model, guards: createGuardServices(), actions: actions ?? undefined, dataTables, jobs },
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

/** action_spec の本文に `runner: manual` を足す(`errors:` の直前)。 */
export function declareManual(reason = '定型に乗らない'): (text: string) => string {
  return (text) => text.replace(/\nerrors:/u, `\nrunner:\n  kind: manual\n  reason: ${reason}\n\nerrors:`);
}
