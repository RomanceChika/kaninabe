/**
 * Document test of the direction between playbooks and standards (rules: docs/rules/meta/standards/subcategory_policy.md,
 * "重複を避けるルール"; reason: docs/rules/decisions/common/ADR-0002-legal-structure-documentation.md, the dated note).
 *
 * A standard says what is right; a playbook is the procedure that carries it out. So a structured playbook names the
 * standard it carries out, and a standard never depends on a playbook file. This test checks, and nothing more:
 *   names-standard  a structured playbook's `read_first` holds the path of a standard document of the tree;
 *   prose-closed    the prose playbooks are exactly the closed list PROSE (a new playbook is written in the structured form);
 *   no-playbook-link  no Markdown link of a standard document resolves to a playbook file;
 *   pending-live    every entry of the two pending lists is still needed.
 * It does not judge whether the steps carry out the standard named, and it does not find a mention that is not a link
 * (review does; known-gaps.md says so). The rules are pure functions over a list of { path, text } and the lists they use,
 * so the same functions run on the real tree and on small lists that must fail.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const SPEC_PB = 'docs/rules/process/common/specification/playbooks/';
const COMMON_PB = 'docs/rules/process/common/playbooks/';

/** Prose playbooks that wait for a rewrite. An entry goes when its file is rewritten in the structured form. */
const PROSE = ['domain-spec-change.md', 'dsl-extension-triage.md', 'human-review-guide.md', 'system-spec-route.md'].map((n) => SPEC_PB + n);
/** Structured playbooks that name no standard document, because their rules sit in development-flow.md until it is split.
 *  An entry goes when the playbook names a standard document. */
const PENDING_PLAYBOOKS = ['defective-release-cleanup.md', 'move-pin.md', 'no-procedure.md', 'review.md'].map((n) => COMMON_PB + n);
/** Standards that link to dsl-extension-triage.md, which still holds rules they rely on. An entry goes when the standard
 *  no longer links to that playbook. */
const TRIAGE = SPEC_PB + 'dsl-extension-triage.md';
const PENDING_LINKS = [
  'docs/rules/meta/standards/doc_types.md',
  'docs/rules/meta/standards/placement_policy.md',
  'docs/rules/process/backend/specification/standards/action-spec-writing.md',
  'docs/rules/process/common/specification/standards/domain-spec-writing.md',
  'docs/rules/process/common/specification/standards/term-ledger-writing.md',
  'docs/rules/process/frontend/specification/standards/usecase-spec-writing.md',
].map((doc) => [doc, TRIAGE]);

const base = (p) => path.posix.basename(p);
const isTemplate = (p) => base(p) === 'template.md' || /^template\..+\.md$/.test(base(p));
const isPlaybook = (p) => base(path.posix.dirname(p)) === 'playbooks' && base(p) !== 'README.md' && !isTemplate(p);
const isStandard = (p) => p.split('/').slice(0, -1).includes('standards') && base(p) !== 'README.md' && !isTemplate(p);

/** The front matter: between a first line that is exactly `---` and the next such line; null when there is none. */
function frontMatter(text) {
  const lines = text.split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  return end < 0 ? null : lines.slice(1, end);
}

const isStructured = (text) => (frontMatter(text) ?? []).some((l) => l.startsWith('steps:'));

/** The paths of the `read_first` entries (the value up to the first ` の「`). */
function readFirstPaths(text) {
  const out = [];
  let on = false;
  for (const line of frontMatter(text) ?? []) {
    if (line === 'read_first:') { on = true; continue; }
    if (!on) continue;
    const m = /^ {2}- (.*)$/.exec(line);
    if (m) {
      let v = m[1];
      if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) v = v.slice(1, -1);
      out.push(v.split(' の「')[0]);
    } else if (line.length > 0 && line[0] !== ' ') on = false;
  }
  return out;
}

/** The files a document links to by an inline link (front matter included, code included), resolved against its directory. */
function linkTargets(file) {
  const out = [];
  for (const m of file.text.matchAll(/\]\( *<?([^\s>)]+)/g)) {
    const target = m[1].split('#')[0];
    if (target === '' || /^[A-Za-z]+:/.test(target)) continue;
    out.push(path.posix.normalize(path.posix.join(path.posix.dirname(file.path), target)));
  }
  return out;
}

const problem = (rule, file, message) => `${rule}: ${file}: ${message}`;

function namesStandard(files, pendingPlaybooks) {
  const standards = new Set(files.filter((f) => isStandard(f.path)).map((f) => f.path));
  return files
    .filter((f) => isPlaybook(f.path) && isStructured(f.text) && !pendingPlaybooks.includes(f.path))
    .filter((f) => !readFirstPaths(f.text).some((p) => standards.has(p)))
    .map((f) => problem('names-standard', f.path, 'read_first names no standard document of docs/rules'));
}

