/**
 * .github/workflows/gate-rerun.yml: what a comment of the owner starts.
 *
 * The step runs as Actions runs it (`bash -e`), against a model of GitHub that lives in this file: runs, attempts, jobs, a clock, and the
 * concurrency group of the gate. Nothing here says what a single case must do. The cases are the products of the lists in AXES, and every
 * case is held against the same rules (`broken`), which read the model and not the script:
 *   - an end that is not red leaves no check `gate` of before the comment, and the newest run of the head comes to a result (goal 1);
 *   - any other end is status 2, in time, with the words that an older green may still stand (goal 2);
 *   - where GitHub lets the gate run again, it does (the end is not red), and nothing is run again that did not need it;
 *   - every call is one that the model knows.
 * The step finds three commands and no other (gh, sleep, timeout), all of them the model's, in a restricted shell: a command with a
 * path in it, a file that is written, and a change of PATH are refused by the shell itself. A call, a parameter, a field or a filter word that the
 * model does not know is written down there, where `|| true` in the step cannot hide it.
 */
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { availableParallelism, tmpdir } from 'node:os';
import path from 'node:path';
import { FRAMEWORK_EXPRESSIONS, parseYaml, REAL, repoRoot } from './harness.mjs';

const FILE = path.join(repoRoot, '.github/workflows/gate-rerun.yml');
const OWNER = 'github.event.comment.user.id == github.event.repository.owner.id';
const text = readFileSync(FILE, 'utf8');
const workflow = parseYaml(text, {
  expressions: [...FRAMEWORK_EXPRESSIONS, 'github.event.issue.number', OWNER],
  pinned: { 'timeout-minutes': '20', 'cancel-in-progress': ['false', 'true'] },
  extraChars: '&=',
});
const step = workflow.jobs?.rerun?.steps?.[0] ?? {};

// ---- the model of GitHub ----

const HEAD = '0123456789abcdef'.repeat(3).slice(0, 40); // one begins with a digit, one with a letter
const NEXT = 'fedcba9876543210'.repeat(3).slice(0, 40);
/** Where the comment is. The cases take turns, so what holds for one repository or for one number does not hold for every case. */
const PLACES = [['owner-name/repo-name', '1234'], ['Another.Owner/r', '1'], ['o/Repo_2.x', '50']];
const COMMENT = -5; // the comment is written five seconds before the step starts
const FIRST = 99_999_999_950; // the newest run at the start; the id of a run that comes later has one digit more

/** What the newest run looks like when the step starts. `ends`: when it ends (a number below the comment: it has ended). */
const STARTS = {
  'none': null,
  'success': { ends: -100, result: 'success' },
  'failure': { ends: -100, result: 'failure' },
  'timed_out': { ends: -100, result: 'timed_out' },
  'action_required': { ends: -100, result: 'action_required' },
  'cancelled with its job': { ends: -100, result: 'cancelled' },
  'cancelled before its job': { ends: -100, result: 'cancelled', job: false },
  'startup_failure': { ends: -100, result: 'startup_failure', job: false },
  'in_progress': { ends: 40, result: 'success', shown: 'in_progress' },
  'in_progress for ten minutes': { ends: 590, result: 'success', shown: 'in_progress' },
  'in_progress without an end': { ends: 5000, result: 'success', shown: 'in_progress' },
  'queued': { ends: 40, result: 'success', shown: 'queued' },
  'waiting': { ends: 40, result: 'success', shown: 'waiting' },
  'requested': { ends: 40, result: 'failure', shown: 'requested', job: false },
  'pending': { ends: 40, result: 'success', shown: 'pending' },
};

/** What GitHub does with the requests to run again, one after the other; the last one stands for all later ones. */
const RERUNS = {
  'taken': ['run'],
  'taken, and the gate is red': ['red'],
  'taken, and the answer is lost': ['lost', 'run'],
  'refused once': ['refuse', 'run'],
  'refused always': ['refuse'],
  'no job once': ['no job', 'run'],
  'no job ever': ['no job'],
  'taken, and nothing happens': ['nothing'],
  'the job comes late': ['late'],
  'cancelled by hand once': ['cancelled', 'run'],
};

/** What else happens on the pull request. `at` is a time of the clock. */
const EVENTS = {
  'nothing': [],
  'an edit at once': [{ at: 1, do: 'edit' }],
  'an edit soon, and its gate is red': [{ at: 14, do: 'edit', result: 'failure' }],
  'an edit later, and its run has no job': [{ at: 45, do: 'edit', result: 'startup_failure', job: false }],
  'a push': [{ at: 13, do: 'push' }, { at: 24, do: 'run' }],
  'a push, and its run at once': [{ at: 3, do: 'push' }, { at: 3, do: 'run' }],
  'back to an older commit': [{ at: 13, do: 'back' }, { at: 30, do: 'run' }],
  'closed': [{ at: 12, do: 'close' }],
  'run again by hand when it ends, and no job': [{ at: 40, do: 'hand' }],
};

