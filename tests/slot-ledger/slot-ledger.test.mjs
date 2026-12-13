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
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// node:test has no table form: `it.each(rows)(title, fn)` runs `fn(...row)` for each row (a row that is not a list is the one argument), `%s` in the title being its first element.
it.each = (rows) => (title, fn) => rows.forEach((row) => {
  const args = Array.isArray(row) ? row : [row];
  it(title.replace('%s', String(args[0])), () => fn(...args));
});

const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const LEDGER = 'docs/rules/process/common/slot-ledger.md';
const BINDINGS = 'bindings.yaml';
const HEADER = ['slot', 'kind', 'read_by', 'bound_in', 'required', 'sensitivity', 'default', 'overridable', 'constraint'];
const NOT_OVERRIDABLE = ['planner', 'implementer', 'reviewer-a', 'reviewer-b', 'owner'];
const KINDS = new Set(['role', 'value', 'table']);
// The names of the rows of kind `table`: each stands for a family of top-level blocks of bindings.yaml, whose prefix is the row name without the final `s`, then `-`.
const FAMILIES = ['actors', 'casts', 'services'];
// The one block `identity` (ST-33): a row of kind `table` that is not a family; its top-level key is its own name.
const IDENTITY = 'identity';
const IDENTITY_KEYS = ['author_name', 'author_email', 'committer_name', 'committer_email', 'refused_keys'];
const IDENTITY_STRINGS = IDENTITY_KEYS.slice(0, 4);
const REFUSED_KEY = /^[a-z][a-z0-9-]{0,63}$/;
const identityStringHolds = (v) => {
  if (typeof v !== 'string' || v === '' || Buffer.byteLength(v, 'utf8') > 256) return false;
  if (/[\u0000-\u001f\u007f\ufffd<>]/.test(v)) return false;
  return !/^[ ,:;"'\\]|[ ,:;"'\\]$/.test(v);
};
const familyPrefix = (row) => `${row.slice(0, -1)}-`;
const READERS = new Set(['agent', 'gate', 'generator', 'scan']);
const REQUIRED = new Set(['yes', 'no']);
const SENSITIVITY = new Set(['public', 'private', 'secret']);
const REQUESTS = new Set(['session', 'subagent', 'pr-comment', 'chat', 'cli']);
const ACTOR_REQUESTS = new Set([...REQUESTS, 'task']);
const ROLE_KEYS = new Set(['actor', 'request', 'mention', 'writes']);
const ROLE_REQUIRED = ['actor', 'request'];
// The four roles that only say whether they write: who takes them is a cast's business.
const ROLE_WRITES = { planner: true, implementer: true, 'reviewer-a': false, 'reviewer-b': false };
const ACTOR_KEYS = ['name', 'service', 'model', 'request', 'mention'];
const CAST_KEYS = ['state', 'planner', 'implementer', 'reviewer_a', 'reviewer_b'];
const CAST_ACTORS = CAST_KEYS.slice(1);
const GUARDS = ['guard_scan', 'guard_words', 'guard_refuse'];
const SERVICE_WORDS = {
  guard_scan: ['before', 'after'], guard_words: ['before', 'after'], guard_refuse: ['before', 'after'],
  guard_read: ['confirmed', 'declared', 'unconfirmed'], guard_texts: ['sender', 'none'], git_identity: ['clone', 'platform', 'unconfirmed'],
  setup: ['environment', 'script'], network: ['policy', 'off'], inputs: ['any', 'public-only'], start: ['session', 'task'],
};
const SERVICE_KEYS = [...Object.keys(SERVICE_WORDS), 'guard_read_model', 'app'];
const NAME_FORM = { actors: /^[a-z0-9]+(-[a-z0-9]+)*$/, casts: /^[a-z0-9]+$/, services: /^[a-z0-9]+(-[a-z0-9]+)*$/ };
const MENTION = /^@\S+( @\S+)*$/;
// The transition exception of `guard_read: "declared"` (S6): the service of the default cast's implementer and its block without
// guard_read_model, or null once that service is confirmed. A PR that moves the default implementer or changes the block must end with
// `confirmed` and set this to null (docs/rules/process/common/slot-ledger.md).
const DECLARED_EXCEPTION = {
  service: 'anthropic',
  block: { guard_scan: 'before', guard_words: 'before', guard_refuse: 'before', guard_read: 'declared', guard_texts: 'sender', git_identity: 'clone', setup: 'script', network: 'policy', inputs: 'any', start: 'session', app: 'claude' },
};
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
    if (NOT_OVERRIDABLE.includes(r.slot) && r.overridable !== 'no') problems.push(`${at}: the planner, the implementer, the reviewers and the owner are not overridable`);
    if (FAMILIES.some((f) => r.slot.startsWith(familyPrefix(f)))) problems.push(`${at}: the name starts with the prefix of a family of blocks`);
    if (r.kind !== 'table' && FAMILIES.includes(r.slot)) problems.push(`${at}: the name of a family of blocks is for a row of kind table`);
    const places = parsePlaces(r.boundIn);
    if (places === null || places.length === 0) { problems.push(`${at}: bound_in must be code spans joined by ・ (a path, git config <key>, env <NAME> or secret <NAME>)`); continue; }
    if (r.kind === 'table') {
      if (!FAMILIES.includes(r.slot) && r.slot !== IDENTITY) problems.push(`${at}: a table is one of ${[...FAMILIES, IDENTITY].join(', ')}`);
      if (r.readBy !== 'gate') problems.push(`${at}: a table is read by gate`);
      if (places.length !== 1 || places[0].name !== BINDINGS) problems.push(`${at}: a table is bound in ${BINDINGS} only`);
      if (r.required !== 'yes') problems.push(`${at}: a table is required`);
      if (r.sensitivity !== 'public') problems.push(`${at}: a table is public`);
      if (r.def) problems.push(`${at}: a table has no default`);
      if (r.overridable !== 'no') problems.push(`${at}: a table is not overridable`);
    }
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

/** I1 to I3 on the block `identity`: the problems name the key and never a value. */
function checkIdentity(block, add) {
  const keys = Object.keys(block);
  for (const k of IDENTITY_KEYS) if (!keys.includes(k)) add('I1', `"${IDENTITY}": ${k} is missing`);
  for (const k of keys) if (!IDENTITY_KEYS.includes(k)) add('I1', `"${IDENTITY}": unknown key ${k}`);
  for (const k of IDENTITY_STRINGS) if (k in block && !identityStringHolds(block[k])) add('I2', `"${IDENTITY}": ${k} is not a well-formed string`);
  const list = block.refused_keys;
  if ('refused_keys' in block) {
    if (!Array.isArray(list) || list.length === 0) add('I3', `"${IDENTITY}": refused_keys must be a list of at least one item`);
    else {
      if (!list.every((item) => typeof item === 'string' && REFUSED_KEY.test(item))) add('I3', `"${IDENTITY}": an item of refused_keys is not of the form`);
      if (new Set(list).size !== list.length) add('I3', `"${IDENTITY}": refused_keys holds an item twice`);
    }
  }
}

/** Checks the parsed bindings against the ledger rows. Returns a list of problems, each beginning with the id of its rule in
 * square brackets. A problem names a block's key and the key inside it, and never a value. `exception` is the pinned transition
 * exception of `guard_read: "declared"` (S6): null, or `{ service, block }`. */
function checkBindings(bindings, rows, exception = DECLARED_EXCEPTION) {
  const problems = [];
  const add = (id, text) => problems.push(`[${id}] ${text}`);
  const bySlot = new Map(rows.map((r) => [r.slot, r]));
  const bindable = (r) => (parsePlaces(r.boundIn) ?? []).some((p) => p.type === 'path' && p.name === BINDINGS);
  const prefix = bindings[PREFIX_KEY];
  if (typeof prefix !== 'string' || !ENV_PREFIX.test(prefix)) add('top', `${PREFIX_KEY} is required: capital letters, digits and _, ending with _`);
  const blocks = { actors: new Map(), casts: new Map(), services: new Map() };
  let identity = null;
  for (const [key, v] of Object.entries(bindings)) {
    if (key === PREFIX_KEY) continue;
    if (key === IDENTITY) {
      if (!bySlot.has(key)) add('top', `"${key}" is not a slot of the ledger`);
      else if (!isBlock(v)) add('top', `"${key}" must be a block of keys`);
      else identity = v;
      continue;
    }
    if (FAMILIES.includes(key)) { add('top', `"${key}" is a family of the ledger: it is bound by its blocks, not by a key of its own`); continue; }
    const family = FAMILIES.find((f) => key.startsWith(familyPrefix(f)));
    if (family !== undefined) {
      const rest = key.slice(familyPrefix(family).length);
      if (!NAME_FORM[family].test(rest)) add('top', `"${key}": the name does not fit the form of ${family}`);
      else if (bySlot.get(family)?.kind !== 'table') add('top', `"${key}" is not a slot of the ledger`);
      else if (!isBlock(v)) add('top', `"${key}" must be a block of keys`);
      else blocks[family].set(rest, v);
      continue;
    }
    const r = bySlot.get(key);
    if (!r) { add('top', `"${key}" is not a slot of the ledger`); continue; }
    if (!bindable(r)) { add('top', `"${key}" is not bound in ${BINDINGS} by the ledger`); continue; }
    if (r.kind === 'role') {
      if (!isBlock(v)) { add('top', `role "${key}" must be a block of keys`); continue; }
      if (Object.hasOwn(ROLE_WRITES, key)) {
        for (const k of Object.keys(v)) if (k !== 'writes') add('role', `role "${key}": unknown key ${k}`);
        if (v.writes !== ROLE_WRITES[key]) add('role', `role "${key}": ${ROLE_WRITES[key] ? `the ${key} must have writes: true` : 'a reviewer must have writes: false'}`);
        continue;
      }
      for (const k of Object.keys(v)) if (!ROLE_KEYS.has(k)) add('role', `role "${key}": unknown key ${k}`);
      for (const k of ROLE_REQUIRED) {
        if (!(k in v)) add('role', `role "${key}": ${k} is missing`);
        else if (typeof v[k] !== 'string' || v[k].trim() === '') add('role', `role "${key}": ${k} must be a non-empty string`);
      }
      if ('request' in v && !REQUESTS.has(v.request)) add('role', `role "${key}": unknown request`);
      if (v.request === 'pr-comment' && (typeof v.mention !== 'string' || !MENTION.test(v.mention))) add('role', `role "${key}": a pr-comment request needs a mention (@names separated by spaces)`);
      if (v.request !== 'pr-comment' && 'mention' in v) add('role', `role "${key}": mention is only for a pr-comment request`);
      if ('writes' in v && typeof v.writes !== 'boolean') add('role', `role "${key}": writes must be true or false`);
    } else if (r.sensitivity === 'public') {
      if (typeof v !== 'string') add('top', `value "${key}" must be a double-quoted string`);
    } else if (typeof v !== 'string' || !ENV_NAME.test(v)) {
      add('top', `value "${key}" is ${r.sensitivity}: ${BINDINGS} may hold only the name of the environment variable that has it`);
    } else if (typeof prefix === 'string' && !v.startsWith(prefix)) {
      add('top', `value "${key}": the environment variable does not start with ${PREFIX_KEY}`);
    }
  }
  for (const r of rows) {
    if (r.kind === 'role' && r.required === 'yes' && !(r.slot in bindings)) add('top', `required role "${r.slot}" is not bound`);
    if (r.kind === 'table' && r.required === 'yes' && FAMILIES.includes(r.slot) && blocks[r.slot].size === 0) add('top', `required table ${r.slot} is not bound`);
    if (r.kind === 'table' && r.required === 'yes' && r.slot === IDENTITY && identity === null && !(IDENTITY in bindings && !isBlock(bindings[IDENTITY]))) add('top', `required table ${IDENTITY} is not bound`);
  }
  if (identity !== null) checkIdentity(identity, add);
  const passA1 = checkActors(blocks, add);
  const passC1 = checkCasts(blocks, bySlot.get('casts')?.kind === 'table', add);
  const passS1 = checkServices(blocks, add);
  for (const [name, cast] of blocks.casts) {
    if (!passC1.has(name) || !CAST_ACTORS.every((k) => passA1.has(cast[k]))) continue;
    const planner = blocks.actors.get(cast.planner);
    const implementer = blocks.actors.get(cast.implementer);
    const reviewerA = blocks.actors.get(cast.reviewer_a);
    const reviewerB = blocks.actors.get(cast.reviewer_b);
    const trio = [implementer, reviewerA, reviewerB];
    const at = `"cast-${name}"`;
    if (new Set(trio.map((a) => a.model)).size !== 3) add('C3', `${at}: the models of the three actors must be three different values`);
    if (new Set(trio.map((a) => a.name)).size !== 3) add('C3', `${at}: the names of the three actors must be three different values`);
    if (reviewerB.service === implementer.service) add('C3', `${at}: reviewer_b must be on another service than implementer`);
    for (const k of CAST_ACTORS) {
      if (!blocks.services.has(blocks.actors.get(cast[k]).service)) add('C4', `${at}: the actor of ${k} is on a service that has no block`);
    }
    if (planner.model === reviewerA.model || planner.model === reviewerB.model) add('C7', `${at}: the model of the planner must differ from both reviewer models`);
    if (planner.service === reviewerA.service && planner.service === reviewerB.service) add('C7', `${at}: the planner must be on another service than at least one reviewer`);
    const svc = blocks.services.get(implementer.service);
    if (svc === undefined || !passS1.has(implementer.service)) continue;
    if ('guard_read_model' in svc && svc.guard_read_model === implementer.model) add('C5', `${at}: the reader's model of the service of implementer must differ from the model of the implementer`);
    if (blocks.casts.get(name).state === 'active') {
      if (svc.git_identity === 'unconfirmed') add('C6', `${at}: the service of implementer must not have git_identity unconfirmed`);
      if (!(svc.guard_read === 'confirmed' || (svc.guard_read === 'declared' && name === 'default'))) add('C6', `${at}: the service of implementer must have guard_read confirmed (declared only for cast-default)`);
    }
  }
  const named = new Set([...blocks.actors.values()].map((a) => a.service).filter((s) => typeof s === 'string'));
  const apps = new Map();
  for (const [name, svc] of blocks.services) {
    if (!named.has(name)) add('S5', `"service-${name}" is named by no actor`);
    if (typeof svc.app === 'string') {
      if (apps.has(svc.app)) add('S5', `"service-${name}": app is the same as that of "service-${apps.get(svc.app)}"`);
      else apps.set(svc.app, name);
    }
  }
  checkDeclared(blocks, passA1, passC1, exception, add);
  return problems;
}

const isBlock = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v) => typeof v === 'string';