function proseClosed(files, prose) {
  const out = files
    .filter((f) => isPlaybook(f.path) && !isStructured(f.text) && !prose.includes(f.path))
    .map((f) => problem('prose-closed', f.path, 'a prose playbook that is not on the list (write it in the structured form)'));
  for (const p of prose) {
    const f = files.find((x) => x.path === p);
    if (f === undefined) out.push(problem('prose-closed', p, 'listed as prose but not in the tree (take it off the list)'));
    else if (isStructured(f.text)) out.push(problem('prose-closed', p, 'listed as prose but structured (take it off the list)'));
  }
  return out;
}

function noPlaybookLink(files, pendingLinks) {
  const playbooks = new Set(files.filter((f) => isPlaybook(f.path)).map((f) => f.path));
  const out = [];
  for (const f of files.filter((x) => isStandard(x.path))) {
    for (const target of new Set(linkTargets(f))) {
      if (playbooks.has(target) && !pendingLinks.some(([d, p]) => d === f.path && p === target)) {
        out.push(problem('no-playbook-link', f.path, `links to the playbook file ${target}`));
      }
    }
  }
  return out;
}

function pendingLive(files, pendingPlaybooks, pendingLinks) {
  const standards = new Set(files.filter((f) => isStandard(f.path)).map((f) => f.path));
  const out = [];
  for (const p of pendingPlaybooks) {
    const f = files.find((x) => x.path === p);
    if (f === undefined || !isPlaybook(p) || !isStructured(f.text)) out.push(problem('pending-live', p, 'not a structured playbook file of the tree (take it off the list)'));
    else if (readFirstPaths(f.text).some((x) => standards.has(x))) out.push(problem('pending-live', p, 'names a standard document now (take it off the list)'));
  }
  for (const [doc, pb] of pendingLinks) {
    const f = files.find((x) => x.path === doc);
    if (f === undefined || !linkTargets(f).includes(pb)) out.push(problem('pending-live', doc, `holds no link to ${pb} (take the pair off the list)`));
  }
  return out;
}

function readTree() {
  const out = [];
  const walk = (rel) => {
    for (const e of readdirSync(path.join(repoRoot, rel), { withFileTypes: true })) {
      const child = path.posix.join(rel, e.name);
      if (e.isDirectory()) walk(child);
      else if (e.name.endsWith('.md')) out.push({ path: child, text: readFileSync(path.join(repoRoot, child), 'utf8') });
    }
  };
  walk('docs/rules');
  return out;
}

const STD = 'docs/rules/meta/standards/x.md';
const PB = 'docs/rules/meta/playbooks/p.md';
const structuredPb = (readFirst) => `---\nread_first:\n${readFirst.map((r) => `  - ${r}`).join('\n')}\nsteps:\n  - id: a\n---\n\n# p\n`;
const doc = (p, text = '# x\n') => ({ path: p, text });
const only = (list, rule, file) => {
  assert.equal(list.length, 1, list.join('\n'));
  assert.ok(list[0].startsWith(`${rule}: ${file}: `), list[0]);
};

describe('the real tree', () => {
  const files = readTree();
  it('is read in full', () => {
    assert.ok(files.filter((f) => isPlaybook(f.path)).length >= 12, 'fewer than 12 playbook files');
    assert.ok(files.filter((f) => isStandard(f.path)).length >= 50, 'fewer than 50 standard documents');
  });
  it('names-standard has no problem', () => assert.deepEqual(namesStandard(files, PENDING_PLAYBOOKS), []));
  it('prose-closed has no problem', () => assert.deepEqual(proseClosed(files, PROSE), []));
  it('no-playbook-link has no problem', () => assert.deepEqual(noPlaybookLink(files, PENDING_LINKS), []));
  it('pending-live has no problem', () => assert.deepEqual(pendingLive(files, PENDING_PLAYBOOKS, PENDING_LINKS), []));
});

