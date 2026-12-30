// The two workflow checks of the gate (docs/rules/process/common/development-flow.md, "特権の event の workflow と、持ち主の設定").
//
//   node scripts/check-workflows.mjs --head SHA --contexts FILE --privileged FILE
//
// 1. Required check names. scripts/required-contexts.tsv lists each context a ruleset may require and the one workflow file that defines
//    it. A job whose id or `name:` equals a context, in any other file, is a forged check; the owner file must define its contexts.
// 2. The closed world of events: only the unprivileged ones are named (`push`, `pull_request`, `merge_group`, `workflow_dispatch`,
//    `schedule`, `workflow_call`); every other event, known or not, is privileged. A workflow on one is a finding unless it is in
//    scripts/privileged-workflows.tsv, and a listed one must run on exactly the events of its row, hold no write scope beyond the row,
//    declare `permissions` at the top, have no job that calls a reusable workflow (`uses:`), take no `ref:` / `repository:` from the pull
//    request and splice no expression into a `run:` body.
// 3. Every workflow that is not listed declares `permissions` at the top and, at the top or in a job, grants no write to `checks` or
//    `statuses` and no `write-all`: a check name given through the API (`gh api .../check-runs -f name=gate`) needs such a scope.
// 4. Workflow names. A row on `workflow_run` lists the workflows that its file waits for, each as `name=owner file`. The file waits for
//    exactly those names, the owner file holds its name at the top (`name:`), and no other file holds it.
//
// Both tables are the BASE's: the paths come from the caller (the base checkout's own files), so a pull request cannot widen them for
// itself. The head's workflow files are read from the git object store as data (never checked out, never run), by a strict reader of the
// few things the checks need that refuses what it cannot read: a file it cannot read is a finding, never a skip.
//
// Exit 0 passed; 1 a finding (`workflow-guard: ...` lines); 2 could not run (`pr-gate: could not run (...)`), never a pass. The log
// repeats nothing that a pull request decides (a job name, an id, an event name): only names from the tables, counts, and a path
// reduced to safe characters.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// The events that run the head's own definition of the workflow with the head's rights. Everything else is privileged (see the header).
const UNPRIVILEGED_EVENTS = ['push', 'pull_request', 'merge_group', 'workflow_dispatch', 'schedule', 'workflow_call'];
const isPrivileged = (event) => !UNPRIVILEGED_EVENTS.includes(event);
// The write scopes with which a workflow can put a check or a status on a commit through the API.
const FORGING_SCOPES = ['checks', 'statuses'];
// What names the pull request in a `ref:` / `repository:` value.
const PR_FIELDS = /pull_request|head_ref|head\.ref|head\.repo|head\.sha|refs\/pull\//;
const BLOCK_HEADER = /^[|>](?:[1-9][-+]?|[-+][1-9]?)?\s*(#.*)?$/;
const LEVELS = ['read', 'write', 'none'];
const WORKFLOW_DIR = '.github/workflows';
const MAX_BYTES = 1 << 20;
const MAX_PRINTED = 25;

// ---------------------------------------------------------------------------------------------------------------------------
// the reader

/**
 * Whether the reader (the call of {@link readWorkflow} in progress) holds the file to the closed list of the files that own a required check (a flow entry without a quote or a `#`,
 * and the `if:` / `needs:` of a job read and refused when they are not on one line; the readable characters are held in every file). A file that owns none is read as it was before the check of the jobs.
 */
let strict = false;

/** Throws (with a reason that never echoes the text) for what the reader cannot read. */
function refuse(why) {
  throw new Error(why);
}

/**
 * Splits a text into lines with their indentation, setting aside the bodies of block scalars (`|`, `>`) and comments.
 * Returns the lines that carry structure: { n, indent, text }.
 */
function codeLines(text) {
  if (typeof text !== 'string' || text.trim() === '') refuse('empty');
  if (text.includes('\u0000')) refuse('NUL byte');
  if (text.includes('\r')) refuse('carriage return');
  // Every workflow file is read as printable ASCII, LF and a tab only (the same rule as the subset of `tools/arch`; a comment in Japanese is a finding).
  if (/[^\x20-\x7e\n\t]/.test(text)) refuse('a character that is not printable ASCII, LF or a tab');
  const out = [];
  let blockKey = null;
  let seenContent = false;
  text.split('\n').forEach((line, n) => {
    const indent = line.length - line.trimStart().length;
    const body = line.slice(indent);
    if (blockKey !== null) {
      if (body === '' || indent > blockKey) return;
      blockKey = null;
    }
    if (body === '' || body.startsWith('#')) return;
    if (/^ *\t/.test(line)) refuse('tab in the indentation');
    if (indent === 0 && /^(---|\.\.\.)(\s|$)/.test(body)) {
      // The rest of a `---` line is a value of the document (`--- {a: 1}`): only blanks and a comment may follow.
      if (seenContent || body.startsWith('...') || !/^---[ \t]*(?:#.*)?$/.test(body)) refuse('second document, or a document that starts on the line of its marker');
      return;
    }
    seenContent = true;
    out.push({ n, indent, text: body });
    const block = /^((?:-\s+)*)(?:[^\s#][^#]*?:\s+)?[|>](?:[1-9][-+]?|[-+][1-9]?)?\s*(?:#.*)?$/.exec(body);
    if (block !== null && /(^|:\s)[|>]/.test(body)) blockKey = indent + block[1].length;
  });
  return out;
}

/** Splits `key: value`; the key is unquoted. Returns null for a line that is not a key line. */
function splitKey(content) {
  let key;
  let rest;
  const quote = content[0];
  if (quote === '"' || quote === "'") {
    const close = content.indexOf(quote, 1);
    if (close < 0) refuse('unclosed quote');
    key = content.slice(1, close);
    if (quote === '"' && key.includes('\\')) refuse('an escape in a quoted key');
    rest = content.slice(close + 1);
    if (!/^\s*:(\s|$)/.test(rest)) return null;
    rest = rest.replace(/^\s*:/, '');
  } else {
    const m = /:(\s|$)/.exec(content);
    if (m === null || m.index === 0 || /^[-?[{&*!|>%@`]/.test(content)) return null;
    key = content.slice(0, m.index).trim();
    rest = content.slice(m.index + 1);
  }
  if (key === '<<') refuse('merge key');
  return { key, value: rest.trim() };
}

/** The keys of a workflow that the checks read. A key that is one of them in other case is refused: a parser may fold the case, and the check would not. */
const READ_KEYS = ['on', 'jobs', 'permissions', 'name', 'uses', 'run', 'with', 'env', 'steps', 'if', 'needs', 'continue-on-error'];
function checkKeyCase(key) {
  const lower = key.toLowerCase();
  if (key !== lower && READ_KEYS.includes(lower)) refuse('a key that differs only in case from a key that is read');
}

/** What a value may not start with: an anchor, an alias or a tag. */
function checkValueStart(value) {
  if (/^[&*!]/.test(value)) refuse('anchor, alias or tag');
}

/** Reads one single-line scalar (plain or quoted) and returns it; a trailing comment is allowed. */
function scalar(value) {
  const v = value.trim();
  checkValueStart(v);
  if (v[0] === '"') {
    const close = v.indexOf('"', 1);
    if (close < 0) refuse('unclosed quote');
    const inner = v.slice(1, close);
    if (inner.includes('\\')) refuse('escape in a quoted scalar');
    const tail = v.slice(close + 1).trim();
    if (tail !== '' && !tail.startsWith('#')) refuse('text after a quoted scalar');
    return inner;
  }
  if (v[0] === "'") {
    let out = '';
    let i = 1;
    for (;;) {
      if (i >= v.length) refuse('unclosed quote');
      if (v[i] === "'") {
        if (v[i + 1] === "'") { out += "'"; i += 2; continue; }
        break;
      }
      out += v[i];
      i += 1;
    }
    const tail = v.slice(i + 1).trim();
    if (tail !== '' && !tail.startsWith('#')) refuse('text after a quoted scalar');
    return out;
  }
  const plain = v.split(/\s#/)[0].trim();
  if (/^[|>[{%@`]/.test(plain)) refuse('a scalar of a form that is not read');
  return plain;
}

/** A value without its trailing comment, for the checks that only need to know whether there is one. */
function inline(value) {
  return value.startsWith('#') ? '' : value.split(/\s#/)[0].trim();
}

/** A strict reader of a single-line flow collection: returns { list } or { map } (a map's values may be null). */
function readFlow(text) {
  const s = text.trim();
  let i = 0;
  const skip = () => { while (s[i] === ' ') i += 1; };
  const token = (stops) => {
    skip();
    if (s[i] === '"' || s[i] === "'") {
      const q = s[i];
      const close = s.indexOf(q, i + 1);
      if (close < 0) refuse('unclosed quote');
      const inner = s.slice(i + 1, close);
      if (q === '"' && inner.includes('\\')) refuse('an escape in a quoted flow entry');
      i = close + 1;
      return inner;
    }
    const start = i;
    while (i < s.length && !stops(s[i], s[i + 1])) i += 1;
    const out = s.slice(start, i).trim();
    checkValueStart(out);
    if (strict && /["'#]/.test(out)) refuse('a quote or a # inside a plain flow entry (a YAML reader may pair the quote with the next one, or end the line at the #)');
    return out;
  };
  const isStop = (c, next) => c === ',' || c === ']' || c === '}' || (c === ':' && (next === undefined || /[\s,\]}]/.test(next)));
  const value = () => {
    skip();
    if (s[i] === '[') return list();
    if (s[i] === '{') return map();
    return { scalar: token(isStop) };
  };
  const list = () => {
    i += 1;
    const items = [];
    for (;;) {
      skip();
      if (i >= s.length) refuse('unclosed flow list');
      if (s[i] === ']') { i += 1; return { list: items }; }
      items.push(value());
      skip();
      if (s[i] === ',') i += 1;
      else if (s[i] !== ']') refuse('flow list');
    }
  };
  const map = () => {
    i += 1;
    const entries = [];
    for (;;) {
      skip();
      if (i >= s.length) refuse('unclosed flow map');
      if (s[i] === '}') { i += 1; return { map: entries }; }
      const key = token(isStop);
      skip();
      if (s[i] !== ':') refuse('flow map');
      i += 1;
      skip();
      entries.push([key, s[i] === ',' || s[i] === '}' ? null : value()]);
      skip();
      if (s[i] === ',') i += 1;
      else if (s[i] !== '}') refuse('flow map');
    }
  };
  const result = value();
  skip();
  if (i < s.length && s[i] !== '#') refuse('text after a flow collection');
  return result;
}

/** The events named by `on:`. */
function readEvents(entry) {
  const value = inline(entry.value);
  if (value !== '') {
    if (entry.body.length > 0) refuse('on: with a value and a body');
    if (value[0] === '[') {
      const flow = readFlow(value);
      if (flow.list === undefined) refuse('on: flow');
      return flow.list.map((item) => (item.scalar === undefined ? refuse('on: nested') : item.scalar));
    }
    if (value[0] === '{') {
      const flow = readFlow(value);
      if (flow.map === undefined) refuse('on: flow');
      return flow.map.map(([key]) => key);
    }
    return [scalar(value)];
  }
  if (entry.body.length === 0) refuse('on: empty');
  const indent = Math.min(...entry.body.map((l) => l.indent));
  const top = entry.body.filter((l) => l.indent === indent);
  if (top.every((l) => /^-(\s|$)/.test(l.text))) {
    if (entry.body.some((l) => l.indent > indent)) refuse('on: list of maps');
    return top.map((l) => scalar(l.text.replace(/^-\s*/, '')));
  }
  return top.map((l) => {
    const kv = splitKey(l.text);
    if (kv === null) refuse('on: block map');
    return kv.key;
  });
}

/** The scopes at write level of a `permissions` value (`null` for no `permissions`). */
function readWrites(valueText, body) {
  const value = inline(valueText);
  if (value !== '') {
    if (body.length > 0) refuse('permissions: with a value and a body');
    if (value === 'read-all') return [];
    if (value === 'write-all') return ['*'];
    if (value[0] !== '{') refuse('permissions of a form that is not known');
    const flow = readFlow(value);
    if (flow.map === undefined) refuse('permissions flow');
    return flow.map.flatMap(([scope, level]) => {
      if (level === null || level.scalar === undefined || !LEVELS.includes(level.scalar)) refuse('permission level');
      return level.scalar === 'write' ? [scope.toLowerCase()] : [];
    });
  }
  if (body.length === 0) refuse('permissions: empty');
  const indent = Math.min(...body.map((l) => l.indent));
  if (body.some((l) => l.indent > indent)) refuse('permissions: nested');
  return body.flatMap((l) => {
    const kv = splitKey(l.text);
    if (kv === null) refuse('permissions: line');
    const level = scalar(kv.value);
    if (!LEVELS.includes(level)) refuse('permission level');
    return level === 'write' ? [kv.key.toLowerCase()] : [];
  });
}

/** The ids of a job's `needs:`, or the names of a `workflows:` (a plain text, a flow list or a block list), sorted; refuses a form that holds anything but plain texts. */
function readTexts(key) {
  const value = inline(key.value);
  let ids;
  if (value !== '') {
    if (key.body.length > 0) refuse('list: with a value and a body');
    if (value[0] === '[') {
      const flow = readFlow(value);
      if (flow.list === undefined) refuse('list: flow');
      ids = flow.list.map((item) => (item.scalar === undefined ? refuse('list: nested') : item.scalar));
    } else ids = [scalar(value)];
  } else {
    if (key.body.length === 0) refuse('list: empty');
    const indent = Math.min(...key.body.map((l) => l.indent));
    if (key.body.some((l) => l.indent !== indent || !/^-\s/.test(l.text))) refuse('list: block list');
    ids = key.body.map((l) => scalar(l.text.replace(/^-\s+/, '')));
  }
  if (ids.some((id) => id === '' || id.includes('${{'))) refuse('list: an id that is not a plain text');
  return [...new Set(ids)].sort();
}

/** Groups the lines at `indent` (and what follows each, deeper) into entries { key, value, body, indent }. */
function entriesAt(lines, indent) {
  const out = [];
  for (const line of lines) {
    if (line.indent < indent) refuse('indentation');
    if (line.indent === indent && !/^-(\s|$)/.test(line.text)) {
      const kv = splitKey(line.text);
      if (kv === null) refuse('a line that is not a key');
      checkValueStart(kv.value);
      out.push({ key: kv.key, value: kv.value, body: [], indent });
    } else if (out.length === 0) refuse('a line before the first key');
    else if (line.indent > indent || /^-(\s|$)/.test(line.text)) out[out.length - 1].body.push(line);
  }
  return out;
}

/** The sorted names of the workflows that `on: workflow_run` waits for; `null` when it is not written as a block map with one `workflows` (a second key that differs only in case is one too many). */
function readAfter(entry) {
  if (inline(entry.value) !== '' || /^-(\s|$)/.test(entry.body[0].text)) return null;
  const runs = entriesAt(entry.body, entry.body[0].indent).filter((e) => e.key.toLowerCase() === 'workflow_run');
  if (runs.length !== 1 || runs[0].key !== 'workflow_run' || inline(runs[0].value) !== '' || runs[0].body.length === 0) return null;
  const names = entriesAt(runs[0].body, runs[0].body[0].indent).filter((e) => e.key.toLowerCase() === 'workflows');
  return names.length === 1 && names[0].key === 'workflows' ? readTexts(names[0]) : null;
}

/** The `name:` of a workflow (`null` when there is none); refuses one that is not a plain text on one line. */
function readName(entry) {
  if (entry === undefined) return null;
  if (entry.body.length > 0 || inline(entry.value) === '') refuse('a workflow name that is not on one line');
  const name = scalar(entry.value);
  if (name === '' || name.includes('${{')) refuse('a workflow name that is not a plain text');
  return name;
}

/**
 * Reads the jobs: [{ id, name, writes, uses, condition, needs, continueOnError }] (`uses`: the job calls a reusable workflow; `condition`: the
 * text of the job's `if:` or `null`; `needs`: the sorted ids or `null`; `continueOnError`: the job has the key, whatever its value).
 */
function readJobs(entry) {
  if (inline(entry.value) !== '') refuse('jobs is not a block map');
  if (entry.body.length === 0) refuse('no jobs');
  const jobs = entriesAt(entry.body, entry.body[0].indent);
  const ids = new Set();
  return jobs.map((job) => {
    if (inline(job.value) !== '' || job.body.length === 0) refuse('a job that is not a map');
    if (ids.has(job.key) || job.key === '') refuse('a job id twice');
    ids.add(job.key);
    const keys = entriesAt(job.body, job.body[0].indent);
    let name = null;
    let writes = null;
    let uses = false;
    let condition = null;
    let needs = null;
    let continueOnError = false;
    const seen = new Set();
    for (const key of keys) {
      checkKeyCase(key.key);
      if (seen.has(key.key) && (strict ? ['name', 'permissions', 'if', 'needs', 'continue-on-error'] : ['name', 'permissions']).includes(key.key)) refuse('a job key twice');
      seen.add(key.key);
      if (key.key === 'name') {
        name = scalar(key.value);
        if (name === '' || name.includes('${{')) refuse('a job name that is not a plain text');
      } else if (key.key === 'permissions') writes = readWrites(key.value, key.body);
      else if (key.key === 'uses') uses = true;
      else if (key.key === 'if' && strict) {
        if (key.body.length > 0) refuse('a job if that is not on one line');
        condition = scalar(key.value);
        if (condition === '') refuse('a job if that is empty');
      } else if (key.key === 'needs' && strict) needs = readTexts(key);
      else if (key.key === 'continue-on-error') continueOnError = true;
    }
    return { id: job.key, name, writes, uses, condition, needs, continueOnError };
  });
}

/**
 * Reads what the checks need of a workflow text: its `name:` (or `null`), the events of `on:`, the names that `workflow_run` waits for (or `null`), the write scopes at the top (`null` when there is no
 * `permissions`), and the jobs (id, `name:`, write scopes or `null`). Refuses (throws) what it cannot read.
 *
 * @param {string} text the workflow file
 * @param {{ strictList?: boolean }} [options] `strictList: true` holds a file that owns a required check to the closed list; the default reads as it was read before the check of the jobs
 * @returns {{ name: string | null, events: string[], after: string[] | null, topWrites: string[] | null, jobs: { id: string, name: string | null, writes: string[] | null, uses: boolean, condition: string | null, needs: string[] | null, continueOnError: boolean }[] }}
 */
export function readWorkflow(text, { strictList = false } = {}) {
  const before = strict;
  strict = strictList;
  try { return readWorkflowText(text); } finally { strict = before; }
}

function readWorkflowText(text) {
  const lines = codeLines(text);
  const entries = [];
  for (const line of lines) {
    if (line.indent === 0 && !/^-(\s|$)/.test(line.text)) {
      const kv = splitKey(line.text);
      if (kv === null) refuse('a line that is not a key');
      checkValueStart(kv.value);
      checkKeyCase(kv.key);
      if (entries.some((e) => e.key === kv.key)) refuse('a top-level key twice');
      entries.push({ key: kv.key, value: kv.value, body: [] });
    } else if (entries.length === 0) refuse('a line before the first key');
    else entries[entries.length - 1].body.push(line);
  }
  const on = entries.find((e) => e.key === 'on');
  const jobs = entries.find((e) => e.key === 'jobs');
  if (on === undefined) refuse('no on');
  if (jobs === undefined) refuse('no jobs');
  const perms = entries.find((e) => e.key === 'permissions');
  const events = [...new Set(readEvents(on).map((e) => e.toLowerCase()))];
  return {
    name: readName(entries.find((e) => e.key === 'name')),
    events,
    after: events.includes('workflow_run') ? readAfter(on) : null,
    topWrites: perms === undefined ? null : readWrites(perms.value, perms.body),
    jobs: readJobs(jobs),
  };
}

/**
 * The bodies of the `run:` keys: a block scalar's lines (deeper than the key; any header `|`, `>`, `|2`, `|-2`, `>+`, with a comment), or the
 * value with the lines under it that are deeper than the key (the continuation of a plain or quoted scalar over several lines). A `run` in flow
 * form (`{ run: ... }`), or one whose value starts with a tag, an anchor, an alias or a quote (a form that may hide the body), is not read:
 * it is reported.
 */
function runBodies(text) {
  const lines = text.split('\n');
  const bodies = [];
  let unread = false;
  lines.forEach((line, k) => {
    const body = line.trimStart();
    if (body.startsWith('#')) return;
    if (/[{,]\s*["']?run["']?\s*:/i.test(body)) unread = true;
    const m = /^((?:-\s+)*)["']?run["']?\s*:\s*(.*)$/i.exec(body);
    if (m === null) return;
    const value = m[2].trim().startsWith('#') ? '' : m[2].trim();
    if (/^[!&*"']/.test(value)) unread = true;
    const keyIndent = line.length - body.length + m[1].length;
    const rest = [];
    for (let i = k + 1; i < lines.length && (lines[i].trim() === '' || lines[i].search(/\S/) > keyIndent); i += 1) rest.push(lines[i]);
    bodies.push(BLOCK_HEADER.test(value) ? rest.join('\n') : [value, ...rest].join('\n'));
  });
  return { bodies, unread };
}

/** The values of a `ref:` / `repository:` that a workflow on a privileged event may hold: the commit of the event itself, and nothing computed. */
const ALLOWED_REF_EXPRESSIONS = ['github.sha', 'github.event.workflow_run.head_sha'];

/**
 * Whether a line of code starts a key, a list item or a value with an anchor (`&x`), an alias (`*x`) or a tag (`!x`), also inside a flow
 * collection. The scan reads text, not resolved values, so an alias or an anchor hides what a `ref:` takes (`env: H: &h ...` then `ref: *h`).
 * A `&` or `*` inside a quoted string, or in the middle of plain text, is not at the start of anything and is not read as one.
 */
function usesIndirection(text) {
  const rest = text.replace(/^(?:-\s+)+/, '');
  if (/^[&*!]/.test(rest)) return true;
  const kv = /^(?:"[^"]*"|'[^']*'|[^\s"'#{[][^:#]*?)\s*:(?:\s+(.*))?$/.exec(rest);
  const value = kv === null ? rest : (kv[1] ?? '').trim();
  if (kv !== null && /^[&*!]/.test(value)) return true;
  return /^[[{]/.test(value) && /[[{,]\s*(?:(?:"[^"]*"|'[^']*'|[^\s"',:[\]{}]+)\s*:\s*)?[&*!]/.test(value.replace(/"[^"]*"|'[^']*'/g, (q) => 'x'.repeat(q.length)));
}

const KEY_LINE = /^(?:"[^"]*"|'[^']*'|[^\s"'#{[][^:]*?):(?:\s|$)/;
const BLOCK_VALUE = /^((?:-\s+)*)(?:("[^"]*"|'[^']*'|[^\s#][^#]*?):\s+)?([|>](?:[1-9][-+]?|[-+][1-9]?)?)\s*(?:#.*)?$/;

/** Whether a quoted scalar that starts `value` is closed on the same line (`"` takes a backslash, `'` doubles itself). */
function quoteClosed(value) {
  const q = value[0];
  for (let i = 1; i < value.length; i += 1) {
    if (q === '"' && value[i] === '\\') i += 1;
    else if (value[i] === q) { if (q === "'" && value[i + 1] === "'") i += 1; else return true; }
  }
  return false;
}

/** The ways a line leaves the shape in which every value sits on one line (the per-line rules are sound only on such a shape). */
function shapeProblems(text) {
  const out = [];
  const bm = BLOCK_VALUE.exec(text);
  if (bm !== null && (bm[2] ?? '').replace(/^["']|["']$/g, '') !== 'run') out.push('a block scalar outside a run');
  const rest = text.replace(/^(?:-\s+)+/, '');
  const hasKey = KEY_LINE.test(rest);
  if (!hasKey && rest === text) out.push('a continuation line');
  const kv = hasKey ? /^(?:"[^"]*"|'[^']*'|[^\s"'#{[][^:]*?):(?:\s+(.*))?$/.exec(rest) : null;
  const value = (kv === null ? rest : (kv[1] ?? '')).trim();
  if (/^["']/.test(value) && !quoteClosed(value)) out.push('a quoted value that is not closed on its line');
  if (/^[[{]/.test(value)) {
    const flat = value.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'/g, 'x').replace(/\s#.*$/, '');
    let depth = 0;
    for (const c of flat) depth += '[{'.includes(c) ? 1 : ']}'.includes(c) ? -1 : 0;
    if (depth !== 0) out.push('a flow collection that is not closed on its line');
  }
  return out;
}

/**
 * What a workflow that runs on a privileged event may not do, judged from its text and nothing else (the rules about what the
 * pull request can steer): take a `ref:` / `repository:` from it (block or flow form, quoted key or not; an expression is accepted only
 * when it is exactly `github.sha` or `github.event.workflow_run.head_sha`, so `env`, `format` and the like are findings), splice an
 * expression into a `run:` body, or write a `run:` in a form the scan does not read. Returns the findings (never repeating what the file says).
 */
function contentFindings(text, path) {
  const findings = [];
  for (const line of codeLines(text)) {
    const shape = shapeProblems(line.text);
    if (shape.length > 0 && !findings.some((f) => f.includes('form that the scan does not read (value'))) findings.push(`${path} is written in a form that the scan does not read (value layout)`);
    if (usesIndirection(line.text) && !findings.some((f) => f.includes('anchor, alias or tag'))) findings.push(`${path} uses an anchor, alias or tag, which the scan does not follow`);
    for (const m of line.text.matchAll(/["']?\b(ref|repository)["']?\s*:(.*)$/gi)) {
      const value = m[2];
      if (value.trim() === '') findings.push(`${path} takes the ${m[1].toLowerCase()} of a checkout from a value off its line`);
      const expressions = [...value.matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)].map((x) => x[1]);
      const opened = value.split('${{').length - 1;
      if (PR_FIELDS.test(value) || opened !== expressions.length || expressions.some((x) => !ALLOWED_REF_EXPRESSIONS.includes(x))) findings.push(`${path} takes the ${m[1].toLowerCase()} of a checkout from something other than the commit of the event`);
    }
  }
  const { bodies, unread } = runBodies(text);
  if (unread) findings.push(`${path} has a run in a form that the scan does not read`);
  if (bodies.some((b) => b.includes('${{'))) findings.push(`${path} splices an expression into a run body`);
  return findings;
}

// ---------------------------------------------------------------------------------------------------------------------------
// the tables, the head, the verdicts

/** An error that is not a finding: the check could not run. */
class CouldNotRun extends Error {}

const stop = (why) => { throw new CouldNotRun(why); };

/** Reads a tab-separated table of the given width; refuses what is missing, empty, CRLF, or of another shape. */
function readTable(file, widths, what) {
  let text;
  try { text = readFileSync(file, 'utf8'); } catch { return stop(`the ${what} table cannot be read`); }
  if (text.includes('\r')) stop(`the ${what} table has a carriage return`);
  const rows = text.split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
  if (rows.length === 0) stop(`the ${what} table has no row`);
  for (const row of rows) {
    if (!widths.includes(row.length) || row.some((c) => c === '')) stop(`a row of the ${what} table does not have ${widths.join(' or ')} columns`);
    if (!/^\.github\/workflows\/[A-Za-z0-9._-]+\.ya?ml$/.test(row[widths[0] === 2 ? 1 : 0])) stop(`a row of the ${what} table names a path that is not a workflow file`);
  }
  return rows;
}

/** Reads the after column of a row on `workflow_run`: `name=owner file`, comma-separated, each name once whatever its case. A name starts with a letter: a parser reads digits as a number, which has many spellings. */
function readAfterColumn(text) {
  const after = text.split(',').map((part) => {
    const m = /^([A-Za-z][A-Za-z0-9_-]*)=(\.github\/workflows\/[A-Za-z0-9._-]+\.ya?ml)$/.exec(part);
    return m === null ? stop('a privileged workflow row has an after column that is not read') : { name: m[1], owner: m[2] };
  });
  if (new Set(after.map((a) => a.name.toLowerCase())).size !== after.length) stop('a privileged workflow row names a workflow twice');
  return after;
}

function readTables(contextsFile, privilegedFile) {
  const contexts = readTable(contextsFile, [2, 4], 'required contexts').map(([context, owner, condition, needs]) => {
    if (condition === undefined) return { context, owner, shape: null };
    if (condition !== '-' && /^\s|\s$/.test(condition)) stop('a row of the required contexts table has an if column with a space at an end');
    if (needs !== '-' && !/^[A-Za-z0-9_-]+(,[A-Za-z0-9_-]+)*$/.test(needs)) stop('a row of the required contexts table has a needs column that is not read');
    return { context, owner, shape: { condition: condition === '-' ? null : condition, needs: needs === '-' ? null : [...new Set(needs.split(','))].sort() } };
  });
  if (new Set(contexts.map((c) => c.context)).size !== contexts.length) stop('a context is in the table twice');
  const privileged = readTable(privilegedFile, [3, 4], 'privileged workflows').map(([file, event, write, after]) => ({ file, event: [...new Set(event.split(','))].sort(), write, after: after === undefined ? null : readAfterColumn(after) }));
  for (const row of privileged) {
    if (!/^[a-z_]+(,[a-z_]+)*$/.test(row.event)) stop('a privileged workflow row has an event column that is not read');
    if (row.event.includes('workflow_run') !== (row.after !== null)) stop('a privileged workflow row has the after column exactly when it is on workflow_run');
    if (row.write !== 'none' && !/^[a-z-]+(,[a-z-]+)*$/.test(row.write)) stop('a privileged workflow row has a write column that is not read');
  }
  const pairs = privileged.flatMap((r) => r.after ?? []);
  if (pairs.some((a) => pairs.some((b) => a.name.toLowerCase() === b.name.toLowerCase() && (a.name !== b.name || a.owner !== b.owner)))) stop('two privileged workflow rows give one workflow name two owners');
  if (new Set(privileged.map((r) => r.file)).size !== privileged.length) stop('a workflow is in the privileged table twice');
  return { contexts, privileged };
}

const git = (args, options = {}) => execFileSync('git', args, { encoding: options.binary ? 'buffer' : 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] });

/** The workflow files of the head commit: [{ path, mode, sha }], read from the object store. */
function listWorkflowFiles(head) {
  try { git(['cat-file', '-e', `${head}^{commit}`]); } catch { stop('the head commit is not in the object store'); }
  let listing;
  try { listing = git(['ls-tree', '-z', head, `${WORKFLOW_DIR}/`], { binary: true }).toString('latin1'); } catch { return stop('the workflow directory of the head cannot be listed'); }
  return listing.split('\0').filter((e) => e !== '').flatMap((entry) => {
    const m = /^(\d+) (\w+) ([0-9a-f]{40})\t(.*)$/s.exec(entry);
    if (m === null) return stop('the listing of the workflow directory is not understood');
    const [, mode, type, sha, path] = m;
    if (type === 'tree') return [];
    const name = path.slice(WORKFLOW_DIR.length + 1);
    return /\.ya?ml$/i.test(name) && !name.includes('/') ? [{ path, mode, sha }] : [];
  });
}

/** Reduces a path of the head to characters that are safe to print. */
const safe = (path) => path.replace(/[^A-Za-z0-9._/-]/g, '?');

/** Reads a file of the head: { path, workflow } or { path, problem }. */
function readHeadFile(file, owners) {
  if (file.mode !== '100644' && file.mode !== '100755') return { path: file.path, problem: 'is not a regular file (a link or a submodule is not read)' };
  let buffer;
  try { buffer = git(['cat-file', 'blob', file.sha], { binary: true }); } catch { return stop('a blob of the head cannot be read'); }
  if (buffer.length > MAX_BYTES) return { path: file.path, problem: 'is too large to be read' };
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer); } catch { return { path: file.path, problem: 'is not text that can be read' }; }
  try { return { path: file.path, text, workflow: readWorkflow(text, { strictList: owners.has(file.path) }) }; } catch { return { path: file.path, problem: 'is of a form that the reader does not read' }; }
}

/**
 * The findings of a listed workflow (one that is in the table of privileged workflows) against its row: all its events, the names
 * of the workflows that it waits for, its write scopes, `permissions` at the top, no job that calls a reusable workflow, and the rules of {@link contentFindings}.
 *
 * @param {string} text the workflow file
 * @param {ReturnType<typeof readWorkflow>} workflow what {@link readWorkflow} read of it
 * @param {{ file: string, event: string[], write: string, after: { name: string, owner: string }[] | null }} row its row (`event`: the sorted events; `after`: the workflows that it waits for, `null` for none)
 * @returns {string[]} findings
 */
export function listedFindings(text, workflow, row) {
  const findings = [];
  if (JSON.stringify([...workflow.events].sort()) !== JSON.stringify(row.event)) findings.push(`${row.file} does not run on exactly the events that the list declares (${row.event.join(', ')})`);
  const names = row.after === null ? null : row.after.map((a) => a.name).sort();
  if (JSON.stringify(workflow.after) !== JSON.stringify(names)) findings.push(`${row.file} does not wait for exactly the workflows that the list declares`);
  if (workflow.topWrites === null) findings.push(`${row.file} declares no permissions at the top`);
  const allowed = row.write === 'none' ? [] : row.write.split(',');
  const scopes = [...(workflow.topWrites ?? []), ...workflow.jobs.flatMap((j) => j.writes ?? [])];
  if (scopes.some((sc) => !allowed.includes(sc))) findings.push(`${row.file} holds a write scope that the list does not allow`);
  if (workflow.jobs.some((j) => j.uses)) findings.push(`${row.file} has a job that calls a reusable workflow (a called workflow runs on the event of its caller)`);
  findings.push(...contentFindings(text, row.file));
  return findings;
}

/** Whether a value written on one line is of a form that ends on that line (a quoted string closed and only a comment after it, a flow collection of whole entries). */
function valueEndsOnItsLine(value) {
  const v = value.trim();
  if (v === '') return true;
  if (v[0] === '"' || v[0] === "'") {
    let i = 1;
    for (; i < v.length; i += 1) {
      if (v[i] === '\\' && v[0] === '"') i += 1;
      else if (v[i] === v[0]) { if (v[0] === "'" && v[i + 1] === "'") i += 1; else break; }
    }
    return i < v.length && /^\s*(#.*)?$/.test(v.slice(i + 1));
  }
  if (v[0] === '[' || v[0] === '{') {
    // Whole entries only: a plain entry that holds a quote is refused by the flow reader, and the flow must be read to its end.
    try { readFlow(v); } catch { return false; }
    return true;
  }
  return true;
}

/**
 * Whether a workflow that defines a required check, or owns a workflow name that a listed workflow waits for, leaves the form that is read line by line the same way by this reader and by a YAML reader:
 * every line is `key: value`, `- key: value` or `- value` with a plain key (`[A-Za-z0-9_-]+`), a value that ends on its line, no anchor, alias or tag,
 * a block scalar only after `run` and only where a step is (`- run:` or deep in a job), a flow entry without a quote or a `#`, and no key-less line at the top. A form that is not on this list is not read, so it is a finding;
 * the list is closed (a form is read as long as the list names it), not a list of known ways out.
 */
function ownerShapeProblem(text) {
  const before = strict;
  strict = true;
  try { return ownerLinesProblem(text); } finally { strict = before; }
}

function ownerLinesProblem(text) {
  return codeLines(text).some((line) => {
    if (shapeProblems(line.text).length > 0 || usesIndirection(line.text)) return true;
    const rest = line.text.replace(/^(?:-\s+)+/, '');
    const key = /^([A-Za-z0-9_-]+):(?:\s+(.*))?$/.exec(rest);
    if (line.indent === 0 && key === null) return true;
    if (key !== null && key[1] === 'run' && BLOCK_HEADER.test((key[2] ?? '').trim()) && !(/^-\s/.test(line.text) || line.indent >= 8)) return true;
    if (key === null) return /^\?(\s|$)|:(\s|$)/.test(rest) || !valueEndsOnItsLine(rest);
    return !valueEndsOnItsLine(key[2] ?? '');
  });
}

/**
 * The findings of the job that defines a required check: GitHub counts a required check that was skipped as passed, and a job with
 * `continue-on-error` passes after a failure, so such a job lets a pull request merge without the check. The job may not hold
 * `continue-on-error` or call a reusable workflow; and when the row of the table gives a shape (the `if` and the `needs` columns),
 * its `if:` and `needs:` are exactly the row's (`-` for none), because a changed `if:` or a `needs:` on a job that is skipped skips the check.
 * A step's own `if:` is not read here.
 */
function shapeFindings(jobs, context, owner, shape) {
  const findings = [];
  const asked = JSON.stringify(shape === null ? null : shape.needs);
  for (const job of jobs) {
    if (job.continueOnError) findings.push(`${owner}: the job of the required check "${context}" has continue-on-error (a failure of it would pass)`);
    if (job.uses) findings.push(`${owner}: the job of the required check "${context}" calls a reusable workflow`);
    if (shape === null) continue;
    if (job.condition !== shape.condition) findings.push(`${owner}: the if of the job of the required check "${context}" is not the one of the table (a condition that is false skips the check, and a skipped check passes)`);
    if (JSON.stringify(job.needs) !== asked) findings.push(`${owner}: the needs of the job of the required check "${context}" are not the ones of the table (a job that is skipped or fails skips the check)`);
  }
  return findings;
}

/** The findings of the workflow names that the listed workflows wait for: the owner file holds its name, and no other file does (blanks at the ends and letter cases aside). */
function nameFindings(files, privileged) {
  const same = (a, b) => a !== null && a.trim().toLowerCase() === b.toLowerCase();
  return privileged.flatMap((row) => (row.after ?? []).flatMap(({ name, owner }) => [
    ...(files.some((f) => f.path === owner && f.workflow.name === name) ? [] : [`${owner} does not hold the workflow name "${name}", which ${row.file} waits for (the file is missing, cannot be read, or has another name)`]),
    ...files.filter((f) => f.path !== owner && same(f.workflow.name, name)).map((f) => `${safe(f.path)} holds the workflow name "${name}", which only ${owner} may hold`),
  ]));
}

/** The findings of one head: lines, none of which repeats what the head decides apart from a safe path. */
export function judge(files, { contexts, privileged }) {
  const findings = [];
  const owners = new Set(contexts.map((c) => c.owner));
  const read = files.map((f) => readHeadFile(f, owners));
  for (const f of read) if (f.problem !== undefined) findings.push(`${safe(f.path)} ${f.problem}`);
  const ok = read.filter((f) => f.workflow !== undefined);
  const norm = (name) => (name === null ? null : name.trim().toLowerCase());
  const defines = (f, context) => f.workflow.jobs.some((j) => norm(j.id) === norm(context) || norm(j.name) === norm(context));
  for (const { context, owner, shape } of contexts) {
    for (const f of ok) if (f.path !== owner && defines(f, context)) findings.push(`${safe(f.path)} has a job with the id or name of the required check "${context}", which only ${owner} may define (a forged check)`);
    const own = ok.find((f) => f.path === owner);
    if (own === undefined || !defines(own, context)) findings.push(`${owner} does not define the required check "${context}" (the file is missing, cannot be read, or has no such job)`);
    else findings.push(...shapeFindings(own.workflow.jobs.filter((j) => norm(j.id) === norm(context) || norm(j.name) === norm(context)), context, owner, shape));
  }
  // the owner of a required check and the owner of a workflow name are both held to the closed list of line forms
  const held = new Set([...owners, ...privileged.flatMap((r) => (r.after ?? []).map((a) => a.owner))]);
  for (const f of ok) if (held.has(f.path) && ownerShapeProblem(f.text)) findings.push(`${f.path} is written in a form that the scan does not read (a value that does not end on its line), so its name and the jobs of the required checks cannot be judged`);
  for (const f of ok) {
    const row = privileged.find((r) => r.file === f.path);
    if (row === undefined) {
      if (f.workflow.events.some(isPrivileged)) findings.push(`${safe(f.path)} runs on a privileged event (every event but ${UNPRIVILEGED_EVENTS.join(', ')}) and is not in the list of privileged workflows`);
      if (f.workflow.topWrites === null) findings.push(`${safe(f.path)} declares no permissions at the top`);
      const scopes = [...(f.workflow.topWrites ?? []), ...f.workflow.jobs.flatMap((j) => j.writes ?? [])];
      if (scopes.some((sc) => sc === '*' || FORGING_SCOPES.includes(sc))) findings.push(`${safe(f.path)} can write checks or statuses (or everything), with which a check name is forged through the API`);
      continue;
    }
    findings.push(...listedFindings(f.text, f.workflow, row));
  }
  findings.push(...nameFindings(ok, privileged));
  for (const row of privileged) if (!read.some((f) => f.path === row.file)) findings.push(`${row.file} is in the list of privileged workflows and is missing`);
  return { findings: [...new Set(findings)], privilegedCount: ok.filter((f) => f.workflow.events.some(isPrivileged)).length };
}

function parseArgs(argv) {
  const wanted = ['--head', '--contexts', '--privileged'];
  const got = new Map();
  for (let k = 0; k < argv.length; k += 2) {
    if (!wanted.includes(argv[k]) || got.has(argv[k]) || argv[k + 1] === undefined) stop('the arguments are --head SHA --contexts FILE --privileged FILE');
    got.set(argv[k], argv[k + 1]);
  }
  if (got.size !== wanted.length) stop('the arguments are --head SHA --contexts FILE --privileged FILE');
  if (!/^[0-9a-f]{40}$/.test(got.get('--head'))) stop('the head is not 40 hex characters');
  return { head: got.get('--head'), contexts: got.get('--contexts'), privileged: got.get('--privileged') };
}

function main() {
  try {
    const args = parseArgs(process.argv.slice(2));
    const tables = readTables(args.contexts, args.privileged);
    const files = listWorkflowFiles(args.head);
    const { findings, privilegedCount } = judge(files, tables);
    if (findings.length === 0) {
      console.log(`workflow-guard: passed (${files.length} workflow files, ${privilegedCount} on a privileged event)`);
      return 0;
    }
    for (const f of findings.slice(0, MAX_PRINTED)) console.log(`workflow-guard: ${f}`);
    if (findings.length > MAX_PRINTED) console.log(`workflow-guard: and ${findings.length - MAX_PRINTED} more findings`);
    return 1;
  } catch (error) {
    console.log(`pr-gate: could not run (${error instanceof CouldNotRun ? error.message : 'the workflow check failed unexpectedly'})`);
    return 2;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = main();
