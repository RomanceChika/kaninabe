/**
 * 直した critical と high の advisory ごとに、「パッケージ名と、advisory が言う被害の範囲」を表にして、
 * docs と legacy/spec-tools の lockfile の解決済みの版(入れ子の写しを含む全部)を読んで比べる(OSV に頼らない)。
 * 範囲に入る写しが 1 つでもあれば赤。古い lockfile では赤、直した lockfile では緑になる。
 * 範囲は、各 advisory が言う「下限を含み、修正版を含まない」区間の組である(ほかの major の写しも、範囲に入れば赤)。
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** [下限(含む), 修正版(含まない)] */
type Span = readonly [string, string];

interface Row {
  /** 直した advisory の ID。 */
  readonly advisory: string;
  readonly name: string;
  /** advisory が言う被害の範囲。 */
  readonly spans: readonly Span[];
}

const REPO = fileURLToPath(new URL('../../../../../', import.meta.url));

const CROSS_SPAWN: readonly Row[] = [
  { advisory: 'GHSA-ghv9-86vm-4v8m', name: 'cross-spawn', spans: [['0.0.0', '6.0.7'], ['7.0.0', '7.1.0']] },
  { advisory: 'GHSA-m6qr-m48x-3xhh', name: 'cross-spawn', spans: [['6.0.6', '6.0.7'], ['7.0.4', '7.1.0']] },
  { advisory: 'GHSA-w3gc-668g-rf8f', name: 'cross-spawn', spans: [['0.0.0', '6.0.8'], ['7.0.0', '7.1.1']] },
];

const TABLES: Readonly<Record<string, readonly Row[]>> = {
  'docs/package-lock.json': [
    ...CROSS_SPAWN,
    { advisory: 'GHSA-hrxw-jjj6-2g2j', name: 'dompurify', spans: [['0.0.0', '3.5.0']] },
    { advisory: 'GHSA-mc5p-3gj7-h877', name: 'es-toolkit', spans: [['1.26.0', '1.53.1']] },
  ],
  'legacy/spec-tools/package-lock.json': [
    ...CROSS_SPAWN,
    { advisory: 'GHSA-p4f5-76q4-ffq7', name: 'vite', spans: [['4.0.0', '6.4.6'], ['7.0.0', '7.3.8'], ['8.0.0', '8.1.7'], ['8.2.0', '8.2.5'], ['8.3.0', '8.3.7']] },
  ],
};

/** `1.2.3` の形の版を数に分ける。読めない版(プレリリースの印を含む)は例外にして、黙って通さない。 */
export const parse = (version: string): readonly [number, number, number] => {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version);
  if (m === null) throw new Error(`読めない版: ${version}`);
  return [Number(m[1]), Number(m[2]), Number(m[3])];
};

/** a が b より低いとき true。 */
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

/** advisory の範囲に入る版。無ければ空。 */
export const inRange = (lock: string, row: Row): readonly string[] =>
  versionsOf(lock, row.name).filter((v) => row.spans.some(([from, fixed]) => !lower(v, from) && lower(v, fixed)));

describe('比べ方', () => {
  it.each([
    ['7.1.0', '7.1.1', true],
    ['7.1.1', '7.1.1', false],
    ['7.1.2', '7.1.1', false],
    ['3.4.17', '3.5.0', true],
    ['1.9.0', '1.53.1', true],
  ])('%s は %s より低い: %s', (a, b, expected) => {
    expect(lower(a, b)).toBe(expected);
  });

  it('読めない版は黙って通さない(プレリリースの印も)', () => {
    expect(() => parse('latest')).toThrow('読めない版');
    expect(() => parse('6.4.6-beta.0')).toThrow('読めない版');
  });

  it('範囲に入る写しは赤になる(入れ子の写しも)', () => {
    const lock = JSON.stringify({ packages: { 'node_modules/cross-spawn': { version: '7.0.6' }, 'node_modules/x/node_modules/cross-spawn': { version: '7.1.2' } } });
    expect(inRange(lock, CROSS_SPAWN[0] as Row)).toEqual(['7.0.6']);
  });

  it.each([
    ['5.4.21', true],
    ['6.4.5', true],
    ['7.3.0', true],
    ['8.1.6', true],
    ['8.2.4', true],
    ['8.3.6', true],
    ['3.2.0', false],
    ['6.4.6', false],
    ['7.3.8', false],
    ['8.1.7', false],
    ['8.1.8', false],
    ['8.2.5', false],
    ['8.3.7', false],
  ])('表の vite の行: %s は範囲に入る: %s(別の major の写しも見る)', (version, hit) => {
    const row = Object.values(TABLES).flat().find((r) => r.name === 'vite');
    expect(row).toBeDefined();
    const lock = JSON.stringify({ packages: { 'node_modules/vite': { version } } });
    expect(inRange(lock, row as Row).length > 0).toBe(hit);
  });

  it('修正版と、範囲の外の古い major の修正済みの写しは緑になる', () => {
    const lock = JSON.stringify({ packages: { 'node_modules/cross-spawn': { version: '6.0.10' }, 'node_modules/a/node_modules/cross-spawn': { version: '7.1.2' } } });
    for (const row of CROSS_SPAWN) expect(inRange(lock, row)).toEqual([]);
  });
});

describe.each(Object.entries(TABLES))('%s', (file, rows) => {
  const lock = readFileSync(`${REPO}${file}`, 'utf8');
  it.each(rows.map((r) => [`${r.name} ${r.advisory}`, r] as const))('%s の範囲に入る版を持たない', (_name, row) => {
    expect(versionsOf(lock, row.name).length, `${row.name} が lockfile に無い(表の見直し)`).toBeGreaterThan(0);
    expect(inRange(lock, row), row.advisory).toEqual([]);
  });
});
