/**
 * ARCH-FE-0001 and frontend-file-layout.md. Check ids come from the first column of
 * enforcement-matrix.md (matrix:) or the screen-spec-writing.md checks (verify:). ESLint のルール名は見ない。出典と決まりの意味の対応は review が見る。
 *
 * 落ちる入力の表
 * 見張り | 壊した入力 | 落ちる理由
 * 出典 | なし・無し、架空の PRIN・ADR・ARCH・file 名・path、番号の無い DECIDED・設計に無い R999999・§999、実在する出典の隣の ARCH-FAKE-9999 | 出典が 0 件、または該当する文書が無い
 * 内訳 | 行を移す・落とす・重ねる、欄を空にする | 表ごとの番号か欄が揃わない
 * 新しい決定 | 原則を消す・架空にする、理由を消す | 実在する原則と理由が揃わない
 * 検査の出典 | matrix:Z99・verify:S99・接頭辞の無い S3・未知の接頭辞・bogusTest | 対応する表の 1 列目に無い
 * 検査の対応 | FE-18 に matrix:S4、FE-11 に matrix:S7、FE-7 の片方を削除、余分な ID | 行ごとの期待集合と違う
 * 検査の範囲 | FE-4・FE-6 の一部、FE-26・FE-27 の全体から検査なしの印を消す | 未検査の範囲が分からない
 * 設計番号 | FE-26 に R37、設計の一覧から R97 を消す | gatePage の根拠が違う、または設計に無い
 * 置き場 | 可変部分の後ろを含む folder の誤記、構成の表だけでの部品・生成物の交換、規約の表だけでの部品・テストの交換、画面の隣と部品の隣の取り違え | 構成の表と置き場が違う
 * 印 | 目的・参照するもの・検査が無いものを除く各節(新しい節も含む)の表外に印の無い箇条書き(-、*、+、1.、1) ) を足す(「テストは必ず実 DB を使う。」など)、FE-99、架空の出典、原則か理由の無い NEW DECISION | 末尾の印かその根拠が欠ける
 * v3.0 | module の場所・unit の変更、unit の欠落・余分 | module-tree または指定の unit と違う
 * playbook・skill・台帳 | 節・手順(通常の文も)を足す、skill の題・description・末尾に同じ行で文を足す、本文・リンクを消す、行を未整備に戻す | 表題だけ・参照だけ・exists の条件を外れる
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const exemptSections = new Set(['## 目的', '## 参照するもの', '## 検査が無いもの']);
const designDecision = /^DECIDED \(v3 design, ([RPT]\d+)\)$/;
const moduleEntries = {
  'host-next': '`host-next`',
  runtime: '`runtime` の `./input`・`./markdown`',
  testkit: '`testkit` の `./screen`',
};
const moduleUnits = {
  spec: 'ui', lower: 'screens', rules: 'ui', targets: 'next',
  'host-next': null, runtime: null, testkit: null,
};

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

const ARCH = 'docs/rules/architecture/system/frontend/ARCH-FE-0001-frontend-structure.md';
const STANDARD = 'docs/rules/process/frontend/system/standards/conventions/frontend-file-layout.md';
const PLAYBOOK = 'docs/rules/process/frontend/system/playbooks/add-screen.md';
const SKILL = '.claude/skills/add-screen/SKILL.md';
const LEDGER = 'docs/rules/process/common/playbook-ledger.md';
const MODULE_TREE = 'arch/v3/module-tree.json';
const PRINCIPLES = 'docs/rules/principles/common';

/** The cells of one table row (`| a | b |`), trimmed. */
const cellsOf = (line) => line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

