/**
 * Document test of the playbook ledger (ADR-0022; rules in docs/rules/process/common/playbook-ledger.md, "台帳の決まり").
 *
 * The ledger is the one entry to the playbooks and sits at a path that never moves. It is checked in both directions against
 * the playbook files: every playbook under a playbook root (a directory named `playbooks` below docs/rules; its direct `.md`
 * children except README.md and template files) has exactly one row; an `exists` row links to such a file; a `to-be-written`
 * row names a path that does not exist yet, inside a playbook root, with a non-empty scope; no situation, path or file name
 * appears twice; no `.md` sits in a subdirectory of a root. The `interim` column (the written document followed until the
 * playbook exists) is filled only on `to-be-written` rows and is read strictly: sources joined by `・`, each a Markdown link
 * with an optional `の「heading」`, nothing else; each link resolves and each named heading is a heading of that file.
 * The table runs from its header to the next heading; a blank line between rows is an error.
 * The checks are pure functions over a parsed table and lists of files, so the same functions run on this repository's ledger
 * and on small tables that must fail.
 * The entry files are checked too: AGENTS.md is the one entry (it links to the ledger and holds the routing heading), CLAUDE.md only
 * points to it, and every relative link of the two resolves.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const LEDGER = 'docs/rules/process/common/playbook-ledger.md';
const HEADER = ['situation', 'playbook', 'status', 'scope', 'interim'];
const STATUSES = new Set(['exists', 'to-be-written']);
const SOURCE = /\[[^\]]+\]\(([^)\s]+)\)(?:\s*の「([^」]+)」)?/y;

/** Splits an interim cell into sources (link, optional heading), or returns null when anything else is in it. */
function parseInterim(cell) {
  const out = [];
  let i = 0;
  for (;;) {
    SOURCE.lastIndex = i;
    const m = SOURCE.exec(cell);
    if (!m) return null;
    out.push({ rel: m[1], section: m[2] });
    i = SOURCE.lastIndex;
    if (i === cell.length) return out;
    if (cell[i] !== '・') return null;
    i += 1;
  }
}

/** Every playbook root (directories named `playbooks` below docs/rules), as repo-relative paths. */
function playbookRoots(root) {
  const found = [];
  const walk = (rel) => {
    for (const entry of readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const child = path.posix.join(rel, entry.name);
      if (entry.name === 'playbooks') found.push(child);
      walk(child);
    }
  };
  walk('docs/rules');
  return found.sort();
}

const isTemplate = (name) => name === 'template.md' || /^template\..+\.md$/.test(name);

/** Playbook files of the roots and `.md` files in their subdirectories, as repo-relative paths. */
function scanRoots(root, roots) {
  const files = [];
  const nested = [];
  const walkNested = (rel) => {
    for (const e of readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const child = path.posix.join(rel, e.name);
      if (e.isDirectory()) walkNested(child);
      else if (e.name.endsWith('.md')) nested.push(child);
    }
  };
  for (const dir of roots) {
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const child = path.posix.join(dir, e.name);
      if (e.isDirectory()) {
        if (!roots.includes(child)) walkNested(child);
      } else if (e.name.endsWith('.md') && e.name !== 'README.md' && !isTemplate(e.name)) files.push(child);
    }
  }
  return { files: files.sort(), nested: nested.sort() };
}

/**
 * The rows of the table after the heading `### 台帳`, read up to the next heading. Throws when the table, its header or its
 * separator is not as fixed, or when a blank line or other text splits the rows.
 */
