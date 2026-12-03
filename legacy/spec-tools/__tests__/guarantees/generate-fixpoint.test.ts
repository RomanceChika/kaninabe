/**
 * `generate` は 1 回の起動で不動点に着く保証の見張り(`fw_generate_fixpoint`。束 F21)。
 *
 * 1 回の実行は入力を 1 度読んで 1 度書く。仕様ファイルのフロントマターの中の生成ブロック(操作のテスト・計算の例・表の等価テスト …)は
 * 同じ実行の入力でもあるので、それを読む側(仕様の本文の表・ハンドブックの件数・検索の索引)が 1 回遅れていた。
 * 実行が仕様のフロントマターを書き換えたときだけ実行を繰り返す(上限 3 回)ことで、1 回の `generate` の後の木を `generate --check` が受け入れる。
 *
 *   - 6 題材を通し実行にかけた後、鮮度の確認で違う file が 1 つも無い(001)
 *   - 表の等価テストの印を足した題材・印の中の行が古い題材でも、1 回で不動点に着く(002・003)
 *   - 繰り返しの上限と、繰り返すかどうかの判定の境界(004・005)
 *   - 失敗した回でループは止まり、その回の出力と終了コードが報告される。例外で終わった回の出力も報告される(007・008)
 *   - 鮮度の確認が走らなかった結果(モデルが組めない・依存の停止・書き込みの拒否)は「違う file が無い」と読まれない(009)
 *
 * 繰り返すのは、出力が同じ実行の入力に戻る辺として今わかっているフロントマターの生成ブロックだけで、上限 3 回は欠陥を止める栓であり収束の証明ではない。
 * ほかの辺を見つけるのは、生成の後の鮮度の確認(`generate:check`)である。
 */

import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { writeUntilSettled } from '../../cli/generate-write.js';
import { feedsInputs, frontMatterText, unsettledLines, untilFixpoint } from '../../lib/generate/fixpoint.js';
import { freshnessOf, runSampleSystem } from '../samples/harness.js';
import type { Freshness } from '../samples/harness.js';

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
const LOANS = 'docs/specs/backend/data/tables/loans.md';
const SPECS = 'docs/specs';
const ROLES = 'docs/specs/domain/roles.md';
const MARKER_OPEN = '  # AUTO-GENERATED:data-table-eq-tests';
const MARKER_CLOSE = '  # /AUTO-GENERATED:data-table-eq-tests';

/** loans.md の test_cases の末尾に、表の等価テストの印(と、その中の中身)を足す。 */
function withEqMarker(inside: string): (text: string) => string {
  return (text) => text.replace('\n---\n\n# loans', `\n${MARKER_OPEN}\n${inside}${MARKER_CLOSE}\n---\n\n# loans`);
}

/** 本文の「テストケース」の表の、等価テストの行(TC-EQ-LOAN-…)。 */
function eqTableRows(text: string): readonly string[] {
  return text.split('\n').filter((line) => line.startsWith('|') && line.includes('TC-EQ-LOAN-'));
}

const temps: string[] = [];
afterAll(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** 仕様の根の下に 1 枚の仕様を置いた使い捨ての木。 */
function tinyRoot(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'fixpoint-'));
  temps.push(root);
  mkdirSync(path.join(root, SPECS), { recursive: true });
  return root;
}

const WHERE = (repoRoot: string): { readonly repoRoot: string; readonly specsRoot: string } => ({ repoRoot, specsRoot: SPECS });

