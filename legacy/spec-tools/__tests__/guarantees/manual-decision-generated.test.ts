/**
 * 手書きの操作(`runner: manual`)の判定を engine と突き合わせる生成物(`eq-worlds.ts` の `eqDecisionPlans`・一致の証明のアダプタ・
 * ハンドブックの「生成に乗らない操作」の表)を、題材 `library`(手書きの操作 `loan.return_item` を持つ。ジョブカタログの `realized_by` が
 * 遷移の RPC `apply_loan_transition` に結んでいるので、判定だけが比べられる)で見る。結べない手書きの操作(`expenses` の `claim.pay`)は
 * `manual-decision-binding.test.ts` が見る。
 *
 * 守るのは次の 3 つ。
 *   - 判定だけの操作の計画は設計図にだけ載り、実行コード(`operation-plans.ts`・Server Action・Composition Root・生成の単体テスト)には載らない
 *   - 設計図の計画は、world の操作の全部を過不足なく覆い、計画で走る操作の計画と鍵が重ならない(アダプタが 2 つを合わせて渡す)
 *   - ハンドブックの表は、手書きの操作ごとに判定を比べるか(比べないなら止まった段と理由)を言う
 */

import { beforeAll, describe, expect, it } from 'vitest';
import { eqCatalog } from '../../lib/world/index.js';
import { runSampleSystem } from '../samples/harness.js';
import type { SampleRun } from '../samples/harness.js';

const PLANS = 'app/src/domain/generated/operation-plans.ts';
const WORLDS = 'app/src/domain/generated/eq-worlds.ts';
const ADAPTER = 'app/src/infrastructure/__tests__/eq-expect.ts';
const EQ_TEST = 'app/src/infrastructure/__tests__/generated/equivalence/loan.eq.test.ts';
const BOOK = 'docs/book/actions.html';

/** 生成物の中の `export const {name} = { ... }` の範囲の、操作 ID の鍵(`'claim.pay': {` の形)。 */
function planKeys(text: string, name: string): readonly string[] {
  const start = text.indexOf(`export const ${name} =`);
  if (start < 0) return [];
  const rest = text.slice(start + 1);
  const next = rest.search(/\nexport /u);
  const block = next < 0 ? rest : rest.slice(0, next);
  return [...block.matchAll(/^[ ][ ][^\w\s]([a-z_]+\.[a-z_]+)[^\w\s]:\s/gmu)].map((match) => match[1] ?? '');
}

/** 操作 ID を引用符つきの鍵として含むか(`'claim.pay'` / `"claim.pay"` の綴りを区別しない)。 */
function mentions(text: string, op: string): boolean {
  return text.includes(`'${op}'`) || text.includes(`"${op}"`);
}

/** 生成物の名前が、その操作の実行コード(Server Action・Composition Root・生成の単体テスト)の置き場に当たるか。 */
function isRunnableOf(name: string, op: string): boolean {
  const [machine = '', event = ''] = op.split('.');
  const runnable = ['_actions/', 'composition/', 'operation/__tests__/generated/'].some((dir) => name.includes(dir));
  return runnable && name.includes(`/${machine}/${event}.`);
}

describe('手書きの操作の判定の突合(生成物。題材 library)', () => {
  let run: SampleRun;
  beforeAll(async () => {
    run = await runSampleSystem('library', { skipTypecheck: true });
  }, 600_000);

  const file = (name: string): string => {
    const text = run.generatedFiles.get(name);
    if (text === undefined) throw new Error(`${name} が生成されていません`);
    return text;
  };

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-005
  it('判定だけの操作の計画は、実行計画・Server Action・Composition Root・生成の単体テスト・入力の形のどれにも載らない', () => {
    const paths = [...run.generatedFiles.keys()];

    expect(planKeys(file(PLANS), 'operationPlans')).not.toContain('loan.return_item');
    expect(planKeys(file(PLANS), 'operationPlans')).toContain('loan.check_out');
    // 計画で走る操作 `loan.check_out` の実行コードは出る(見張りの目が効いている)が、手書きの `loan.return_item` のものは 1 本も出ない。
    expect(paths.filter((name) => isRunnableOf(name, 'loan.check_out')).length).toBeGreaterThan(0);
    expect(paths.filter((name) => isRunnableOf(name, 'loan.return_item'))).toEqual([]);
    expect(mentions(file('app/src/domain/generated/operation-inputs.ts'), 'loan.return_item')).toBe(false);
    expect(mentions(file(WORLDS), 'loan.return_item')).toBe(true);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-EQMANUAL-006
  it('設計図(eq-worlds.ts)の eqDecisionPlans は判定だけの操作の全部を持ち、アダプタが渡す計画の鍵は world の操作と過不足なく一致する(鍵は重ならない)', () => {
    const generation = run.generation;
    if (generation === null) throw new Error('生成の文脈がありません');
    const entries = eqCatalog({ domain: generation.model, guards: generation.ctx.guards, actions: generation.ctx.actions, dataTables: generation.ctx.dataTables, jobs: generation.ctx.jobs });
    const worldOps = entries.flatMap((entry) => (entry.result.ok ? entry.result.operations.map((operation) => operation.op) : []));
    const decision = planKeys(file(WORLDS), 'eqDecisionPlans');
    const runnable = planKeys(file(PLANS), 'operationPlans');

    expect(decision).toEqual(['loan.return_item']);
    expect(decision.filter((op) => runnable.includes(op))).toEqual([]);
    expect([...decision, ...runnable.filter((op) => worldOps.includes(op))].sort()).toEqual([...worldOps].sort());
    // アダプタは 2 つの計画を 1 つの表にして渡す(判定だけの操作の計画が無いと、ハーネスは「実行計画がありません」で落ちる)。
    expect(file(ADAPTER)).toContain('plans: { ...operationPlans, ...eqDecisionPlans }');
    expect(file(ADAPTER)).toMatch(/import \{ eqDecisionPlans \} from '[^']*eq-worlds'/u);
    // 生成テストは、判定だけの操作と分かる名前で `loan.return_item` を実行する。
    expect(file(EQ_TEST)).toContain('loan.return_item(手書きの操作。判定だけ)の全 ');
    expect(file(EQ_TEST)).toContain("await expectSameDecisions(WORLD, built, 'loan.return_item');");
  });

  it('ハンドブックの「生成に乗らない操作」の表は、手書きの操作ごとに判定を比べるかを言う', () => {
    const html = file(BOOK);
    const table = html.slice(html.indexOf('生成に乗らない操作'));

    expect(table).toContain('判定の突合');
    expect(table).toContain('判定だけ比べる');
    expect(table).toContain('apply_loan_transition');
  });
});
