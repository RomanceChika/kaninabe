/**
 * Document test of docs/intake (rules: docs/rules/meta/standards/intake_policy.md and placement_policy.md, 「docs/intake 配下」; the scope of `not-a-norm` is docs/rules and AGENTS.md).
 *
 * docs/intake holds the sources of rules (the owner's words, drafts) as edited text; the original words are kept outside this repository. It is outside the hierarchy of docs/rules and is never a norm.
 * The test reads every file directly in docs/intake (README.md and template.md aside) and checks:
 *   place         nothing but `YYYY-MM-DD-<slug>.md` files, README.md and template.md stands in docs/intake (no folder, no other file);
 *   form          the front matter has `doc_type: intake`, the keys of intake_policy.md in the one-line form, each written once;
 *   dates         `date` is a real date that is the one of the file name, `meaning_review` is a real date and is not before `date`;
 *   state-fields  the keys that belong to the state are present and no other state-bound key is: 未対応 none; 対応済み `went_to` and
 *                 `verified_by`; 撤回 `reason`; 統合 `merged_into`;
 *   targets       every path of `went_to` and `verified_by` is a normal path that exists; `went_to` is under docs/rules/; `verified_by` is a file of
 *                 tests/ or tools/, or a `docs/rules/…#heading` whose heading is in that file (outside a code fence);
 *   merged        `merged_into` names another intake file that exists and is not itself 統合;
 *   body-hash     `body_sha256` is the sha256 of the text after the line that closes the front matter;
 *   not-a-norm    no document of docs/rules and no AGENTS.md names an intake file (README.md and template.md aside) in its text or its front matter;
 *   scanned       scripts/scan-exclusions.tsv names no path under docs/intake (the word scan reads every tracked file);
 *   body-kept     the body of a file that exists at the base is the body at the base (but for the one replacement of each row of `REPLACED`), and no file of the base is gone (when the base can be read: see `baseOf`).
 * None of them judges whether the content is right, whether it means what the original words mean, or whether it contradicts a rule or another item: the meaning review before an item is received (`meaning_review`) and the review of the PR do.
 * The rules are pure functions over a list of { path, text }, so the same functions run on the real tree and on small lists that must fail.
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const DIR = 'docs/intake';
const STATES = ['未対応', '対応済み', '撤回', '統合'];
const KEYS = ['doc_type', 'scope', 'date', 'source', 'meaning_review', 'body_sha256', 'state', 'went_to', 'verified_by', 'reason', 'merged_into'];
const NEEDED = ['doc_type', 'scope', 'date', 'source', 'meaning_review', 'body_sha256', 'state'];
const BY_STATE = { 未対応: [], 対応済み: ['went_to', 'verified_by'], 撤回: ['reason'], 統合: ['merged_into'] };
const STATE_KEYS = ['went_to', 'verified_by', 'reason', 'merged_into'];
const NAME = /^(\d{4}-\d{2}-\d{2})-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const REF_KEYS = ['norms', 'decisions', 'definitions'];

/** The one replacement of the original words by the edited text, for the items placed before the policy asked for edited text: the sha256 of the body before and after. No row is added for a later item. */
const REPLACED = [
  { path: `${DIR}/2026-12-18-principles-draft-15.md`, before: '93bb31b74b84c5079b3077abf8037e4168fcea8af7a16d31ab815e94e0051007', after: 'aa048bef59840479e891b3afb7a537ba1ca0196c99ca0b97535ff3a868ab762b' },
  { path: `${DIR}/2026-12-25-dont-assume-ask-the-source.md`, before: '356c8483a00fe091919727706b3641b342baf78d7e8d2b67881a6904375450ff', after: '9f4c2010e90d17a954c1a1c4cb2473e9bc816f0fa430e6a5bf38992d2c84305d' },
  { path: `${DIR}/2026-12-25-minimal-first-extend-as-needed.md`, before: 'ec9f1dc276d4122586050ce5f9e8f74d85c9fcb73f7c8821da5b9839ae8669d5', after: '91ff2d0dc874560f678fc2fa6e0eb5e789f390a03acbe0f98bd649389e3742ea' },
  { path: `${DIR}/2026-12-25-rules-driven-by-purpose.md`, before: 'f2a199a3073937ff873794344ccf74e825afddd0f491c2ffd08aba45e2653134', after: '276242a8a2a936c481fc6627adca492afed8f77c8e811b2e6040d2228237d7f0' },
  { path: `${DIR}/2026-12-25-unwritten-is-forbidden.md`, before: '62b5b3c2a9193c90d0962be7fd7abf9b888ec3a922bdb37f055251459dd63adc', after: '75bfedb9c52275c0c778a7b8cb4608995c3dc283756e4cd57d555f2a91efd5d3' },
  { path: `${DIR}/2026-12-25-verifiable-spec-first.md`, before: 'b2672e87c11dd6efa430f5f16fa012a43ff38d1ddac436d1b0293f10cfac6c25', after: '39b6552124030bc0722d1ab6e5dbd8594eebe79904d63071c71b1994b8a97d28' },
];