/** The rows (cells, no header and no rule line) of the first table that follows the first heading line that starts with `heading`. */
export function tableAfter(text, heading) {
  const lines = text.split('\n');
  const at = lines.findIndex((l) => l.startsWith(heading));
  if (at < 0) return null;
  let i = at + 1;
  while (i < lines.length && !lines[i].startsWith('|')) {
    if (/^#{1,6} /.test(lines[i])) return null;
    i += 1;
  }
  const rows = [];
  for (; i < lines.length && lines[i].startsWith('|'); i += 1) rows.push(cellsOf(lines[i]));
  return rows.slice(2);
}

const ticks = (cell) => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

const files = new Set(readdirSync(path.join(repoRoot, 'docs/rules'), { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) => path.relative(repoRoot, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')));
const documents = [...files].filter((file) => file.endsWith('.md'));

const SOURCED = ['FE-1', 'FE-2', 'FE-3', 'FE-4', 'FE-5', 'FE-6', 'FE-7', 'FE-13', 'FE-14', 'FE-15', 'FE-16', 'FE-17', 'FE-18',
  'FE-24', 'FE-25', 'FE-26', 'FE-27', 'FE-28', 'FE-29', 'FE-30', 'FE-31', 'FE-32'];
const FRESH = ['FE-8', 'FE-9', 'FE-10', 'FE-11', 'FE-12', 'FE-19', 'FE-20', 'FE-21', 'FE-22', 'FE-23'];
const MATRIX = 'docs/rules/process/backend/system/standards/conventions/enforcement/enforcement-matrix.md';

const SCREEN_SPEC = 'docs/rules/process/frontend/specification/standards/screen-spec-writing.md';

// Only numbered checks. Other checks (screenTest, generate:check, etc.) have no id.
const expectedChecks = {
  'FE-4': ['matrix:S3'],
  'FE-5': ['matrix:S4'],
  'FE-6': ['matrix:B8'],
  'FE-7': ['matrix:G1', 'matrix:G4'],
  'FE-11': ['verify:S7'],
  'FE-13': ['matrix:B1', 'matrix:B7'],
  'FE-14': ['matrix:B8'],
  'FE-18': ['matrix:S3'],
  'FE-21': ['matrix:B8'],
};
const partial = new Set(['FE-2', 'FE-4', 'FE-5', 'FE-6', 'FE-11', 'FE-29']);
const covered = new Set(['FE-1', 'FE-7', 'FE-13', 'FE-14', 'FE-18', 'FE-31', 'FE-32']);

function idsIn(dir, pattern) {
  return new Set(documents.filter((file) => file.startsWith(dir + '/'))
    .map((file) => pattern.exec(path.posix.basename(file))?.[1]).filter(Boolean));
}

const interfaces = read('arch/v3/interfaces.md');
const known = {
  principles: idsIn(PRINCIPLES, /^(PRIN-\d{4})-/),
  decisions: idsIn('docs/rules/decisions', /^(ADR-\d{4})-/),
  architecture: idsIn('docs/rules/architecture', /^(ARCH-(?:[A-Z]{2}-)*\d{4})-/),
  documents: new Set(documents.map((file) => path.posix.basename(file))),
  sections: new Set(Array.from(interfaces.matchAll(/^## (\d+)\. /gm), (m) => m[1])),
  design: new Set(interfaces.match(/\b[RPT]\d+\b/g)),
  checks: new Set([
    ...Array.from(read(MATRIX).matchAll(/^\|[ \t]*([A-Z]+\d+)[ \t]*\|/gm), (m) => 'matrix:' + m[1]),
    ...tableAfter(read(SCREEN_SPEC), '### 検証チェック').map(([id]) => 'verify:' + id),
  ]),
};

function sourceExists(token, catalog) {
  const section = /^arch\/v3\/interfaces\.md §(\d+)$/.exec(token);
  if (section) return catalog.sections.has(section[1]);
  const decision = designDecision.exec(token);
  if (decision) return catalog.design.has(decision[1]);
  if (token.endsWith('.md')) {
    if (!token.includes('/')) return catalog.documents.has(token);
    if (path.posix.isAbsolute(token) || token.split('/').includes('..')) return false;
    return ['docs/rules', ''].some((base) =>
      statSync(path.join(repoRoot, base, token), { throwIfNoEntry: false })?.isFile());
  }
  if (token.startsWith('ARCH-')) return catalog.architecture.has(token);
  return catalog.decisions.has(token) || catalog.principles.has(token);
}

// Only these references carry a descriptive locator after the document name.
const locators = new Map([
  ['ARCH-BE-0001', ['実装配置', '依存方向', 'E1/E3']],
  ['screen-spec-writing.md', ['先読みの線引き']],
  ['screen-test.md', ['配置・命名']],
]);

function sourceTokens(cell) {
  if (!cell || ['なし', '無し'].includes(cell)) return [];
  // The comma in DECIDED (v3 design, R97) belongs to the reference.
  return cell.split(/,(?![^()]*\))/).map((part) => {
    const token = part.trim();
    const [name, ...rest] = token.split(' ');
    return locators.get(name)?.includes(rest.join(' ')) ? name : token;
  });
}

// Match entire entries, including the captions used for checks without a number.
// Numbered ids are also checked against their source tables and the row's expected set.
const namedChecks = new Set(['verify S 群', 'screenTest', '`generate:check`', '手書きの宣言は verify']);
const checkForms = [
  /^(?:生成物は )?`generate:check`$/,
  /^(?:CSS の生値は |JSX の `style` 属性は )?matrix:[A-Z]+\d+(?:\(ESLint の `layer\/no-external-network`\))?$/,
  /^verify:[A-Z]+\d+$/,
  /^一部は検査なし: (?:関数の形|読み取り経路)。screenTest は描画結果を見る$/,
  /^一部は検査なし: matrix:[A-Z]+\d+ の `no-restricted-syntax` が見るのは `fetch` だけ$/,
  /^一部は検査なし: (?:拒否の葉の使い分け。直接呼びの禁止は |domain の型と値の区別。層の境界は )matrix:[A-Z]+\d+$/,
  /^一部は検査なし: 名前。(?:verify|matrix):[A-Z]+\d+(?: は `page\.tsx` と `route` の一致を見る)?$/,
  /^検査なし\((?:[^()]|\([^()]*\))+\)$/,
];

export function decisionFindings(sourced, fresh, catalog) {
  const out = [];
  function checkRows(rows, expected, width) {
    const ids = rows.map((r) => r[0]);
    for (const id of expected) if (!ids.includes(id)) out.push('missing ' + id);
    for (const [index, row] of rows.entries()) {
      const id = row[0];
      if (!expected.includes(id)) out.push('wrong table for ' + id);
      if (ids.indexOf(id) !== index) out.push('duplicate ' + id);
      if (row.length !== width || row.some((c) => !c.trim())) out.push(id + ': missing or empty cell');
      const cell = row.at(-1) ?? '';
      const checks = new Set(cell.match(/\b(?:\w+:)?[A-Z]+\d+\b/g) ?? []);
      for (const check of checks) {
        if (!catalog.checks.has(check)) out.push(id + ': unknown check ' + check);
      }
      for (const entry of cell.split('、')) {
        if (!namedChecks.has(entry) && !checkForms.some((form) => form.test(entry)) && !checks.has(entry)) {
          out.push(id + ': unknown check ' + entry);
        }
      }
      const wanted = expectedChecks[id] ?? [];
      if (checks.size !== wanted.length || wanted.some((check) => !checks.has(check))) {
        out.push(id + ': expected checks ' + wanted.join(', '));
      }
      if (!covered.has(id) && !(partial.has(id) ? /^一部は検査なし: .+/ : /^検査なし\(.+\)$/).test(cell)) {
        out.push(id + ': missing coverage note');
      }
    }
  }
  checkRows(sourced, SOURCED, 5);
  checkRows(fresh, FRESH, 6);
  for (const [id, , , source = ''] of sourced) {
    const tokens = sourceTokens(source);
    if (id === 'FE-26' && !tokens.includes('DECIDED (v3 design, R97)')) out.push(id + ': expected R97');
    if (!tokens.length) out.push(id + ': no source');
    for (const token of tokens) if (!sourceExists(token, catalog)) out.push(id + ': unknown source ' + token);
  }
  for (const [id, , , principles = ''] of fresh) {
    const ids = sourceTokens(principles);
    if (!ids.length) out.push(id + ': no principle');
    for (const p of ids) if (!catalog.principles.has(p)) out.push(id + ': unknown principle ' + p);
  }
  return out;
}

/** Keep all directory segments, including placeholders and globs, up to the file. */
export function foldersNamed(cell) {
  return new Set(ticks(cell).filter((t) => t.startsWith('app/src/'))
    .map((t) => t.slice(0, t.lastIndexOf('/'))));
}

// 規約の種類、構成の「持つもの」、両方で期待する folder。生成部品は規約だけが 1 行にまとめる。
const foldersByKind = [
  ['route の入口', 'route の入口', 'app/src/app/{route}'],
  ['画面の本体', '画面の本体', 'app/src/app/_screens'],
  ['1 つの route の画面だけ', 'その route の画面だけ', 'app/src/app/{route}/_components'],
  ['複数の route の画面', '複数の route の画面', 'app/src/app/_components'],
  ['再利用部品', '再利用部品', 'app/src/components'],
  ['画面をまたぐスタイル', '画面をまたぐ CSS Modules', 'app/src/app/_styles'],
  ['UI だけが使う小さな関数', 'UI だけが使う小さな関数', 'app/src/app/_lib'],
  ['Server Action', 'Server Action(ARCH-BE-0013)', 'app/src/app/_actions'],
  ['usecase の保存点', '保存点の Server Action', 'app/src/app/_actions/usecase/{name}'],
  ['画面の部品(生成)', '仕様から生成した画面の部品', 'app/src/app/_screens/generated'],
  ['画面の部品(生成)', '仕様から生成した部品', 'app/src/components/**/generated'],
  ['画面テスト', '画面テスト', 'app/src/app/__screens__'],
  ['通しテスト', '通しテスト', 'app/src/app/__tests__'],
  ['testid・画面の配線表・トークン', '`testids.ts` `screens.ts` `tokens.{css,ts}`', 'app/src/domain/generated'],
];

const adjacentByKind = [
  ['`src/components` の部品のスタイル', '部品の隣'],
  ['画面固有のスタイル', 'その画面の隣'],
  ['部品の単体テスト', '部品の隣'],
];

const placement = 'どの種類のファイルをどこに置くか';
function checkPlacement(places, layout) {
  const folders = (rows, column) => new Set(rows.flatMap((r) => [...foldersNamed(r[column])]));
  const expected = folders(places, 0);
  assert.ok(expected.size);
  // The layout expands two directories that the architecture lists by their roots.
  expected.add('app/src/components/{group}');
  expected.delete('app/src/app/_actions');
  expected.add('app/src/app/_actions/{entity}');
  assert.deepEqual(folders(layout, 1), expected);
  function locationOf(kind) {
    const rows = layout.filter(([label]) => label.includes(kind));
    assert.equal(rows.length, 1, kind);
    return rows[0][1];
  }
  const byLabel = new Map();
  for (const [kind, description, folder] of foldersByKind) {
    const rows = places.filter(([, contents]) => contents.includes(description));
    assert.equal(rows.length, 1, description);
    assert.deepEqual(foldersNamed(rows[0][0]), new Set([folder]), description);
    if (!byLabel.has(kind)) byLabel.set(kind, new Set());
    const required = byLabel.get(kind);
    required.add(kind === 'Server Action' ? folder + '/{entity}' : folder);
    if (kind === '再利用部品') required.add(folder + '/{group}');
  }
  for (const [kind, required] of byLabel) {
    assert.deepEqual(foldersNamed(locationOf(kind)), required, kind);
  }
  for (const [kind, neighbor] of adjacentByKind) {
    assert.ok(locationOf(kind).startsWith(neighbor), kind);
  }
}

const rowsNamed = (text) => (text.match(/^\| FE-\d+ \|/gm) ?? []).length;

function checkMarks(text, ids, catalog) {
  for (const id of text.match(/(?<![\w-])FE-\d+\b/g) ?? []) assert.ok(ids.has(id), id);
  let section;
  let fenced = false;
  let previousBullet = false;
  for (const line of text.split('\n')) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    if (fenced) continue;
    if (/^#{1,2} /.test(line)) section = line.trimEnd();
    if (exemptSections.has(section)) continue;
    const bullet = /^\s*(?:[-*+]|\d+[.)])\s+/.test(line);
    assert.ok(bullet || !/^\s+\S/.test(line), 'continuation line: ' + line);
    assert.ok(bullet || !previousBullet || !line.trim() || /^(\||#)/.test(line), 'lazy continuation: ' + line);
    previousBullet = bullet;
    if (!bullet) continue;
    assert.match(line.trimEnd(), /〔[^〔〕]+〕$/, line);
    for (const mark of line.match(/〔[^〔〕]*〕/g) ?? []) {
      const value = mark.slice(1, -1);
      if (ids.has(value)) continue;
      const source = /^出典: (.+)$/.exec(value);
      if (source) {
        assert.ok(sourceExists(source[1], catalog), mark);
        continue;
      }
      const decision = /^NEW DECISION: (PRIN-\d{4}): (.+)$/.exec(value);
      assert.ok(decision && catalog.principles.has(decision[1]) && decision[2].trim(), mark);
    }
  }
}

const arch = read(ARCH);
const standard = read(STANDARD);
const sourced = tableAfter(arch, '### 出典のある決まり');
const fresh = tableAfter(arch, '### 新しい決定');
const ids = new Set([...sourced, ...fresh].map((r) => r[0]));

describe('ARCH-FE-0001: the decisions', () => {
  it('covers every number once, in its own table, with real sources and check ids', () => {
    const all = [...SOURCED, ...FRESH];
    assert.deepEqual(all.sort(), Array.from({ length: all.length }, (_, i) => 'FE-' + (i + 1)).sort());
    assert.deepEqual(decisionFindings(sourced, fresh, known), []);
    assert.equal(rowsNamed(arch), sourced.length + fresh.length, 'a rule row stands outside the two tables');
    assert.equal(rowsNamed(arch + '\n\n| FE-99 | MUST | x | fake.md | bogusTest |\n'), sourced.length + fresh.length + 1);
  });

  it('rejects a missing, duplicate or moved row even with the right cells', () => {
    const [id, level, rule, , check] = sourced[0];
    const moved = [id, level, rule, 'PRIN-0001', '理由', check];
    assert.ok(decisionFindings(sourced.slice(1), [...fresh, moved], known).includes('wrong table for ' + id));
    assert.ok(decisionFindings(sourced, fresh.slice(0, -1), known).includes('missing FE-23'));
    assert.ok(decisionFindings([...sourced, sourced[0]], fresh, known).includes('duplicate ' + id));
  });

  function changed(rows, column, value) {
    const copy = structuredClone(rows);
    copy[0][column] = value;
    return rows === sourced ? decisionFindings(copy, fresh, known) : decisionFindings(sourced, copy, known);
  }

  it('requires a source and resolves every token even beside a real source', () => {
    for (const empty of ['なし', '無し']) assert.deepEqual(changed(sourced, 3, empty), ['FE-1: no source']);
    for (const token of ['fake.md', 'missing/screen-test.md', 'DECIDED (v3 design, R)', 'DECIDED (v3 design, X37)',
      'DECIDED (v3 design, R999999)', 'PRIN-00050', 'ADR-9999', 'ARCH-BE-9999', 'ARCH-FAKE-9999', 'unknown', 'arch/v3/interfaces.md §999']) {
      assert.deepEqual(changed(sourced, 3, 'PRIN-0001, ' + token), ['FE-1: unknown source ' + token]);
    }
  });

  it('accepts paths from either root and numbered design decisions', () => {
    for (const source of [STANDARD, STANDARD.slice('docs/rules/'.length), 'arch/v3/interfaces.md', 'arch/v3/interfaces.md §23',
      'DECIDED (v3 design, R37)', 'DECIDED (v3 design, P2)', 'DECIDED (v3 design, T5)']) {
      assert.deepEqual(changed(sourced, 3, source), []);
    }
  });

  it('rejects missing principles, unknown principles and blank cells', () => {
    assert.deepEqual(changed(fresh, 3, '無し'), ['FE-8: no principle']);
    assert.deepEqual(changed(fresh, 3, 'PRIN-9999'), ['FE-8: unknown principle PRIN-9999']);
    assert.deepEqual(changed(fresh, 4, ' '), ['FE-8: missing or empty cell']);
  });

  function changeCell(id, value, column = -1) {
    const rows = structuredClone([sourced, fresh]);
    const row = rows.flat().find(([key]) => key === id);
    row[column === -1 ? row.length - 1 : column] = value;
    return decisionFindings(...rows, known);
  }

  it('requires the gatePage decision and resolves R97 against the design', () => {
    assert.deepEqual(changeCell('FE-26', 'DECIDED (v3 design, R37)', 3), ['FE-26: expected R97']);
    const design = new Set(known.design);
    design.delete('R97');
    assert.ok(decisionFindings(sourced, fresh, { ...known, design })
      .includes('FE-26: unknown source DECIDED (v3 design, R97)'));
  });

  it('rejects unknown check ids in either table', () => {
    for (const token of ['matrix:Z99', 'verify:S99', 'S3', 'other:S3', 'ABC999', 'bogusTest']) {
      assert.ok(changeCell('FE-18', 'matrix:S3、' + token).includes('FE-18: unknown check ' + token));
    }
    assert.ok(changeCell('FE-8', '検査なし(ZZ99)').includes('FE-8: unknown check ZZ99'));
  });

  it('rejects real but unrelated, missing and extra checks', () => {
    for (const [id, cell] of [
      ['FE-18', 'matrix:S4'], ['FE-11', '一部は検査なし: 名前。matrix:S7'],
      ['FE-7', 'matrix:G1'], ['FE-7', 'matrix:G1、matrix:G4、matrix:G2'],
    ]) {
      assert.deepEqual(changeCell(id, cell), [id + ': expected checks ' + expectedChecks[id].join(', ')]);
    }
  });

  it('requires the scope of missing checks', () => {
    for (const [id, cell] of [
      ['FE-4', 'matrix:S3'], ['FE-6', 'matrix:B8'], ['FE-26', '設計上の検査'], ['FE-27', '設計上の検査'],
    ]) {
      assert.ok(changeCell(id, cell).includes(id + ': missing coverage note'));
    }
  });
});

describe('the standard and the architecture document agree', () => {
  const places = tableAfter(arch, '## 構成');
  const layout = tableAfter(standard, '## ' + placement);
  it('matches the folders, keeping the route segment', () => checkPlacement(places, layout));
  it('rejects a typo and a route component in the shared folder', () => {
    for (const folder of ['_componentz', '_components']) {
      const broken = standard.replace('{route}/_components/', folder + '/');
      assert.throws(() => checkPlacement(places, tableAfter(broken, '## ' + placement)), assert.AssertionError);
    }
  });

  it('rejects extra directories after a variable segment', () => {
    for (const key of ['entity', 'aggregate']) {
      const broken = standard.replace('_actions/{entity}/', '_actions/{' + key + '}/wrong/');
      assert.throws(() => checkPlacement(places, tableAfter(broken, '## ' + placement)), assert.AssertionError);
    }
  });

  it('rejects exchanging the two component folders even when the set stays the same', () => {
    const swapped = layout.map(([label, folder]) => [label, folder.replace(
      /app\/(?:\{route\}\/)?_components\//, (name) => name.includes('{route}') ? 'app/_components/' : 'app/{route}/_components/',
    )]);
    assert.throws(() => checkPlacement(places, swapped), assert.AssertionError);
  });

  it('rejects swaps in the architecture alone, including the two generated folders', () => {
    for (const [first, second] of [
      ['その route の画面だけ', '複数の route の画面'],
      ['仕様から生成した画面の部品', '仕様から生成した部品'],
      ['route の入口', '画面の本体'],
    ]) {
      const swapped = structuredClone(places);
      const row = (description) => swapped.find(([, contents]) => contents.includes(description));
      const a = row(first);
      const b = row(second);
      [a[0], b[0]] = [b[0], a[0]];
      assert.throws(() => checkPlacement(swapped, layout), assert.AssertionError);
    }
  });

  it('rejects exchanged screen and integration test folders', () => {
    const swapped = layout.map(([label, folder]) => [label, folder.replace(
      /__(screens|tests)__/, (_, name) => name === 'screens' ? '__tests__' : '__screens__',
    )]);
    assert.throws(() => checkPlacement(places, swapped), assert.AssertionError);
  });

  it('rejects screen-specific CSS next to a component', () => {
    const broken = layout.map(([label, folder]) => [label, folder.replace('その画面の隣', '部品の隣')]);
    assert.throws(() => checkPlacement(places, broken), assert.AssertionError);
  });

  it('requires marks on every bullet outside the three exempt sections and tables', () => {
    const text = standard + '\n## 追加の節\n| 項目 |\n|---|\n| - 表の説明。 |\n';
    checkMarks(text, ids, known);
    for (const [heading] of text.matchAll(/^## .+$/gm)) {
      if (['## 目的', '## 参照するもの', '## 検査が無いもの'].includes(heading)) {
        checkMarks(text.replace(heading, heading + '\n- 説明。\n'), ids, known);
        continue;
      }
      for (const bullet of ['- 表の説明。', '* 規則。', '+ 規則。', '1. 規則。', '1) 出典なし。', '- テストは必ず実 DB を使う。']) {
        const fixture = text.replace(heading, heading + '\n' + bullet + '\n');
        assert.throws(() => checkMarks(fixture, ids, known), assert.AssertionError, heading + ' ' + bullet);
      }
    }
  });

  it('resolves every FE reference and the marks on rule bullets', () => checkMarks(standard, ids, known));
  it('accepts real ADR and PRIN sources and rejects an invalid mark beside a valid one', () => {
    const marked = standard.replace('〔FE-23〕', '〔出典: ADR-0006〕〔出典: PRIN-0001〕');
    checkMarks(marked, ids, known);
    assert.throws(() => checkMarks(marked.replace('ADR-0006〕', 'ADR-9999〕'), ids, known), assert.AssertionError);
  });
  for (const bad of ['', '〔FE-99〕', '〔出典: ADR-9999〕', '〔出典: fake.md〕', '〔出典: missing/screen-test.md〕', '〔NEW DECISION: 理由〕',
    '〔NEW DECISION: PRIN-9999: 理由〕', '〔NEW DECISION: PRIN-0003:〕', '〔NEW DECISION: PRIN-0003:  〕']) {
    it('rejects ' + (bad || 'a missing mark in each section'), () => {
      for (const title of [placement, '名前', '画面の関数の形', '部品の決まり', 'わざと壊す観点(画面を足したときの自己レビュー)']) {
        const heading = '## ' + title + '\n';
        const fixture = standard.replace(heading, heading + '- 値を確認する。' + bad + '\n');
        assert.throws(() => checkMarks(fixture, ids, known), assert.AssertionError);
      }
    });
  }
});

function checkModules(rows, tree) {
  assert.ok(rows && rows.length > 0);
  assert.deepEqual(rows.map((r) => ticks(r[0])[0]), Object.keys(moduleUnits));
  for (const r of rows) {
    assert.ok(r.slice(0, 3).every((c) => c.length > 0), `${r[0]}: empty cell`);
    const [name] = ticks(r[0]);
    const mod = tree.modules.find((m) => m.name === name);
    assert.ok(mod, `module ${name}`);
    assert.deepEqual(ticks(r[1]), [mod.dir], `${name}: directory`);
    const unit = moduleUnits[name];
    if (unit === null) {
      assert.equal(r[0], moduleEntries[name]);
    } else {
      assert.equal(r[0], '`' + name + '` の unit `' + unit + '`');
      assert.ok(mod.units.includes(unit), `${name}: unit ${unit}`);
    }
  }
}

const bodyOf = (text) => text.split('\n---\n').slice(1).join('\n---\n').trim();
const resolveLink = (file, link) => path.posix.normalize(path.posix.join(path.posix.dirname(file), link));

function checkPlaybook(text) {
  assert.match(bodyOf(text), /^# [^\n]+$/);
}

const skillPointer = 'この skill は手順も規則も持たない。従う手順は playbook [add-screen.md](../../../docs/rules/process/frontend/system/playbooks/add-screen.md) で、台帳 [playbook-ledger.md](../../../docs/rules/process/common/playbook-ledger.md) の「画面を 1 枚足す」の行から引く。playbook と食い違ったら playbook が正である。';

function checkSkill(text, files) {
  const front = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(front, 'frontmatter');
  assert.deepEqual(front[1].split('\n'), [
    'name: add-screen',
    'description: 画面を 1 枚追加する。手順は playbook add-screen が持つ。「画面を作りたい」「この操作を UI から起こせるようにしたい」ときに使う。',
  ]);
  const lines = bodyOf(text).split('\n').filter((line) => line.trim());
  assert.equal(lines.length, 2);
  const [title, body] = lines;
  assert.equal(title, '# 画面を 1 枚追加する');
  assert.equal(body, skillPointer);
  const links = [...body.matchAll(/\]\(([^)#\s]+)\)/g)].map((m) => resolveLink(SKILL, m[1]));
  assert.ok(links.includes(PLAYBOOK) && links.includes(LEDGER));
  for (const link of links) assert.ok(files.has(link), link);
}

function checkLedger(text) {
  const row = text.split('\n').find((l) => l.startsWith('| 画面を 1 枚足す |'));
  assert.ok(row, 'row');
  const cells = cellsOf(row);
  assert.equal(cells[2], 'exists');
  const link = /\]\(([^)]+)\)/.exec(cells[1])?.[1];
  assert.ok(link, 'link');
  assert.equal(resolveLink(LEDGER, link), PLAYBOOK);
}

describe('v3.0 and the procedure', () => {
  const tree = JSON.parse(read(MODULE_TREE));
  const rows = tableAfter(arch, '#### v3.0 に在るもの');
  const playbook = read(PLAYBOOK);
  const skill = read(SKILL);
  const ledger = read(LEDGER);

  it('matches the seven modules and their units against the module tree', () => {
    checkModules(rows, tree);
    for (const [row, column, value] of [
      [0, 0, '`spec` の unit `missing`'], [0, 1, '`compiler/missing`'],
      [0, 0, '`spec`'], [1, 0, '`lower` の unit `schema`'],
      [4, 0, '`host-next` の unit `ui`'],
    ]) {
      const broken = structuredClone(rows);
      broken[row][column] = value;
      assert.throws(() => checkModules(broken, tree), assert.AssertionError);
    }
  });
  it('allows only the title in the playbook body', () => {
    checkPlaybook(playbook);
    assert.throws(() => checkPlaybook(playbook + '\n## 手順'), assert.AssertionError);
  });
  it('keeps the skill a pointer to the playbook and ledger', () => {
    checkSkill(skill, files);
    for (const broken of [
      skill.replace('# 画面を 1 枚追加する', '# 画面を 1 枚追加する。先に実装を書く。'),
      skill.replace('description: ', 'description: 先に実装を書く。'),
      skill.trimEnd() + '先に仕様を書く。',
      skill + '\n- 手順',
      skill + '\n先に仕様を書く。',
      skill.trimEnd().split('\n').slice(0, -1).join('\n'),
      skill.replace(/\[add-screen.md\]\([^)]+\)/, 'playbook'),
      skill.replace(/\[playbook-ledger.md\]\([^)]+\)/, '台帳'),
    ]) {
      assert.throws(() => checkSkill(broken, files), assert.AssertionError);
    }
  });
  it('requires an exists row pointing to the playbook', () => {
    checkLedger(ledger);
    const broken = ledger.replace(/^(\| 画面を 1 枚足す \|.*?\| )exists/m, '$1to-be-written');
    assert.throws(() => checkLedger(broken), assert.AssertionError);
  });
});
