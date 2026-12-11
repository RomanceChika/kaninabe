/**
 * Document test of the hierarchy of the rule documents (rules: docs/rules/meta/standards/frontmatter_policy.md and
 * docs/rules/meta/standards/reference_policy.md; reason: docs/rules/decisions/common/ADR-0002-legal-structure-documentation.md).
 *
 * The rule documents are layered: `principles` above `architecture` above `process`; `meta` says how rules are written and
 * `decisions` records why. This test reads the front matter of every `.md` under docs/rules and checks, and nothing more:
 *   front-matter  the file has front matter, a `doc_type`, and (non-templates) its reference keys in the one-line form;
 *   layer         the `doc_type` is the one of the layer the file sits in (`README.md` is a `directory_guide`);
 *   unique-id     no two documents have the same `id`;
 *   resolves      what a `meta`, `principles` or `architecture` document names in `norms` / `decisions` / `definitions` exists;
 *   direction     those layers never name a `process` document (the rows of "参照の可否" that say 不可, judged by place);
 *   upper-norm    an `architecture` document names a principle, a `process` document a principle or an architecture document.
 * It does not judge whether the content of a document follows what it names (review does) and does not read links in the body.
 * The rules are pure functions over a list of { path, text }, so the same functions run on the real tree and on small lists
 * that must fail.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const ROOT = 'docs/rules';
const LAYER_TYPE = { meta: 'meta', principles: 'principle', architecture: 'architecture', process: 'process', decisions: 'decision' };
const REF_KEYS = ['norms', 'decisions', 'definitions'];
const UPPER = { architecture: ['principle'], process: ['principle', 'architecture'] };
const ID = /^[A-Za-z0-9-]+$/;

const isTemplate = (p) => /^template(\..+)?\.md$/.test(path.posix.basename(p));
const layerOf = (p) => { const parts = p.split('/'); return parts.length > 3 ? parts[2] : undefined; };

/** The lines of the front matter, or null when there is none. */
function frontMatter(text) {
  const lines = text.split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  return end < 0 ? null : lines.slice(1, end);
}

/** Reads one document: its values and the problems of its form. Templates are read for `doc_type` only. */
function readDoc({ path: p, text }) {
  const doc = { path: p, template: isTemplate(p), layer: layerOf(p), docType: undefined, id: undefined, lists: {}, form: [] };
  const fm = frontMatter(text);
  if (fm === null) { doc.form.push('no front matter'); return doc; }
  const keyLines = (key) => fm.filter((l) => l.startsWith(`${key}:`));
  const one = (key, shape) => {
    const found = keyLines(key);
    if (found.length > 1) doc.form.push(`${key} is written ${found.length} times`);
    else if (found.length === 1) { const m = shape.exec(found[0]); if (m) return m[1]; doc.form.push(`${key} is not in the form of the policy`); }
    return undefined;
  };
  doc.docType = one('doc_type', /^doc_type: ([a-z_]+)$/);
  if (keyLines('doc_type').length === 0) doc.form.push('no doc_type');
  if (doc.template) return doc;
  doc.id = one('id', /^id: (\S+)$/);
  for (const key of REF_KEYS) {
    const inner = one(key, /^[a-z]+: \[(.*)\]$/);
    const ids = inner === undefined || inner.trim() === '' ? [] : inner.split(/,\s*/);
    if (!ids.every((i) => ID.test(i))) doc.form.push(`${key} holds a value that is not an id`);
    doc.lists[key] = ids;
  }
  return doc;
}

const problem = (rule, d, message) => ({ rule, path: d.path, message });
const named = (d) => REF_KEYS.flatMap((k) => d.lists[k] ?? []);
const byId = (docs) => new Map(docs.filter((d) => !d.template && d.id !== undefined).map((d) => [d.id, d]));
const lower = (d) => ['meta', 'principles', 'architecture'].includes(d.layer);