const isDate = (s) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(`${s}T00:00:00Z`).getTime();
  return Number.isFinite(t) && new Date(t).toISOString().startsWith(s);
};
const sha = (s) => createHash('sha256').update(s, 'utf8').digest('hex');
const base = (p) => path.posix.basename(p);
const isItem = (p) => NAME.test(base(p));

/** Splits a file into its front matter lines and its body (everything after the line that closes the front matter), or null. */
function split(text) {
  const lines = text.split('\n');
  if (lines[0] !== '---') return null;
  const end = lines.indexOf('---', 1);
  if (end < 0) return null;
  return { fm: lines.slice(1, end), body: lines.slice(end + 1).join('\n') };
}

/** Reads one intake file: its values and the problems of its form. */
function readItem({ path: p, text }) {
  const item = { path: p, values: {}, lists: {}, body: undefined, form: [] };
  const parts = split(text);
  if (parts === null) { item.form.push('no front matter'); return item; }
  item.body = parts.body;
  for (const line of parts.fm) {
    const m = /^([a-z_0-9]+): (.*)$/.exec(line);
    if (!m) { item.form.push(`a front matter line is not in the form \`key: value\``); continue; }
    const [, key, value] = m;
    if (!KEYS.includes(key)) { item.form.push(`${key} is not a key of an intake file`); continue; }
    if (Object.hasOwn(item.values, key)) { item.form.push(`${key} is written more than once`); continue; }
    if (value.trim() === '' || value !== value.trim()) { item.form.push(`${key} is empty or has a space at an end`); continue; }
    item.values[key] = value;
    if (key === 'went_to' || key === 'verified_by') {
      const inner = /^\[(.*)\]$/.exec(value);
      if (!inner) item.form.push(`${key} is not in the one-line list form`);
      else {
        const separator = key === 'verified_by' ? /,\s+(?=(?:docs|tests|tools)\/)/ : /,\s*/;
        item.lists[key] = inner[1].trim() === '' ? [] : inner[1].split(separator);
      }
    }
  }
  return item;
}

const problem = (rule, p, message) => ({ rule, path: p, message });
const items = (files) => files.filter((f) => isItem(f.path)).map(readItem);

