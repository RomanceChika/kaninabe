/** Document test of ARCH-0003 and the standards and procedure that apply it.
 * Folder names and check ids can be compared mechanically. Review judges their meaning. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { statSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => readFileSync(path.join(repoRoot, file), 'utf8');
const arch = 'docs/rules/architecture/system/common/ARCH-0003-kaninabe-repository-structure.md';
const common = 'docs/rules/process/common/';
const keys = ['doc_type', 'scope', 'norms', 'decisions'];
const documents = [
  [arch, [...keys, 'id']],
  [common + 'standards/module-structure.md', keys],
  [common + 'standards/test-structure.md', keys],
  [common + 'playbooks/add-module.md', [...keys, 'purpose', 'applies_when', 'read_first', 'steps', 'stop_conditions', 'record_in_pr']],
];

function layout(text) {
  const table = text.match(/^### 根の directory\n\n(?:\|.*\n)+/m);
  assert.ok(table, 'missing layout table');
  const rows = table[0].trimEnd().split('\n').filter((line) => line.startsWith('|'));
  return rows.slice(2).map((line) => {
    const cell = line.split('|')[1].trim();
    assert.match(cell, /^`[^/`]+\/`$/, line);
    return cell.slice(1, -2);
  });
}

function citations(text) {
  return Array.from(text.matchAll(/(?:\bcheck|\[検査):\s*`?([^\s`\]]+)/g), (m) => m[1]);
}
const isPath = (name) => name.includes('/');
const checkIds = (text) => citations(text).filter((name) => !isPath(name));
const checkPaths = (text) => citations(text).filter(isPath);

describe('ARCH-0003', () => {
  it('names existing directories and covers every tracked top-level directory', () => {
    const names = layout(read(arch));
    assert.equal(new Set(names).size, names.length, 'duplicate layout row');
    const files = execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', maxBuffer: 1 << 28 });
    const dirs = new Set(files.split('\0').filter((p) => p.includes('/')).map((p) => p.split('/')[0]));
    for (const name of names) assert.ok(dirs.has(name), 'not a tracked top-level directory: ' + name);
    for (const dir of dirs) assert.ok(names.includes(dir), 'tracked but not in the layout table: ' + dir);
  });

  it('reads both citation forms, splits ids from paths and skips gaps', () => {
    const text = '[check: a] [検査: b] [未検査: known-gaps] [検査: t/a.test.ts]';
    assert.deepEqual(checkIds(text), ['a', 'b']);
    assert.deepEqual(checkPaths(text), ['t/a.test.ts']);
  });

  it('names test paths that exist', () => {
    for (const [file] of documents) {
      for (const name of checkPaths(read(file))) assert.ok(statSync(path.join(repoRoot, name)).isFile(), file + ': ' + name);
    }
  });

  it('resolves check ids against the check rows', () => {
    const rows = read('tools/checks.table.ts').matchAll(/^\s*\{\s*id:\s*"([^"]+)"/gm);
    const ids = new Set(Array.from(rows, (m) => m[1]));
    assert.ok(checkIds(read(arch)).length > 0);
    for (const [file] of documents) {
      for (const id of checkIds(read(file))) assert.ok(ids.has(id), file + ': ' + id);
    }
  });

  for (const [file, required] of documents) {
    it('has the front matter of its layer in ' + file, () => {
      const match = read(file).match(/^---\n([\s\S]*?)\n---\n/);
      assert.ok(match, file);
      const fields = match[1].split('\n').filter((line) => /^[a-z_]+:/.test(line)).map((line) => line.split(':')[0]);
      for (const key of required) assert.ok(fields.includes(key), key);
      assert.match(match[1], /^scope: common$/m);
      if (file === arch) assert.match(match[1], /^id: ARCH-0003$/m);
    });
  }
});
