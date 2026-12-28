import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// The keys of a brief and a plan have one source, the schema of the gate; the two standards hold its tables. What a writer and a
// reviewer read before they start has a most, so that it does not grow again by one more sentence.
const root = fileURLToPath(new URL('../../', import.meta.url));
const common = 'docs/rules/process/common/';
const read = (file) => readFileSync(root + common + file, 'utf8');
const brief = read('standards/brief-writing.md');
const plan = read('standards/plan-writing.md');
const section = (text, name) => text.split(`\n### ${name}\n`)[1]?.split(/\n##+ /)[0] ?? '';
const size = (...texts) => [...texts.join('')].length;

test('each standard holds the table of its keys as the gate prints it', () => {
  const tables = execFileSync('node', ['tools/gate/src/cli.ts', 'keys'], { cwd: root, encoding: 'utf8' }).trim().split('\n\n');
  const held = [brief, plan].map((text) => /<!-- keys:start [^\n]*-->\n([^]*?)\n<!-- keys:end -->/.exec(text)?.[1]);
  assert.deepEqual(held, tables);
});

test('what is read before a brief or a plan is written or reviewed stays short', () => {
  const shared = [section(brief, '足りている時'), section(brief, 'review で言えること')];
  assert.ok(shared.every((text) => text !== ''));
  assert.ok(size(brief, read('playbooks/plan-work.md')) <= 6000, 'the writer of a brief');
  assert.ok(size(plan, ...shared) <= 5000, 'the writer and the reviewer of a plan');
  assert.ok(size(brief) <= 5000, 'the reviewer of a brief');
});