const RULES = {
  place: (files) => files.flatMap((f) => {
    const name = base(f.path);
    const direct = path.posix.dirname(f.path) === DIR;
    if (!direct) return [problem('place', f.path, 'a file below a folder of docs/intake')];
    if (name === 'README.md' || name === 'template.md' || NAME.test(name)) return [];
    return [problem('place', f.path, 'not README.md, template.md or YYYY-MM-DD-<slug>.md')];
  }),
  form: (files) => items(files).flatMap((it) => {
    const out = it.form.map((m) => problem('form', it.path, m));
    for (const key of NEEDED) if (!Object.hasOwn(it.values, key)) out.push(problem('form', it.path, `${key} is missing`));
    if (it.values.doc_type !== undefined && it.values.doc_type !== 'intake') out.push(problem('form', it.path, 'doc_type is not intake'));
    if (it.values.scope !== undefined && it.values.scope !== 'common') out.push(problem('form', it.path, 'scope is not common'));
    if (it.values.state !== undefined && !STATES.includes(it.values.state)) out.push(problem('form', it.path, `state is not one of ${STATES.join(' / ')}`));
    if (it.values.body_sha256 !== undefined && !/^[0-9a-f]{64}$/.test(it.values.body_sha256)) out.push(problem('form', it.path, 'body_sha256 is not 64 hex digits'));
    return out;
  }),
  dates: (files) => items(files).flatMap((it) => {
    const out = [];
    const { date, meaning_review: review } = it.values;
    if (date !== undefined && !isDate(date)) out.push(problem('dates', it.path, 'date is not a date'));
    else if (date !== undefined && date !== NAME.exec(base(it.path))[1]) out.push(problem('dates', it.path, 'date is not the date of the file name'));
    if (review !== undefined && !isDate(review)) out.push(problem('dates', it.path, 'meaning_review is not a date'));
    else if (review !== undefined && isDate(date ?? '') && review < date) out.push(problem('dates', it.path, 'meaning_review is before date'));
    return out;
  }),
  'state-fields': (files) => items(files).flatMap((it) => {
    const state = it.values.state;
    if (!STATES.includes(state)) return [];
    const want = BY_STATE[state];
    const out = want.filter((k) => !Object.hasOwn(it.values, k)).map((k) => problem('state-fields', it.path, `state ${state} needs ${k}`));
    for (const k of STATE_KEYS) if (Object.hasOwn(it.values, k) && !want.includes(k)) out.push(problem('state-fields', it.path, `state ${state} does not take ${k}`));
    for (const k of ['went_to', 'verified_by']) if (want.includes(k) && Object.hasOwn(it.lists, k) && it.lists[k].length === 0) out.push(problem('state-fields', it.path, `${k} is an empty list`));
    return out;
  }),
  targets: (files, io) => items(files).flatMap((it) => {
    const out = [];
    const headings = (text) => {
      let fence;
      return text.split(/\r?\n/).flatMap((line) => {
        const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
        if (fence) {
          if (marker && marker[1].startsWith(fence) && /^[ \t]*$/.test(marker[2])) fence = undefined;
          return [];
        }
        if (marker && (marker[1][0] === '~' || !marker[2].includes('`'))) fence = marker[1];
        return /^#{1,6}\s+/.test(line) ? [line.replace(/^#{1,6}\s+/, '').trim()] : [];
      });
    };
    const check = (key, entry) => {
      const [file, ...frag] = entry.split('#');
      const heading = frag.join('#');
      if (file === '' || file.startsWith('/') || file.includes('\\') || path.posix.normalize(file) !== file || file.split('/').some((x) => x === '' || x === '.' || x === '..')) return out.push(problem('targets', it.path, `${key}: ${entry} is not a normal path from the root`));
      const text = io.read(file);
      if (text === undefined) return out.push(problem('targets', it.path, `${key}: ${file} does not exist`));
      if (key === 'went_to') {
        if (heading !== '' || frag.length > 0) return out.push(problem('targets', it.path, 'went_to names a file, not a heading'));
        if (!file.startsWith('docs/rules/')) return out.push(problem('targets', it.path, `went_to: ${file} is not under docs/rules/`));
        return undefined;
      }
      if (file.startsWith('docs/rules/')) {
        if (!headings(text).includes(heading) || heading === '') out.push(problem('targets', it.path, `verified_by: ${file} has no heading ${heading}`));
      } else if (!(file.startsWith('tests/') || file.startsWith('tools/')) || frag.length > 0) {
        out.push(problem('targets', it.path, `verified_by: ${entry} is neither a file of tests/ or tools/ nor a heading of docs/rules/`));
      }
      return undefined;
    };
    for (const key of ['went_to', 'verified_by']) for (const entry of it.lists[key] ?? []) check(key, entry);
    return out;
  }),
  merged: (files) => {
    const all = items(files);
    const byName = new Map(all.map((it) => [base(it.path), it]));
    return all.filter((it) => it.values.merged_into !== undefined).flatMap((it) => {
      const target = byName.get(it.values.merged_into);
      if (base(it.path) === it.values.merged_into) return [problem('merged', it.path, 'merged_into names the file itself')];
      if (target === undefined) return [problem('merged', it.path, `merged_into ${it.values.merged_into} is no intake file`)];
      if (target.values.state === '統合') return [problem('merged', it.path, 'merged_into names a file that is itself 統合')];
      return [];
    });
  },
  'body-hash': (files) => items(files).flatMap((it) => {
    if (it.body === undefined || !/^[0-9a-f]{64}$/.test(it.values.body_sha256 ?? '')) return [];
    return sha(it.body) === it.values.body_sha256 ? [] : [problem('body-hash', it.path, 'the body is not the one that body_sha256 names')];
  }),
};