/** A1 and A2: the actor blocks. Returns the names of the blocks that pass A1. */
function checkActors(blocks, add) {
  const pass = new Set();
  const named = new Set();
  for (const cast of blocks.casts.values()) for (const k of CAST_ACTORS) if (text(cast[k])) named.add(cast[k]);
  for (const [name, b] of blocks.actors) {
    const at = `"actor-${name}"`;
    let bad = false;
    const fail = (message) => { add('A1', `${at}: ${message}`); bad = true; };
    for (const k of Object.keys(b)) if (!ACTOR_KEYS.includes(k)) fail(`unknown key ${k}`);
    for (const k of ['name', 'service', 'model', 'request']) if (!(k in b)) fail(`${k} is missing`);
    if ('name' in b && (!text(b.name) || b.name.trim() === '')) fail('name must be a non-empty string');
    if ('service' in b && (!text(b.service) || !NAME_FORM.services.test(b.service))) fail('service must be a service name');
    if ('model' in b && (!text(b.model) || !BINDING_NAME.test(b.model))) fail('model must be a lower-case name');
    if ('request' in b && !ACTOR_REQUESTS.has(b.request)) fail('unknown request');
    if (b.request === 'pr-comment' && (!text(b.mention) || !MENTION.test(b.mention))) fail('a pr-comment request needs a mention (@names separated by spaces)');
    if (b.request !== 'pr-comment' && 'mention' in b) fail('mention is only for a pr-comment request');
    if (!bad) pass.add(name);
    if (!named.has(name)) add('A2', `${at} is named by no cast`);
  }
  return pass;
}

