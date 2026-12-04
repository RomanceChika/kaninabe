/**
 * 通し実行が一時の木へ写す支え(host)の置き場のテスト(`__tests__/samples/harness.ts`)。
 *
 * 支えの写し元はこの木が持つ(`__tests__/fixtures/samples-harness/host`)。製品のリポジトリの `app/` ではない —— 製品に実装の木が
 * 無くても、6 題材の構造の突合が同じ支えで回る。
 */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PARITY_FIRED_PAIRS } from '../../../../samples/sample-coverage.js';
import { SAMPLES_HARNESS_PORTS, SAMPLES_HOST_ROOT, SAMPLES_MODULES_ROOT } from '../../../../samples/harness.js';

const REPO_ROOT = fileURLToPath(new URL('../../../../../../../', import.meta.url));

describe('通し実行の支えの置き場', () => {
  it('写し元はこの木の fixtures の中で、リポジトリの app/ ではない', () => {
    expect(SAMPLES_HOST_ROOT.startsWith(path.join(REPO_ROOT, 'legacy/spec-tools/__tests__/fixtures/'))).toBe(true);
    expect(SAMPLES_HOST_ROOT.startsWith(path.join(REPO_ROOT, 'app'))).toBe(false);
    expect(existsSync(SAMPLES_HARNESS_PORTS)).toBe(true);
  });

  it('回る構造の突合のテストは、全部この写し元に在る', () => {
    const files = new Set(Object.values(PARITY_FIRED_PAIRS).flat());
    expect(files.size).toBeGreaterThan(0);
    for (const file of files) {
      const found = [
        path.join(SAMPLES_HOST_ROOT, 'app/src/infrastructure/__tests__/schema', file),
        path.join(SAMPLES_HOST_ROOT, 'app/src/infrastructure/__tests__/rls', file),
      ].some((candidate) => existsSync(candidate));
      expect(found, file).toBe(true);
    }
  });

  it('2 段目の依存の置き場は検証器・生成器の node_modules で、そこから fast-check が解ける', () => {
    expect(SAMPLES_MODULES_ROOT).toBe(path.join(REPO_ROOT, 'legacy/spec-tools/node_modules'));
    expect(createRequire(path.join(SAMPLES_MODULES_ROOT, 'x.js')).resolve('fast-check')).toContain('fast-check');
  });
});