function decodeDestination(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** A document of docs/rules (or AGENTS.md) must not name an intake file (README.md and template.md aside), in a reference key, in any other front matter value or in its text: an intake file is not a norm. */
function notANormProblems(rulesFiles, intakeNames) {
  const stems = intakeNames.filter((n) => NAME.test(n)).map((n) => n.replace(/\.md$/, ''));
  const named = /intake(?:\/|\.|\s)*\d{4}-\d{2}-\d{2}-[a-z0-9-]+/; // `intake/./2026-…` and `intake//2026-…` too
  return rulesFiles.flatMap((f) => {
    const out = [];
    const decoded = f.text.replace(/[^\s()<>]+/g, decodeDestination);
    const namesItem = (text) => named.test(text) || stems.some((x) => new RegExp(`(?<![a-z0-9-])${x}(?![a-z0-9-])`).test(text));
    if (namesItem(f.text) || namesItem(decoded)) out.push(problem('not-a-norm', f.path, 'the text names an intake file'));
    const parts = split(f.text);
    if (parts === null) return out;
    for (const line of parts.fm) {
      const m = /^([a-z]+): \[(.*)\]/.exec(line);
      if (!m || !REF_KEYS.includes(m[1])) continue;
      for (const v of m[2].split(/,\s*/)) if (/intake/i.test(v) || stems.includes(v) || intakeNames.includes(v)) out.push(problem('not-a-norm', f.path, `${m[1]} names ${v}`));
    }
    return out;
  });
}

/** The rows of scripts/scan-exclusions.tsv that name a path under docs/intake. */
function scannedProblems(tsv) {
  return tsv.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t')).filter((c) => (c[1] ?? '').startsWith(`${DIR}/`)).map((c) => problem('scanned', c[1], 'scan-exclusions.tsv names a path under docs/intake'));
}

/** The body of a file that exists at the base is the one at the base, unless a row of `replaced` has its path, the hash of the body at the base and the hash of the body now. `bodyAtBase(path)` returns the body there, undefined when the file is not at the base, or null when it is at the base but its body cannot be read there. */
function bodyKeptProblems(files, bodyAtBase, replaced = REPLACED) {
  return items(files).flatMap((it) => {
    const before = bodyAtBase(it.path);
    // undefined: the file is not in the base (a new item). null: it is in the base but its body cannot be read there.
    if (before === null) return [problem('body-kept', it.path, 'the file is in the base but its body cannot be read there')];
    if (before === undefined || it.body === undefined) return [];
    if (replaced.some((r) => r.path === it.path && r.before === sha(before) && r.after === sha(it.body))) return [];
    return before === it.body ? [] : [problem('body-kept', it.path, 'the body differs from the body at the base')];
  });
}

/** A file that stood in docs/intake at the base must still stand: an intake file is never deleted or renamed (that would sidestep body-kept). */
function keptFilesProblems(headPaths, basePaths) {
  return basePaths.filter((p) => isItem(p) && !headPaths.includes(p)).map((p) => problem('files-kept', p, 'a file of docs/intake at the base is gone (renamed or deleted)'));
}

const check = (files, io = { read: () => undefined }) => Object.entries(RULES).flatMap(([, rule]) => rule(files, io));

// ---- the real tree ----
const readReal = (p) => { try { return readFileSync(path.join(repoRoot, p), 'utf8'); } catch { return undefined; } };
const intakeFiles = () => readdirSync(path.join(repoRoot, DIR), { withFileTypes: true }).map((e) => ({ path: `${DIR}/${e.name}`, text: e.isDirectory() ? '' : readFileSync(path.join(repoRoot, DIR, e.name), 'utf8'), dir: e.isDirectory() }));
function walkMd(dir) {
  return readdirSync(path.join(repoRoot, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(repoRoot, rel)).isDirectory() ? walkMd(rel) : n.endsWith('.md') ? [{ path: rel, text: readFileSync(path.join(repoRoot, rel), 'utf8') }] : [];
  });
}
const git = (args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
/** The base commit: `INTAKE_BASE`, else the merge base with origin/dev. undefined when neither can be read (a shallow clone without origin/dev). */
function baseOf() {
  try { return git(['rev-parse', '--verify', `${process.env.INTAKE_BASE ?? git(['merge-base', 'HEAD', 'origin/dev']).trim()}^{commit}`]).trim(); } catch { return undefined; }
}

describe('docs/intake, on the real tree', () => {
  const entries = intakeFiles();
  const files = entries.map(({ path: p, text }) => ({ path: p, text }));
  const io = { read: readReal };
  for (const name of Object.keys(RULES)) {
    it(`${name} has no problem`, () => assert.deepEqual(RULES[name](files, io), []));
  }
  it('place: no folder stands in docs/intake', () => assert.deepEqual(entries.filter((e) => e.dir).map((e) => e.path), []));
  it('not-a-norm has no problem', () => {
    const names = files.map((f) => base(f.path));
    assert.deepEqual(notANormProblems([...walkMd('docs/rules'), { path: 'AGENTS.md', text: readReal('AGENTS.md') }], names), []);
  });
  it('scanned has no problem', () => {
    const tsv = readReal('scripts/scan-exclusions.tsv');
    assert.notEqual(tsv, undefined, 'scripts/scan-exclusions.tsv cannot be read');
    assert.deepEqual(scannedProblems(tsv), []);
  });
  it('body-kept has no problem against the base', (t) => {
    const at = baseOf();
    if (at === undefined && process.env.INTAKE_BASE !== undefined) assert.fail('INTAKE_BASE was given but cannot be read');
    if (at === undefined) { t.diagnostic('the base cannot be read here: body-kept was not judged (body-hash was)'); return; }
    const atBase = git(['ls-tree', '-r', '--name-only', at, '--', DIR]).split('\n').filter((x) => x !== '');
    const bodyAtBase = (p) => {
      if (!atBase.includes(p)) return undefined;
      try { const parts = split(git(['show', `${at}:${p}`])); return parts === null ? null : parts.body; } catch { return null; }
    };
    assert.deepEqual(bodyKeptProblems(files, bodyAtBase), []);
    assert.deepEqual(keptFilesProblems(files.map((f) => f.path), atBase), []);
  });
});

describe('the rules refuse a broken intake', () => {
  const N = `${DIR}/2026-12-18-a-b.md`;
  const BODY = '\n元の言葉。\n';
  const fm = (over = {}, drop = []) => {
    const v = { doc_type: 'intake', scope: 'common', date: '2026-12-18', source: 'owner', meaning_review: '2026-12-18', body_sha256: sha(BODY), state: '未対応', ...over };
    for (const k of drop) delete v[k];
    return Object.entries(v).map(([k, x]) => `${k}: ${x}`);
  };
  const file = (over, drop, p = N, body = BODY) => ({ path: p, text: ['---', ...fm(over, drop), '---', ''].join('\n') + body.replace(/^\n/, '\n') });
  const run = (rule, files, io = { read: (p) => (p === 'docs/rules/x.md' ? '# t\n## 見出し\n' : undefined) }) => RULES[rule](files, io).map((q) => q.message);
  const ok = (rule, files, io) => assert.deepEqual(run(rule, files, io), [], rule);

  it('a correct 未対応 file is not a problem under any rule', () => assert.deepEqual(check([file()]), []));
  it('place: a folder below docs/intake, another name, a stray file', () => {
    assert.equal(run('place', [{ path: `${DIR}/sub/2026-12-18-a.md`, text: '' }]).length, 1);
    assert.equal(run('place', [{ path: `${DIR}/notes.md`, text: '' }]).length, 1);
    assert.equal(run('place', [{ path: `${DIR}/2026-12-18-A.md`, text: '' }]).length, 1);
    ok('place', [{ path: `${DIR}/README.md`, text: '' }, { path: `${DIR}/template.md`, text: '' }, file()]);
  });
  it('form: no front matter, an unknown key, a key twice, a missing key, a wrong doc_type, scope, state or hash', () => {
    assert.ok(run('form', [{ path: N, text: '# x\n' }]).includes('no front matter'));
    assert.ok(run('form', [file({ owner: 'x' })]).some((m) => m.includes('not a key')));
    assert.ok(run('form', [{ path: N, text: ['---', ...fm(), 'state: 未対応', '---', ''].join('\n') }]).some((m) => m.includes('more than once')));
    for (const k of NEEDED) assert.ok(run('form', [file({}, [k])]).some((m) => m === `${k} is missing`), k);
    assert.ok(run('form', [file({ doc_type: 'meta' })]).some((m) => m.includes('doc_type')));
    assert.ok(run('form', [file({ scope: 'backend' })]).some((m) => m.includes('scope')));
    assert.ok(run('form', [file({ state: '済' })]).some((m) => m.includes('state')));
    assert.ok(run('form', [file({ body_sha256: 'abc' })]).some((m) => m.includes('64 hex')));
    assert.ok(run('form', [file({ source: '' })]).length > 0);
  });
  it('dates: a date that is not the one of the name, an impossible date, a review before the date or not a date', () => {
    assert.deepEqual(run('dates', [file({ date: '2026-12-17' })]), ['date is not the date of the file name']);
    const f = file({ date: '2026-02-30' }, [], `${DIR}/2026-02-30-a.md`);
    assert.deepEqual(run('dates', [f]), ['date is not a date']);
    const g = file({ date: '2026-13-45' }, [], `${DIR}/2026-13-45-a.md`);
    assert.deepEqual(run('dates', [g]), ['date is not a date']);
    assert.deepEqual(run('dates', [file({ meaning_review: '2026-12-17' })]), ['meaning_review is before date']);
    assert.deepEqual(run('dates', [file({ meaning_review: 'x' })]), ['meaning_review is not a date']);
    ok('dates', [file({ meaning_review: '2026-12-19' })]);
  });
  it('state-fields: each state asks for its keys and refuses the keys of the others', () => {
    assert.deepEqual(run('state-fields', [file({ state: '対応済み' })]), ['state 対応済み needs went_to', 'state 対応済み needs verified_by']);
    assert.deepEqual(run('state-fields', [file({ state: '対応済み', went_to: '[]', verified_by: '[a]' })]), ['went_to is an empty list']);
    assert.deepEqual(run('state-fields', [file({ state: '撤回' })]), ['state 撤回 needs reason']);
    assert.deepEqual(run('state-fields', [file({ state: '統合' })]), ['state 統合 needs merged_into']);
    assert.deepEqual(run('state-fields', [file({ went_to: '[a]' })]), ['state 未対応 does not take went_to']);
    assert.deepEqual(run('state-fields', [file({ state: '撤回', reason: 'r', merged_into: 'x.md' })]), ['state 撤回 does not take merged_into']);
    ok('state-fields', [file({ state: '対応済み', went_to: '[a]', verified_by: '[b]' }), file({ state: '撤回', reason: 'r' }, [], `${DIR}/2026-12-18-c.md`)]);
  });
  it('form: went_to that is not a one-line list', () => assert.ok(run('form', [file({ state: '対応済み', went_to: 'a', verified_by: '[b]' })]).some((m) => m.includes('one-line list'))));
  const heading = 'rules 配下（doc_type: directory_guide, principle, architecture）';
  const viewpoint = `docs/rules/x.md#${heading}`;
  for (const [label, entries] of [
    ['commas in a heading', [viewpoint]],
    ['two checks', ['tests/a.test.mjs', 'tools/b.mjs']],
    ['a heading with commas followed by a check', [viewpoint, 'tests/a.test.mjs']],
    ['a check followed by a viewpoint', ['tools/b.mjs', viewpoint]],
  ]) {
    it(`targets: verified_by accepts ${label}`, () => {
      const item = file({ state: '対応済み', went_to: '[docs/rules/x.md]', verified_by: `[${entries.join(', ')}]` });
      const sources = { 'docs/rules/x.md': `## ${heading}`, 'tests/a.test.mjs': 'x', 'tools/b.mjs': 'y' };
      ok('targets', [item], { read: (p) => sources[p] });
      assert.deepEqual(readItem(item).lists.verified_by, entries);
    });
  }
  it('targets: only a matching fence at least as long as the opener closes the block', () => {
    const done = (heading) => file({ state: '対応済み', went_to: '[docs/rules/x.md]', verified_by: `[docs/rules/x.md#${heading}]` });
    for (const block of ['~~~~\n~~~\n## 例\n~~~~', '```js\n~~~~\n## 例\n````', '~~~\n~~~ text\n## 例\n~~~~']) {
      const io = { read: () => block };
      assert.deepEqual(run('targets', [done('例')], io), ['verified_by: docs/rules/x.md has no heading 例']);
      ok('targets', [done('外')], { read: () => block + '\n## 外' });
    }
  });
  it('targets: each way to a wrong target', () => {
    const io = { read: (p) => (p === 'docs/rules/x.md' ? '# t\n## 見出し\n```\n## 柵の中\n```\n' : p === 'tests/a.test.mjs' ? 'x' : undefined) };
    const w = (extra) => file({ state: '対応済み', went_to: '[docs/rules/x.md]', verified_by: '[docs/rules/x.md#見出し, tests/a.test.mjs]', ...extra });
    const t = (extra) => run('targets', [w(extra)], io);
    assert.deepEqual(t({}), []);
    assert.deepEqual(t({ went_to: '[docs/rules/none.md]' }), ['went_to: docs/rules/none.md does not exist']);
    for (const bad of ['../x.md', '/x.md', './docs/rules/x.md', 'docs//rules/x.md', 'docs/rules/../rules/x.md', 'docs\\rules\\x.md']) assert.deepEqual(t({ went_to: `[${bad}]` }), [`went_to: ${bad} is not a normal path from the root`], bad);
    assert.deepEqual(t({ went_to: '[tests/a.test.mjs]' }), ['went_to: tests/a.test.mjs is not under docs/rules/']);
    assert.deepEqual(t({ went_to: '[docs/rules/x.md#見出し]' }), ['went_to names a file, not a heading']);
    assert.deepEqual(t({ verified_by: '[docs/rules/x.md#無い]' }), ['verified_by: docs/rules/x.md has no heading 無い']);
    assert.deepEqual(t({ verified_by: '[docs/rules/x.md#柵の中]' }), ['verified_by: docs/rules/x.md has no heading 柵の中']);
    assert.deepEqual(t({ verified_by: '[docs/rules/x.md]' }), ['verified_by: docs/rules/x.md has no heading ']);
    assert.deepEqual(t({ verified_by: '[docs/rules/x.md#]' }), ['verified_by: docs/rules/x.md has no heading ']);
    assert.deepEqual(t({ verified_by: '[tests/a.test.mjs#h]' }), ['verified_by: tests/a.test.mjs#h is neither a file of tests/ or tools/ nor a heading of docs/rules/']);
    const io2 = { read: () => 'x' };
    assert.deepEqual(run('targets', [w({ verified_by: '[package.json]' })], io2), ['verified_by: package.json is neither a file of tests/ or tools/ nor a heading of docs/rules/']);
    assert.deepEqual(run('targets', [w({ went_to: `[${DIR}/README.md]` })], io2), [`went_to: ${DIR}/README.md is not under docs/rules/`, 'verified_by: docs/rules/x.md has no heading 見出し']);
  });
  it('merged: itself, a missing file, a file that is itself 統合; not a problem: a live target', () => {
    const t = `${DIR}/2026-12-18-t.md`;
    const m = (to, p = N) => file({ state: '統合', merged_into: to }, [], p);
    assert.deepEqual(run('merged', [m(base(N))]), ['merged_into names the file itself']);
    assert.deepEqual(run('merged', [m('2026-12-18-none.md')]), ['merged_into 2026-12-18-none.md is no intake file']);
    assert.deepEqual(run('merged', [m(base(t)), file({ state: '統合', merged_into: base(N) }, [], t)]), Array(2).fill('merged_into names a file that is itself 統合'));
    ok('merged', [m(base(t)), file({}, [], t)]);
  });
  it('body-hash: a body that is not the hashed one, also by one space; the front matter itself is not hashed', () => {
    assert.equal(run('body-hash', [file({}, [], N, '\n元の言葉。 \n')]).length, 1);
    assert.equal(run('body-hash', [file({ body_sha256: sha('\n別\n') })]).length, 1);
    ok('body-hash', [file({ source: 'another source' })]);
  });
  it('not-a-norm: decode each link independently and keep malformed destinations as written', () => {
    const names = ['2026-12-18-principles-draft-15.md'];
    const scan = (text) => notANormProblems([{ path: 'AGENTS.md', text }], names);
    const link = '[x](docs/intake/%32026-12-18-principles-draft-15.md)';
    assert.equal(scan(link).length, 1);
    assert.equal(scan('[bad](%zz) ' + link).length, 1);
    assert.equal(scan('[x](docs/intake/2026-12-18-principles-draft-15.md#%zz)').length, 1);
    assert.deepEqual(scan('[bad](%zz)'), []);
  });
  it('not-a-norm: a rule document that names an intake file or its stem, in a reference key, another key or its text; README and template are not a problem', () => {
    const doc = (keys, text = '') => ({ path: 'docs/rules/process/a.md', text: `---\ndoc_type: process\n${keys}\n---\n${text}\n` });
    const names = ['2026-12-18-a-b.md'];
    for (const k of REF_KEYS) {
      assert.equal(notANormProblems([doc(`${k}: [PRIN-0001, 2026-12-18-a-b]`)], names).length, 2, k);
      assert.equal(notANormProblems([doc(`${k}: [2026-12-18-a-b.md]`)], names).length, 2, k);
      assert.ok(notANormProblems([doc(`${k}: [intake-x]`)], names).length >= 1, k);
    }
    assert.equal(notANormProblems([doc('read_first:\n  - "docs/intake/2026-12-18-a-b.md"')], names).length, 1);
    assert.equal(notANormProblems([doc('dependencies: [docs/intake/2026-12-18-zzz.md]')], names).length, 1);
    assert.equal(notANormProblems([doc('norms: [PRIN-0001]', '[x](../../intake/2026-12-18-a-b.md)')], names).length, 1);
    for (const text of ['[x](../../../intake/./2026-12-18-a-b.md)', '[x](../../intake//2026-12-18-a-b.md)', '元ネタ 2026-12-18-a-b の 5 に従う']) assert.equal(notANormProblems([doc('norms: [PRIN-0001]', text)], names).length, 1, text);
    assert.deepEqual(notANormProblems([doc('norms: [PRIN-0001]', '無関係の 2026-12-18-a-bc')], names), []);
    assert.deepEqual(notANormProblems([doc('norms: [PRIN-0001, ADR-0002]', '[r](../../docs/intake/README.md) and docs/intake/template.md'), doc('read_first:\n  - docs/intake/README.md')], names), []);
  });
  it('scanned: a scan-exclusions row that names a path under docs/intake', () => {
    assert.equal(scannedProblems('mail\tdocs/intake/2026-12-18-a-b.md\tsha256:0\twhy\n').length, 1);
    assert.deepEqual(scannedProblems('mail\tdocs/package-lock.json\tsha256:0\twhy\n# docs/intake/x\n'), []);
  });
  it('files-kept: a file of the base that is gone; an added file is not a problem', () => {
    assert.equal(keptFilesProblems([`${DIR}/2026-12-18-new.md`], [`${DIR}/2026-12-18-old.md`, `${DIR}/README.md`]).length, 1);
    assert.deepEqual(keptFilesProblems([`${DIR}/2026-12-18-old.md`, `${DIR}/2026-12-19-new.md`], [`${DIR}/2026-12-18-old.md`]), []);
  });
  it('body-kept: a body that differs from the base; a new file and an unchanged body are not problems', () => {
    const f = file();
    assert.equal(bodyKeptProblems([f], () => '\n別の言葉。\n').length, 1);
    assert.deepEqual(bodyKeptProblems([f], () => undefined), []);
    assert.deepEqual(bodyKeptProblems([f], () => BODY), []);
    assert.equal(bodyKeptProblems([f], () => null).length, 1, 'a file of the base whose body cannot be read is a problem, not a new file');
  });
  it('body-kept: only the replacement of a row passes: its path, its body at the base and its body now', () => {
    const [OLD, NEW, OTHER] = ['\n前の本文。\n', '\n校訂した本文。\n', '\n別の本文。\n'];
    const rows = [{ path: N, before: sha(OLD), after: sha(NEW) }];
    const count = (before, now, p = N, table = rows) => bodyKeptProblems([file({}, [], p, now)], () => before, table).length;
    assert.equal(count(OLD, NEW), 0, 'the replacement of the row');
    assert.equal(count(NEW, NEW), 0, 'unchanged after the replacement');
    assert.equal(count(OLD, NEW, `${DIR}/2026-12-18-c.md`), 1, 'a path that has no row');
    assert.equal(count(OLD, NEW, N, []), 1, 'the row is dropped');
    assert.equal(count(OLD, OTHER), 1, 'the body now is not the one of the row');
    assert.equal(count(OTHER, NEW), 1, 'the body at the base is not the one of the row');
    assert.equal(count(NEW, OTHER), 1, 'a second replacement');
    assert.equal(count(NEW, OLD), 1, 'the replacement undone');
  });
});