const ENDPOINTS = ['pull', 'list', 'jobs', 'rerun'];
/** How a call goes wrong. */
const TROUBLES = ['status', 'empty', 'hang', 'page', 'null'];
/** An answer that is right but for one value, which has more in front, behind, or in it. */
const FORMS = {
  front: (x) => { if (x.head) x.state = `x ${x.state}`; else x.id = `x ${x.id}`; },
  behind: (x) => { if (x.head) x.head.sha += ' x'; else x.status += ' x'; },
  longer: (x) => { if (x.head) x.head.sha += 'a'; else x.id = `0${x.id}`; },
  zero: (x) => { if (x.head) x.head.sha = x.head.sha.slice(1); else x.run_attempt = `0${x.run_attempt}`; },
};

class GitHub {
  constructor(c, [repo, pr]) {
    this.repo = repo;
    this.pr = pr;
    this.c = { attempt: 1, start: 'success', reruns: 'taken', event: 'nothing', lag: 0, trouble: null, pull: 'open', ...c };
    this.t = 0;
    this.looked = Infinity;
    this.calls = 0;
    this.unknown = [];
    this.wasted = [];
    this.asked = 0;
    this.taken = 0;
    this.pull = { state: this.c.pull === 'closed' ? 'closed' : 'open', head: HEAD };
    this.events = EVENTS[this.c.event].map((e) => ({ ...e }));
    this.runs = [];
    const s = STARTS[this.c.start];
    // an older run of the same head, one of another head, and one of another event, all green: none of them is the one to run again
    this.add({ id: FIRST - 50, head: HEAD, attempt: { begins: -900, ends: -800, result: 'success' } }, s === null);
    this.add({ id: FIRST - 40, head: 'c'.repeat(40), attempt: { begins: -700, ends: -600, result: 'success' } });
    this.add({ id: FIRST + 7, head: 'd'.repeat(40), attempt: { begins: -300, ends: -200, result: 'success' } });
    this.add({ id: FIRST + 8, head: HEAD, event: 'workflow_dispatch', attempt: { begins: -300, ends: -200, result: 'success' } });
    if (s) this.add({ id: FIRST, head: HEAD, number: this.c.attempt, attempt: { begins: -110, ends: s.ends, result: s.result, job: s.job, shown: s.shown } });
  }

  add({ id, head, event = 'pull_request_target', number = 1, attempt }, skip = false) {
    if (skip) return;
    const attempts = [];
    for (let k = 1; k < number; k++) attempts.push({ begins: -500, ends: -400, result: 'success', jobAt: -490 });
    const a = { ...attempt };
    a.jobAt = attempt.job === false ? null : (attempt.jobAt ?? a.begins + 3);
    attempts.push(a);
    this.runs.push({ id, head, event, attempts });
  }

  /** The runs of the gate for a head, the newest last. */
  of(head) { return this.runs.filter((r) => r.head === head && r.event === 'pull_request_target').sort((a, b) => a.id - b.id); }

  /** A run that starts cancels the run of this pull request that is under way (the concurrency group of the gate). */
  begin(run, attempt) {
    for (const r of this.runs) {
      if (r.event !== 'pull_request_target' || ![HEAD, NEXT, 'e'.repeat(40)].includes(r.head)) continue;
      const a = r.attempts.at(-1);
      if (a.ends > this.t) { a.ends = this.t; a.result = 'cancelled'; if (a.jobAt !== null && a.jobAt > this.t) a.jobAt = null; }
    }
    run.attempts.push(attempt);
  }

  happen(e) {
    // after the end of the step nobody runs again what comes to no job: that is not a comment
    if (this.over && (e.do === 'hand' || e.job === false)) return;
    if (e.do === 'push') this.pull.head = NEXT;
    if (e.do === 'back') {
      this.pull.head = 'e'.repeat(40);
      // the older commit has a run of its own, green, and with more attempts than the run that the step saw first can have
      this.add({ id: FIRST - 60, head: this.pull.head, number: 60, attempt: { begins: -390, ends: -350, result: 'success' } });
    }
    if (e.do === 'close') this.pull.state = 'closed';
    if (e.do === 'hand') {
      const run = this.of(this.pull.head).at(-1);
      if (run?.attempts.at(-1).ends <= this.t && run.attempts.length <= 50) this.begin(run, { begins: e.at, ends: e.at + 4, result: 'startup_failure', jobAt: null });
    }
    if (e.do === 'edit' || e.do === 'run') {
      const run = { id: FIRST + 100, head: this.pull.head, event: 'pull_request_target', attempts: [] };
      this.begin(run, { begins: e.at, ends: e.at + 30, result: e.result ?? 'success', jobAt: e.job === false ? null : e.at + 3 });
      this.runs.push(run);
    }
  }

  pass(seconds) {
    const until = this.t + seconds;
    while (this.events.length && this.events[0].at <= until) { const e = this.events.shift(); this.t = Math.max(this.t, e.at); this.happen(e); }
    this.t = until;
  }