describe('names-standard', () => {
  const tree = (pb) => [doc(STD), doc('docs/rules/meta/other/o.md'), doc('docs/rules/meta/standards/README.md'), doc('docs/rules/meta/standards/template.md'), doc('docs/rules/meta/standards/sub/deep/y.md'), pb];
  const fails = (readFirst) => namesStandard(tree(doc(PB, structuredPb(readFirst))), []);
  it('fails: only an id', () => only(fails(['PRIN-0012']), 'names-standard', PB));
  it('fails: a path outside a standards directory', () => only(fails(['docs/rules/meta/other/o.md']), 'names-standard', PB));
  it('fails: a path under standards that is not in the tree', () => only(fails(['docs/rules/meta/standards/missing.md']), 'names-standard', PB));
  it('fails: the README of a standards directory', () => only(fails(['docs/rules/meta/standards/README.md']), 'names-standard', PB));
  it('fails: a template of a standards directory', () => only(fails(['docs/rules/meta/standards/template.md']), 'names-standard', PB));
  it('passes: a quoted entry with a heading', () => assert.deepEqual(fails([`"${STD} の「節」"`]), []));
  it('passes: an unquoted bare path', () => assert.deepEqual(fails([STD]), []));
  it('passes: a standard two directories below standards', () => assert.deepEqual(fails(['docs/rules/meta/standards/sub/deep/y.md']), []));
});

describe('prose-closed', () => {
  const prose = doc(PB, '---\nread_first:\n  - x\n---\n\n# p\n\n## A\n');
  it('fails: a prose playbook that is not listed', () => only(proseClosed([prose], []), 'prose-closed', PB));
  it('fails: a listed file that is structured', () => only(proseClosed([doc(PB, structuredPb(['x']))], [PB]), 'prose-closed', PB));
  it('fails: a listed file that is not in the tree', () => only(proseClosed([], [PB]), 'prose-closed', PB));
  it('passes: a listed prose playbook', () => assert.deepEqual(proseClosed([prose], [PB]), []));
});

describe('no-playbook-link', () => {
  const link = (text, from = STD) => noPlaybookLink([doc(from, text), doc(PB, structuredPb(['x']))], []);
  const rel = '../playbooks/p.md';
  it('fails: a relative link', () => only(link(`[a](${rel})`), 'no-playbook-link', STD));
  it('fails: with a fragment', () => only(link(`[a](${rel}#h)`), 'no-playbook-link', STD));
  it('fails: with a title after the target', () => only(link(`[a](${rel} "t")`), 'no-playbook-link', STD));
  it('fails: with the target in angle brackets', () => only(link(`[a](<${rel}>)`), 'no-playbook-link', STD));
  it('fails: inside a code span', () => only(link(`\`[a](${rel})\``), 'no-playbook-link', STD));
  it('fails: two directories below standards', () => only(link('[a](../../../playbooks/p.md)', 'docs/rules/meta/standards/sub/deep/z.md'), 'no-playbook-link', 'docs/rules/meta/standards/sub/deep/z.md'));
  it('fails: in the front matter', () => only(link(`---\nx: [a](${rel})\n---\n`), 'no-playbook-link', STD));
  it('passes: the README of a standards directory', () => assert.deepEqual(link(`[a](${rel})`, 'docs/rules/meta/standards/README.md'), []));
  it('passes: a template', () => assert.deepEqual(link(`[a](${rel})`, 'docs/rules/meta/standards/template.md'), []));
  it('passes: the README or the template of a playbooks directory', () => assert.deepEqual(
    noPlaybookLink([doc(STD, '[a](../playbooks/README.md) [b](../playbooks/template.md)'), doc('docs/rules/meta/playbooks/README.md'), doc('docs/rules/meta/playbooks/template.md')], []), []));
  it('passes: a document outside every standards directory', () => assert.deepEqual(link(`[a](${rel})`, 'docs/rules/meta/other/z.md'), []));
  it('passes: a link with a scheme whose text ends in a playbook name', () => assert.deepEqual(link('[a](https://example.org/docs/rules/meta/playbooks/p.md)'), []));
  it('passes: a pair that is on the list', () => assert.deepEqual(noPlaybookLink([doc(STD, `[a](${rel})`), doc(PB, structuredPb(['x']))], [[STD, PB]]), []));
});

describe('pending-live', () => {
  const pb = (readFirst) => doc(PB, structuredPb(readFirst));
  it('fails: a listed playbook that names a standard document', () => only(pendingLive([doc(STD), pb([STD])], [PB], []), 'pending-live', PB));
  it('fails: a listed playbook that is not in the tree', () => only(pendingLive([], [PB], []), 'pending-live', PB));
  it('fails: a listed playbook that is prose', () => only(pendingLive([doc(PB, '# p\n')], [PB], []), 'pending-live', PB));
  it('fails: a listed pair whose document holds no such link', () => only(pendingLive([doc(STD), pb(['x'])], [], [[STD, PB]]), 'pending-live', STD));
  it('passes: a needed entry', () => assert.deepEqual(pendingLive([doc(STD, '[a](../playbooks/p.md)'), pb(['x'])], [PB], [[STD, PB]]), []));
});