/** C1 and C2: the cast blocks. Returns the names of the blocks that pass C1. */
function checkCasts(blocks, hasRow, add) {
  const pass = new Set();
  for (const [name, b] of blocks.casts) {
    const at = `"cast-${name}"`;
    let bad = false;
    const fail = (message) => { add('C1', `${at}: ${message}`); bad = true; };
    for (const k of Object.keys(b)) if (!CAST_KEYS.includes(k)) fail(`unknown key ${k}`);
    if (!('state' in b)) fail('state is missing');
    else if (b.state !== 'active' && b.state !== 'candidate') fail('state must be "active" or "candidate"');
    for (const k of CAST_ACTORS) {
      if (!(k in b)) fail(`${k} is missing`);
      else if (!text(b[k]) || !NAME_FORM.actors.test(b[k])) fail(`${k} must be an actor name`);
      else if (!blocks.actors.has(b[k])) fail(`${k} names an actor block that does not exist`);
    }
    if (!bad) pass.add(name);
  }
  if (hasRow) {
    const d = blocks.casts.get('default');
    if (d === undefined) add('C2', 'cast-default is missing');
    else if (d.state !== 'active') add('C2', '"cast-default": state must be "active"');
  }
  return pass;
}

/** S1 to S3: the service blocks. Returns the names of the blocks that pass S1. */
function checkServices(blocks, add) {
  const pass = new Set();
  for (const [name, b] of blocks.services) {
    const at = `"service-${name}"`;
    let bad = false;
    const fail = (id, message) => { add(id, `${at}: ${message}`); if (id === 'S1') bad = true; };
    for (const k of Object.keys(b)) if (!SERVICE_KEYS.includes(k)) fail('S1', `unknown key ${k}`);
    for (const [k, words] of Object.entries(SERVICE_WORDS)) {
      if (!(k in b)) fail('S1', `${k} is missing`);
      else if (!words.includes(b[k])) fail('S1', `${k} must be one of ${words.join(', ')}`);
    }
    if (!('app' in b)) fail('S1', 'app is missing');
    else if (!text(b.app) || !BINDING_NAME.test(b.app)) fail('S1', 'app must be a lower-case name');
    if ('guard_read_model' in b ? !text(b.guard_read_model) || !BINDING_NAME.test(b.guard_read_model) : b.guard_read !== 'unconfirmed') {
      fail('S1', 'guard_read_model must be a lower-case name (it may be absent only with guard_read unconfirmed)');
    }
    if (bad) continue;
    pass.add(name);
    for (const k of GUARDS) if (b[k] === 'after' && !(b.network === 'off' && b.inputs === 'public-only')) fail('S2', `${k} after needs network off and inputs public-only`);
    if (b.guard_read === 'declared' && b.start !== 'session') fail('S3', 'guard_read declared needs start session');
  }
  return pass;
}