  state(a, t = this.t) {
    if (t >= a.ends) return { status: 'completed', conclusion: a.result };
    return { status: a.shown ?? (a.jobAt !== null && t >= a.jobAt ? 'in_progress' : 'queued'), conclusion: null };
  }

  /** The answer of a call to the API: { json } or { fail }. What is not known here is written down. */
  answer(method, address) {
    const url = new URL(address, 'https://api.invalid/');
    const query = [...url.searchParams].map(([k, v]) => `${k}=${v}`).sort().join('&');
    const at = url.pathname.slice(1);
    const base = `repos/${this.repo}`;
    const strange = (why) => { this.unknown.push(`${why}: ${method} ${address}`); return { fail: 1, name: null }; };
    if (method === 'GET' && at === `${base}/pulls/${this.pr}`) {
      if (query !== '') return strange('a parameter');
      const other = this.c.pull === 'fork' ? { id: 2 } : this.c.pull === 'gone fork' ? null : { id: 1 };
      return { name: 'pull', json: { state: this.pull.state, head: { sha: this.pull.head, repo: other }, base: { sha: 'f'.repeat(40), repo: { id: 1 } } } };
    }
    if (method === 'GET' && at === `${base}/actions/workflows/pr-gate.yml/runs`) {
      const given = Object.fromEntries(url.searchParams);
      const size = Number(given.per_page);
      if (Object.keys(given).some((k) => !['event', 'head_sha', 'per_page'].includes(k)) || size !== 100) return strange('a parameter');
      const list = this.runs.filter((r) => (given.event === undefined || r.event === given.event) && (given.head_sha === undefined || r.head === given.head_sha));
      // a list that is behind shows what was `lag` seconds ago
      // one that goes back shows, for a while, what was before the newest attempt that it has shown already
      const then = this.t - (this.troubled('list') === 'back' ? 150 : this.c.lag);
      const shown = list.map((r) => ({ r, begun: r.attempts.filter((a) => a.begins <= then) })).filter((x) => x.begun.length)
        .map(({ r, begun }) => ({ id: r.id, name: 'pr-gate', event: r.event, head_sha: r.head, run_attempt: begun.length, ...this.state(begun.at(-1), then) }));
      return { name: 'list', json: { total_count: shown.length, workflow_runs: [...shown].sort((a, b) => (a.id % 7) - (b.id % 7)).slice(0, size) } };
    }
    const jobs = new RegExp(`^${base}/actions/runs/([1-9]\\d*)/attempts/([1-9]\\d*)/jobs$`).exec(at);
    if (method === 'GET' && jobs) {
      if (query !== 'per_page=100') return strange('a parameter');
      const a = this.runs.find((r) => r.id === Number(jobs[1]))?.attempts[Number(jobs[2]) - 1];
      if (!a) return { name: 'jobs', fail: 1 };
      const list = [{ name: 'gate-other', status: 'completed', conclusion: 'success' }, { name: 'a gate', status: 'completed', conclusion: 'success' }];
      if (a.jobAt !== null && this.t >= a.jobAt) list.push({ name: 'gate', ...this.state(a) });
      return { name: 'jobs', json: { total_count: list.length, jobs: list } };
    }
    const again = new RegExp(`^${base}/actions/runs/([1-9]\\d*)/rerun$`).exec(at);
    if (method === 'POST' && again && query === '') return { name: 'rerun', again: Number(again[1]) };
    return strange('a call');
  }

  rerun(id) {
    this.asked++;
    const run = this.runs.find((r) => r.id === id);
    if (!run) { this.unknown.push(`a re-run of a run that is not there: ${id}`); return 1; }
    if (this.pull.state !== 'open' || this.c.pull !== 'open') this.wasted.push('a re-run for a pull request that is closed or from a fork');
    const newest = this.of(this.pull.head).at(-1);
    const last = run.attempts.at(-1);
    if (this.t < last.ends) return 1; // under way
    // it was needed when it is the newest run and its result can be of before the comment (the step knows only what it has seen since it looked first)
    const fresh = last.begins > this.looked && last.jobAt !== null && last.result !== 'cancelled';
    if (!this.c.lag && this.troubled('jobs') !== 'null' && this.c.trouble?.how !== 'back' && (id !== newest?.id || fresh) && !this.justNow()) this.wasted.push(`a re-run of ${id} that was not needed`);
    if (run.attempts.length > 50) return 1; // used up
    const plan = RERUNS[this.c.reruns];
    const what = plan[Math.min(this.taken, plan.length - 1)];
    this.taken++;
    if (what === 'refuse') return 1;
    if (what === 'nothing') return 0;
    const t = this.t;
    const attempt = { begins: t, ends: t + 30, result: 'success', jobAt: t + 3 };
    if (what === 'red') Object.assign(attempt, { ends: t + 8, result: 'failure' });
    if (what === 'no job') Object.assign(attempt, { ends: t + 8, result: 'startup_failure', jobAt: null });
    if (what === 'late') Object.assign(attempt, { ends: t + 300, jobAt: t + 200 });
    if (what === 'cancelled') Object.assign(attempt, { ends: t + 4, result: 'cancelled' });
    this.begin(run, attempt);
    return what === 'lost' ? 1 : 0;
  }

