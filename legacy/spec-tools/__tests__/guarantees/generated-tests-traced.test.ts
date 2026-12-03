/**
 * 生成したテストは、生成の後の木で、手書きのテストと同じ突合(A 群)を通る保証の見張り。
 *
 * 題材の通し実行は verify を実装の木を置く前に回す(置くと手書きの実装との突合が全部落ちる)ので、生成器が出したテストに注釈(`@spec` / `@tc`)が
 * 無くても、通し実行では緑のままだった。製品は generate のあとで verify を回すので、そこで初めて A12(注釈の無いテストファイル)が赤になる。
 * ここは、実装の木のある全題材で generate のあとの木に全検査を回し直し、**生成したテストファイルに付いた指摘(下の `judged`)が 0 件**であることを見る。
 *
 * 生成したテストファイルは、生成物の目録(`generatedFiles`)から、突合が数える「テストファイル」の判定(`isTestFile`)で引く。手で挙げた一覧ではないので、
 * 次に注釈を付け忘れる生成器が現れても、その出力は目録に載った時点でここの対象になる。突合の対象外にしたい理由は、免除の一覧ではなく、
 * 注釈と台帳の宣言(`@spec` / `@tc` と、それを宣言する仕様の行)で表す。
 *
 *   001 実装の木のある全題材で、生成したテストファイルに A12(と仕組みの台帳の id の宣言の A6)の指摘が 1 件も付かない
 *   002 見張りは効いている(生成したテストファイルから注釈を消すと、A12 が赤になる)
 */

import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { runAllVerifications } from '../../lib/compose/verify-pipeline.js';
import { frameworkHostRoot } from '../../lib/io/framework-paths.js';
import { isTestFile } from '../../lib/trace/scan-collect.js';
import { TEST_VERIFY_INPUTS } from '../helpers/platform.js';
import { runSampleSystem } from '../samples/harness.js';

const SAMPLES = ['archive', 'dual_actors', 'expenses', 'library', 'rooms', 'stores'] as const;
/**
 * 通し実行の木で判定できる指摘: 注釈の有無・位置(A12)と、仕組みの台帳の id(`TC-FW-`)の宣言の有無(A6 の orphan)。通し実行は生成した仕様の行
 * (`generate` が仕様の frontmatter に書くテストケースの行)を木へ書かないので、操作・RLS などが生成した id の A6・A16 は、この木では判定できない
 * (CLI の generate のあとの木でだけ判定できる。ここで数えると全題材で誤って赤になる)。
 */
const judged = (finding: { readonly verifier: string; readonly message: string }): boolean => finding.verifier === 'A12' || (finding.verifier === 'A6' && finding.message.includes('@tc TC-FW-'));

/** 生成の後の木に全検査を回し直し、生成したテストファイルに付いた A 群の error を `file: ID` で返す。 */
async function tracedProblems(name: string, edit?: (file: string, text: string) => string | null): Promise<{ readonly tests: readonly string[]; readonly problems: readonly string[] }> {
  const run = await runSampleSystem(name, { keepRoot: true, skipTypecheck: true });
  const root = run.root as string;
  try {
    const tests = [...run.generatedFiles.keys()].filter((file) => isTestFile(file)).sort();
    if (edit !== undefined) {
      for (const file of tests) {
        const text = readFileSync(path.join(root, file), 'utf-8');
        const next = edit(file, text);
        if (next !== null) writeFileSync(path.join(root, file), next);
      }
    }
    const { findings } = await runAllVerifications({ ...TEST_VERIFY_INPUTS, frameworkRoot: frameworkHostRoot(), domainRoot: path.join(root, run.roots.specs, 'domain') });
    const wanted = new Set(tests);
    const problems = findings
      .filter((finding) => finding.severity === 'error' && judged(finding) && finding.location.file !== undefined && wanted.has(finding.location.file))
      .map((finding) => `${finding.location.file}: ${finding.verifier}`);
    return { tests, problems: [...new Set(problems)].sort() };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('生成したテストは生成の後の木で注釈の突合を通る', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-001
  it('実装の木のある全題材で、生成したテストファイルに A12(と仕組みの台帳の id の宣言の A6)の指摘(error)が 1 件も付かない', async () => {
    const seen: string[] = [];
    for (const name of SAMPLES) {
      const { tests, problems } = await tracedProblems(name);
      expect(tests.length, `${name}: 生成したテストファイルが目録に無い`).toBeGreaterThan(0);
      seen.push(...problems.map((problem) => `${name} ${problem}`));
    }
    expect(seen).toEqual([]);
  }, 600_000);

  // @spec framework-guarantee-catalog @tc TC-FW-GENTRACE-002
  it('見張りは効いている(生成したテストファイルから注釈を消すと、A12 が赤になる)', async () => {
    const { problems } = await tracedProblems('library', (_file, text) => text.replace(/^\s*\/\/ @spec .*@tc .*\n/gm, '').replace(/^\s*\/\/ @tc-each .*\n/gm, ''));
    expect(problems.some((problem) => problem.endsWith(': A12'))).toBe(true);
  }, 300_000);
});
