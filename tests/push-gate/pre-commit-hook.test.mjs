/**
 * Tests of .githooks/pre-commit (brief ST-40, 4.1): the secret scan first, then the guards (Node.js 24, the installed dependencies),
 * then `gate pre-commit`. Each case copies the hook into a throwaway tree and starts it with `sh` and a PATH that holds two directories
 * of the case only: stub programs named `gitleaks` and `node`, and links to the core tools the hook itself needs. The PATH of the
 * machine is not handed on, so that a real gitleaks or node is never found. A stub records its arguments and exits with the status
 * that the case chooses.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hookFile = fileURLToPath(new URL('../../.githooks/pre-commit', import.meta.url));
const CORE = ['sh', 'dirname'];
const find = (name) => {
  const r = spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8', env: { PATH: '/usr/bin:/bin:/usr/local/bin' } });
  return r.stdout.trim();
};

let dir;
let tree;
let bin;
let tools;

const stub = (name, body) => {
  const file = path.join(bin, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
};
/** A stub that records its arguments, one argument per line and a line `@@end-of-start@@` after each start, and exits with `status` (for node: `check` for `-e`, `status` otherwise). */
const recorder = (name, status, check = status) => {
  const log = path.join(dir, `${name}.args`);
  stub(name, `{ printf '%s\\n' "$@"; echo '@@end-of-start@@'; } >> '${log}'\nif [ "$1" = "-e" ]; then exit ${check}; fi\nexit ${status}`);
  return log;
};
/** The starts of a stub, each as the list of its arguments (the stub writes one argument per line and a line `@@end-of-start@@` after each start). */
const starts = (log) => {
  try { return readFileSync(log, 'utf8').split('@@end-of-start@@\n').filter(Boolean).map((one) => one.split('\n').slice(0, -1)); } catch { return []; }
};

beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'pre-commit-hook-')));
  tree = path.join(dir, 'tree');
  bin = path.join(dir, 'stubs');
  tools = path.join(dir, 'core');
  for (const d of [path.join(tree, '.githooks'), path.join(tree, 'node_modules'), path.join(tree, 'legacy/spec-tools/node_modules'), bin, tools]) mkdirSync(d, { recursive: true });
  copyFileSync(hookFile, path.join(tree, '.githooks/pre-commit'));
  for (const name of CORE) symlinkSync(find(name), path.join(tools, name));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

const run = (extra = {}) => {
  const r = spawnSync('/bin/sh', [path.join(tree, '.githooks/pre-commit')], { cwd: tree, encoding: 'utf8', env: { PATH: `${bin}:${tools}`, ...extra } });
  return { status: r.status, out: r.stdout + r.stderr, err: r.stderr };
};

describe('.githooks/pre-commit', () => {
  it('1. no gitleaks on PATH: exit 1, the line about gitleaks, node not started', () => {
    const node = recorder('node', 0);
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.err, /pre-commit: gitleaks is not installed/);
    assert.deepEqual(starts(node), []);
  });
  it('2. gitleaks exits 1: exit 1, node not started, the arguments are exactly the staged scan', () => {
    const gitleaks = recorder('gitleaks', 1);
    const node = recorder('node', 0);
    const r = run();
    assert.equal(r.status, 1);
    assert.deepEqual(starts(gitleaks), [['git', '--pre-commit', '--staged', '--no-banner', '--redact']]);
    assert.deepEqual(starts(node), []);
  });
  it('3. no node on PATH: exit 1, the line about Node.js', () => {
    recorder('gitleaks', 0);
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.out, /pre-commit: Node\.js 24 or later is not on PATH/);
  });
  it('4. node -e exits 1: exit 1, the line about Node.js, the command not started', () => {
    recorder('gitleaks', 0);
    const node = recorder('node', 0, 1);
    const r = run();
    assert.equal(r.status, 1);
    assert.match(r.out, /pre-commit: Node\.js 24 or later is not on PATH/);
    assert.deepEqual(starts(node).filter((args) => args[0] !== '-e'), []);
  });
  for (const missing of ['node_modules', 'legacy/spec-tools/node_modules']) {
    it(`5. ${missing} missing: exit 1, the line about the dependencies, the command not started`, () => {
      recorder('gitleaks', 0);
      const node = recorder('node', 0);
      rmSync(path.join(tree, missing), { recursive: true });
      const r = run();
      assert.equal(r.status, 1);
      assert.match(r.out, /pre-commit: the dependencies are not installed/);
      assert.deepEqual(starts(node).filter((args) => args[0] !== '-e'), []);
    });
  }
  for (const status of [0, 1]) {
    it(`6. everything present: node starts the command with two arguments and the hook exits with ${status}`, () => {
      recorder('gitleaks', 0);
      const node = recorder('node', status, 0);
      const r = run();
      assert.equal(r.status, status);
      assert.deepEqual(starts(node).at(-1), [`${path.join(tree, '.githooks')}/../tools/gate/src/cli.ts`, 'pre-commit']);
    });
  }
  it('7. SKIP_SECRET_SCAN=1: the line that it is not honoured is printed and gitleaks is started all the same', () => {
    const gitleaks = recorder('gitleaks', 0);
    recorder('node', 0, 0);
    const r = run({ SKIP_SECRET_SCAN: '1' });
    assert.match(r.out, /pre-commit: SKIP_SECRET_SCAN is not honoured/);
    assert.equal(starts(gitleaks).length, 1);
  });
});