const RULES = {
  'front-matter': (docs) => docs.flatMap((d) => d.form.map((m) => problem('front-matter', d, m))),
  layer: (docs) => docs.flatMap((d) => {
    if (d.docType === undefined) return [];
    const readme = path.posix.basename(d.path) === 'README.md';
    if (d.layer === undefined) return readme ? (d.docType === 'directory_guide' ? [] : [problem('layer', d, 'doc_type is not directory_guide')]) : [problem('layer', d, 'a file directly in docs/rules that is not README.md')];
    if (!Object.hasOwn(LAYER_TYPE, d.layer)) return [problem('layer', d, `${d.layer} is not one of the five layers`)];
    const want = readme ? 'directory_guide' : LAYER_TYPE[d.layer];
    return d.docType === want ? [] : [problem('layer', d, `doc_type ${d.docType} in a place that wants ${want}`)];
  }),
  'unique-id': (docs) => {
    const seen = new Map();
    return docs.filter((d) => !d.template && d.id !== undefined).flatMap((d) => {
      const first = seen.get(d.id);
      seen.set(d.id, first ?? d);
      return first ? [problem('unique-id', d, `id ${d.id} is also the id of ${first.path}`)] : [];
    });
  },
  resolves: (docs) => {
    const ids = byId(docs);
    return docs.filter((d) => !d.template && lower(d)).flatMap((d) => named(d).filter((i) => !ids.has(i)).map((i) => problem('resolves', d, `${i} is the id of no document`)));
  },
  direction: (docs) => {
    const ids = byId(docs);
    return docs.filter((d) => !d.template && lower(d)).flatMap((d) => named(d).filter((i) => ids.get(i)?.layer === 'process').map((i) => problem('direction', d, `${d.layer} names the process document ${i}`)));
  },
  'upper-norm': (docs) => {
    const ids = byId(docs);
    return docs.filter((d) => !d.template && Object.hasOwn(UPPER, d.docType ?? '')).flatMap((d) => {
      const ok = (d.lists.norms ?? []).some((i) => UPPER[d.docType].includes(ids.get(i)?.docType));
      return ok ? [] : [problem('upper-norm', d, `${d.docType} names no document of ${UPPER[d.docType].join(' or ')} in norms`)];
    });
  },
};

const check = (files) => { const docs = files.map(readDoc); return Object.values(RULES).flatMap((rule) => rule(docs)); };
const only = (rule, files) => RULES[rule](files.map(readDoc)).map((p) => p.path);

/** A document for the small lists. Lists are written in the one-line form. */
const doc = (p, type, keys = {}, extra = []) => ({
  path: p,
  text: ['---', `doc_type: ${type}`, ...Object.entries(keys).map(([k, v]) => (k === 'id' ? `id: ${v}` : `${k}: [${v.join(', ')}]`)), ...extra, '---', '', '# t', ''].join('\n'),
});
const P = 'docs/rules/principles/a.md';
const A = 'docs/rules/architecture/a.md';
const X = 'docs/rules/process/a.md';
const base = () => [doc(P, 'principle', { id: 'PRIN-1' }), doc(A, 'architecture', { id: 'ARCH-1', norms: ['PRIN-1'] }), doc(X, 'process', { id: 'PROC-1', norms: ['ARCH-1'] })];

function walk(rel) {
  return readdirSync(path.join(repoRoot, rel), { withFileTypes: true }).flatMap((e) => {
    const child = path.posix.join(rel, e.name);
    if (e.isDirectory()) return walk(child);
    return e.name.endsWith('.md') ? [{ path: child, text: readFileSync(path.join(repoRoot, child), 'utf8') }] : [];
  });
}

describe('the rule documents of this repository', () => {
  const files = walk(ROOT);
  const docs = files.map(readDoc);
  it('are read in full (a guard against a path error that makes every rule pass on nothing)', () => {
    assert.ok(files.length >= 150, `found ${files.length} files under ${ROOT}`);
  });
  for (const [id, rule] of Object.entries(RULES)) {
    it(`have no problem of the rule ${id}`, () => {
      assert.deepEqual(rule(docs), []);
    });
  }
});

