/**
 * Document test of the slot ledger and the bindings (ADR-0023; rules in docs/rules/process/common/slot-ledger.md).
 *
 * The slot ledger is the one index of what a repository binds: roles that playbooks name and values that the gate, the
 * generator and the scans read. This test checks the ledger's form, that every place named in `bound_in` is real (a tracked
 * file, a git config key or an environment variable that a script reads, a secret that a workflow reads), that `bindings.yaml`
 * binds exactly the ledger's slots with the reviewer constraints, that a value which is not public is only the name of an
 * environment variable, that `.env` and `.envrc` stay ignored and untracked, and that playbooks name roles and never actors.
 * The YAML of `bindings.yaml` is read by a strict reader for the small subset the file uses (as tests/playbook-ledger reads
 * front matter line by line): anything outside the subset is an error, not a guess.
 * The checks are pure functions over parsed text, so the same functions run on this repository's files and on small inputs
 * that must fail.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const LEDGER = 'docs/rules/process/common/slot-ledger.md';
const BINDINGS = 'bindings.yaml';
const HEADER = ['slot', 'kind', 'read_by', 'bound_in', 'required', 'sensitivity', 'default', 'overridable', 'constraint'];
const NOT_OVERRIDABLE = ['reviewer-a', 'reviewer-b', 'owner'];
const KINDS = new Set(['role', 'value']);
const READERS = new Set(['agent', 'gate', 'generator', 'scan']);
const REQUIRED = new Set(['yes', 'no']);
const SENSITIVITY = new Set(['public', 'private', 'secret']);
const REQUESTS = new Set(['session', 'subagent', 'pr-comment', 'chat', 'cli']);
const ROLE_KEYS = new Set(['actor', 'request', 'mention', 'writes', 'service', 'model']);
const ROLE_REQUIRED = ['actor', 'request'];
const REVIEWERS = ['reviewer-a', 'reviewer-b'];
// The three roles that name the service and the model that takes them; the gate of the review record reads both from the base's bindings.yaml.
const SERVED = ['implementer', 'reviewer-a', 'reviewer-b'];
const BINDING_NAME = /^[a-z0-9][a-z0-9.-]*$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]*$/;
const ENV_PREFIX = /^[A-Z][A-Z0-9_]*_$/;
// The top-level key that is not a slot: the prefix of every environment variable name the bindings refer to.
const PREFIX_KEY = 'env_prefix';
// The record lines that pr-gate reads keep their tool names until the gate changes (known gaps 59). A playbook may write
// them only in this record-line form; they are removed before the text is searched for actor names.
const RECORD_LINE = /- (?:basis-)?(?:opus|codex):/g;

// ---- the ledger ----

/** The rows of the table after `### 台帳`, read up to the next heading. Throws when the header or the separator is not as fixed. */
function parseSlotLedger(text) {
  const lines = text.split('\n');
  const start = lines.indexOf('### 台帳');
  if (start < 0) throw new Error('heading "### 台帳" not found');
  let end = lines.findIndex((l, i) => i > start && /^#{1,6} /.test(l));
  if (end < 0) end = lines.length;
  const table = lines.slice(start + 1, end).filter((l) => l.startsWith('|'));
  const cells = (line) => line.slice(1, line.endsWith('|') ? -1 : undefined).split('|').map((c) => c.trim());
  const [header, separator, ...rows] = table;
  if (!header || JSON.stringify(cells(header)) !== JSON.stringify(HEADER)) throw new Error(`header must be ${HEADER.join(' | ')}`);
  if (!separator || cells(separator).length !== HEADER.length || !cells(separator).every((c) => /^-+$/.test(c))) throw new Error('separator row missing');
  return rows.map((line) => {
    const c = cells(line);
    const [slot, kind, readBy, boundIn, required, sensitivity, def, overridable, constraint] = c;
    return { slot, kind, readBy, boundIn, required, sensitivity, def, overridable, constraint, cellCount: c.length, line };
  });
}

/** Splits a bound_in cell into places, or returns null when anything else is in it. */
function parsePlaces(cell) {
  const parts = cell.split('・');
  const out = [];
  for (const part of parts) {
    const m = /^`([^`]+)`$/.exec(part.trim());
    if (!m) return null;
    const v = m[1];
    let p;
    if ((p = /^git config ([a-z]+\.[A-Za-z]+)$/.exec(v))) out.push({ type: 'git-config', name: p[1] });
    else if ((p = /^env ([A-Z][A-Z0-9_]*)$/.exec(v))) out.push({ type: 'env', name: p[1] });
    else if ((p = /^secret ([A-Z][A-Z0-9_]*)$/.exec(v))) out.push({ type: 'secret', name: p[1] });
    else if (/^[A-Za-z0-9._/-]+$/.test(v) && !v.startsWith('/') && !v.split('/').includes('..')) out.push({ type: 'path', name: v });
    else return null;
  }
  return out;
}

/**
 * Checks parsed rows. `tracked(p)` answers whether a repository path is a tracked file; `readsConfig(k)`, `readsEnv(n)` and
 * `readsSecret(n)` answer whether a script or workflow of the repository reads that git config key, environment variable or
 * secret. Returns a list of problems (empty when the ledger holds).
 */
function checkSlotLedger(rows, { tracked, readsConfig, readsEnv, readsSecret }) {
  const problems = [];
  const seen = new Set();
  for (const r of rows) {
    const at = `slot "${r.slot}"`;
    if (r.cellCount !== HEADER.length) { problems.push(`row must have ${HEADER.length} cells: ${r.line}`); continue; }
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(r.slot)) problems.push(`${at}: the name must be lowercase words joined by hyphens`);
    if (seen.has(r.slot)) problems.push(`duplicate slot "${r.slot}"`);
    seen.add(r.slot);
    if (!KINDS.has(r.kind)) problems.push(`${at}: unknown kind "${r.kind}"`);
    if (!READERS.has(r.readBy)) problems.push(`${at}: unknown read_by "${r.readBy}"`);
    if (!REQUIRED.has(r.required)) problems.push(`${at}: required must be yes or no`);
    if (!SENSITIVITY.has(r.sensitivity)) problems.push(`${at}: unknown sensitivity "${r.sensitivity}"`);
    if (!r.constraint) problems.push(`${at}: constraint is empty`);
    if (r.def && r.sensitivity !== 'public') problems.push(`${at}: a ${r.sensitivity} slot has no default`);
    if (!REQUIRED.has(r.overridable)) problems.push(`${at}: overridable must be yes or no`);
    if (NOT_OVERRIDABLE.includes(r.slot) && r.overridable !== 'no') problems.push(`${at}: the reviewers and the owner are not overridable`);
    const places = parsePlaces(r.boundIn);
    if (places === null || places.length === 0) { problems.push(`${at}: bound_in must be code spans joined by ・ (a path, git config <key>, env <NAME> or secret <NAME>)`); continue; }
    if (r.kind === 'role' && (r.readBy !== 'agent' || places.length !== 1 || places[0].name !== BINDINGS)) problems.push(`${at}: a role is read by agent and bound in ${BINDINGS} only`);
    for (const p of places) {
      if (p.type === 'path' && !tracked(p.name)) problems.push(`${at}: bound_in names a file that is not tracked: ${p.name}`);
      if (p.type === 'git-config' && !readsConfig(p.name)) problems.push(`${at}: no script reads git config ${p.name}`);
      if (p.type === 'env' && !readsEnv(p.name)) problems.push(`${at}: no script or workflow reads the environment variable ${p.name}`);
      if (p.type === 'secret' && !readsSecret(p.name)) problems.push(`${at}: no workflow reads the secret ${p.name}`);
      if (r.sensitivity !== 'public' && p.type === 'path' && p.name !== BINDINGS) problems.push(`${at}: a ${r.sensitivity} value is not bound in a committed file (${p.name})`);
    }
  }
  return problems;
}

// ---- bindings.yaml ----

/**
 * Reads the subset of YAML that bindings.yaml uses: comments and blank lines; a top-level key with a value or with a block of
 * keys indented by two spaces; values that are a double-quoted string without `"` or `\`, `true`, `false`, or a flow list of
 * plain words. Anything else throws.
 */
function parseBindings(text) {
  if (text.includes('\t')) throw new Error('bindings: a tab');
  if (text.includes('\r')) throw new Error('bindings: a carriage return');
  const out = {};
  let current = null;
  const value = (raw, where) => {
    let m;
    if ((m = /^"([^"\\]*)"$/.exec(raw))) return m[1];
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    if ((m = /^\[([a-z0-9, -]*)\]$/.exec(raw))) return m[1].split(',').map((x) => x.trim()).filter((x) => x !== '');
    throw new Error(`bindings: ${where}: a value must be a double-quoted string, true, false or a list of words`);
  };
  text.split('\n').forEach((line, i) => {
    const where = `line ${i + 1}`;
    if (line.trim() === '' || /^#/.test(line)) return;
    let m;
    if ((m = /^([a-z0-9_-]+):(?: (.+))?$/.exec(line))) {
      if (m[1] in out) throw new Error(`bindings: ${where}: duplicate key ${m[1]}`);
      if (m[2] === undefined) { out[m[1]] = {}; current = out[m[1]]; } else { out[m[1]] = value(m[2], where); current = null; }
      return;
    }
    if ((m = /^ {2}([a-z_]+): (.+)$/.exec(line))) {
      if (current === null) throw new Error(`bindings: ${where}: a nested key outside a block`);
      if (m[1] in current) throw new Error(`bindings: ${where}: duplicate key ${m[1]}`);
      current[m[1]] = value(m[2], where);
      return;
    }
    throw new Error(`bindings: ${where}: unsupported line`);
  });
  return out;
}

/** Checks the parsed bindings against the ledger rows. Returns a list of problems. */
function checkBindings(bindings, rows) {
  const problems = [];
  const bySlot = new Map(rows.map((r) => [r.slot, r]));
  const bindable = (r) => (parsePlaces(r.boundIn) ?? []).some((p) => p.type === 'path' && p.name === BINDINGS);
  const prefix = bindings[PREFIX_KEY];
  if (typeof prefix !== 'string' || !ENV_PREFIX.test(prefix)) problems.push(`${PREFIX_KEY} is required: capital letters, digits and _, ending with _`);
  for (const [key, v] of Object.entries(bindings)) {
    if (key === PREFIX_KEY) continue;
    const r = bySlot.get(key);
    if (!r) { problems.push(`"${key}" is not a slot of the ledger`); continue; }
    if (!bindable(r)) { problems.push(`"${key}" is not bound in ${BINDINGS} by the ledger`); continue; }
    if (r.kind === 'role') {
      if (typeof v !== 'object' || Array.isArray(v)) { problems.push(`role "${key}" must be a block of keys`); continue; }
      for (const k of Object.keys(v)) if (!ROLE_KEYS.has(k)) problems.push(`role "${key}": unknown key ${k}`);
      for (const k of ROLE_REQUIRED) {
        if (!(k in v)) problems.push(`role "${key}": ${k} is missing`);
        else if (typeof v[k] !== 'string' || v[k].trim() === '') problems.push(`role "${key}": ${k} must be a non-empty string`);
      }
      if ('request' in v && !REQUESTS.has(v.request)) problems.push(`role "${key}": unknown request`);
      if (v.request === 'pr-comment' && (typeof v.mention !== 'string' || !/^@\S+( @\S+)*$/.test(v.mention))) problems.push(`role "${key}": a pr-comment request needs a mention (@names separated by spaces)`);
      if (v.request !== 'pr-comment' && 'mention' in v) problems.push(`role "${key}": mention is only for a pr-comment request`);
      if ('writes' in v && typeof v.writes !== 'boolean') problems.push(`role "${key}": writes must be true or false`);
      if (REVIEWERS.includes(key) && v.writes !== false) problems.push(`role "${key}": a reviewer must have writes: false`);
      for (const k of ['service', 'model']) {
        if (!SERVED.includes(key)) { if (k in v) problems.push(`role "${key}": ${k} is only for implementer, reviewer-a and reviewer-b`); }
        else if (!(k in v)) problems.push(`role "${key}": ${k} is missing`);
        else if (typeof v[k] !== 'string' || !BINDING_NAME.test(v[k])) problems.push(`role "${key}": ${k} must be a lower-case name`);
      }
    } else if (r.sensitivity === 'public') {
      if (typeof v !== 'string') problems.push(`value "${key}" must be a double-quoted string`);
    } else if (typeof v !== 'string' || !ENV_NAME.test(v)) {
      problems.push(`value "${key}" is ${r.sensitivity}: ${BINDINGS} may hold only the name of the environment variable that has it`);
    } else if (typeof prefix === 'string' && !v.startsWith(prefix)) {
      problems.push(`value "${key}": the environment variable does not start with ${PREFIX_KEY}`);
    }
  }
  for (const r of rows) {
    if (r.kind === 'role' && r.required === 'yes' && !(r.slot in bindings)) problems.push(`required role "${r.slot}" is not bound`);
  }
  const [a, b] = REVIEWERS.map((k) => bindings[k]?.actor);
  if (typeof a === 'string' && a === b) problems.push('reviewer-a and reviewer-b must be different actors');
  const named = (x) => typeof x === 'string' && BINDING_NAME.test(x);
  const models = SERVED.map((k) => bindings[k]?.model);
  if (models.every(named) && new Set(models).size !== SERVED.length) problems.push('the models of implementer, reviewer-a and reviewer-b must be three different values');
  const [serviceOfImplementer, serviceOfB] = [bindings.implementer?.service, bindings['reviewer-b']?.service];
  if (named(serviceOfImplementer) && named(serviceOfB) && serviceOfImplementer === serviceOfB) problems.push('reviewer-b must be on another service than implementer');
  return problems;
}

/** The environment variable names that bindings.yaml refers to for slots that are not public. A value that is not in the
 * form of a name is left out (checkBindings reports it by its slot), so that no message prints it. */
function envReferences(bindings, rows) {
  const bySlot = new Map(rows.map((r) => [r.slot, r]));
  return Object.entries(bindings).filter(([k, v]) => bySlot.get(k)?.kind === 'value' && bySlot.get(k)?.sensitivity !== 'public' && typeof v === 'string' && ENV_NAME.test(v)).map(([, v]) => v).sort();
}

/** Checks `.env.example` (null when it does not exist) against the references: `NAME=` lines only, the same set of names. */
function checkEnvExample(text, references) {
  if (text === null) return references.length === 0 ? [] : ['.env.example is missing: it lists the names that bindings.yaml refers to'];
  if (references.length === 0) return ['.env.example exists although bindings.yaml refers to no environment variable (do not keep an empty one)'];
  const problems = [];
  const names = [];
  text.replace(/\n$/, '').split('\n').forEach((line, i) => {
    const m = /^([A-Z][A-Z0-9_]*)=$/.exec(line);
    if (!m) problems.push(`.env.example line ${i + 1}: must be NAME= with an empty value`);
    else names.push(m[1]);
  });
  const want = [...references].sort();
  const got = [...names].sort();
  if (JSON.stringify(want) !== JSON.stringify(got)) problems.push(`.env.example must list exactly the ${want.length} environment variable names that ${BINDINGS} refers to (it lists ${got.length})`);
  return problems;
}

// ---- playbooks ----

/** The `by:` values of a playbook's steps, read from its front matter. */
function stepRoles(text) {
  const end = text.indexOf('\n---', 4);
  if (!text.startsWith('---\n') || end < 0) return [];
  return [...text.slice(4, end).matchAll(/^ {4}by: *"?([^"\n]*)"?\s*$/gm)].map((m) => m[1]);
}

/** Which names of the bindings a playbook's text contains, after the record-line names are removed: the actor of each
 * role with `writes: false` (the reviewers) and every token of every mention. The actors of the other roles are general
 * phrases (who plans, who implements, who owns the repository), so they are not searched for. Each finding names the slot
 * and the key, never the value, so that no value of bindings.yaml is printed. */
function namedActors(text, bindings) {
  const stripped = text.replace(RECORD_LINE, '').toLowerCase();
  const found = [];
  for (const [slot, v] of Object.entries(bindings)) {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) continue;
    if (v.writes === false && typeof v.actor === 'string' && stripped.includes(v.actor.toLowerCase())) found.push(`the actor of ${slot}`);
    if (typeof v.mention === 'string' && v.mention.split(' ').some((w) => stripped.includes(w.toLowerCase()))) found.push(`a mention of ${slot}`);
  }
  return found;
}

/** Every `.md` file directly in a directory named `playbooks` below docs/rules. */
function playbookFiles(root) {
  const found = [];
  const walk = (rel) => {
    for (const e of readdirSync(path.join(root, rel), { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const child = path.posix.join(rel, e.name);
      if (e.name === 'playbooks') {
        for (const f of readdirSync(path.join(root, child))) if (f.endsWith('.md')) found.push(path.posix.join(child, f));
      }
      walk(child);
    }
  };
  walk('docs/rules');
  return found.sort();
}

// ---- this repository ----

const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8');
const git = (...args) => spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });
const trackedFiles = new Set(git('ls-files', '-z').stdout.split('\0').filter(Boolean));
const textsIn = (dir, filter = () => true) => (existsSync(path.join(repoRoot, dir)) ? readdirSync(path.join(repoRoot, dir)).filter(filter).map((f) => read(path.posix.join(dir, f))) : []);
const scripts = [...textsIn('scripts', (f) => /\.(sh|mjs)$/.test(f)), ...textsIn('.githooks')].join('\n');
const workflows = textsIn('.github/workflows', (f) => /\.ya?ml$/.test(f)).join('\n');
const facts = {
  tracked: (p) => trackedFiles.has(p),
  readsConfig: (k) => scripts.includes(k),
  readsEnv: (n) => new RegExp(`\\b${n}\\b`).test(scripts) || new RegExp(`\\b${n}\\b`).test(workflows),
  readsSecret: (n) => workflows.includes(`secrets.${n}`),
};

describe("this repository's slot ledger and bindings", () => {
  const rows = parseSlotLedger(read(LEDGER));
  const bindings = parseBindings(read(BINDINGS));
  const roles = new Set(rows.filter((r) => r.kind === 'role').map((r) => r.slot));

  it('the ledger holds its form, and every place it names is real', () => {
    assert.deepEqual(checkSlotLedger(rows, facts), []);
  });

  it('has the five roles and the existing places of this repository as rows', () => {
    assert.deepEqual([...roles].sort(), ['implementer', 'owner', 'planner', 'reviewer-a', 'reviewer-b']);
    for (const slot of ['required-contexts', 'privileged-workflows', 'basis-paths', 'scan-exclusions', 'defective-versions', 'product-declaration', 'scan-words', 'scan-owner']) {
      assert.ok(rows.some((r) => r.slot === slot), `row ${slot}`);
    }
  });

  it('bindings.yaml binds exactly the slots of the ledger, with the constraints', () => {
    assert.deepEqual(checkBindings(bindings, rows), []);
  });

  it('has a .env.example only when bindings.yaml refers to environment variables, with exactly those names', () => {
    const file = path.join(repoRoot, '.env.example');
    assert.deepEqual(checkEnvExample(existsSync(file) ? readFileSync(file, 'utf8') : null, envReferences(bindings, rows)), []);
    assert.equal(git('check-ignore', '-q', '.env.example').status, 1, '.env.example may be committed');
  });

  it('marks the reviewers and the owner as not overridable, and the planner and the implementer as overridable', () => {
    const o = Object.fromEntries(rows.filter((r) => r.kind === 'role').map((r) => [r.slot, r.overridable]));
    assert.deepEqual(o, { planner: 'yes', implementer: 'yes', 'reviewer-a': 'no', 'reviewer-b': 'no', owner: 'no' });
  });

  it('keeps .env and .envrc ignored and untracked', () => {
    for (const f of ['.env', '.envrc']) {
      assert.equal(git('check-ignore', '-q', f).status, 0, `${f} is ignored by .gitignore`);
      assert.equal(git('ls-files', '--', f).stdout, '', `${f} is not tracked`);
    }
  });

  it('playbooks name roles from the ledger in by, and never the actors or mentions of the bindings', () => {
    const bad = [];
    for (const rel of playbookFiles(repoRoot)) {
      const text = read(rel);
      for (const role of stepRoles(text)) if (!roles.has(role)) bad.push(`${rel}: by "${role}" is not a role of the ledger`);
      for (const w of namedActors(text, bindings)) bad.push(`${rel}: names ${w}`);
    }
    assert.deepEqual(bad, []);
  });

  it('the record-line names that playbooks may keep are the ones the gate reads', () => {
    const gate = read('scripts/check-review-record.sh');
    for (const line of ['- opus:', '- codex:', '- basis-opus:', '- basis-codex:']) assert.ok(gate.includes(line), line);
  });

  it('the review playbook has steps with by', () => {
    assert.ok(stepRoles(read('docs/rules/process/common/playbooks/review.md')).length > 0);
  });
});

describe('the checks refuse broken input', () => {
  const head = ['### 台帳', '', `| ${HEADER.join(' | ')} |`, `|${HEADER.map(() => '---').join('|')}|`];
  const rowsOf = (...lines) => parseSlotLedger([...head, ...lines, '', '### 次'].join('\n'));
  const role = (name, required = 'yes') => `| ${name} | role | agent | \`bindings.yaml\` | ${required} | public |  | ${NOT_OVERRIDABLE.includes(name) ? 'no' : 'yes'} | c |`;
  const roleRows = ['planner', 'implementer', 'reviewer-a', 'reviewer-b', 'owner'].map((r) => role(r));
  const ok = { tracked: (p) => ['bindings.yaml', 'a.tsv'].includes(p), readsConfig: (k) => k === 'kaninabe.scanWords', readsEnv: (n) => n === 'SCAN_WORDS_FILE', readsSecret: (n) => n === 'SCAN_WORDS' };
  const ledgerProblems = (...lines) => checkSlotLedger(rowsOf(...lines), ok).join('\n');
  const good = {
    env_prefix: 'APP_',
    planner: { actor: 'p', request: 'session' },
    implementer: { actor: 'i', request: 'session', service: 'svc-i', model: 'm-i' },
    'reviewer-a': { actor: 'a', request: 'subagent', writes: false, service: 'svc-a', model: 'm-a' },
    'reviewer-b': { actor: 'b', request: 'pr-comment', mention: '@b', writes: false, service: 'svc-b', model: 'm-b' },
    owner: { actor: 'o', request: 'chat' },
  };
  const bindingProblems = (patch, extraRows = []) => {
    const b = structuredClone(good);
    patch(b);
    return checkBindings(b, rowsOf(...roleRows, ...extraRows)).join('\n');
  };

  it('passes a ledger and bindings that hold', () => {
    assert.equal(ledgerProblems(...roleRows, '| x | value | gate | `a.tsv` | yes | public |  | no | c |', '| w | value | scan | `git config kaninabe.scanWords`・`env SCAN_WORDS_FILE`・`secret SCAN_WORDS` | yes | secret |  | no | c |'), '');
    assert.equal(bindingProblems(() => {}), '');
  });

  it('refuses a ledger with a wrong header or a missing cell', () => {
    assert.throws(() => parseSlotLedger(['### 台帳', '', '| slot | kind |', '|---|---|'].join('\n')), /header must be/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | public |  | no |'), /must have 9 cells/);
  });

  it('refuses unknown kinds, readers, required values and sensitivities, and a duplicate or badly named slot', () => {
    assert.match(ledgerProblems('| x | thing | gate | `a.tsv` | yes | public |  | no | c |'), /unknown kind/);
    assert.match(ledgerProblems('| x | value | human | `a.tsv` | yes | public |  | no | c |'), /unknown read_by/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | maybe | public |  | no | c |'), /required must be yes or no/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | internal |  | no | c |'), /unknown sensitivity/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | public |  | no | c |', '| x | value | gate | `a.tsv` | yes | public |  | no | c |'), /duplicate slot/);
    assert.match(ledgerProblems('| X_1 | value | gate | `a.tsv` | yes | public |  | no | c |'), /lowercase words/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | public |  | no |  |'), /constraint is empty/);
  });

  it('refuses a bound_in that is not code spans, names an untracked file, or a key, variable or secret nothing reads', () => {
    assert.match(ledgerProblems('| x | value | gate | a.tsv | yes | public |  | no | c |'), /bound_in must be code spans/);
    assert.match(ledgerProblems('| x | value | gate | `b.tsv` | yes | public |  | no | c |'), /not tracked: b\.tsv/);
    assert.match(ledgerProblems('| x | value | scan | `git config kaninabe.other` | yes | public |  | no | c |'), /no script reads git config/);
    assert.match(ledgerProblems('| x | value | scan | `env OTHER` | yes | public |  | no | c |'), /environment variable OTHER/);
    assert.match(ledgerProblems('| x | value | scan | `secret OTHER` | yes | secret |  | no | c |'), /no workflow reads the secret OTHER/);
  });

  it('refuses a default on a private or secret slot, an overridable that is not yes or no, and an overridable reviewer or owner', () => {
    assert.match(ledgerProblems('| w | value | scan | `env SCAN_WORDS_FILE` | yes | secret | x | no | c |'), /a secret slot has no default/);
    assert.equal(ledgerProblems('| x | value | gate | `a.tsv` | yes | public | d | no | c |'), '');
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | public |  | maybe | c |'), /overridable must be yes or no/);
    assert.match(ledgerProblems('| owner | role | agent | `bindings.yaml` | yes | public |  | yes | c |'), /not overridable/);
    assert.match(ledgerProblems('| reviewer-b | role | agent | `bindings.yaml` | yes | public |  | yes | c |'), /not overridable/);
  });

  it('checks .env.example against the references', () => {
    assert.deepEqual(checkEnvExample(null, []), []);
    assert.deepEqual(checkEnvExample('APP_A=\nAPP_B=\n', ['APP_A', 'APP_B']), []);
    assert.match(checkEnvExample(null, ['APP_A']).join(), /is missing/);
    assert.match(checkEnvExample('', []).join(), /exists although/);
    assert.match(checkEnvExample('APP_A=v\n', ['APP_A']).join(), /must be NAME= with an empty value/);
    assert.match(checkEnvExample('APP_A=\n', ['APP_A', 'APP_B']).join(), /must list exactly the/);
    assert.match(checkEnvExample('APP_A=\nAPP_C=\n', ['APP_A']).join(), /must list exactly the/);
    assert.doesNotMatch(checkEnvExample('APP_A=\nAPP_C=\n', ['APP_A']).join() + checkEnvExample('APP_A=v\n', ['APP_A']).join(), /APP_/);
  });

  it('refuses a role bound elsewhere, and a private or secret value bound in a committed file', () => {
    assert.match(ledgerProblems('| r | role | agent | `a.tsv` | yes | public |  | no | c |'), /a role is read by agent and bound in bindings\.yaml only/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | private |  | no | c |'), /a private value is not bound in a committed file/);
    assert.match(ledgerProblems('| x | value | gate | `a.tsv` | yes | secret |  | no | c |'), /a secret value is not bound in a committed file/);
  });

  it('refuses a missing or malformed env_prefix', () => {
    assert.match(bindingProblems((b) => { delete b.env_prefix; }), /env_prefix is required/);
    assert.match(bindingProblems((b) => { b.env_prefix = 'APP'; }), /env_prefix is required/);
    assert.match(bindingProblems((b) => { b.env_prefix = 'app_'; }), /env_prefix is required/);
  });

  it('refuses a key that is not a slot, or a slot the ledger does not bind in bindings.yaml', () => {
    assert.match(bindingProblems((b) => { b.helper = { actor: 'h' }; }), /"helper" is not a slot of the ledger/);
    assert.match(bindingProblems((b) => { b.x = 'v'; }, ['| x | value | gate | `a.tsv` | yes | public |  | no | c |']), /"x" is not bound in bindings\.yaml/);
  });

  it('refuses a missing required role, an unknown key, and a missing or empty actor or request', () => {
    assert.match(bindingProblems((b) => { delete b.owner; }), /required role "owner" is not bound/);
    assert.match(bindingProblems((b) => { b.owner.kind = 'x'; }), /unknown key kind/);
    assert.match(bindingProblems((b) => { delete b.owner.request; }), /role "owner": request is missing/);
    assert.match(bindingProblems((b) => { delete b.planner.actor; }), /role "planner": actor is missing/);
    assert.match(bindingProblems((b) => { b.planner.unwritten = ['actor']; }), /unknown key unwritten/);
    assert.match(bindingProblems((b) => { b.owner.actor = ' '; }), /actor must be a non-empty string/);
  });

  it('refuses an unknown request, a pr-comment without a mention, and a mention without a pr-comment', () => {
    assert.match(bindingProblems((b) => { b.owner.request = 'mail'; }), /role "owner": unknown request$/);
    assert.doesNotMatch(bindingProblems((b) => { b.owner.request = 'mail'; }), /mail/);
    assert.match(bindingProblems((b) => { delete b['reviewer-b'].mention; }), /needs a mention/);
    assert.match(bindingProblems((b) => { b['reviewer-b'].mention = 'b'; }), /needs a mention/);
    assert.match(bindingProblems((b) => { b.owner.mention = '@o'; }), /mention is only for a pr-comment request/);
  });

  it('refuses a reviewer that writes, a missing writes, and the same actor for both reviewers', () => {
    assert.match(bindingProblems((b) => { b['reviewer-a'].writes = true; }), /"reviewer-a": a reviewer must have writes: false/);
    assert.match(bindingProblems((b) => { delete b['reviewer-b'].writes; }), /"reviewer-b": a reviewer must have writes: false/);
    assert.match(bindingProblems((b) => { b['reviewer-b'].actor = 'a'; }), /must be different actors/);
  });

  it('refuses a service or a model that is missing, not a lower-case name, or on a role that does not take it (the keys of the review record gate)', () => {
    for (const k of ['service', 'model']) {
      assert.match(bindingProblems((b) => { delete b.implementer[k]; }), new RegExp(`role "implementer": ${k} is missing`));
      assert.match(bindingProblems((b) => { delete b['reviewer-a'][k]; }), new RegExp(`role "reviewer-a": ${k} is missing`));
      assert.match(bindingProblems((b) => { delete b['reviewer-b'][k]; }), new RegExp(`role "reviewer-b": ${k} is missing`));
      for (const bad of ['Upper', '', '-x', 'a b', 'a_b', 7, true, ['a']]) {
        const text = bindingProblems((b) => { b['reviewer-a'][k] = bad; });
        assert.match(text, new RegExp(`role "reviewer-a": ${k} must be a lower-case name$`, 'm'));
        assert.doesNotMatch(text, /Upper|a b|a_b/);
      }
      assert.equal(bindingProblems((b) => { b.implementer[k] = 'a-b.c9'; b['reviewer-a'][k] = '9x'; }), '');
      for (const role of ['planner', 'owner']) {
        assert.match(bindingProblems((b) => { b[role][k] = 'x'; }), new RegExp(`role "${role}": ${k} is only for implementer, reviewer-a and reviewer-b$`, 'm'));
        assert.doesNotMatch(bindingProblems((b) => { b[role][k] = 'Secret Value'; }), /lower-case|Secret/);
      }
    }
  });

  it('puts the new problems of a role after its existing ones, service before model, and the rules between roles after the rule on the actors', () => {
    const own = bindingProblems((b) => { b['reviewer-a'].writes = true; b['reviewer-a'].service = 'X'; b['reviewer-a'].model = 'Y'; });
    const first = (text, re) => text.search(re);
    assert.ok(first(own, /a reviewer must have writes/) < first(own, /service must be a lower-case name/) && first(own, /service must be a lower-case name/) < first(own, /model must be a lower-case name/));
    const between = bindingProblems((b) => { b['reviewer-b'].actor = 'a'; b['reviewer-b'].model = 'm-i'; b['reviewer-b'].service = 'svc-i'; });
    assert.ok(first(between, /must be different actors/) < first(between, /three different values/) && first(between, /three different values/) < first(between, /another service/));
  });

  it('refuses two roles with the same model, and a reviewer-b on the service of the implementer, but only when every value compared fits the form', () => {
    assert.match(bindingProblems((b) => { b['reviewer-a'].model = 'm-i'; }), /^the models of implementer, reviewer-a and reviewer-b must be three different values$/m);
    assert.match(bindingProblems((b) => { b['reviewer-b'].model = 'm-a'; }), /three different values/);
    assert.match(bindingProblems((b) => { b['reviewer-b'].model = 'm-i'; }), /three different values/);
    assert.match(bindingProblems((b) => { b['reviewer-b'].service = 'svc-i'; }), /^reviewer-b must be on another service than implementer$/m);
    assert.equal(bindingProblems((b) => { b['reviewer-a'].service = 'svc-i'; }), '', 'reviewer-a may share the service of the implementer');
    assert.doesNotMatch(bindingProblems((b) => { b['reviewer-a'].model = 'M-I'; b.implementer.model = 'M-I'; }), /three different/);
    assert.doesNotMatch(bindingProblems((b) => { delete b['reviewer-a'].model; b.implementer.model = 'm-b'; }), /three different/);
    assert.doesNotMatch(bindingProblems((b) => { b['reviewer-b'].service = 7; b.implementer.service = 7; }), /another service/);
    assert.doesNotMatch(bindingProblems((b) => { delete b.implementer.service; b['reviewer-b'].service = 'svc-i'; }), /another service/);
    assert.doesNotMatch(bindingProblems((b) => { delete b.implementer; }), /three different|another service/);
  });

  it('refuses a value of a private or secret slot in bindings.yaml unless it is the name of an environment variable', () => {
    const rows = ['| p | value | agent | `bindings.yaml` | no | private |  | no | c |', '| s | value | agent | `bindings.yaml` | no | secret |  | no | c |', '| u | value | agent | `bindings.yaml` | no | public |  | no | c |'];
    assert.equal(bindingProblems((b) => { b.p = 'APP_OWNER_NAME'; b.s = 'APP_API_TOKEN'; b.u = 'plain value'; }, rows), '');
    assert.match(bindingProblems((b) => { b.s = 'API_TOKEN'; }, rows), /value "s": the environment variable does not start with env_prefix$/);
    assert.doesNotMatch(bindingProblems((b) => { b.s = 'API_TOKEN'; }, rows), /API_TOKEN|APP_/);
    assert.match(bindingProblems((b) => { b.p = 'someone'; }, rows), /"p" is private/);
    assert.match(bindingProblems((b) => { b.s = 'sk-123'; }, rows), /"s" is secret/);
    assert.doesNotMatch(bindingProblems((b) => { b.p = 'someone'; b.s = 'sk-123'; }, rows), /someone|sk-123/);
    assert.deepEqual(envReferences({ p: 'someone', s: 'APP_API_TOKEN' }, rowsOf(...rows)), ['APP_API_TOKEN']);
    assert.match(bindingProblems((b) => { b.u = true; }, rows), /"u" must be a double-quoted string/);
  });

  it('reads only the YAML subset, and refuses the rest', () => {
    assert.deepEqual(parseBindings('env_prefix: "APP_"\n'), { env_prefix: 'APP_' });
    assert.deepEqual(parseBindings('# c\nowner:\n  actor: "o"\n  writes: false\n  list: [a, b]\n'), { owner: { actor: 'o', writes: false, list: ['a', 'b'] } });
    assert.throws(() => parseBindings('owner:\n  actor: o\n'), /a value must be/);
    assert.throws(() => parseBindings('owner:\n  actor: "o" # c\n'), /a value must be/);
    assert.throws(() => parseBindings('owner:\n    actor: "o"\n'), /unsupported line/);
    assert.throws(() => parseBindings('owner:\n  actor: sekrit\n'), (e) => /line 2: a value must be/.test(e.message) && !e.message.includes('sekrit'));
    assert.throws(() => parseBindings('owner:\n    actor: "sekrit"\n'), (e) => /line 2: unsupported line$/.test(e.message) && !e.message.includes('sekrit'));
    assert.throws(() => parseBindings('owner:\n  actor: "o"\nowner:\n  actor: "p"\n'), /duplicate key owner/);
    assert.throws(() => parseBindings('owner:\n\tactor: "o"\n'), /a tab/);
    assert.throws(() => parseBindings('  actor: "o"\n'), /outside a block/);
  });

  it('finds roles outside the vocabulary in by, and actors or mentions in a playbook, but not the record-line names', () => {
    const text = (by, body) => `---\nsteps:\n  - id: a\n    by: "${by}"\n    do: "${body}"\n---\n`;
    const b = { 'reviewer-a': { actor: 'Opus', writes: false }, 'reviewer-b': { actor: 'Codex', mention: '@codex @dot', writes: false }, owner: { actor: 'the owner' } };
    assert.deepEqual(stepRoles(text('reviewer', 'x')), ['reviewer']);
    assert.deepEqual(namedActors(text('reviewer-a', 'ask Codex'), b), ['the actor of reviewer-b']);
    assert.deepEqual(namedActors(text('reviewer-a', 'ask with @dot'), b), ['a mention of reviewer-b']);
    assert.deepEqual(namedActors(text('reviewer-a', 'write - opus: and - codex: and - basis-codex:'), b), []);
    assert.deepEqual(namedActors(text('reviewer-a', 'the opus line'), b), ['the actor of reviewer-a']);
    assert.deepEqual(namedActors(text('reviewer-a', 'write - OPUS: here'), b), ['the actor of reviewer-a']);
    assert.deepEqual(namedActors(text('owner', 'ask the owner'), b), []);
  });
});