  /** Something happened on the pull request in the last seconds, so the step could not know it when it asked. */
  justNow() { return EVENTS[this.c.event].some((e) => e.at <= this.t && e.at > this.t - 5); }

  troubled(name) {
    const x = this.c.trouble;
    return x && x.on === name && this.t >= x.from && this.t < x.from + x.for ? x.how : null;
  }
}

// ---- the commands that the step finds ----

const FILTER_WORDS = new Set(['if', 'then', 'else', 'end', 'length', 'max_by', 'map', 'select', 'and', 'or', 'not', 'join', 'any']);
const fieldsOf = (x, out = new Set()) => {
  if (Array.isArray(x)) x.forEach((y) => fieldsOf(y, out));
  else if (x && typeof x === 'object') for (const [k, y] of Object.entries(x)) { out.add(k); fieldsOf(y, out); }
  return out;
};
const filtered = new Map();
function jq(filter, json) {
  const input = JSON.stringify(json);
  const key = `${filter}\n${input}`;
  if (!filtered.has(key)) {
    filtered.set(key, new Promise((resolve) => {
      const p = spawn(REAL.jq, ['-r', filter], { stdio: ['pipe', 'pipe', 'ignore'] });
      let out = '';
      p.stdout.on('data', (d) => { out += d; });
      p.stdin.on('error', () => {});
      p.on('close', (code) => resolve({ code, out }));
      p.stdin.end(input);
    }));
  }
  return filtered.get(key);
}

async function gh(g, argv, limit) {
  let method = 'GET'; let filter = null; let silent = false; const rest = [];
  const unknown = (why) => { g.unknown.push(`${why}: gh ${argv.join(' ')}`); return { code: 1, out: '' }; };
  if (argv[0] !== 'api') return unknown('a command');
  for (let k = 1; k < argv.length; k++) {
    if (argv[k] === '-X') method = argv[++k];
    else if (argv[k] === '--jq') filter = argv[++k];
    else if (argv[k] === '--silent') silent = true;
    else if (argv[k].startsWith('-')) return unknown('an option');
    else rest.push(argv[k]);
  }
  if (rest.length !== 1) return unknown('arguments');
  const a = g.answer(method, rest[0]);
  if (a.name === null) return { code: 1, out: '' };
  const how = g.troubled(a.name);
  if (how === 'hang') {
    if (!limit) { g.unknown.push(`a call without a time limit: gh ${argv.join(' ')}`); return { code: 1, out: '' }; }
    g.pass(limit - 1);
    return { code: 124, out: '' };
  }
  // gh writes the body of an error to its output, filter or not, and nothing when it is silent
  if (how === 'status') return { code: 1, out: silent ? '' : '{"message":"Server Error","status":"502"}' };
  if (a.name === 'rerun') {
    if (filter !== null || !silent) return unknown('a re-run whose answer is not left out');
    if (how) return { code: 1, out: '' };
    return { code: g.rerun(a.again), out: '' };
  }
  if (filter === null || silent) return unknown('an answer without a filter');
  if (a.fail) return { code: a.fail, out: '{"message":"Not Found","status":"404"}' };
  // a word of the filter is a word of jq, or a field that the answer can have
  const known = fieldsOf([a.json, { id: 0 }]);
  if (a.name === 'jobs') ['name', 'status', 'conclusion'].forEach((x) => known.add(x));
  if (a.name === 'list') ['id', 'run_attempt', 'status', 'conclusion', 'event', 'head_sha'].forEach((x) => known.add(x));
  if (filter.includes('\\')) return unknown('a backslash in the filter');
  const words = filter.replace(/"[^"]*"/g, ' ').match(/\.?[A-Za-z_]\w*/g) ?? [];
  for (const w of words) if (w.startsWith('.') ? !known.has(w.slice(1)) : !FILTER_WORDS.has(w)) return unknown(`the word ${w} of the filter`);
  if (a.name === 'list' && !how) g.looked = Math.min(g.looked, g.t);
  if (how === 'empty') return { code: 0, out: '' };
  if (how === 'page') return { code: 0, out: '<html>\n' };
  const nulled = (x) => (Array.isArray(x) ? x.map(nulled) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, nulled(y)])) : null);
  if (how in FORMS) [a.json, ...(a.json.workflow_runs ?? [])].forEach((x, k) => { if (x.head || k > 0) FORMS[how](x); });
  return jq(filter, how === 'null' ? nulled(a.json) : a.json);
}