describe('the rules refuse a broken hierarchy', () => {
  it('front-matter: a file without front matter; norms as a block list, with a comment, written twice', () => {
    assert.deepEqual(only('front-matter', [{ path: X, text: '# no front matter\n' }]), [X]);
    assert.deepEqual(only('front-matter', [{ path: X, text: '---\ndoc_type: process\nnorms:\n  - PRIN-1\n---\n' }]), [X]);
    assert.deepEqual(only('front-matter', [{ path: X, text: '---\ndoc_type: process\nnorms: [PRIN-1] # note\n---\n' }]), [X]);
    assert.deepEqual(only('front-matter', [doc(X, 'process', { norms: ['PRIN-1'] }, ['norms: [PRIN-1]'])]), [X]);
  });
  it('front-matter: a template with a comment after norms is not a problem; doc_type twice is, for a template too', () => {
    const t = 'docs/rules/process/template.md';
    assert.deepEqual(only('front-matter', [{ path: t, text: '---\ndoc_type: process\nnorms: [] # none\n---\n' }]), []);
    assert.deepEqual(only('front-matter', [{ path: t, text: '---\ndoc_type: process\ndoc_type: process\n---\n' }]), [t]);
  });
  it('layer: a doc_type that is not the layer\'s; a README with another type; a stray file; an unknown layer', () => {
    assert.deepEqual(only('layer', [doc(X, 'architecture')]), [X]);
    assert.deepEqual(only('layer', [doc('docs/rules/process/README.md', 'process')]), ['docs/rules/process/README.md']);
    assert.deepEqual(only('layer', [doc('docs/rules/stray.md', 'process')]), ['docs/rules/stray.md']);
    assert.deepEqual(only('layer', [doc('docs/rules/extra/a.md', 'process')]), ['docs/rules/extra/a.md']);
    assert.deepEqual(only('layer', [doc('docs/rules/extra/README.md', 'directory_guide')]), ['docs/rules/extra/README.md']);
    assert.deepEqual(only('layer', [doc('docs/rules/README.md', 'directory_guide'), doc('docs/rules/process/README.md', 'directory_guide')]), []);
  });
  it('unique-id: two documents with one id; a template that repeats an id is not a problem', () => {
    assert.deepEqual(only('unique-id', [doc(P, 'principle', { id: 'X-1' }), doc(A, 'architecture', { id: 'X-1' })]), [A]);
    assert.deepEqual(only('unique-id', [doc(P, 'principle', { id: 'X-1' }), { path: 'docs/rules/principles/template.md', text: '---\ndoc_type: principle\nid: X-1\n---\n' }]), []);
  });
  it('resolves: an id that no document has, in architecture and in a meta README; process is not judged', () => {
    const missing = { norms: ['NOPE-1'] };
    assert.deepEqual(only('resolves', [doc(A, 'architecture', missing)]), [A]);
    assert.deepEqual(only('resolves', [doc('docs/rules/meta/README.md', 'directory_guide', missing)]), ['docs/rules/meta/README.md']);
    assert.deepEqual(only('resolves', [doc(X, 'process', missing)]), []);
  });
  it('direction: principle, meta, architecture and an architecture README that name process documents', () => {
    const n = (k) => ({ [k]: ['PROC-1'] });
    const procs = [doc(X, 'process', { id: 'PROC-1' }), doc('docs/rules/process/README.md', 'directory_guide', { id: 'PROC-README' })];
    assert.deepEqual(only('direction', [...procs, doc(P, 'principle', n('norms'))]), [P]);
    assert.deepEqual(only('direction', [...procs, doc('docs/rules/meta/a.md', 'meta', n('decisions'))]), ['docs/rules/meta/a.md']);
    assert.deepEqual(only('direction', [...procs, doc(A, 'architecture', n('definitions'))]), [A]);
    assert.deepEqual(only('direction', [...procs, doc('docs/rules/architecture/README.md', 'directory_guide', n('norms'))]), ['docs/rules/architecture/README.md']);
    assert.deepEqual(only('direction', [...procs, doc(P, 'principle', { norms: ['PROC-README'] })]), [P]);
  });
  it('direction: process naming process, and a decision naming process, are not problems', () => {
    const procs = [doc(X, 'process', { id: 'PROC-1' }), doc('docs/rules/process/b.md', 'process', { norms: ['PROC-1'] })];
    assert.deepEqual(only('direction', [...procs, doc('docs/rules/decisions/a.md', 'decision', { norms: ['PROC-1'] })]), []);
  });
  it('upper-norm: a process document with no norms, empty norms, a process norm, a decision norm, an unresolved norm', () => {
    const b = [doc(P, 'principle', { id: 'PRIN-1' }), doc('docs/rules/process/other.md', 'process', { id: 'PROC-2', norms: ['PRIN-1'] }), doc('docs/rules/decisions/d.md', 'decision', { id: 'ADR-1' })];
    for (const keys of [{}, { norms: [] }, { norms: ['PROC-2'] }, { norms: ['ADR-1'] }, { norms: ['NOPE-1'] }]) {
      assert.deepEqual(only('upper-norm', [...b, doc(X, 'process', keys)]), [X], JSON.stringify(keys));
    }
    assert.deepEqual(only('upper-norm', [...b, doc(A, 'architecture', { id: 'ARCH-1', norms: ['PRIN-1'] }), doc('docs/rules/architecture/b.md', 'architecture', { norms: ['ARCH-1'] })]), ['docs/rules/architecture/b.md']);
  });
  it('upper-norm: one architecture norm is enough; templates, meta, decisions and READMEs need none', () => {
    assert.deepEqual(only('upper-norm', base()), []);
    const free = [{ path: 'docs/rules/process/template.md', text: '---\ndoc_type: process\n---\n' }, doc('docs/rules/meta/a.md', 'meta'), doc('docs/rules/decisions/a.md', 'decision'), doc('docs/rules/process/README.md', 'directory_guide')];
    assert.deepEqual(only('upper-norm', free), []);
    assert.deepEqual(check(base()), []);
  });
});
