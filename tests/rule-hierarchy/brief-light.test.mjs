import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

// ST-122: the rules of the kinds of an answer and of the stop after three rounds have one owner each,
// and the documents that state them agree.
const root = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const common = 'docs/rules/process/common/';
const flow = read(common + 'development-flow.md');
const bullet = (text, name) => text.split('\n').find((line) => line.startsWith('- **' + name + '。**')) ?? '';

test('the kinds of an answer are stated in development-flow.md, and AGENTS.md names them', () => {
  const kinds = bullet(flow, '答えの種類');
  const agents = read('AGENTS.md').split('## Review guidelines')[1];
  for (const part of ['直すもの', '確認質問', '気づき', '【重大】', '【普通】', '【細かい】']) {
    assert.ok(kinds.includes(part), part);
    assert.ok(agents.includes(part), part);
  }
  assert.ok(agents.includes('「答えの種類。」'));
  assert.ok(!flow.includes('重さが【細かい】の指摘だけが残った答えも `findings`'));
});

test('the stop after three rounds is stated once, and the playbooks that stop name its place', () => {
  const stop = bullet(flow, '収束しないとき');
  for (const part of ['brief の round と実装の PR の round', '直すものが残った往復だけ', '4 回目を頼まず', 'strategist']) {
    assert.ok(stop.includes(part), part);
  }
  for (const file of ['playbooks/review.md']) {
    assert.ok(read(common + file).includes('「収束しないとき。」'), file);
  }
});

test('the ledger of findings closes the row of this change and has the row of the record place', () => {
  const rows = read(common + 'finding-ledger.md').split('\n').filter((l) => l.startsWith('| '))
    .map((l) => l.split('|').map((c) => c.trim()));
  const row = (start) => rows.find((r) => r[1].startsWith(start)) ?? [];
  assert.equal(row('PR の本文が、変更の中身を')[3], 'S0-2d-1');
  assert.match(row('PR の本文が、変更の中身を')[4], /development-flow\.md.*「review」/);
  assert.equal(row('brief が記録の置き場にした場所')[2], 'ST-130');
  assert.ok(bullet(flow, 'PR の本文の変更の説明').includes('最後の head'));
});

test('each limit that no check sees has a file of its own', () => {
  for (const name of ['confirmation-question-replies-not-checked', 'three-round-stop-not-checked']) {
    const file = 'docs/known-gaps/' + name + '.md';
    assert.ok(existsSync(new URL(file, root)), file);
    assert.match(read(file), /^# .+\n/);
  }
});

// The steps that carry the scan command among their own checks. A step that names the rule in prose only
// (the request of pr-to-merge.md) is not here.
const SCANNED_STEPS = {
  'plan-work.md': ['review'],
  'pr-to-merge.md': ['draft'],
  'work-flow.md': ['brief', 'split', 'plan-review', 'close'],
};
// A step starts at its `  - id: ` line. A command counts only as a check (`- command: ` under done_when).
const stepsOf = (file) => read(common + 'playbooks/' + file).split('\n---\n')[0].split('\n  - id: ').slice(1)
  .map((text) => ({ id: text.split('\n')[0].trim(), scans: scansIn(text.split('\n    done_when:\n')[1] ?? '') }));
const scansIn = (checks) => checks.split('\n')
  .filter((line) => line.startsWith('      - command: ') && line.includes('scan-pr-text.sh'))
  .map((line) => JSON.parse(line.replace('      - command: ', '')));

test('each listed step has the scan among its own checks, and no other step does', () => {
  const files = readdirSync(new URL(common + 'playbooks/', root)).filter((file) => file !== 'README.md');
  const found = files.map((file) => [file, stepsOf(file).filter((step) => step.scans.length > 0).map((step) => step.id)]);
  assert.deepEqual(Object.fromEntries(found.filter(([, steps]) => steps.length > 0)), SCANNED_STEPS);
});

test('the scan before a post stops without a word to look for, in every step that has it', (t) => {
  const commands = Object.keys(SCANNED_STEPS).flatMap((file) => stepsOf(file).flatMap((step) => step.scans));
  assert.ok(commands.length > 0);
  const dir = mkdtempSync(path.join(tmpdir(), 'scan-'));
  t.after(() => rmSync(dir, { recursive: true }));
  const files = { words: 'zzword\n', empty: '', comments: '# a\n\n', scoped: '@docs/ zzword\n', clean: 'plain\n', hit: 'has zzword\n' };
  for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, name), text);
  for (const command of commands) {
    const passes = (list, text) => spawnSync('/bin/sh', ['-c', command.replaceAll('<語の一覧の file>', path.join(dir, list))
      .replace(/<[^<>]*file>/, path.join(dir, text))], { cwd: fileURLToPath(root) }).status === 0;
    assert.ok(passes('words', 'clean'), command);
    assert.ok(!passes('words', 'hit'), `a word of the list: ${command}`);
    for (const list of ['empty', 'comments', 'scoped', 'absent']) assert.ok(!passes(list, 'clean'), `${list}: ${command}`);
  }
});