async function command(g, [name, ...argv]) {
  g.calls++;
  if (g.calls > 1500) return { code: 'kill', out: '' };
  if (name === 'sleep' && argv.length === 1 && argv[0] === '10') { g.pass(Number(argv[0])); return { code: 0, out: String(g.t) }; }
  g.pass(1);
  if (name === 'gh') return gh(g, argv, 0);
  if (name === 'timeout' && argv[0] === '30' && argv[1] === 'gh') return gh(g, argv.slice(2), Number(argv[0]));
  g.unknown.push(`a command: ${name} ${argv.join(' ')}`);
  return { code: 127, out: '' };
}

// one small client stands for every command; it asks the model in this process and prints what it says
const CLIENT = `#!/bin/bash
exec 3<>"/dev/tcp/127.0.0.1/$MODEL_PORT"
printf '%s\\0' "$MODEL_CASE" "$(($# + 1))" "\${0##*/}" "$@" >&3
IFS= read -r -d '' -u 3 code; IFS= read -r -d '' -u 3 out
printf '%s' "$out"
exit "$code"
`;
// read by the shell before it is restricted: the clock of the shell is set to the model's after every sleep, and a command that is not found is written down
const PRELUDE = `sleep() { SECONDS=$(command sleep "$@"); }
command_not_found_handle() { unknown "$@"; return 127; }
SECONDS=0
`;

const live = new Map();
let server; let dir; let n = 0;
before(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'gate-rerun-'));
  mkdirSync(path.join(dir, 'bin'));
  for (const c of ['gh', 'sleep', 'timeout', 'unknown']) { writeFileSync(path.join(dir, 'bin', c), CLIENT); chmodSync(path.join(dir, 'bin', c), 0o755); }
  writeFileSync(path.join(dir, 'prelude'), PRELUDE);
  writeFileSync(path.join(dir, 'step'), step.run ?? 'exit 99\n');
  server = createServer((socket) => {
    let got = '';
    socket.on('error', () => {});
    socket.on('data', async (d) => {
      got += d;
      const parts = got.split('\0');
      if (parts.length < 3 || parts.length < Number(parts[1]) + 3) return;
      got = '';
      const one = live.get(parts[0]);
      const r = one ? await command(one.g, parts.slice(2, -1)) : { code: 1, out: '' };
      if (r.code === 'kill') { one.kill(); socket.destroy(); return; }
      socket.end(`${r.code}\0${r.out}\0`);
    });
  });
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
});
after(() => { server.close(); rmSync(dir, { recursive: true, force: true }); });