function parseLedger(text) {
  const lines = text.split('\n');
  const start = lines.indexOf('### 台帳');
  if (start < 0) throw new Error('heading "### 台帳" not found');
  let end = lines.findIndex((l, i) => i > start && /^#{1,6} /.test(l));
  if (end < 0) end = lines.length;
  const region = lines.slice(start + 1, end);
  const first = region.findIndex((l) => l.startsWith('|'));
  if (first < 0) throw new Error('no table under "### 台帳"');
  let last = first;
  while (last + 1 < region.length && region[last + 1].startsWith('|')) last += 1;
  if (region.slice(last + 1).some((l) => l.trim() !== '')) throw new Error('the table must run to the next heading without a blank line or text between rows');
  const table = region.slice(first, last + 1);
  const cells = (line) => line.slice(1, line.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim());
  const [header, separator, ...rows] = table;
  if (JSON.stringify(cells(header)) !== JSON.stringify(HEADER)) throw new Error(`header must be ${HEADER.join(' | ')}`);
  if (!separator || !/^\|(\s*-+\s*\|)+$/.test(separator) || cells(separator).length !== HEADER.length) throw new Error('separator row missing');
  return rows.map((line) => {
    const c = cells(line);
    const [situation, playbook, status, scope, interim] = c;
    return { situation, playbook, status, scope, interim: interim ?? '', cellCount: c.length, line };
  });
}

/**
 * Checks parsed rows against the playbook files. `exists(p)` answers whether a repo-relative path exists; `headings(p)`
 * returns the heading texts of a repo-relative Markdown file. Returns a list of problems (empty when the ledger holds).
 */
function checkLedger(rows, { files, nested = [], roots, exists, headings }) {
  const problems = [];
  const ledgerDir = path.posix.dirname(LEDGER);
  const seen = { situation: new Set(), path: new Set(), stem: new Set() };
  const note = (kind, key) => {
    if (seen[kind].has(key)) problems.push(`duplicate ${kind} "${key}"`);
    seen[kind].add(key);
  };
  const inRoot = (p) => roots.includes(path.posix.dirname(p));
  for (const row of rows) {
    if (row.cellCount !== HEADER.length) problems.push(`row must have ${HEADER.length} cells: ${row.line}`);
    if (!row.situation) problems.push(`row without a situation: ${row.line}`);
    if (!STATUSES.has(row.status)) problems.push(`unknown status "${row.status}": ${row.line}`);
    const link = /^\[[^\]]+\]\(([^)]+)\)$/.exec(row.playbook);
    const code = /^`([^`]+)`$/.exec(row.playbook);
    let target = null;
    if (row.status === 'exists') {
      if (!link) problems.push(`an exists row must link to its playbook: ${row.line}`);
      else {
        target = path.posix.normalize(path.posix.join(ledgerDir, link[1]));
        if (!files.includes(target)) problems.push(`exists row does not name a playbook file under a playbook root: ${target}`);
      }
      if (row.interim) problems.push(`interim is only for to-be-written rows: ${row.line}`);
    } else if (row.status === 'to-be-written') {
      if (!code) problems.push(`a to-be-written row must give its path as code: ${row.line}`);
      else {
        target = path.posix.normalize(code[1]);
        if (exists(target)) problems.push(`to-be-written row names a file that exists (make the row exists): ${target}`);
        if (!inRoot(target)) problems.push(`to-be-written row names a path outside the playbook roots: ${target}`);
      }
      if (!row.scope) problems.push(`a to-be-written row needs a scope line: ${row.line}`);
    }
    if (row.interim) {
      const sources = parseInterim(row.interim);
      if (sources === null) problems.push(`interim must be links with an optional の「heading」, joined by ・: "${row.interim}"`);
      for (const { rel, section } of sources ?? []) {
        const source = path.posix.normalize(path.posix.join(ledgerDir, rel));
        if (!exists(source)) problems.push(`interim source does not exist: ${source}`);
        else if (section !== undefined && !headings(source).includes(section)) problems.push(`interim section 「${section}」 is not a heading of ${source}`);
      }
    }
    note('situation', row.situation);
    if (target !== null) {
      note('path', target);
      note('stem', path.posix.basename(target, '.md'));
    }
  }
  for (const file of files) {
    if (!seen.path.has(file)) problems.push(`playbook without a ledger row: ${file}`);
  }
  for (const file of nested) problems.push(`a .md file in a subdirectory of a playbook root: ${file}`);
  return problems;
}

const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');
const existsRel = (rel) => existsSync(path.join(repoRoot, rel));
const headingsRel = (rel) => [...read(rel).matchAll(/^#{1,6} (.+?)\s*$/gm)].map((m) => m[1]);

describe("this repository's playbook ledger", () => {
  const roots = playbookRoots(repoRoot);
  const { files, nested } = scanRoots(repoRoot, roots);

  it('sits at its fixed path', () => {
    assert.ok(existsRel(LEDGER), `${LEDGER} must exist; its path never moves (ADR-0022)`);
  });

  it('has one row per playbook, and every row is an existing playbook or a to-be-written path with a scope', () => {
    assert.deepEqual(checkLedger(parseLedger(read(LEDGER)), { files, nested, roots, exists: existsRel, headings: headingsRel }), []);
  });

  it('finds the playbook roots it is meant to cover', () => {
    for (const dir of ['docs/rules/meta/playbooks', 'docs/rules/process/common/playbooks', 'docs/rules/process/common/specification/playbooks']) {
      assert.ok(roots.includes(dir), `${dir} is a playbook root`);
    }
    assert.ok(files.includes('docs/rules/process/common/playbooks/no-procedure.md'));
  });

  it('keeps playbook templates free of H2 sections where they exist (a structured playbook holds its contents in front matter)', () => {
    for (const dir of roots) {
      const template = path.posix.join(dir, 'template.md');
      if (!existsRel(template)) continue;
      assert.doesNotMatch(read(template), /^## /m, `${template} must not have H2 sections`);
    }
  });

  it('leaves the prose playbooks of the specification folder under the old template (no H2-less template there yet)', () => {
    assert.ok(!existsRel('docs/rules/process/common/specification/playbooks/template.md'));
  });

  it('is linked from AGENTS.md, whose routing heading is exactly as written', () => {
    const agents = read('AGENTS.md');
    assert.ok(agents.includes(`](${LEDGER})`), `AGENTS.md links to ${LEDGER}`);
    assert.ok(agents.split('\n').includes('## タスク種別ごとのルーティング(必読の文書)'), 'AGENTS.md has the routing heading');
  });

  it('has a CLAUDE.md that only points to AGENTS.md', () => {
    const text = read('CLAUDE.md');
    const lines = text.split('\n');
    assert.ok(text.includes('](AGENTS.md)'), 'CLAUDE.md links to AGENTS.md');
    assert.equal(lines.filter((l) => l === '@AGENTS.md').length, 1, 'one line reads the entry into the tool');
    assert.equal(lines.filter((l) => l.startsWith('## ')).length, 0, 'CLAUDE.md has no section');
    assert.ok(text.replace(/\n$/, '').split('\n').length <= 10, 'CLAUDE.md has at most 10 lines');
  });

  it('has only links that resolve in the two entry files', () => {
    for (const entry of ['AGENTS.md', 'CLAUDE.md']) {
      for (const m of read(entry).matchAll(/\]\(([^)\s]+)\)/g)) {
        const target = m[1].split('#')[0];
        if (target === '' || /^https?:/.test(target)) continue;
        assert.ok(existsSync(path.join(repoRoot, target)), `${entry} links to ${target}, which does not exist`);
      }
    }
  });
});

describe('the checks refuse a broken ledger', () => {
  const roots = ['docs/rules/process/common/playbooks', 'docs/rules/meta/playbooks'];
  const files = ['docs/rules/process/common/playbooks/a.md'];
  const flow = 'docs/rules/process/common/flow.md';
  const exists = (p) => files.includes(p) || p === flow;
  const headings = (p) => (p === flow ? ['review', 'merge の条件'] : []);
  const head = ['### 台帳', '', '| situation | playbook | status | scope | interim |', '|---|---|---|---|---|'];
  const table = (...rows) => [...head, ...rows, '', '### 台帳の決まり'].join('\n');
  const run = (...rows) => checkLedger(parseLedger(table(...rows)), { files, roots, exists, headings });
  const good = '| A をする | [a.md](./playbooks/a.md) | exists | a |  |';
  const tbw = (interim) => run(good, `| B をする | \`docs/rules/process/common/playbooks/b.md\` | to-be-written | b | ${interim} |`).join('\n');

  it('passes a ledger that holds, with and without interim, with or without a space before の', () => {
    assert.deepEqual(run(good), []);
    assert.equal(tbw('[flow.md](./flow.md) の「review」・[flow.md](./flow.md)の「merge の条件」'), '');
    assert.equal(tbw(''), '');
  });

  it('names a playbook file without a row', () => {
    assert.match(run().join('\n'), /playbook without a ledger row: .*a\.md/);
  });

  it('refuses a .md in a subdirectory of a playbook root', () => {
    const problems = checkLedger(parseLedger(table(good)), { files, nested: ['docs/rules/process/common/playbooks/old/x.md'], roots, exists, headings });
    assert.match(problems.join('\n'), /a \.md file in a subdirectory of a playbook root/);
  });

  it('refuses an exists row whose file is missing', () => {
    assert.match(run(good, '| B をする | [b.md](./playbooks/b.md) | exists | b |  |').join('\n'), /exists row does not name a playbook file/);
  });

  it('refuses a to-be-written row without a scope, outside the roots, or naming an existing file', () => {
    assert.match(run(good, '| B をする | `docs/rules/process/common/playbooks/b.md` | to-be-written |  |  |').join('\n'), /needs a scope line/);
    assert.match(run(good, '| B をする | `docs/rules/process/common/b.md` | to-be-written | b |  |').join('\n'), /outside the playbook roots/);
    assert.match(run('| A をする | `docs/rules/process/common/playbooks/a.md` | to-be-written | a |  |').join('\n'), /names a file that exists/);
  });

  it('refuses duplicates, unknown statuses and rows with a missing cell', () => {
    assert.match(run(good, '| A をする | `docs/rules/process/common/playbooks/b.md` | to-be-written | b |  |').join('\n'), /duplicate situation/);
    assert.match(run(good, '| B をする | [a.md](./playbooks/a.md) | exists | a |  |').join('\n'), /duplicate path/);
    assert.match(run(good, '| B をする | `docs/rules/meta/playbooks/a.md` | to-be-written | b |  |').join('\n'), /duplicate stem/);
    assert.match(run(good, '| B をする | `docs/rules/process/common/playbooks/b.md` | planned | b |  |').join('\n'), /unknown status/);
    assert.match(run(good, '| B をする | `docs/rules/process/common/playbooks/b.md` | to-be-written | b |').join('\n'), /must have 5 cells/);
  });

  it('refuses interim on an exists row', () => {
    assert.match(run('| A をする | [a.md](./playbooks/a.md) | exists | a | [flow.md](./flow.md) |').join('\n'), /interim is only for to-be-written rows/);
  });

  it('refuses an interim that does not resolve, names a missing heading, or carries other text', () => {
    assert.match(tbw('[gone.md](./gone.md)'), /interim source does not exist/);
    assert.match(tbw('[flow.md](./flow.md) の「merge」'), /is not a heading of/);
    assert.match(tbw('development-flow の review'), /must be links/);
    assert.match(tbw('[flow.md](./flow.md) の「review」(この repository)'), /must be links/);
    assert.match(tbw('[flow.md](./flow.md)、[flow.md](./flow.md)'), /must be links/);
    assert.match(tbw('[flow.md](./flow.md) ・'), /must be links/);
  });

  it('refuses a table whose header is not the fixed one, or whose rows are split by a blank line', () => {
    assert.throws(() => parseLedger(['### 台帳', '', '| 事態 | playbook | status | scope | interim |', '|---|---|---|---|---|'].join('\n')), /header must be/);
    assert.throws(() => parseLedger([...head, good, '', good, '### 次'].join('\n')), /without a blank line or text between rows/);
    assert.throws(() => parseLedger([...head, good, 'text', '### 次'].join('\n')), /without a blank line or text between rows/);
  });
});

