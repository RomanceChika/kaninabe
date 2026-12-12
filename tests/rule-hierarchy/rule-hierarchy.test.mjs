/**
 * Document test of the hierarchy of the rule documents (rules: docs/rules/meta/standards/frontmatter_policy.md and
 * docs/rules/meta/standards/reference_policy.md; reason: docs/rules/decisions/common/ADR-0002-legal-structure-documentation.md).
 *
 * The rule documents are layered: `principles` above `architecture` above `process`; `meta` says how rules are written and
 * `decisions` records why. This test reads the front matter of every `.md` under docs/rules and checks:
 *   front-matter  the file has front matter, a `doc_type`, and (non-templates) its reference keys in the one-line form;
 *   layer         the `doc_type` is the one of the layer the file sits in (`README.md` is a `directory_guide`);
 *   unique-id     no two documents have the same `id`;
 *   resolves      what a `meta`, `principles` or `architecture` document names in `norms` / `decisions` / `definitions` exists;
 *   direction     those layers never name a `process` document (the rows of "参照の可否" that say 不可, judged by place);
 *   upper-norm    an `architecture` document names a principle, a `process` document a principle or an architecture document.
 * A seventh rule stands beside them (docs/rules/meta/standards/reference_policy.md, 「名指されない文書を置かない」):
 *   named         every rule document (not a README.md, a template or a document with `deprecated: true`) is named by at
 *                 least one other such document or by AGENTS.md: by its id as a word, by a relative link, or by its path.
 * The six rules above read the front matter and nothing more; `named` reads the whole text. None of them judges whether the
 * content of a document follows what it names (review does), and `named` asks that another document names a document, not
 * that the document can be reached from the entry. The rules are pure functions over a list of { path, text }, so the same
 * functions run on the real tree and on small lists that must fail.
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

const AGENTS = 'AGENTS.md';
const isDeprecated = (text) => (frontMatter(text) ?? []).includes('deprecated: true');

/** True when `text` holds `needle` with a character before and after it that is not of the given sets (the full stops after it are read as a run). */
function containsWhole(text, needle, before, after, stops) {
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + 1)) {
    const b = text[at - 1];
    let end = at + needle.length;
    if ((b !== undefined && before.test(b)) || (text[end] !== undefined && after.test(text[end]))) continue;
    if (stops) { while (text[end] === '.') end += 1; if (text[end] !== undefined && after.test(text[end])) continue; }
    return true;
  }
  return false;
}

/** Whether the referrer's whole text names the target: by path, by a relative link, or by the target's id. */
function names(referrer, target, id) {
  if (containsWhole(referrer.text, target.path, /[A-Za-z0-9._/-]/, /[A-Za-z0-9_/-]/, true)) return true;
  for (const m of referrer.text.matchAll(/\]\(([^)\s]*)/g)) {
    const link = m[1].split('#')[0];
    if (link === '' || /^[a-z]+:/.test(link)) continue;
    if (path.posix.normalize(path.posix.join(path.posix.dirname(referrer.path), link)) === target.path) return true;
  }
  return id !== undefined && containsWhole(referrer.text, id, /[A-Za-z0-9_-]/, /[A-Za-z0-9_-]/, false);
}

/** The rule `named`: every target (not a README.md, a template or a deprecated document) is named by another target or by AGENTS.md. */
function namedProblems(files, agentsText) {
  const targets = files.filter((f) => path.posix.basename(f.path) !== 'README.md' && !isTemplate(f.path) && !isDeprecated(f.text));
  const agents = { path: AGENTS, text: agentsText };
  return targets.flatMap((target) => {
    const id = readDoc(target).id;
    const referrers = [...targets.filter((o) => o !== target), agents];
    return referrers.some((r) => names(r, target, id)) ? [] : [problem('named', target, 'no other rule document and not AGENTS.md names this document')];
  });
}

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

describe('the rule named, on the real tree', () => {
  it('has no problem', () => {
    const files = walk(ROOT);
    assert.deepEqual(namedProblems(files, readFileSync(path.join(repoRoot, AGENTS), 'utf8')), []);
  });
});

