/**
 * 持ち主の一覧(`implemented` に書ける id の正)は 2 か所で組み立てる: verify の組み立て(`runAllVerifications` の `scopeOwners`)と、
 * ビルドの関所が検証を回さずに読む `loadScopeOwners`(`lib/compose/scope-universe-load.ts`)。2 つは別の組み立ての場所で、同じ読み込み関数と同じ取り出し
 * (`scopeOwnerInputOf` → `scopeUniverseOf`)を呼ぶことでだけ揃っている。**この test が 2 つの一致を見張る**(統合は後の仕事。known gaps)。
 *
 * 6 題材とデモ製品(リポジトリ直下の `product.md` と `docs/specs`)で、持ち主の一覧が種類・id・並びまで同じであること。
 * 一覧が空でないこと(空同士の一致で通らない)と、題材ごとに種類の幅が違うこと(1 つの題材だけを見て一致と言わない)も見る。
 */

import { cpSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runAllVerifications } from '../../lib/compose/verify-pipeline.js';
import { loadScopeOwners } from '../../lib/compose/scope-universe-load.js';
import { PRODUCT_DECL_FILE } from '../../lib/io/paths.js';
import { loadProductRoots } from '../../lib/model/product/loader.js';
import { cleanupTemps, SLOW, temp } from '../helpers/book-entry-fixture.js';
import { TEST_VERIFY_INPUTS } from '../helpers/platform.js';
import { TOOL_ROOT } from '../helpers/run-tool-cli.js';

afterAll(cleanupTemps);

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
const SAMPLES_ROOT = path.join(TOOL_ROOT, 'legacy/spec-tools/__tests__/fixtures/samples');

/** 製品の宣言と仕様の木だけを一時ツリーへ写す(生成物・実装の木は無い。verify も関所の読み込みも、仕様だけを見る)。 */
function copyProduct(label: string, from: string): string {
  const root = temp(label);
  cpSync(path.join(from, PRODUCT_DECL_FILE), path.join(root, PRODUCT_DECL_FILE));
  const roots = loadProductRoots(root).model.roots;
  if (roots === null) throw new Error(`${label} の ${PRODUCT_DECL_FILE} を読めません`);
  cpSync(path.join(from, roots.specs), path.join(root, roots.specs), { recursive: true });
  return root;
}

/** 2 つの組み立てで持ち主の一覧を作る。 */
async function bothUniverses(root: string): Promise<{ readonly verify: readonly string[]; readonly loader: readonly string[] }> {
  const declared = loadProductRoots(root);
  const roots = declared.model.roots;
  if (roots === null || declared.uses === null) throw new Error('宣言を読めません');
  const domainRoot = path.join(root, roots.specs, 'domain');
  const verified = await runAllVerifications({ ...TEST_VERIFY_INPUTS, domainRoot });
  const loaded = loadScopeOwners(domainRoot, root, roots, declared.uses, TEST_VERIFY_INPUTS.layout);
  const text = (owners: readonly { readonly kind: string; readonly id: string }[]): string[] => owners.map((owner) => `${owner.kind}:${owner.id}`);
  return { verify: text(verified.scopeOwners), loader: text(loaded ?? []) };
}

describe('持ち主の一覧: verify の組み立てとビルドの関所の読み込みは同じ', () => {
  it(
    '6 題材とデモ製品で、種類・id・並びまで同じで、空ではない。題材ごとに持ち主の種類の幅が違う(1 つの題材だけで一致と言っていない)',
    async () => {
      const kindCounts = new Set<number>();
      const products = [...SAMPLES.map((name) => [name, path.join(SAMPLES_ROOT, name)] as const), ['demo', TOOL_ROOT] as const];
      for (const [name, from] of products) {
        const { verify, loader } = await bothUniverses(copyProduct(`universe-${name}`, from));

        expect(verify.length, name).toBeGreaterThan(0);
        expect(loader, name).toEqual(verify);
        kindCounts.add(new Set(verify.map((owner) => owner.split(':')[0])).size);
      }

      expect(kindCounts.size).toBeGreaterThan(1);
    },
    SLOW,
  );
});