/** Runs the step on one case. */
function play(c, env = {}) {
  const id = String(++n);
  const g = new GitHub(c, PLACES[n % PLACES.length]);
  return new Promise((resolve) => {
    const values = { GH_TOKEN: 'the-token', PR: g.pr, GITHUB_REPOSITORY: g.repo, ...env };
    const p = spawn('/bin/bash', ['--restricted', '-e', path.join(dir, 'step')], {
      cwd: dir, env: { ...values, PATH: path.join(dir, 'bin'), BASH_ENV: path.join(dir, 'prelude'), MODEL_PORT: String(server.address().port), MODEL_CASE: id }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    live.set(id, { g, kill: () => p.kill('SIGKILL') });
    let out = ''; let err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (status) => { live.delete(id); resolve({ c, g, status, out, err, ended: g.t }); });
  });
}

// ---- the rules that every case is held against ----

const TIME = Number(workflow.jobs?.rerun?.['timeout-minutes']) * 60;
const REASONS = ['out of time', 'GitHub does not run it again', 'the pull request number is not a number'];
const RED = new RegExp(`^gate-rerun: could not run the gate again \\((${REASONS.join('|')})\\); an older green of the gate may still stand: edit the description of the pull request to start a new run$`);
/** Every line that the step may print; `pr 0` stands for the number of the case. */
const LINES = [
  RED,
  /^gate-rerun: the re-run of the run [1-9]\d* was not taken$/,
  /^gate-rerun: pr 0 (is not open|is from a fork, which the gate refuses)$/,
  /^gate-rerun: pr 0 head [0-9a-f]{40} (has no run of the gate yet|run [1-9]\d* attempt [1-9]\d*)$/,
];

/** Whether GitHub, as the case sets it up, lets the gate run again: read from the case, not from the script. Null: both ends are right. */
function able({ start, attempt, reruns, event, trouble, pull }) {
  if (pull !== 'open' || start === 'none') return null;
  // a run that starts before the step has looked is, for the step, the first one: it cannot know that it is new
  const hand = EVENTS[event].some((e) => e.do === 'hand');
  const other = event !== 'nothing' && !hand && EVENTS[event].at(-1).at > 5 && EVENTS[event].at(-1).job !== false;
  // the first request that comes to a result; the ones before it that were taken have used up an attempt each
  const good = RERUNS[reruns].findIndex((x) => ['run', 'red', 'lost', 'late'].includes(x));
  const again = good >= 0 && attempt + RERUNS[reruns].slice(0, good).filter((x) => x !== 'refuse').length <= 50;
  if (event === 'closed') return null;
  if (trouble && trouble.for === Infinity) {
    if (trouble.from > 0) return null; // it may be done by then
    return trouble.on === 'rerun' && other ? null : false;
  }
  // only a new run ends the one that has no end of its own
  if (STARTS[start].ends > TIME) return event === 'nothing' || hand ? false : other || null;
  if (hand && attempt >= 50) return null; // it can be the last one that GitHub takes
  if (again) return true;
  // a re-run that GitHub takes, and that comes to nothing, can cancel the new run
  if (event !== 'nothing' && !hand && (!other || reruns === 'no job ever')) return null;
  return other;
}

/** The rules that the end of a case breaks (empty: none). */
function broken({ c, g, status, out, err, ended }) {
  const bad = g.unknown.map((x) => `not known: ${x}`);
  if (err !== '') bad.push(`the error stream: ${err.trim()}`);
  if (g.wasted.length) bad.push(...g.wasted);
  const lines = out.trimEnd().split('\n').map((l) => l.replace(new RegExp(`^gate-rerun: pr ${g.pr} `), 'gate-rerun: pr 0 '));
  const last = lines.at(-1);
  if (lines.some((l) => !LINES.some((x) => x.test(l)))) bad.push(`the output: ${out}`);
  if (ended >= TIME) bad.push(`it takes ${ended} seconds, and the job has ${TIME}`);
  // it goes on for a quarter of an hour, and the look that it is in is the last one
  if (last.includes('(out of time)') && !(ended >= 900 && ended <= 900 + 4 * 30 + 10)) bad.push(`it is out of time after ${ended} seconds`);
  if (g.asked > 10 || (last.includes('GitHub does not run it again') && g.asked !== 10 && g.c.trouble?.on !== 'rerun')) bad.push(`it asks ${g.asked} times for a re-run`);
  const possible = able({ ...g.c });
  if (status === 0) {
    if (RED.test(last)) bad.push('the red words with a green end');
    if (possible === false) bad.push('a green end where the gate cannot run again');
    const newest = g.of(g.pull.head).at(-1);
    const judged = g.pull.state === 'open' && g.c.pull === 'open' && !(g.c.start === 'none' && g.asked === 0);
    if (judged) {
      const seen = g.of(g.pull.head).flatMap((r) => r.attempts).filter((a) => a.jobAt !== null && a.jobAt <= g.t).sort((a, b) => a.jobAt - b.jobAt).at(-1);
      const own = newest?.attempts.filter((a) => a.jobAt !== null && a.jobAt <= g.t).at(-1);
      if (!(seen?.begins > COMMENT)) bad.push('the last check `gate` is of before the comment');
      if (own ? !(own.begins > COMMENT) : !g.c.lag) bad.push('the check `gate` of the newest run is of before the comment');
      g.over = true;
      g.pass(2000);
      const end = g.of(g.pull.head).at(-1)?.attempts.at(-1);
      const comes = (a) => a && a.jobAt !== null && a.result !== 'cancelled';
      // while the list is behind, a re-run can cancel a newer run that the step could not see; the re-run has the result then
      if (!g.c.lag && !comes(end)) bad.push('the newest run comes to no result');
      if (!g.of(g.pull.head).some((x) => x.attempts.some((a) => a.begins > COMMENT && comes(a)))) bad.push('no run comes to a result of after the comment');
      // the last line names an attempt that is there and that began after the comment
      const said = /^gate-rerun: pr 0 head ([0-9a-f]{40}) run (\d+) attempt (\d+)$/.exec(last);
      if (!(said && g.of(said[1]).find((x) => x.id === Number(said[2]))?.attempts[Number(said[3]) - 1]?.begins > COMMENT)) bad.push(`the last line: ${last}`);
    } else if (!/^gate-rerun: pr 0 (is not open|is from a fork, which the gate refuses|head [0-9a-f]{40} has no run of the gate yet)$/.test(last)) bad.push(`the last line: ${last}`);
  } else {
    if (status !== 2) bad.push(`the status ${status}`);
    if (!RED.test(last)) bad.push(`the words of a red end: ${last}`);
    if (possible === true) bad.push('a red end where the gate can run again');
    if (g.c.pull !== 'open') bad.push('a red end for a pull request that the gate does not judge');
  }
  return bad;
}

const product = (axes) => Object.entries(axes).reduce((all, [k, values]) => all.flatMap((c) => values.map((v) => ({ ...c, [k]: v }))), [{}]);
const named = (c) => Object.entries(c).map(([k, v]) => `${k}: ${v && typeof v === 'object' ? Object.values(v).join(' ') : v}`).join(', ');

/** Runs every case of a product; it stops after five that break a rule, and names them. */
async function hold(axes) {
  const cases = product(axes);
  const failed = [];
  let next = 0; let ran = 0;
  const worker = async () => {
    while (next < cases.length && failed.length < 5) {
      const c = cases[next++];
      const r = await play(c);
      ran++;
      const bad = broken(r);
      if (bad.length) failed.push(`${named(c)}\n    ${bad.join('\n    ')}`);
    }
  };
  await Promise.all(Array.from({ length: availableParallelism() * 2 }, worker));
  assert.equal(failed.length, 0, `${failed.length} of the ${ran} cases that ran:\n${failed.join('\n')}`);
  assert.equal(ran, Object.values(axes).reduce((k, v) => k * v.length, 1), 'every case of the product ran');
}


describe('gate-rerun: what starts it, and what it may do', () => {
  it('is exactly this, around the command', () => {
    const { run, ...rest } = step;
    assert.equal(typeof run, 'string');
    assert.deepEqual({ ...workflow, jobs: { rerun: { ...workflow.jobs.rerun, steps: [rest] } } }, {
      name: 'gate-rerun',
      on: { issue_comment: { types: ['created', 'edited', 'deleted'] } },
      permissions: { actions: 'write', 'pull-requests': 'read' },
      concurrency: { group: `gate-rerun-\${{ github.event.issue.number }}-\${{ ${OWNER} }}`, 'cancel-in-progress': 'false' },
      jobs: {
        rerun: {
          if: `github.event.issue.pull_request && ${OWNER}`,
          'runs-on': 'ubuntu-latest',
          'timeout-minutes': '20',
          steps: [{ name: 'Run the newest pr-gate run of the head again', env: { GH_TOKEN: '${{ github.token }}', PR: '${{ github.event.issue.number }}' } }],
        },
      },
    });
    assert.deepEqual(Object.keys(workflow.jobs), ['rerun']);
    assert.equal(workflow.jobs.rerun.steps.length, 1);
  });
  it('is made of these commands and no other, also where no case comes by', () => {
    // A line that no case reaches (behind a condition on something that only a real runner has, say) is seen only here. So the command is
    // read from its first character to its last, one whole command after the other, and what has none of the forms below is refused.
    assert.match(text, /^[\n\x20-\x7e]*$/, 'a character that a shell and a reader of this file may take in two ways');
    assert.ok(!step.run.includes('${{'), 'an expression in the command, or in a comment of it');
    const code = step.run.split('\n').filter((l) => !/^ *#/.test(l)).map((l) => l.trim()).join('\n');
    // every call as a whole: what is asked for, and what is taken from the answer. The model says of each what the script makes of it.
    const PULL = `timeout 30 gh api "$repo/pulls/$PR" --jq '[.state, .head.repo.id == .base.repo.id, .head.sha] | join(" ")'`;
    const LIST = `timeout 30 gh api "$repo/actions/workflows/pr-gate.yml/runs?event=pull_request_target&head_sha=$head&per_page=100" --jq '.workflow_runs | if length == 0 then "none" else max_by(.id) | [.id, .run_attempt, .status] | join(" ") end'`;
    const JOBS = `timeout 30 gh api "$repo/actions/runs/$id/attempts/$attempt/jobs?per_page=100" --jq 'any(.jobs[]; .name == "gate" and .conclusion != "cancelled")'`;
    const RERUN = 'timeout 30 gh api -X POST "$repo/actions/runs/$id/rerun" --silent';
    const exactly = (x) => x.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&');
    const either = (...x) => `(?:${x.join('|')})`;
    const SEEN = either('\\$(?:pr|head|run|first|first_attempt|id|attempt|status|gate)', '\\$\\{BASH_REMATCH\\[[1-9]\\]\\}');
    const WORDS = either('[^"\\\\`$\\n]', '\\$(?:1|PR)', SEEN);
    const SET = either(`(?:first|first_attempt|id|attempt|status)=${SEEN}`, 'asked=0', 'asked=\\$\\(\\(asked \\+ 1\\)\\)', 'repo="repos/\\$GITHUB_REPOSITORY"');
    // an end that is green stands only behind these questions, each of them put to an answer whose form was just looked at
    const GREEN = [
      `[[ $pr =~ ^(open|closed)\\ (true|false)\\ ([0-9a-f]{40})$ ]] || return 0
head=\${BASH_REMATCH[3]}
[ "\${BASH_REMATCH[1]}" = open ] || done_with "is not open"
[ "\${BASH_REMATCH[2]}" = true ] || done_with "is from a fork, which the gate refuses"`,
      '[ "$run$first" != none ] || done_with "head $head has no run of the gate yet"',
      `if [ "$id" -gt "$first" ] || [ "$attempt" -gt "$first_attempt" ]; then
gate=$(${JOBS}) || true
[ "$gate" != true ] || done_with "head $head run $id attempt $attempt"`,
    ];
    const COMMAND = either(
      ...GREEN.map(exactly),
      'true', 'look', 'fi', 'done', 'return 0', 'sleep 10',
      `(?:stop|echo) "${WORDS}*"`,
      `\\[ "${SEEN}+" !?= ${either('open', 'none', 'true', 'false', 'completed')} \\]`,
      `\\[ "${SEEN}" -(?:lt|le|gt|ge) "${SEEN}" \\]`,
      '\\[ "\\$asked" -lt \\d+ \\]', // nothing else is held against a number: no list of cases has every number
      `\\[ -[zn] "${SEEN}" \\]`,
      // nor is a form that some ids or commits have and others have not
      ...['$PR =~ ^[1-9][0-9]*$', '$run =~ ^([1-9][0-9]*)\\ ([1-9][0-9]*)\\ ([a-z_]+)$'].map((x) => exactly(`[[ ${x} ]]`)),
      `${SET}(?: ${SET})*`,
      `pr=\\$\\(${exactly(PULL)}\\)`, `run=\\$\\(${exactly(LIST)}\\)`, exactly(RERUN),
    );
    // between two commands; a command always has one of the first four behind it
    const BETWEEN = either(
      '\\n', ';', ' && ', ' \\|\\| ', ' ', '\\{(?=[ \\n])', '\\}(?=\\n|$)', '(?:if|then|do)(?=[ \\n])', 'look\\(\\)(?= \\{)',
      // the two ends and the only look at the clock, which are held against the cases as they are and stand nowhere else
      `stop\\(\\) \\{ echo "${WORDS}*"; exit 2; \\}(?=\\n)`, `done_with\\(\\) \\{ echo "${WORDS}*"; exit 0; \\}(?=\\n)`, 'while \\[ "\\$SECONDS" -lt 900 \\](?=;)',
    );
    const next = new RegExp(`${COMMAND}(?=\\n|;| && | \\|\\| |$)|${BETWEEN}`, 'y');
    while (next.lastIndex < code.length) {
      const at = next.lastIndex;
      assert.ok(next.test(code), `not one of the commands: ${code.slice(at).split('\n')[0]}`);
    }
    for (const call of [PULL, LIST, JOBS, RERUN]) assert.equal(code.split(call).length, 2, `once: ${call}`);
    for (const part of ['exit', 'while', 'SECONDS', 'stop()', 'done_with()', 'look()']) assert.equal(code.split(part).length, part === 'exit' ? 3 : 2, `how often: ${part}`);
    for (const name of ['first', 'first_attempt', 'id', 'attempt', 'status']) assert.equal([...code.matchAll(new RegExp(`(?<![$\\w])${name}=`, 'g'))].length, 1, `given once: ${name}`);
  });
  it('the smallest number of a pull request is one', async () => {
    assert.ok(PLACES.some(([, pr]) => pr === '1'));
    for (const c of PLACES) assert.deepEqual(broken(await play({}, {})), [], c.join(' '));
  });
  it('a number of the pull request that is not one is not used', async () => {
    for (const bad of ['', '0', '07', '-7', '7/../8', '7?x=1', '7\n8', 'x']) {
      const { g, status, out } = await play({}, { PR: bad });
      assert.equal(status, 2, JSON.stringify(bad));
      assert.match(out.trimEnd(), RED);
      assert.equal(g.calls, 0);
    }
  });
});

describe('gate-rerun: every case is held against the same rules', () => {
  it('the newest run, its attempt, what GitHub does with a re-run, and what else happens', async () => {
    await hold({ start: Object.keys(STARTS), attempt: [1, 50, 51], reruns: Object.keys(RERUNS), event: Object.keys(EVENTS) });
  });
  it('the same while the list of the runs is behind', async () => {
    await hold({ start: ['none', 'success', 'cancelled before its job', 'in_progress', 'in_progress without an end'], attempt: [1, 50, 51], reruns: Object.keys(RERUNS), event: Object.keys(EVENTS), lag: [25] });
  });
  it('a call goes wrong: which one, from when, how long and how', async () => {
    await hold({ start: ['success', 'in_progress', 'cancelled before its job'], reruns: ['taken', 'no job once'], event: ['nothing', 'an edit soon, and its gate is red'], trouble: product({ on: ENDPOINTS, from: [0, 12, 25], for: [20, Infinity], how: TROUBLES }) });
  });
  it('the list of the runs goes back to an older attempt for a while', async () => {
    await hold({ start: ['success', 'failure', 'in_progress', 'cancelled before its job'], attempt: [2, 50], reruns: Object.keys(RERUNS), event: ['nothing', 'an edit soon, and its gate is red'], trouble: product({ on: ['list'], from: [6, 12, 25], for: [10, 30], how: ['back'] }) });
  });
  it('one value of an answer has another form', async () => {
    await hold({ start: ['success', 'in_progress'], reruns: ['taken', 'no job once'], trouble: product({ on: ['pull', 'list'], from: [0, 12], for: [20, Infinity], how: Object.keys(FORMS) }) });
  });
  it('a pull request that the gate does not judge, or that is closed', async () => {
    await hold({ start: Object.keys(STARTS), pull: ['closed', 'fork', 'gone fork'] });
  });
});
