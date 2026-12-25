import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const common = new URL('../../docs/rules/process/common/', import.meta.url);
const read = (file) => readFileSync(new URL(file, common), 'utf8');
const standard = new URL('standards/review-viewpoints.md', common);
const text = read(standard);
const rows = text.split('\n').filter((line) => line.startsWith('| ')).slice(1);

test('the standard has the four sections of its template in order', () => {
  const headings = (source) => source.match(/^## .+$/gm);
  assert.deepEqual(headings(text), headings(read('standards/template.md')));
});

test('the mapping starts with ordinary changes and architecture extensions', () => {
  assert.ok(text.includes('差分が `docs/rules/architecture/**` または `docs/rules/principles/**` に触れるか、ARCH または PRIN の文書を新設・削除するか、その文書自身の id を振り直す場合は「architecture 自体を拡張する変更」とする。それ以外は「通常の変更」とする。たとえば、process の文書の `norms:` に既存の id への参照を足すだけなら「通常の変更」である。'));
  assert.match(rows[0], /^\| 通常の変更 \| .*architecture\/README\.md.*ARCH-\d+/);
  assert.ok(rows[0].includes('[process](../../README.md)'));
  assert.match(rows[1], /^\| architecture 自体を拡張する変更 \| .*principles\/common\/README\.md.*PRIN-\d+/);
});

test('the AI configuration row points to the code review standard', () => {
  const row = rows.find((line) => line.startsWith('| AI tool '));
  assert.ok(row?.includes('](./ai-tool-config.md)') && row.includes('code として'));
});

test('adopted viewpoints keep their rows and targets', () => {
  const pointsTo = (label, ...targets) => {
    const row = rows.find((line) => line.startsWith('| ' + label + ' | '));
    assert.ok(row, label);
    for (const target of targets) assert.ok(row.includes(target), label + ' → ' + target);
  };
  pointsTo('検査器・生成器', '](./test-structure.md)', '](../tooling/standards/scripts-code-quality.md)');
  pointsTo('SQL・権限・RLS', '](./security-viewpoints.md)', '「権限・SQL・RLS を見るとき」', '「観点の一覧」');
  pointsTo('CI・開発の流れ・基準の path の一覧・走査から外す一覧',
    '](../development-flow.md)', '「検査の段」', '「merge の条件」', '「基準の commit の記録」', '「security」', '](./push-and-merge.md)');
  pointsTo('pin の移動', '「pin の PR は別の種類である」');
  pointsTo('`.github/**`', '`permissions`');
  pointsTo('手順の宣言', '](../playbook-ledger.md)');
  pointsTo('proof の直し', '「CI が赤で直したとき」');
  pointsTo('基準の改訂', '「基準の commit の記録」の「記録のあとで基準を直すとき」', 'known gaps に書く');
  pointsTo('仕様と test', '「仕様・test・実装の関係」');
  pointsTo('product の差分', '「product の差分」');
  pointsTo('framework の snapshot', '「framework の snapshot」');
  pointsTo('順序のある値と比べる条件', '「境界」');
  pointsTo('ガードの比較演算子の変異', '](../../backend/specification/standards/guarantee-spec-writing.md)');
  pointsTo('ガードの比較演算子の変異', '「変異の目録」');
  pointsTo('手書きの実装', '「test が仕様と矛盾して見えたとき」');
  pointsTo('指摘の仕分け', '「指摘の仕分け」');
  pointsTo('指摘の仕分け', '](../finding-ledger.md)');
  const flow = read('development-flow.md');
  assert.ok(flow.includes('**test が仕様と矛盾して見えたとき。**'));
  assert.ok(flow.includes('**順序のある値と比べる条件。**'));
  assert.match(read('../backend/specification/standards/guarantee-spec-writing.md'), /^### 変異の目録/m);
  assert.match(read('specification/standards/domain-spec-writing.md'), /^### 順序のある比較の境界の行/m);
  const section = (name) => text.split('\n### ' + name + '\n')[1]?.split('\n##')[0] ?? '';
  assert.match(section('product の差分'), /生成物/);
  assert.match(section('framework の snapshot'), /1 件ずつ/);
  assert.match(section('境界'), /^- .*届かない値は reviewer がその理由を確かめる/m);
  assert.match(section('境界'), /^- .*`boundaries`.*domain-spec-writing\.md.*「順序のある比較の境界の行」/m);
  const findings = section('指摘の仕分け');
  assert.match(findings, /team-organisation\.md/);
  assert.match(findings, /、採用、不採用とその根拠、別件としての起票/);
  assert.match(section('implementer の自己 review'), /採用済み・規範未整備.*`REVIEW\.md`/);
});

test('the security viewpoints standard keeps its sections and the targets moved from the row', () => {
  const security = new URL('standards/security-viewpoints.md', common);
  const body = read(security);
  const headings = (source) => source.match(/^## .+$/gm);
  assert.deepEqual(headings(body), headings(read('standards/template.md')));
  for (const name of ['観点の一覧', '権限・SQL・RLS を見るとき', 'design book が持つ決まり', '足りない観点の候補']) {
    assert.ok(body.includes('\n### ' + name + '\n'), name);
  }
  const section = body.split('\n### 権限・SQL・RLS を見るとき\n')[1]?.split('\n###')[0] ?? '';
  for (const target of ['](../../backend/system/standards/conventions/enforcement/enforcement-matrix.md)',
    '](../../../architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md)',
    '](../../backend/system/standards/conventions/server-actions.md)']) {
    assert.ok(section.includes(target), target);
  }
  assert.ok(section.includes('アクセス規則'));
  assert.equal((body.match(/^\d+\. \*\*/gm) ?? []).length, 11);
  for (const [, path] of body.matchAll(/\]\((\.\.?\/[^)#]+)\)/g)) {
    assert.ok(read(new URL(path, security)).length, path);
  }
});

test('local links in the standard resolve to files', () => {
  for (const [, path] of text.matchAll(/\]\((\.\.?\/[^)#]+)\)/g)) {
    assert.ok(read(new URL(path, standard)).length, path);
  }
});

test('both indexes, the review procedure and the flow point to the standard', () => {
  for (const file of ['README.md', 'standards/README.md', 'development-flow.md']) {
    const links = [...read(file).matchAll(/\]\(([^)]+)\)/g)];
    const hits = links.filter(([, path]) => new URL(path, new URL(file, common)).href === standard.href);
    assert.ok(hits.length > 0, file);
    if (file.endsWith('README.md')) assert.equal(hits.length, 1, file);
  }
  const review = read('development-flow.md').split('\n### review\n')[1].split('\n##')[0];
  assert.match(review, /^- .*何を重点的に見てもらうか.*\]\(\.\/standards\/review-viewpoints\.md\)/m);
  const playbook = read('playbooks/review.md');
  const flow = read('development-flow.md');
  const link = '](./standards/review-viewpoints.md) の';
  for (const name of ['`.github/**`', '「手順の宣言」', '「指摘の仕分け」', '「proof の直し」',
    '「基準の改訂」', '「仕様と test」', '「手書きの実装」', '「順序のある値と比べる条件」',
    '「product の差分」', '「framework の snapshot」']) {
    assert.ok(flow.includes(link + name) || flow.includes(link + ' ' + name), name);
  }
  const path = 'docs/rules/process/common/standards/review-viewpoints.md';
  assert.ok(playbook.includes(path + ' の「指摘の仕分け」'));
  assert.ok(playbook.includes(path + ' の「proof の直し」'));
  assert.ok(playbook.split('read_first:')[1].split('\nsteps:')[0].includes(path));
  assert.ok(playbook.split('  - id: prepare\n')[1].split('\n    done_when:')[0].includes(path));
});


// ST-108: one row of the table turns the viewpoint to the goal and the scope of the brief of the unit.
const briefRows = () => text.split('\n').flatMap((line) => /^\| ([^|]*brief[^|]*) \|/.exec(line)?.[1] ?? []);

test('the table has one row for the goal and the scope of the brief, and it is named where a review is asked for', () => {
  const [name, ...more] = briefRows();
  assert.ok(name && more.length === 0, 'exactly one row whose first column names the brief');
  for (const file of ['playbooks/review.md', 'development-flow.md', 'playbooks/plan-work.md']) {
    const asks = read(file).split('\n').filter((line) => line.includes('何を確かめてほしいか'));
    assert.ok(asks.some((line) => line.includes(name)), file);
  }
});

test('the row looks at the purpose and the scope of a brief round, at the change in a full and an intent round, and at the explanation-only versions', () => {
  const row = rows.find((line) => line.startsWith('| ' + briefRows()[0] + ' | ')) ?? '';
  for (const part of ['`brief`', '`full`', '`intent`', '目的と範囲の過不足', 'goal と範囲に合う', '`from`', '説明だけ', '先に']) {
    assert.ok(row.includes(part), part);
  }
  assert.ok(row.includes('](./brief-writing.md)'));
});

test('the standard does not point to brief-writing.md as the place of review points of a unit', () => {
  assert.ok(!text.includes('review points'));
  assert.ok(!/review points/i.test(text.split('## 関連ドキュメント')[1] ?? ''));
});

test('brief-writing.md asks the new form for nine items, keeps Facts optional, and names the playbook without writing its steps', () => {
  const standard = read('standards/brief-writing.md');
  assert.ok(standard.includes('Goal・Base・Read・Scope・Procedure・Done when・Left to the implementer・Not in this unit・Stops の 9 つ'));
  assert.ok(standard.includes('Facts は持ってもよく'));
  assert.match(standard, /\| 6 Procedure \|[^\n]*名指[^\n]*手順は書かない/);
  assert.ok(standard.includes('新形で書き始める'));
  assert.ok(!/\| 5 Commits \|/.test(standard));
  assert.ok(!/\| 9 Review points \|/.test(standard));
  assert.ok(!standard.includes('項目 9 に確かめることとして書く'));
});

test('brief-writing.md gives the kind and the number of the conditions of item 8, with the two fixed conditions of the scope', () => {
  const standard = read('standards/brief-writing.md');
  assert.match(standard, /1 つの条件は、項目 1 の 1 つの文を判定/);
  assert.match(standard, /取得や実行の失敗が合格にならない/);
  assert.match(standard, /tool が判定できる結果/);
  assert.match(standard, /固定の枠/);
  assert.match(standard, /push する head[^\n]*最後の head[^\n]*項目 4/);
});

test('the step write of plan-work asks for the headings that brief-writing.md asks of the new form', () => {
  const playbook = read('playbooks/plan-work.md');
  const write = playbook.split('  - id: write\n')[1].split('\n  - id: chain')[0];
  assert.ok(!write.includes('12 行'));
  assert.ok(write.includes('新形'));
  assert.ok(write.includes('Facts'));
});
