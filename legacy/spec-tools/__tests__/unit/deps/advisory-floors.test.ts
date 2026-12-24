/**
 * 直した advisory ごとの「パッケージ名と、その lockfile で満たすべき最小の版」を表にして、
 * docs と legacy/spec-tools の lockfile の解決済みの版を読んで比べる(OSV に頼らない)。
 * 古い lockfile では赤、直した lockfile では緑になる。
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

interface Floor {
  /** 直した advisory の ID。 */
  readonly advisory: string;
  readonly name: string;
  /** その lockfile で満たすべき最小の版(これより低い同じ major の部品は、その advisory の範囲に入る)。 */
  readonly min: string;
}

const REPO = fileURLToPath(new URL('../../../../../', import.meta.url));

const FLOORS: Readonly<Record<string, readonly Floor[]>> = {
  'docs/package-lock.json': [
    { advisory: 'GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f', name: 'cross-spawn', min: '7.1.1' },
    { advisory: 'GHSA-hrxw-jjj6-2g2j', name: 'dompurify', min: '3.5.0' },
    { advisory: 'GHSA-mc5p-3gj7-h877', name: 'es-toolkit', min: '1.53.1' },
  ],
  'legacy/spec-tools/package-lock.json': [
    { advisory: 'GHSA-ghv9-86vm-4v8m, GHSA-m6qr-m48x-3xhh, GHSA-w3gc-668g-rf8f', name: 'cross-spawn', min: '7.1.1' },
    { advisory: 'GHSA-p4f5-76q4-ffq7', name: 'vite', min: '6.4.6' },
  ],
};

/** `1.2.3` の形の版を数に分ける。読めない版は例外にして、黙って通さない。 */
export const parse = (version: string): readonly [number, number, number] => {
  const m = /^(\d+)\.(\d+)\.(\d+)(?:[-+].*)?$/.exec(version);
  if (m === null) throw new Error(`読めない版: ${version}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

/** a が b より低いとき true(プレリリースの印は無視する)。 */
export const lower = (a: string, b: string): boolean => {
  const [x, y] = [parse(a), parse(b)];
  for (let i = 0; i < 3; i += 1) if (x[i] !== y[i]) return (x[i] ?? 0) < (y[i] ?? 0);
  return false;
};

/** lockfile の中の、その名前の部品(入れ子の写しを含む)の版の全部。 */
export const versionsOf = (lock: string, name: string): readonly string[] => {
  const packages = (JSON.parse(lock) as { packages: Record<string, { version?: string }> }).packages;
  return Object.entries(packages)
    .filter(([path]) => path === `node_modules/${name}` || path.endsWith(`/node_modules/${name}`))
    .map(([, entry]) => entry.version ?? '');
};

/** floor を割る版(同じ major のもの)。無ければ空。 */
export const below = (lock: string, floor: Floor): readonly string[] =>
  versionsOf(lock, floor.name).filter((v) => parse(v)[0] === parse(floor.min)[0] && lower(v, floor.min));

describe('比べ方', () => {
  it.each([
    ['7.1.0', '7.1.1', true],
    ['7.1.1', '7.1.1', false],
    ['7.1.2', '7.1.1', false],
    ['3.4.17', '3.5.0', true],
    ['6.4.5', '6.4.6', true],
    ['1.9.0', '1.53.1', true],
  ])('%s は %s より低い: %s', (a, b, expected) => {
    expect(lower(a, b)).toBe(expected);
  });

  it('読めない版は黙って通さない', () => {
    expect(() => parse('latest')).toThrow('読めない版');
  });

  it('古い lockfile は赤になる(割る版が出る)', () => {
    const lock = JSON.stringify({ packages: { 'node_modules/cross-spawn': { version: '7.0.6' }, 'node_modules/x/node_modules/cross-spawn': { version: '7.1.2' } } });
    expect(below(lock, { advisory: 'a', name: 'cross-spawn', min: '7.1.1' })).toEqual(['7.0.6']);
  });

  it('同じ major の部品だけを比べる(別の major の写しは範囲の外)', () => {
    const lock = JSON.stringify({ packages: { 'node_modules/vite': { version: '6.4.6' }, 'node_modules/a/node_modules/vite': { version: '5.4.0' } } });
    expect(below(lock, { advisory: 'a', name: 'vite', min: '6.4.6' })).toEqual([]);
  });
});

describe.each(Object.entries(FLOORS))('%s', (file, floors) => {
  const lock = readFileSync(`${REPO}${file}`, 'utf8');
  it.each(floors.map((f) => [f.name, f] as const))('%s は直した advisory の範囲に入る版を持たない', (_name, floor) => {
    expect(versionsOf(lock, floor.name).length, `${floor.name} が lockfile に無い(floor の見直し)`).toBeGreaterThan(0);
    expect(below(lock, floor), floor.advisory).toEqual([]);
  });
});