describe('generate の不動点(題材の通し実行)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-001
  it('6 題材を 1 回の生成にかけた後、同じ木への鮮度の確認で違う file が 1 つも無い', async () => {
    const stale: Record<string, Freshness | null> = {};
    for (const name of SAMPLES) stale[name] = (await runSampleSystem(name, { skipTypecheck: true, probeSettled: true })).freshnessAfterGenerate;

    const fresh = { checked: true, stale: [] };

    expect(stale).toEqual({ archive: fresh, dual_actors: fresh, expenses: fresh, library: fresh, rooms: fresh, stores: fresh });
  }, 600_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-002
  it('表の等価テストの印を足した題材は、1 回の生成で印の中も本文の「テストケース」の表も揃い、鮮度の確認に違う file が無い', async () => {
    const run = await runSampleSystem('library', { skipTypecheck: true, probeSettled: true, rewrite: { [LOANS]: withEqMarker('') } });

    expect(eqTableRows(run.generatedFiles.get(LOANS) ?? '').length).toBeGreaterThan(3);
    expect(run.freshnessAfterGenerate).toEqual({ checked: true, stale: [] });
  }, 600_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-003
  it('印の中の行が古い(題材の変更の前に生成したまま)題材は、1 回の生成で行も表も今の題名になり、鮮度の確認に違う file が無い', async () => {
    const stale = [
      '  - id: TC-EQ-LOAN-0001',
      '    type: integration',
      '    covers: [other]',
      '    spec_ids: [loan-access]',
      '    implementation: "app/src/infrastructure/__tests__/generated/equivalence/loan.eq.test.ts::古い題名の一致の証明"',
      '',
    ].join('\n');
    const run = await runSampleSystem('library', { skipTypecheck: true, probeSettled: true, rewrite: { [LOANS]: withEqMarker(stale) } });
    const text = run.generatedFiles.get(LOANS) ?? '';

    expect(text).not.toContain('古い題名の一致の証明');
    expect(eqTableRows(text).length).toBeGreaterThan(3);
    expect(run.freshnessAfterGenerate).toEqual({ checked: true, stale: [] });
  }, 600_000);
});

describe('untilFixpoint と feedsInputs(純粋な境界)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-004
  it('仕様のフロントマターを 1 度だけ書き換える実行は 2 回で止まり、書き換え続ける実行は 3 回で止まって、動いているファイルを名指す', async () => {
    const root = tinyRoot();
    const file = path.join(root, SPECS, 'a.md');
    writeFileSync(file, '---\nx: 0\n---\n本文\n');
    let once = 0;
    const settling = await untilFixpoint(() => {
      once += 1;
      writeFileSync(file, `---\nx: ${Math.min(once, 1)}\n---\n本文${once}\n`);
      return once;
    }, WHERE(root));
    let flips = 0;
    const flipping = await untilFixpoint(() => {
      flips += 1;
      writeFileSync(file, `---\nx: ${flips + 10}\n---\n本文\n`);
      return flips;
    }, WHERE(root));

    expect({ passes: settling.passes, unsettled: settling.unsettled }).toEqual({ passes: 2, unsettled: [] });
    expect({ passes: flipping.passes, ran: flips, unsettled: flipping.unsettled }).toEqual({ passes: 3, ran: 3, unsettled: [`${SPECS}/a.md`] });
    expect(unsettledLines(flipping)).toEqual([expect.stringContaining('生成が収束しません: 3 回'), `  - ${SPECS}/a.md`]);
  });

  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-005
  it('繰り返すのは仕様の根の下のフロントマターが変わったときだけ(表・操作・ユースケースの仕様を問わない)で、本文の生成ブロックの変更と根の外の変更は繰り返さない', () => {
    const before = '---\ntest_cases:\n  - id: A\n---\n\n<!-- AUTO-GENERATED:x -->\n古い表\n<!-- /AUTO-GENERATED:x -->\n';
    const body = before.replace('古い表', '新しい表');
    const front = before.replace('id: A', 'id: B');

    expect(frontMatterText(before)).toBe('test_cases:\n  - id: A');
    expect(feedsInputs(`${SPECS}/a.md`, before, body, SPECS)).toBe(false);
    expect(feedsInputs(`${SPECS}/a.md`, before, front, SPECS)).toBe(true);
    expect(feedsInputs(`${SPECS}/a.md`, null, front, SPECS)).toBe(true);
    expect(feedsInputs('docs/book/a.md', before, front, SPECS)).toBe(false);
    expect(feedsInputs(`${SPECS}/a.json`, before, front, SPECS)).toBe(false);
    expect(feedsInputs(`${SPECS}/backend/data/tables/t.md`, before, front, SPECS), '表の仕様').toBe(true);
    expect(feedsInputs(`${SPECS}/backend/actions/a/b.md`, before, front, SPECS), '操作の仕様').toBe(true);
    expect(feedsInputs(`${SPECS}/frontend/usecases/u.md`, before, front, SPECS), 'ユースケースの仕様').toBe(true);
  });
});

