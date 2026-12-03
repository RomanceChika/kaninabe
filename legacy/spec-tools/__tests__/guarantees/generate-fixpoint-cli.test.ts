/**
 * 本物の `generate`(`cli/generate-docs.ts`)の書き込みは 1 回の起動で不動点に着き、`--check` は 1 回のまま(束 F21)。
 *
 *   - 書き込みの 1 回の後、`--check` は終了コード 0 で、木を 1 byte も変えない
 *   - `--check` は繰り返さない: 下流(ハンドブックの索引)だけが古い木では、書かずに終了コード 1 でそのファイルを名指す
 */

import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { cleanupTemps, cliPath, copiedSample, declareToolWatchTest, fingerprintOf, read, SLOW } from '../helpers/book-entry-fixture.js';
import { runToolCli, TOOL_TREE } from '../helpers/run-tool-cli.js';

afterAll(cleanupTemps);

const INDEX = 'docs/book/assets/search.json';

/** 全部入りの generate を実行する(`--check` は引数で足す)。 */
function generate(root: string, ...args: readonly string[]): ReturnType<typeof runToolCli> {
  return runToolCli(cliPath('generate-docs.ts'), TOOL_TREE, ['--root', root, ...args]);
}

describe('generate の書き込みの不動点(実 CLI)', () => {
  // @spec framework-guarantee-catalog @tc TC-FW-GENFIX-006
  it('書き込みの 1 回の後に --check は終了コード 0 で木を変えず、下流だけが古い木では --check は書かずに終了コード 1 でそのファイルを名指す', () => {
    const root = declareToolWatchTest(copiedSample('fixpoint'));

    const written = generate(root);
    const settledTree = fingerprintOf(root);
    const checked = generate(root, '--check');
    const afterCheck = fingerprintOf(root);
    writeFileSync(path.join(root, INDEX), `${read(root, INDEX)} `);
    const staleTree = fingerprintOf(root);
    const stale = generate(root, '--check');

    expect(written.status).toBe(0);
    expect(checked.status).toBe(0);
    expect(afterCheck).toEqual(settledTree);
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain(INDEX);
    expect(fingerprintOf(root)).toEqual(staleTree);
  }, SLOW);
});