// A plain YAML scalar is cut at " #" and split at ": ". Free text in a playbook's front matter must be quoted,
// or a reader gets half a sentence or a mapping where the schema says a string.
function unquotedHazards(text) {
  const end = text.indexOf('\n---', 4);
  const out = [];
  if (!text.startsWith('---\n') || end < 0) return out;
  text.slice(4, end).split('\n').forEach((line, i) => {
    // A tab reads like a space to YAML (it cuts before '#' and splits after ':'); front matter here has none.
    if (line.includes('\t')) { out.push(`line ${i + 2}: tab`); return; }
    const m = /^\s*(?:- )?(?:[A-Za-z_][A-Za-z0-9_]*:)?\s*(.*)$/.exec(line);
    let value = m ? m[1] : '';
    if (/^- [A-Za-z_][A-Za-z0-9_]*: /.test(line.trim())) value = line.trim().replace(/^- [A-Za-z_][A-Za-z0-9_]*: /, '');
    if (value === '' || /^["'\[{|>]/.test(value)) return;
    if (/[ \t]#/.test(value) || /:[ \t]/.test(value) || /:$/.test(value)) out.push(`line ${i + 2}: ${line.trim()}`);
  });
  return out;
}

describe('playbook front matter: free text is quoted', () => {
  it('no playbook or playbook template under a playbooks root has a plain value that YAML would cut or split', () => {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
    const bad = [];
    for (const dir of playbookRoots(root)) {
      for (const name of readdirSync(path.join(root, dir))) {
        if (!name.endsWith('.md')) continue;
        const rel = path.join(dir, name);
        for (const h of unquotedHazards(readFileSync(path.join(root, rel), 'utf8'))) bad.push(`${rel} ${h}`);
      }
    }
    assert.deepEqual(bad, []);
  });
  it('the check fires on a cut value, a split value, and passes quoted ones', () => {
    assert.equal(unquotedHazards('---\nrecord_in_pr:\n  - PR の ## Procedure に書く\n---\n').length, 1);
    assert.equal(unquotedHazards('---\nread_first:\n  - a.md の「product: x」\n---\n').length, 1);
    assert.equal(unquotedHazards('---\nsteps:\n  - id: stop\n    do: a: b\n---\n').length, 1);
    assert.equal(unquotedHazards('---\nrecord_in_pr:\n  - x\t#y\n---\n').length, 1);
    assert.equal(unquotedHazards('---\nread_first:\n  - x:\ty\n---\n').length, 1);
    assert.equal(unquotedHazards('---\nrecord_in_pr:\n  - "PR の ## Procedure に書く"\nnorms: [PRIN-0012, PRIN-0004]\nsteps:\n  - id: stop\n    do: 止まる\n---\n').length, 0);
  });
});
