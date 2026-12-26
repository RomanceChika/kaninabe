/**
 * The lint step of the job `v3-tree` of the real `.github/workflows/ci.yml`, run for real (S0-1b-D).
 * The `run` text of the step is read from the workflow (this test writes no command of its own) and run with `sh -e` at the root of a
 * copy of the tree (a temporary folder: the working tree is not changed; `node_modules` is linked from the root of this file's tree). The
 * copy is a git repository of its own, because the lint reads the list of tracked files, and it holds `docs` and `arch`, which comments of
 * the tree name. It must succeed on the tree as it is and on a tree with a function of complexity 10, and it must fail,
 * naming the file, on a tree with a function of complexity 11 and on a tree with a parameter annotated `boolean`. A step that is missing,
 * or whose `run` turns a failure into success (`|| true`), makes these cases red. `continue-on-error` and `if` of the step are seen by
 * tests/pr-gate/workflow-guard.test.mjs.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gitIn, repoRoot } from './harness.mjs';

/** The `run` texts of the steps of the job `v3-tree` that are a one-line `run:` and name `lint`. */
const lintSteps = (workflow) => {
  const lines = workflow.split('\n');
  const from = lines.indexOf('  v3-tree:');
  if (from < 0) return [];
  const rest = lines.slice(from + 1);
  const end = rest.findIndex((line) => /^ {2}[^ #]/.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).filter((line) => line.startsWith('      - run: ') && line.includes('lint')).map((line) => line.slice('      - run: '.length));
};

/** A function with `branches` `if` statements, so of complexity `branches + 1`. */
const withComplexity = (branches) =>
  `export const f = (x: number): number => {\n${Array.from({ length: branches }, (_, i) => `  if (x === ${i}) return ${i};`).join('\n')}\n  return -1;\n};\n`;

/** The environment without the variables that point git at another repository, as a hook sets them. */
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')));

const steps = lintSteps(readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8'));
let copy = '';

/** Runs the step in the copy, with `plants` (a list of a path and a text) written for the run and removed after it. A single pair is one plant. */
const run = (plant) => {
  assert.equal(steps.length, 1, 'the job v3-tree has no single lint step to run');
  const plants = plant === undefined ? [] : Array.isArray(plant[0]) ? plant : [plant];
  for (const [file, text] of plants) {
    mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
    writeFileSync(path.join(copy, file), text);
  }
  try {
    const r = spawnSync('sh', ['-e', '-c', steps[0]], { cwd: copy, env, encoding: 'utf8' });
    assert.equal(r.error, undefined, 'sh could not be started');
    assert.notEqual(r.status, null, 'sh ended by a signal');
    assert.ok(r.status < 126, `sh did not run the step (exit ${r.status})`);
    return { ok: r.status === 0, output: r.stdout + r.stderr };
  } finally {
    for (const [file] of plants) rmSync(path.join(copy, file), { force: true });
  }
};

describe('the lint step of the job v3-tree, run on a copy of the tree (S0-1b-D)', () => {
  before(() => {
    if (steps.length !== 1) return;
    copy = mkdtempSync(path.join(tmpdir(), 'v3-lint-step-'));
    for (const dir of ['tools', 'compiler', 'packages', 'conformance', 'framework', 'docs', 'arch'])
      if (existsSync(path.join(repoRoot, dir))) cpSync(path.join(repoRoot, dir), path.join(copy, dir), { recursive: true, filter: (from) => !/(^|\/)node_modules$/.test(from) });
    for (const file of ['package.json', 'tsconfig.base.json', 'tsconfig.json'])
      if (existsSync(path.join(repoRoot, file))) cpSync(path.join(repoRoot, file), path.join(copy, file));
    gitIn(copy, 'init', '-q');
    gitIn(copy, 'add', '-A');
    symlinkSync(path.join(repoRoot, 'node_modules'), path.join(copy, 'node_modules'));
  });
  after(() => {
    if (copy !== '') rmSync(copy, { recursive: true, force: true });
  });

  it('the job has exactly one lint step', () => assert.equal(steps.length, 1));
  it('succeeds on the tree as it is', { timeout: 300000 }, () => {
    const r = run();
    assert.ok(r.ok, r.output);
  });
  it('succeeds on a tree with a function of complexity 10', { timeout: 300000 }, () => {
    const r = run(['tools/s01bd-plant.ts', withComplexity(9)]);
    assert.ok(r.ok, r.output);
  });
  it('fails on a tree with a function of complexity 11, and names the file', { timeout: 300000 }, () => {
    const r = run(['tools/s01bd-plant.ts', withComplexity(10)]);
    assert.equal(r.ok, false);
    assert.ok(r.output.includes('tools/s01bd-plant.ts'), r.output);
  });
  it('fails on a tree with a parameter annotated boolean, and names the file', { timeout: 300000 }, () => {
    const r = run(['packages/s01bd-plant.ts', 'export const f = (on: boolean): number => (on ? 1 : 0);\n']);
    assert.equal(r.ok, false);
    assert.ok(r.output.includes('packages/s01bd-plant.ts'), r.output);
  });
  // ST-144: a file carried byte for byte from the source of a part of tools/gate/fixtures/carry-moves.json is not read (the source is copied too).
  const sourceFile = 'framework/adapters/postgrest/s144-plant.ts';
  const carriedFile = 'packages/adapters/postgrest/s144-plant.ts';
  const violating = 'export const f = (on: boolean): number => (on ? 1 : 0);\n';
  it('succeeds on a tree where a violating file at the destination is the same as its source', { timeout: 300000 }, () => {
    const r = run([[sourceFile, violating], [carriedFile, violating]]);
    assert.ok(r.ok, r.output);
  });
  it('fails, naming the file, when the file at the destination differs from its source by one byte', { timeout: 300000 }, () => {
    const r = run([[sourceFile, violating], [carriedFile, `${violating}\n`]]);
    assert.equal(r.ok, false);
    assert.ok(r.output.includes(carriedFile), r.output);
  });
  it('fails, naming the file, when a violating file at the destination has no source', { timeout: 300000 }, () => {
    const r = run([[carriedFile, violating]]);
    assert.equal(r.ok, false);
    assert.ok(r.output.includes(carriedFile), r.output);
  });
});
