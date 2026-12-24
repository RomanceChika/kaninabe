import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

// ST-122: the rules of the light brief, of the kinds of an answer and of the stop after three rounds have one owner each,
// and the documents that state them agree.
const root = new URL('../../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');
const common = 'docs/rules/process/common/';
const brief = read(common + 'standards/brief-writing.md');
const flow = read(common + 'development-flow.md');
const bullet = (text, name) => text.split('\n').find((line) => line.startsWith('- **' + name + '。**')) ?? '';
const section = (text, name) => text.split('\n### ' + name + '\n')[1]?.split('\n### ')[0] ?? '';

test('brief-writing.md has one section for the light form with its four items', () => {
  const light = section(brief, '軽い形');
  assert.deepEqual([...light.matchAll(/^\| ([0-9]+ [^|]+?) \|/gm)].map((m) => m[1]), ['1 Goal', '4 Scope', '8 Done when', '12 Stops']);
  for (const part of ['同じことを 2 つの項目に書かない', '例外は書けない', '差分だけを読んで', 'standard に足す', 'light form']) {
    assert.ok(light.includes(part), part);
  }
});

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
  for (const part of ['brief の round と実装の PR の round', '直すものが残った往復だけ', '4 回目を頼まず', 'byte 数', 'strategist']) {
    assert.ok(stop.includes(part), part);
  }
  for (const file of ['playbooks/review.md', 'playbooks/plan-work.md']) {
    assert.ok(read(common + file).includes('「収束しないとき。」'), file);
  }
});

test('the ledger of findings closes the two rows of this change and has the row of the record place', () => {
  const rows = read(common + 'finding-ledger.md').split('\n').filter((l) => l.startsWith('| '))
    .map((l) => l.split('|').map((c) => c.trim()));
  const row = (start) => rows.find((r) => r[1].startsWith(start)) ?? [];
  assert.match(row('brief の項目どうしが食い違い')[4], /brief-writing\.md.*「軽い形」/);
  assert.equal(row('PR の本文が、変更の中身を')[3], 'S0-2d-1');
  assert.match(row('PR の本文が、変更の中身を')[4], /development-flow\.md.*「review」/);
  assert.equal(row('brief が記録の置き場にした場所')[2], 'ST-130');
  assert.ok(bullet(flow, 'PR の本文の変更の説明').includes('最後の head'));
});

test('each limit that no check sees has a file of its own', () => {
  for (const name of ['confirmation-question-replies-not-checked', 'three-round-stop-not-checked',
    'diff-only-brief-reading-not-checked', 'light-form-choice-not-checked', 'added-brief-lines-pass-without-reviewer-b']) {
    const file = 'docs/known-gaps/' + name + '.md';
    assert.ok(existsSync(new URL(file, root)), file);
    assert.match(read(file), /^# .+\n/);
  }
});