describe('the rule named refuses a rule document that nothing names', () => {
  const T = 'docs/rules/meta/standards/x.md';
  const target = (text = '# x\n', extra = []) => ({ path: T, text: ['---', 'doc_type: meta', ...extra, '---', '', text].join('\n') });
  const other = (text, p = 'docs/rules/process/o.md', extra = []) => ({ path: p, text: ['---', 'doc_type: process', ...extra, '---', '', text].join('\n') });
  // Every target other than the one under test is named through the text given as AGENTS.md, so that the only problem, if any, is the one of T.
  const run = (files, agents = '', all = false) => {
    const named = files.filter((f) => f.path !== T && f.path !== 'docs/rules/meta/README.md' && !/template\.md$/.test(f.path)).map((f) => f.path).join('\n');
    return namedProblems(files, `${all ? '' : named}\n${agents}`).map((q) => `${q.rule} ${q.path}`);
  };
  const refused = [`named ${T}`];
  it('a target that nothing mentions; one named only by a deprecated document, a README.md, a template, or itself', () => {
    assert.deepEqual(run([target()]), refused);
    assert.deepEqual(run([target(), other(`see ${T}`, 'docs/rules/process/d.md', ['deprecated: true'])]), refused);
    assert.deepEqual(run([target(), { path: 'docs/rules/meta/README.md', text: `[x](./standards/x.md) ${T}` }]), refused);
    assert.deepEqual(run([target(), { path: 'docs/rules/process/template.md', text: `${T}` }]), refused);
    assert.deepEqual(run([target(`mentions ${T} in its own text\n`)]), refused);
  });
  it('a link that resolves to another file does not name the target', () => {
    assert.deepEqual(run([target(), other('[x](../standards/y.md) and [z](https://example.org/x.md)')]), refused);
  });
  it('an id is a word: ADR-01000 and XADR-0100 do not name ADR-0100', () => {
    const t = target('# x\n', ['id: ADR-0100']);
    assert.deepEqual(run([t, other('ADR-01000')]), refused);
    assert.deepEqual(run([t, other('XADR-0100')]), refused);
  });
  it('a path is read whole: x.md.bak, x.md..bak and other/docs/... do not name it', () => {
    assert.deepEqual(run([target(), other(`${T}.bak`)]), refused);
    assert.deepEqual(run([target(), other(`${T}..bak`)]), refused);
    assert.deepEqual(run([target(), other(`other/${T}`)]), refused);
  });
  it('not a problem: a relative link with a fragment from another folder; the path in a quoted front matter string; an id in norms and in the text', () => {
    assert.deepEqual(run([target(), other('[x](../meta/standards/x.md#z)')]), []);
    assert.deepEqual(run([target(), other('x', 'docs/rules/process/o.md', ['read_first:', `  - "${T}"`])]), []);
    const t = target('# x\n', ['id: ADR-0100']);
    assert.deepEqual(run([t, other('x', 'docs/rules/process/o.md', ['norms: [ADR-0100]'])]), []);
    assert.deepEqual(run([t, other('see ADR-0100.')]), []);
    assert.deepEqual(run([t, other('(see ADR-0100)')]), []);
  });
  it('not a problem: a link from AGENTS.md; the path before a quotation mark, a space, 「…」 and a full stop at the end of a line', () => {
    assert.deepEqual(run([target()], '[x](./docs/rules/meta/standards/x.md)'), []);
    for (const tail of ['"', ' ', ' の「見出し」', '.\n', '.']) assert.deepEqual(run([target(), other(`see ${T}${tail}`)]), [], tail);
  });
  it('not a problem: two targets that name each other, with nothing from AGENTS.md', () => {
    const a = { path: 'docs/rules/meta/standards/a.md', text: '---\ndoc_type: meta\n---\ndocs/rules/meta/standards/b.md\n' };
    const b = { path: 'docs/rules/meta/standards/b.md', text: '---\ndoc_type: meta\n---\ndocs/rules/meta/standards/a.md\n' };
    assert.deepEqual(run([a, b], '', true), []);
  });
  it('a README.md, a template and a deprecated document are never reported', () => {
    const files = [{ path: 'docs/rules/meta/README.md', text: '# r\n' }, { path: 'docs/rules/meta/standards/template.md', text: '---\ndoc_type: meta\n---\n' }, other('x', 'docs/rules/process/d.md', ['deprecated: true'])];
    assert.deepEqual(run(files, '', true), []);
  });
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