/** S4 and S6: where `declared` stands, and the pinned exception. Judged only when cast-default and its implementer's service are readable. */
function checkDeclared(blocks, passA1, passC1, exception, add) {
  const d = blocks.casts.get('default');
  if (d === undefined || !passC1.has('default') || !passA1.has(d.implementer)) return;
  const name = blocks.actors.get(d.implementer).service;
  const own = blocks.services.get(name);
  if (own === undefined) return;
  for (const [other, svc] of blocks.services) {
    if (svc.guard_read === 'declared' && other !== name) add('S4', `"service-${other}": guard_read declared stands only on the service of the implementer of cast-default`);
  }
  const at = `"service-${name}"`;
  const declared = own.guard_read === 'declared';
  if (declared && exception === null) add('S6', `${at}: guard_read declared has no pinned exception (the constant is null): it must be confirmed`);
  else if (!declared && exception !== null) add('S6', `${at}: the pinned exception is still set although guard_read is not declared: set the constant to null`);
  else if (declared) {
    const { guard_read_model: _model, ...rest } = own;
    const same = exception.service === name && Object.keys(rest).length === Object.keys(exception.block).length && Object.entries(exception.block).every(([k, v]) => rest[k] === v);
    if (!same) add('S6', `${at}: the service or its block differs from the pinned exception (only the reader's model may change)`);
  }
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

/** Which names of the bindings a playbook's text contains, after the record-line names are removed: the `name` of every actor
 * that some cast names as `reviewer_a` or `reviewer_b`, and every token of every mention (of an actor and of a role). The
 * `name` of an actor that no cast names as a reviewer is a general phrase, as is the `actor` of a direct role, so they are not
 * searched for. Each finding names the block and the key, never the value, so that no value of bindings.yaml is printed. */
function namedActors(text, bindings) {
  const stripped = text.replace(RECORD_LINE, '').toLowerCase();
  const reviewers = new Set();
  for (const [key, v] of Object.entries(bindings)) {
    if (key.startsWith('cast-') && isBlock(v)) for (const k of ['reviewer_a', 'reviewer_b']) if (typeof v[k] === 'string') reviewers.add(v[k]);
  }
  const found = [];
  for (const [key, v] of Object.entries(bindings)) {
    if (!isBlock(v)) continue;
    if (key.startsWith('actor-') && reviewers.has(key.slice('actor-'.length)) && typeof v.name === 'string' && stripped.includes(v.name.toLowerCase())) found.push(`the name of ${key}`);
    if (typeof v.mention === 'string' && v.mention.split(' ').some((w) => stripped.includes(w.toLowerCase()))) found.push(`a mention of ${key}`);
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

  it('has the six roles, the three tables, the identity row and the existing places of this repository as rows', () => {
    assert.deepEqual([...roles].sort(), ['implementer', 'owner', 'planner', 'reviewer-a', 'reviewer-b', 'strategist']);
    assert.deepEqual(rows.filter((r) => r.kind === 'table').map((r) => r.slot), [...FAMILIES, IDENTITY]);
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

  it('marks only the strategist as overridable among the six roles', () => {
    const o = Object.fromEntries(rows.filter((r) => r.kind === 'role').map((r) => [r.slot, r.overridable]));
    assert.deepEqual(o, { strategist: 'yes', planner: 'no', implementer: 'no', 'reviewer-a': 'no', 'reviewer-b': 'no', owner: 'no' });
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

  it('AGENTS.md names no actor and no mention of the bindings: it speaks of roles (ST-32, D1)', () => {
    assert.deepEqual(namedActors(read('AGENTS.md'), bindings), []);
  });

  it('the review playbook has steps with by', () => {
    assert.ok(stepRoles(read('docs/rules/process/common/playbooks/review.md')).length > 0);
  });
});

describe('the checks refuse broken input', () => {
  const head = ['### 台帳', '', `| ${HEADER.join(' | ')} |`, `|${HEADER.map(() => '---').join('|')}|`];
  const rowsOf = (...lines) => parseSlotLedger([...head, ...lines, '', '### 次'].join('\n'));
  const role = (name, required = 'yes') => `| ${name} | role | agent | \`bindings.yaml\` | ${required} | public |  | ${NOT_OVERRIDABLE.includes(name) ? 'no' : 'yes'} | c |`;
  const tableRow = (name) => `| ${name} | table | gate | \`bindings.yaml\` | yes | public |  | no | c |`;
  const roleRows = ['strategist', 'planner', 'implementer', 'reviewer-a', 'reviewer-b', 'owner'].map((r) => role(r));
  const tableRows = FAMILIES.map(tableRow);
  const ok = { tracked: (p) => ['bindings.yaml', 'a.tsv'].includes(p), readsConfig: (k) => k === 'kaninabe.scanWords', readsEnv: (n) => n === 'SCAN_WORDS_FILE', readsSecret: (n) => n === 'SCAN_WORDS' };
  const ledgerProblems = (...lines) => checkSlotLedger(rowsOf(...lines), ok).join('\n');
  const service = (app, over = {}) => ({ guard_scan: 'before', guard_words: 'before', guard_refuse: 'before', guard_read: 'confirmed', guard_read_model: 'm-r', guard_texts: 'sender', git_identity: 'clone', setup: 'script', network: 'policy', inputs: 'any', start: 'session', app, ...over });
  // The pinned exception of the small cases: the service of the default cast's implementer, `declared`.
  const EXCEPTION = { service: 'svc-i', block: { guard_scan: 'before', guard_words: 'before', guard_refuse: 'before', guard_read: 'declared', guard_texts: 'sender', git_identity: 'clone', setup: 'script', network: 'policy', inputs: 'any', start: 'session', app: 'app-i' } };
  // Two casts: `default` (active) and `second` (a candidate whose implementer is on its own service). `actor-a` and `actor-b` take roles in both.
  const good = {
    env_prefix: 'APP_',
    strategist: { actor: 's', request: 'session' },
    planner: { writes: true },
    implementer: { writes: true },
    'reviewer-a': { writes: false },
    'reviewer-b': { writes: false },
    owner: { actor: 'o', request: 'chat' },
    'actor-p': { name: 'P', service: 'svc-p', model: 'm-p', request: 'session' },
    'actor-i': { name: 'I', service: 'svc-i', model: 'm-i', request: 'session' },
    'actor-a': { name: 'A', service: 'svc-a', model: 'm-a', request: 'subagent' },
    'actor-b': { name: 'B', service: 'svc-b', model: 'm-b', request: 'pr-comment', mention: '@b @bb' },
    'actor-j': { name: 'J', service: 'svc-j', model: 'm-j', request: 'task' },
    'cast-default': { state: 'active', planner: 'p', implementer: 'i', reviewer_a: 'a', reviewer_b: 'b' },
    'cast-second': { state: 'candidate', planner: 'p', implementer: 'j', reviewer_a: 'a', reviewer_b: 'b' },
    'service-svc-p': service('app-p'),
    'service-svc-i': service('app-i', { guard_read: 'declared' }),
    'service-svc-a': service('app-a'),
    'service-svc-b': service('app-b'),
    'service-svc-j': service('app-j'),
  };
  const bindingLines = (patch, extraRows = [], { rows = tableRows, exception = EXCEPTION } = {}) => {
    const b = structuredClone(good);
    patch(b);
    return checkBindings(b, rowsOf(...roleRows, ...rows, ...extraRows), exception);
  };
  const bindingProblems = (patch, extraRows = [], options) => bindingLines(patch, extraRows, options).join('\n');
  // The rule ids of the problems that an input gives; a failing input must be reported by the rule it is built for.
  const idsOf = (patch, options) => new Set(bindingLines(patch, [], options).map((line) => /^\[([A-Za-z0-9]+)\]/.exec(line)?.[1]));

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

  it('allows a strategist override and refuses a planner override', () => {
    assert.equal(ledgerProblems('| strategist | role | agent | `bindings.yaml` | yes | public |  | yes | c |'), '');
    assert.match(ledgerProblems('| planner | role | agent | `bindings.yaml` | yes | public |  | yes | c |'), /not overridable/);
  });

  it('refuses an overridable implementer and names all roles that cannot be overridden', () => {
    assert.match(ledgerProblems('| implementer | role | agent | `bindings.yaml` | yes | public |  | yes | c |'), /the planner, the implementer, the reviewers and the owner are not overridable/);
    assert.equal(ledgerProblems(...roleRows, ...tableRows), '');
  });

  it('refuses a table row that is not as fixed, one problem for each of its fields', () => {
    const row = (over = {}) => {
      const f = { slot: 'actors', kind: 'table', readBy: 'gate', boundIn: '`bindings.yaml`', required: 'yes', sensitivity: 'public', def: '', overridable: 'no', ...over };
      return `| ${f.slot} | ${f.kind} | ${f.readBy} | ${f.boundIn} | ${f.required} | ${f.sensitivity} | ${f.def} | ${f.overridable} | c |`;
    };
    assert.equal(ledgerProblems(row()), '');
    assert.match(ledgerProblems(row({ slot: 'things' })), /a table is one of actors, casts, services, identity/);
    assert.match(ledgerProblems(row({ readBy: 'agent' })), /a table is read by gate/);
    assert.match(ledgerProblems(row({ boundIn: '`a.tsv`' })), /a table is bound in bindings\.yaml only/);
    assert.match(ledgerProblems(row({ boundIn: '`bindings.yaml`・`a.tsv`' })), /a table is bound in bindings\.yaml only/);
    assert.match(ledgerProblems(row({ required: 'no' })), /a table is required/);
    assert.match(ledgerProblems(row({ sensitivity: 'private' })), /a table is public/);
    assert.match(ledgerProblems(row({ def: 'd' })), /a table has no default/);
    assert.match(ledgerProblems(row({ overridable: 'yes' })), /a table is not overridable/);
    assert.match(ledgerProblems(row({ kind: 'value' })), /the name of a family of blocks is for a row of kind table/);
    assert.match(ledgerProblems(row({ kind: 'role' })), /the name of a family of blocks is for a row of kind table/);
  });

  it('refuses a slot whose name starts with the prefix of a family of blocks', () => {
    for (const slot of ['actor-x', 'cast-x', 'service-x']) assert.match(ledgerProblems(`| ${slot} | value | gate | \`a.tsv\` | yes | public |  | no | c |`), /starts with the prefix of a family of blocks/);
    assert.equal(ledgerProblems('| actor | value | gate | `a.tsv` | yes | public |  | no | c |'), '');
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
    assert.match(bindingProblems((b) => { delete b.env_prefix; }), /^\[top\] env_prefix is required/);
    assert.match(bindingProblems((b) => { b.env_prefix = 'APP'; }), /env_prefix is required/);
    assert.match(bindingProblems((b) => { b.env_prefix = 'app_'; }), /env_prefix is required/);
  });

  it('passes bindings that hold, with two casts and with three casts', () => {
    assert.equal(bindingProblems(() => {}), '');
    assert.equal(bindingProblems((b) => { b['cast-third'] = { state: 'candidate', planner: 'p', implementer: 'j', reviewer_a: 'b', reviewer_b: 'a' }; }), '');
  });

  it('begins every problem with the id of its rule, and prints no value', () => {
    const lines = bindingLines((b) => { b['actor-i'].model = 'Secret Model'; b['cast-default'].state = 'Secret State'; b['service-svc-a'].app = 'Secret App'; b['actor-i'].extra = 'Secret Extra'; delete b['service-svc-b'].network; b.owner.request = 'Secret'; b['actor-x'] = 'Secret'; });
    assert.ok(lines.length >= 6);
    for (const line of lines) assert.match(line, /^\[(top|role|A1|A2|C[1-6]|S[1-6])\] /);
    assert.doesNotMatch(lines.join('\n'), /Secret/);
  });

  describe('the block identity (ST-33, 4.7)', () => {
    const MARK = 'zq9marker';
    const block = () => ({ author_name: 'N', author_email: 'a@example.com', committer_name: 'M', committer_email: 'c@example.com', refused_keys: ['k-one', 'k-two'] });
    const withRow = { rows: [...tableRows, tableRow(IDENTITY)] };
    const lines = (patch, options = withRow) => bindingLines((b) => { b.identity = block(); patch(b.identity, b); }, [], options);
    const text = (patch, options) => lines(patch, options).join('\n');
    const ids = (patch) => new Set(lines(patch).map((l) => /^\[([A-Za-z0-9]+)\]/.exec(l)?.[1]));

    it('accepts a well-formed block, and the ledger row of kind table', () => {
      assert.deepEqual(lines(() => {}), []);
      assert.equal(ledgerProblems(...roleRows, ...tableRows, tableRow(IDENTITY)), '');
    });

    it('I1: each of the five keys missing, and an unknown key', () => {
      for (const k of IDENTITY_KEYS) {
        assert.match(text((i) => { delete i[k]; }), new RegExp(`^\\[I1\\] "identity": ${k} is missing`, 'm'), k);
        assert.deepEqual([...ids((i) => { delete i[k]; })], ['I1'], k);
      }
      assert.match(text((i) => { i.extra = 'x'; }), /^\[I1\] "identity": unknown key extra/m);
    });

    it('I2: each condition on a string of the block', () => {
      const bad = ['', 'x'.repeat(257), 'a\u0001b', 'a\u007fb', 'a�b', 'a<b', 'a>b', ' a', 'a ', ',a', 'a,', ':a', 'a:', ';a', 'a;', '"a', "a'", '\\a', 'a\\'];
      for (const v of bad) for (const k of IDENTITY_STRINGS) {
        assert.match(text((i) => { i[k] = v; }), new RegExp(`^\\[I2\\] "identity": ${k} is not a well-formed string`, 'm'), `${k} ${JSON.stringify(v)}`);
      }
      assert.equal(text((i) => { i.author_name = 'x'.repeat(256); }), '', '256 bytes pass');
      assert.equal(text((i) => { i.author_name = 'é'.repeat(128); }), '', '256 bytes of two-byte letters pass');
      assert.match(text((i) => { i.author_name = 'é'.repeat(129); }), /^\[I2\]/m, '258 bytes fail');
      assert.match(text((i) => { i.author_name = 5; }), /^\[I2\]/m, 'a non-string fails');
    });

    it('I3: an empty list, a duplicate, an item that starts with a digit, an item of 65 characters, a string for the list', () => {
      for (const v of [[], ['a', 'a'], ['1a'], ['a'.repeat(65)], 'a', [5]]) assert.match(text((i) => { i.refused_keys = v; }), /^\[I3\] "identity": /m, JSON.stringify(v));
      assert.equal(text((i) => { i.refused_keys = ['a'.repeat(64)]; }), '', '64 characters pass');
    });

    it('the key is accepted only with the ledger row, and must be a block; a required row without the key is a problem', () => {
      assert.match(text(() => {}, { rows: tableRows }), /^\[top\] "identity" is not a slot of the ledger/m);
      assert.match(text(() => {}, withRow).concat(bindingProblems((b) => { b.identity = 'x'; }, [], withRow)), /^\[top\] "identity" must be a block of keys/m);
      assert.match(bindingProblems(() => {}, [], withRow), /^\[top\] required table identity is not bound/m);
      assert.equal(bindingProblems(() => {}, [], { rows: tableRows }), '', 'a ledger without the row and bindings without the block');
    });

    it('no problem text holds a value', () => {
      const marked = (i) => { for (const k of IDENTITY_STRINGS) i[k] = `${MARK}<`; i.refused_keys = [MARK.toUpperCase(), `${MARK}-`, `${MARK}-`]; i.extra = MARK; };
      const all = text(marked);
      assert.match(all, /^\[I2\]/m);
      assert.equal(all.toLowerCase().includes(MARK), false);
    });

    it('the round trip: a commit made with the strings of the block reads back with the same four strings', () => {
      const real = parseBindings(read(BINDINGS)).identity;
      const alone = { author_name: `.${'é'.repeat(127)}.`, author_email: `.${'e'.repeat(252)}é.`, committer_name: `.é${'n'.repeat(252)}.`, committer_email: `.${'é'.repeat(127)}.` };
      for (const v of Object.values(alone)) assert.equal(Buffer.byteLength(v, 'utf8'), 256);
      for (const id of [real, alone]) {
        const dir = mkdtempSync(path.join(tmpdir(), 'identity-'));
        try {
          const env = { PATH: process.env.PATH, HOME: '/nonexistent', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', LC_ALL: 'C.UTF-8',
            GIT_AUTHOR_NAME: id.author_name, GIT_AUTHOR_EMAIL: id.author_email, GIT_COMMITTER_NAME: id.committer_name, GIT_COMMITTER_EMAIL: id.committer_email };
          const run = (...args) => spawnSync('git', args, { cwd: dir, env, encoding: 'utf8' });
          assert.equal(run('init', '-q').status, 0);
          assert.equal(run('commit', '-q', '--allow-empty', '-m', 'x').status, 0);
          const object = run('cat-file', 'commit', 'HEAD').stdout;
          assert.ok(object.includes(`\nauthor ${id.author_name} <${id.author_email}> `), 'author');
          assert.ok(object.includes(`\ncommitter ${id.committer_name} <${id.committer_email}> `), 'committer');
        } finally {
          rmSync(dir, { recursive: true, force: true });
        }
      }
    });
  });

  describe('top level and roles', () => {
    it('refuses a key that is not a slot, or a slot the ledger does not bind in bindings.yaml', () => {
      assert.match(bindingProblems((b) => { b.helper = { actor: 'h' }; }), /^\[top\] "helper" is not a slot of the ledger/);
      assert.match(bindingProblems((b) => { b.x = 'v'; }, ['| x | value | gate | `a.tsv` | yes | public |  | no | c |']), /^\[top\] "x" is not bound in bindings\.yaml/m);
    });

    it('refuses a family key whose name does not fit its family, with or without the family row, and a name of a family itself', () => {
      for (const key of ['actor-A', 'actor-', 'actor-a--b', 'cast-a-b', 'cast-', 'service-a_b', 'service--a']) {
        for (const rows of [tableRows, []]) {
          const lines = bindingLines((b) => { b[key] = { name: 'x' }; }, [], { rows });
          assert.ok(lines.some((l) => l.startsWith('[top] ') && l.includes('does not fit the form')), key);
          assert.deepEqual(lines.filter((l) => l.includes(`"${key}"`)).length, 1, 'only the problem of the form');
        }
      }
      for (const key of FAMILIES) assert.ok(idsOf((b) => { b[key] = { name: 'x' }; }).has('top'), key);
    });

    it('refuses a family key whose family has no row in the ledger, and a family key that is a value', () => {
      assert.match(bindingProblems(() => {}, [], { rows: [] }), /\[top\] "actor-i" is not a slot of the ledger/);
      assert.equal(bindingLines(() => {}, [], { rows: [] }).some((l) => /required table/.test(l)), false, 'nothing requires a block of a family without a row');
      assert.match(bindingProblems((b) => { b['actor-x'] = 'v'; }), /^\[top\] "actor-x" must be a block of keys/m);
      assert.match(bindingProblems((b) => { b['cast-x'] = true; }), /\[top\] "cast-x" must be a block of keys/);
      assert.match(bindingProblems((b) => { b['service-x'] = 'v'; }), /\[top\] "service-x" must be a block of keys/);
    });

    it('refuses a required table of which the file has no block', () => {
      for (const [family, prefix] of [['actors', 'actor-'], ['casts', 'cast-'], ['services', 'service-']]) {
        assert.match(bindingProblems((b) => { for (const k of Object.keys(b)) if (k.startsWith(prefix)) delete b[k]; }), new RegExp(`^\\[top\\] required table ${family} is not bound`, 'm'));
      }
    });

    it('refuses a missing required role', () => {
      assert.match(bindingProblems((b) => { delete b.owner; }), /^\[top\] required role "owner" is not bound/m);
    });

    it('holds the roles that only say whether they write to exactly writes, true for the implementer and false for the reviewers', () => {
      for (const r of ['implementer', 'reviewer-a', 'reviewer-b']) {
        for (const k of ['actor', 'request', 'mention', 'service', 'model', 'kind']) assert.match(bindingProblems((b) => { b[r][k] = 'x'; }), new RegExp(`^\\[role\\] role "${r}": unknown key ${k}$`, 'm'));
        assert.match(bindingProblems((b) => { delete b[r].writes; }), new RegExp(`^\\[role\\] role "${r}": `, 'm'));
      }
      assert.match(bindingProblems((b) => { b.implementer.writes = false; }), /\[role\] role "implementer": the implementer must have writes: true/);
      assert.match(bindingProblems((b) => { b['reviewer-a'].writes = true; }), /\[role\] role "reviewer-a": a reviewer must have writes: false/);
      assert.match(bindingProblems((b) => { b['reviewer-b'].writes = 'false'; }), /\[role\] role "reviewer-b": a reviewer must have writes: false/);
      assert.match(bindingProblems((b) => { b.implementer = 'x'; }), /^\[top\] role "implementer" must be a block of keys/m);
    });

    it('refuses a planner block with an extra key or writes set to false', () => {
      assert.match(bindingProblems((b) => { b.planner.actor = 'p'; }), /^\[role\] role "planner": unknown key actor$/m);
      assert.match(bindingProblems((b) => { b.planner.writes = false; }), /^\[role\] role "planner": the planner must have writes: true$/m);
      assert.match(bindingProblems((b) => { delete b.planner.writes; }), /^\[role\] role "planner": the planner must have writes: true$/m);
    });

    it('refuses a missing strategist', () => {
      assert.match(bindingProblems((b) => { delete b.strategist; }), /^\[top\] required role "strategist" is not bound$/m);
    });

    it('holds strategist and owner to actor and request, with no service and no model', () => {
      assert.match(bindingProblems((b) => { b.owner.kind = 'x'; }), /^\[role\] role "owner": unknown key kind/m);
      assert.match(bindingProblems((b) => { delete b.owner.request; }), /role "owner": request is missing/);
      assert.match(bindingProblems((b) => { delete b.strategist.actor; }), /role "strategist": actor is missing/);
      assert.match(bindingProblems((b) => { b.owner.actor = ' '; }), /actor must be a non-empty string/);
      for (const k of ['service', 'model']) for (const r of ['strategist', 'owner']) assert.match(bindingProblems((b) => { b[r][k] = 'x'; }), new RegExp(`role "${r}": unknown key ${k}$`, 'm'));
      assert.match(bindingProblems((b) => { b.strategist.writes = 'x'; }), /role "strategist": writes must be true or false/);
      assert.equal(bindingProblems((b) => { b.strategist.writes = true; }), '');
    });

    it('refuses an unknown request, a pr-comment without a mention, and a mention without a pr-comment, for strategist and owner', () => {
      assert.match(bindingProblems((b) => { b.owner.request = 'mail'; }), /role "owner": unknown request$/);
      assert.doesNotMatch(bindingProblems((b) => { b.owner.request = 'mail'; }), /mail/);
      assert.match(bindingProblems((b) => { b.owner.request = 'task'; }), /role "owner": unknown request$/, 'task is a request of an actor only');
      assert.match(bindingProblems((b) => { b.owner.request = 'pr-comment'; }), /needs a mention/);
      assert.match(bindingProblems((b) => { b.owner.request = 'pr-comment'; b.owner.mention = 'b'; }), /needs a mention/);
      assert.match(bindingProblems((b) => { b.owner.mention = '@o'; }), /mention is only for a pr-comment request/);
    });
  });

  describe('actors (A1, A2)', () => {
    it.each([
      ['an unknown key', (b) => { b['actor-i'].note = 'x'; }],
      ['a missing name', (b) => { delete b['actor-i'].name; }],
      ['a missing service', (b) => { delete b['actor-i'].service; }],
      ['a missing model', (b) => { delete b['actor-i'].model; }],
      ['a missing request', (b) => { delete b['actor-i'].request; }],
      ['an empty name', (b) => { b['actor-i'].name = ' '; }],
      ['a name that is a flag', (b) => { b['actor-i'].name = true; }],
      ['a service with a capital', (b) => { b['actor-i'].service = 'Svc'; }],
      ['a service that is a flag', (b) => { b['actor-i'].service = true; }],
      ['a model with a capital', (b) => { b['actor-i'].model = 'M'; }],
      ['a model that starts with a dot', (b) => { b['actor-i'].model = '.m'; }],
      ['an unknown request', (b) => { b['actor-i'].request = 'mail'; }],
      ['a pr-comment without a mention', (b) => { delete b['actor-b'].mention; }],
      ['a mention that is not @names', (b) => { b['actor-b'].mention = 'b'; }],
      ['a mention without a pr-comment', (b) => { b['actor-i'].mention = '@i'; }],
    ])('A1 refuses %s', (_name, patch) => {
      assert.ok(idsOf(patch).has('A1'));
    });

    it('A1 accepts every request of an actor, task included, and a lower-case name with dots', () => {
      for (const request of ['session', 'subagent', 'chat', 'cli', 'task']) assert.equal(bindingProblems((b) => { b['actor-i'].request = request; }), '', request);
      assert.equal(bindingProblems((b) => { b['actor-i'].model = 'm-1.5'; }), '');
    });

    it('A2 refuses an actor block that no cast names, and counts the names of every cast block', () => {
      assert.match(bindingProblems((b) => { b['actor-z'] = { name: 'Z', service: 'svc-a', model: 'm-z', request: 'chat' }; }), /^\[A2\] "actor-z" is named by no cast/m);
      assert.ok(idsOf((b) => { b['cast-default'].reviewer_a = 'i'; delete b['cast-second']; }).has('A2'), 'a is named by no cast now');
      assert.equal(bindingProblems((b) => { delete b['cast-second']; delete b['actor-j']; delete b['service-svc-j']; }), '');
      assert.equal(idsOf((b) => { delete b['cast-default'].state; b['cast-second'].reviewer_a = 'i'; b['cast-second'].implementer = 'a'; b['actor-z'] = { name: 'Z', service: 'svc-a', model: 'm-z', request: 'chat' }; }).has('A2'), true, 'z is named by no cast');
      assert.equal(bindingLines((b) => { delete b['cast-default'].state; }).some((l) => l.startsWith('[A2]')), false, 'the names of a cast that fails C1 are counted');
      assert.equal(bindingLines((b) => { b['cast-spare-x'] = { state: 'active', planner: 'p', implementer: 'zz', reviewer_a: 'zz', reviewer_b: 'zz' }; b['actor-zz'] = { name: 'Z', service: 'svc-a', model: 'm-z', request: 'chat' }; }).some((l) => l.startsWith('[A2]')), true, 'a cast key of the wrong form is not a cast block: zz is named by no cast');
      assert.equal(bindingLines((b) => { b['cast-spare'] = 'x'; b['actor-zz'] = { name: 'Z', service: 'svc-a', model: 'm-z', request: 'chat' }; }).some((l) => l.startsWith('[A2]') && l.includes('actor-zz')), true, 'a cast key that is a value counts nothing');
    });
  });

  describe('casts (C1 to C7)', () => {
    it.each([
      ['an unknown key', (b) => { b['cast-default'].note = 'x'; }],
      ['a missing state', (b) => { delete b['cast-default'].state; }],
      ['a missing planner', (b) => { delete b['cast-default'].planner; }],
      ['a missing implementer', (b) => { delete b['cast-default'].implementer; }],
      ['a missing reviewer_a', (b) => { delete b['cast-default'].reviewer_a; }],
      ['a missing reviewer_b', (b) => { delete b['cast-default'].reviewer_b; }],
      ['a state of another word', (b) => { b['cast-second'].state = 'retired'; }],
      ['a planner that is not an actor name', (b) => { b['cast-second'].planner = 'J'; }],
      ['an implementer that is not an actor name', (b) => { b['cast-second'].implementer = 'J'; }],
      ['a reviewer_a that is not an actor name', (b) => { b['cast-second'].reviewer_a = true; }],
      ['a reviewer_b that is not an actor name', (b) => { b['cast-second'].reviewer_b = 'b--b'; }],
      ['a planner without an actor block', (b) => { b['cast-second'].planner = 'nobody'; }],
      ['an implementer without an actor block', (b) => { b['cast-second'].implementer = 'nobody'; }],
      ['a reviewer_a without an actor block', (b) => { b['cast-second'].reviewer_a = 'nobody'; }],
      ['a reviewer_b without an actor block', (b) => { b['cast-second'].reviewer_b = 'nobody'; }],
    ])('C1 refuses %s', (_name, patch) => {
      assert.ok(idsOf(patch).has('C1'));
    });

    it('C1 gives a problem on each role key whose actor block does not exist when the actors row is missing, and names no actor', () => {
      const lines = bindingLines(() => {}, [], { rows: [tableRow('casts'), tableRow('services')] }).filter((l) => l.startsWith('[C1]'));
      assert.equal(lines.length, 8);
      assert.doesNotMatch(lines.join('\n'), /"[piabj]"/);
    });

    it('C2 refuses a missing cast-default (or one that is a value, or has no block), and one that is not active', () => {
      assert.match(bindingProblems((b) => { delete b['cast-default']; }), /^\[C2\] cast-default is missing/m);
      assert.match(bindingProblems((b) => { b['cast-default'] = 'x'; }), /^\[C2\] cast-default is missing/m);
      assert.match(bindingProblems((b) => { b['cast-default'].state = 'candidate'; }), /^\[C2\] "cast-default": state must be "active"/m);
      assert.equal(idsOf((b) => { delete b['cast-default']; }, { rows: [tableRow('actors'), tableRow('services')] }).has('C2'), false, 'C2 is judged only when the ledger has the casts row');
    });

    it('C3 refuses a shared model, a shared name, and a reviewer_b on the service of the implementer, in either cast', () => {
      assert.match(bindingProblems((b) => { b['actor-a'].model = 'm-i'; }), /^\[C3\] "cast-default": the models/m);
      assert.match(bindingProblems((b) => { b['actor-b'].model = 'm-a'; }), /^\[C3\] "cast-default": the models/m);
      assert.match(bindingProblems((b) => { b['actor-b'].model = 'm-i'; }), /^\[C3\] "cast-default": the models/m);
      assert.match(bindingProblems((b) => { b['actor-j'].model = 'm-a'; }), /^\[C3\] "cast-second": the models/m);
      assert.match(bindingProblems((b) => { b['actor-a'].name = 'I'; }), /^\[C3\] "cast-default": the names/m);
      assert.match(bindingProblems((b) => { b['actor-b'].name = 'A'; }), /^\[C3\] "cast-default": the names/m);
      assert.match(bindingProblems((b) => { b['actor-b'].service = 'svc-i'; }), /^\[C3\] "cast-default": reviewer_b must be on another service/m);
      assert.match(bindingProblems((b) => { b['actor-j'].service = 'svc-b'; }), /^\[C3\] "cast-second": reviewer_b must be on another service/m);
      assert.equal(bindingLines((b) => { b['actor-a'].service = 'svc-i'; }).some((l) => l.startsWith('[C3]')), false, 'reviewer_a may share the service of the implementer');
    });

    it('C3 is not judged for a cast whose block or actors are faulty', () => {
      assert.equal(idsOf((b) => { b['actor-a'].model = 'm-i'; delete b['actor-i'].request; }).has('C3'), false);
      assert.equal(idsOf((b) => { b['actor-a'].model = 'm-i'; delete b['cast-default'].state; }).has('C3'), false);
    });

    it('C4 refuses an actor on a service that has no block, whichever of the four roles', () => {
      for (const service of ['svc-p', 'svc-i', 'svc-a', 'svc-b']) assert.match(bindingProblems((b) => { delete b[`service-${service}`]; }), /^\[C4\] "cast-default"/m, service);
      assert.match(bindingProblems((b) => { delete b['service-svc-j']; }), /^\[C4\] "cast-second"/m);
    });

    it.each(['a', 'b'])('C7 refuses the model of reviewer_%s for the planner', (r) => {
      const problems = bindingProblems((b) => { b['actor-p'].model = b[`actor-${r}`].model; });
      assert.match(problems, /^\[C7\] "cast-default": the model/m);
      assert.match(problems, /^\[C7\] "cast-second": the model/m);
    });

    it('C7 refuses a planner on the service of both reviewers', () => {
      assert.match(bindingProblems((b) => { b['actor-p'].service = 'svc-b'; b['actor-a'].service = 'svc-b'; delete b['service-svc-p']; delete b['service-svc-a']; }), /^\[C7\] "cast-default": the planner must be on another service/m);
    });

    it.each(['a', 'b'])('C7 allows the planner to share a service with reviewer_%s alone', (r) => {
      assert.equal(bindingProblems((b) => { b['actor-p'].service = b[`actor-${r}`].service; delete b['service-svc-p']; }), '');
    });

    it('C7 allows the planner and implementer to be the same actor', () => {
      assert.equal(bindingProblems((b) => { b['cast-default'].planner = 'i'; }), '');
    });

    it('C5 refuses a reader model equal to the model of the implementer, and only for the implementer service', () => {
      assert.match(bindingProblems((b) => { b['actor-i'].model = 'm-r'; }), /^\[C5\] "cast-default"/m);
      assert.equal(idsOf((b) => { b['actor-a'].model = 'm-r'; }).has('C5'), false, 'a reviewer may take the model that reads for publication');
    });

    it('C6 refuses, on an active cast, an implementer service with git_identity unconfirmed, with guard_read unconfirmed, and with declared for a cast other than default', () => {
      assert.match(bindingProblems((b) => { b['service-svc-i'].git_identity = 'unconfirmed'; }), /^\[C6\] "cast-default": the service of implementer must not have git_identity unconfirmed/m);
      assert.match(bindingProblems((b) => { b['service-svc-i'].guard_read = 'unconfirmed'; }), /^\[C6\] "cast-default": the service of implementer must have guard_read confirmed/m);
      assert.match(bindingProblems((b) => { b['cast-second'].state = 'active'; b['service-svc-j'].guard_read = 'declared'; }), /^\[C6\] "cast-second"/m);
    });

    it('C6 gives no problem to the same three on a candidate cast whose implementer is on a service that no active cast uses', () => {
      for (const patch of [(b) => { b['service-svc-j'].git_identity = 'unconfirmed'; }, (b) => { b['service-svc-j'].guard_read = 'unconfirmed'; }, (b) => { b['service-svc-j'].guard_read = 'declared'; }]) {
        const lines = bindingLines(patch);
        assert.equal(lines.some((l) => l.startsWith('[C6]')), false);
      }
      assert.match(bindingProblems((b) => { b['service-svc-j'].guard_read = 'declared'; }), /^\[S4\] "service-svc-j"/m, 'S4 still reports that service block');
    });

    it('C5 and C6 are judged only when the implementer service block exists and passes S1', () => {
      assert.equal(idsOf((b) => { delete b['service-svc-i']; b['actor-i'].model = 'm-r'; }).has('C5'), false);
      assert.equal(idsOf((b) => { b['service-svc-i'].guard_read = 'unconfirmed'; delete b['service-svc-i'].start; }).has('C6'), false);
      assert.ok(idsOf((b) => { b['actor-i'].model = 'm-r'; }).has('C5'));
    });
  });

  describe('services (S1 to S6)', () => {
    it.each([
      ...Object.keys(SERVICE_WORDS).map((k) => [`a value of ${k} outside its set`, (b) => { b['service-svc-a'][k] = 'zzz'; }]),
      ...Object.keys(SERVICE_WORDS).map((k) => [`a missing ${k}`, (b) => { delete b['service-svc-a'][k]; }]),
      ['an unknown key', (b) => { b['service-svc-a'].note = 'x'; }],
      ['a missing app', (b) => { delete b['service-svc-a'].app; }],
      ['an app with a capital', (b) => { b['service-svc-a'].app = 'App'; }],
      ['an app that is a flag', (b) => { b['service-svc-a'].app = true; }],
      ['a missing guard_read_model with confirmed', (b) => { delete b['service-svc-a'].guard_read_model; }],
      ['a missing guard_read_model with declared', (b) => { b['service-svc-i'].guard_read = 'declared'; delete b['service-svc-i'].guard_read_model; }],
      ['a guard_read_model with a capital', (b) => { b['service-svc-a'].guard_read_model = 'M'; }],
    ])('S1 refuses %s', (_name, patch) => {
      assert.ok(idsOf(patch).has('S1'));
    });

    it('S1 accepts an absent guard_read_model with unconfirmed', () => {
      assert.equal(bindingProblems((b) => { b['service-svc-b'].guard_read = 'unconfirmed'; delete b['service-svc-b'].guard_read_model; }), '');
    });

    it.each(['guard_scan', 'guard_words', 'guard_refuse'])('S2 refuses %s after with network policy, and with inputs any, and accepts it with both set', (key) => {
      assert.match(bindingProblems((b) => { b['service-svc-b'][key] = 'after'; b['service-svc-b'].inputs = 'public-only'; }), new RegExp(`^\\[S2\\] "service-svc-b": ${key}`, 'm'));
      assert.match(bindingProblems((b) => { b['service-svc-b'][key] = 'after'; b['service-svc-b'].network = 'off'; }), /^\[S2\]/m);
      assert.equal(bindingProblems((b) => { b['service-svc-b'][key] = 'after'; b['service-svc-b'].network = 'off'; b['service-svc-b'].inputs = 'public-only'; }), '');
    });

    it('S2 and S3 are judged only on a service block that passes S1', () => {
      assert.equal(idsOf((b) => { b['service-svc-b'].guard_scan = 'after'; delete b['service-svc-b'].app; }).has('S2'), false);
      assert.equal(idsOf((b) => { b['service-svc-i'].start = 'task'; delete b['service-svc-i'].app; }).has('S3'), false);
    });

    it('S3 refuses declared with start task', () => {
      assert.match(bindingProblems((b) => { b['service-svc-i'].start = 'task'; }), /^\[S3\] "service-svc-i"/m);
    });

    it('S4 refuses declared on a service other than the one of the implementer of cast-default, and is not judged without a readable cast-default', () => {
      assert.match(bindingProblems((b) => { b['service-svc-b'].guard_read = 'declared'; }), /^\[S4\] "service-svc-b"/m);
      assert.match(bindingProblems((b) => { b['service-svc-a'].guard_read = 'declared'; }), /^\[S4\] "service-svc-a"/m);
      assert.equal(idsOf((b) => { b['service-svc-b'].guard_read = 'declared'; delete b['cast-default'].state; }).has('S4'), false);
      assert.equal(idsOf((b) => { b['service-svc-b'].guard_read = 'declared'; delete b['actor-i'].model; }).has('S4'), false);
      assert.equal(idsOf((b) => { b['service-svc-b'].guard_read = 'declared'; delete b['service-svc-i']; }).has('S4'), false);
      assert.equal(idsOf((b) => { b['service-svc-b'].guard_read = 'declared'; delete b['cast-default']; }).has('S4'), false);
    });

    it('S5 refuses a service block that no actor names, and two service blocks with one app', () => {
      assert.match(bindingProblems((b) => { b['service-spare'] = service('app-spare'); }), /^\[S5\] "service-spare" is named by no actor/m);
      assert.match(bindingProblems((b) => { b['service-svc-a'].app = 'app-b'; }), /^\[S5\] "service-svc-b": app is the same as that of "service-svc-a"/m);
      assert.ok(idsOf((b) => { b['actor-i'].service = true; }).has('S5'), 'the string values of the key service of every actor block are counted');
      assert.equal(idsOf((b) => { b['service-svc-a'].app = true; b['service-svc-b'].app = true; }).has('S5'), false, 'only an app that is a string is compared; the form is S1');
      assert.equal(bindingLines((b) => { delete b['actor-j'].model; }).some((l) => l.startsWith('[S5]')), false, 'the service of an actor that fails A1 still counts');
      assert.equal(bindingLines((b) => { b['actor-x'] = 'v'; b['actor-Y'] = { name: 'Y', service: 'svc-spare', model: 'm', request: 'chat' }; b['service-svc-spare'] = service('app-spare'); }).some((l) => l.startsWith('[S5]') && l.includes('svc-spare')), true, 'an actor key that is a value or of the wrong form counts nothing');
    });

    it('S6 holds the pinned exception: null with declared, a set constant with confirmed, another service name, one differing key, and a differing reader model is no problem', () => {
      assert.match(bindingProblems(() => {}, [], { exception: null }), /^\[S6\] "service-svc-i"/m);
      assert.match(bindingProblems((b) => { b['service-svc-i'].guard_read = 'confirmed'; }), /^\[S6\] "service-svc-i"/m);
      assert.match(bindingProblems(() => {}, [], { exception: { ...EXCEPTION, service: 'svc-a' } }), /^\[S6\] "service-svc-i"/m);
      assert.match(bindingProblems((b) => { b['service-svc-i'].setup = 'environment'; }), /^\[S6\] "service-svc-i"/m);
      assert.match(bindingProblems(() => {}, [], { exception: { ...EXCEPTION, block: { ...EXCEPTION.block, network: 'off' } } }), /^\[S6\]/m);
      assert.match(bindingProblems(() => {}, [], { exception: { ...EXCEPTION, block: { ...EXCEPTION.block, extra: 'x' } } }), /^\[S6\]/m);
      assert.equal(bindingProblems((b) => { b['service-svc-i'].guard_read_model = 'another-model'; }), '');
      assert.equal(bindingProblems((b) => { b['service-svc-i'].guard_read = 'confirmed'; }, [], { exception: null }), '');
    });

    it('S6 is not judged when the default implementer service cannot be read, and the constant of this repository is the one of the real file', () => {
      assert.equal(idsOf((b) => { delete b['service-svc-i']; }, { exception: null }).has('S6'), false);
      assert.equal(idsOf((b) => { delete b['cast-default'].state; }, { exception: null }).has('S6'), false);
      assert.equal(idsOf((b) => { delete b['actor-i'].name; }, { exception: null }).has('S6'), false);
      assert.deepEqual(Object.keys(DECLARED_EXCEPTION.block).length, 11);
    });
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

  it('finds the name of an actor that a cast names as a reviewer, and every token of a mention, but not the name of an actor that only implements', () => {
    const text = (body) => `---\nsteps:\n  - id: a\n    by: "reviewer-a"\n    do: "${body}"\n---\n`;
    const b = {
      'actor-opus': { name: 'Opus', request: 'subagent' },
      'actor-codex': { name: 'Codex', request: 'pr-comment', mention: '@codex @dot' },
      'actor-builder': { name: 'the builder', request: 'session' },
      'actor-both': { name: 'Gemini', request: 'cli' },
      'cast-default': { state: 'active', planner: 'p', implementer: 'builder', reviewer_a: 'opus', reviewer_b: 'codex' },
      'cast-other': { state: 'candidate', planner: 'p', implementer: 'both', reviewer_a: 'opus', reviewer_b: 'codex' },
      'cast-third': { state: 'candidate', planner: 'p', implementer: 'opus', reviewer_a: 'both', reviewer_b: 'codex' },
      'actor-p': { name: 'the planner', request: 'session' },
      strategist: { actor: 's', request: 'pr-comment', mention: '@plan' },
      owner: { actor: 'the owner', request: 'chat' },
    };
    assert.deepEqual(stepRoles(text('x').replace('reviewer-a', 'reviewer')), ['reviewer']);
    assert.deepEqual(namedActors(text('ask Codex'), b), ['the name of actor-codex']);
    assert.deepEqual(namedActors(text('ask with @dot'), b), ['a mention of actor-codex']);
    assert.deepEqual(namedActors(text('write - opus: and - codex: and - basis-codex:'), b), []);
    assert.deepEqual(namedActors(text('the opus line'), b), ['the name of actor-opus']);
    assert.deepEqual(namedActors(text('write - OPUS: here'), b), ['the name of actor-opus']);
    assert.deepEqual(namedActors(text('the planner plans, the builder does it, the owner reviews'), b), [], 'the name of an actor that only implements is a general phrase');
    assert.deepEqual(namedActors(text('gemini'), b), ['the name of actor-both'], 'an actor that implements in one cast and reviews in another is searched');
    assert.deepEqual(namedActors(text('ask @plan'), b), ['a mention of strategist']);
    assert.deepEqual(namedActors(text('the owner'), b), [], 'no role block has an actor that is searched');
  });
});