describe('書き込みの繰り返し(失敗した回で止まる)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-007
  it('終了コードが 0 でない回があれば、そこで繰り返しは止まり、その回の出力とその終了コードが報告される(後の回は走らない)', async () => {
    const root = tinyRoot();
    const file = path.join(root, SPECS, 'a.md');
    writeFileSync(file, '---\nx: 0\n---\n本文\n');
    const codes = [0, 7, 0];
    let called = 0;
    const logged: string[] = [];
    const original = console.log;
    console.log = (...args: unknown[]): void => {
      logged.push(args.join(' '));
    };
    let code = -1;
    try {
      code = await writeUntilSettled(
        () => {
          called += 1;
          writeFileSync(file, `---\nx: ${called}\n---\n本文\n`);
          console.log(`pass ${called}`);
          return Promise.resolve(codes[called - 1] ?? 0);
        },
        WHERE(root),
        (passes) => `done ${passes}`,
      );
    } finally {
      console.log = original;
    }

    expect({ code, called, logged }).toEqual({ code: 7, called: 2, logged: ['pass 2'] });
  });

  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-008
  it('回が出力してから例外を投げても、その回の出力は報告され、例外はそのまま出る', async () => {
    const root = tinyRoot();
    writeFileSync(path.join(root, SPECS, 'a.md'), '---\nx: 0\n---\n本文\n');
    const logged: string[] = [];
    const original = { log: console.log, error: console.error };
    console.log = (...args: unknown[]): void => {
      logged.push(`log ${args.join(' ')}`);
    };
    console.error = (...args: unknown[]): void => {
      logged.push(`error ${args.join(' ')}`);
    };
    let failure: unknown = null;
    try {
      await writeUntilSettled(
        () => {
          console.log('summary before the failure');
          console.error('warning before the failure');
          return Promise.reject(new Error('boom'));
        },
        WHERE(root),
        (passes) => `done ${passes}`,
      );
    } catch (error) {
      failure = error;
    } finally {
      Object.assign(console, original);
    }

    expect({ message: failure instanceof Error ? failure.message : String(failure), logged }).toEqual({
      message: 'boom',
      logged: ['log summary before the failure', 'error warning before the failure'],
    });
  });
});

describe('鮮度の確認が走ったか(題材の通し実行)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-009
  it('鮮度の確認が走らなかった(モデルが組めない・依存の停止・書き込みの拒否)結果は、違う file が無いことを意味しない', async () => {
    const healthy = { generation: {}, dependencyFindings: [], refused: [], stale: [] };
    const model = freshnessOf({ ...healthy, generation: null } as never);
    const dependency = freshnessOf({ ...healthy, dependencyFindings: [{ severity: 'error' }] } as never);
    const refused = freshnessOf({ ...healthy, refused: [{ file: 'x/y.md', reason: 'outside' }] } as never);
    const ran = freshnessOf(healthy as never);
    const broken = await runSampleSystem('library', { skipTypecheck: true, probeSettled: true, rewrite: { [ROLES]: (text) => text.replace(/^---\n/, '---\n: : [unclosed\n') } });

    expect({ model, dependency, ran }).toEqual({
      model: { checked: false, reason: expect.stringContaining('モデル') },
      dependency: { checked: false, reason: expect.stringContaining('停止') },
      ran: { checked: true, stale: [] },
    });
    expect(refused).toEqual({ checked: false, reason: expect.stringContaining('x/y.md') });
    expect(broken.freshnessAfterGenerate).toEqual({ checked: false, reason: expect.stringContaining('モデル') });
  }, 600_000);
});
