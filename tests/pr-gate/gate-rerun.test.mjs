/**
 * The workflow that runs the gate again when a comment on a pull request changes (.github/workflows/gate-rerun.yml).
 *   1. What starts it, what it may do and who counts are pinned by value (it runs from the default branch with a write right).
 *   2. Its script runs here as Actions runs it, against a `gh` that keeps the runs of a small GitHub in a file: a re-run adds an attempt to
 *      the same run, a cancel ends it, and the 50 re-runs and the refusals are GitHub's. What is judged is the state that is left: the
 *      required check is the job `gate` of the last attempt that has one, not the conclusion of the run.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { parseYaml, repoRoot, runJob } from './harness.mjs';

const FILE = '.github/workflows/gate-rerun.yml';
const OWNER_IS_AUTHOR = 'github.event.comment.user.id == github.event.repository.owner.id';
const text = existsSync(path.join(repoRoot, FILE)) ? readFileSync(path.join(repoRoot, FILE), 'utf8') : '';
const workflow = () => {
  assert.notEqual(text, '', `${FILE} is missing`);
  return parseYaml(text, { expressions: ['github.event.issue.number', OWNER_IS_AUTHOR, 'github.token'], pinned: { 'cancel-in-progress': ['false', 'true'], 'timeout-minutes': ['10', '5'] }, extraChars: '=&' });
};

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);

/**
 * The `gh` of the fixture. `state.json` holds the pull request, the runs, the faults and the calls. A fault is `{ match, times, after }`: the
 * next `times` calls whose text holds `match` fail, after doing their work when `after` is true. A run keeps in `gates` what its job `gate`
 * said in each attempt. An attempt that a re-run starts has no job until the run was read `jobAfter` times (1 when not said), and a run that
 * is cancelled before that never gets it. Each read of a run is the clock.
 */
const FAKE = `
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const file = process.env.FAKE_STATE;
const s = JSON.parse(fs.readFileSync(file, 'utf8'));
const save = () => fs.writeFileSync(file, JSON.stringify(s));
const fail = (why) => { save(); console.error('gh: ' + why); process.exit(1); };
// a refusal of the API: gh writes the body of the answer to its output all the same
const refuse = (why) => { console.log(JSON.stringify({ message: why })); fail(why); };
const args = process.argv.slice(2);
if (process.env.GH_TOKEN !== 'the-token' || args.shift() !== 'api') fail('not a call of the api with the token');
let method = 'GET', jq = null, url = null;
while (args.length) { const a = args.shift(); if (a === '-X') method = args.shift(); else if (a === '--jq') jq = args.shift(); else if (url === null) url = a; else fail('an argument more'); }
const call = method + ' ' + url;
s.calls.push(call);
const fault = s.faults.find((f) => f.times > 0 && call.includes(f.match));
if (fault) { fault.times -= 1; if (!fault.after) refuse('HTTP 502'); }
const answer = (o) => {
  save();
  if (fault) refuse('HTTP 502');
  if (jq === null) { console.log(JSON.stringify(o)); process.exit(0); }
  const r = spawnSync('/usr/bin/jq', ['-r', jq], { input: JSON.stringify(o), encoding: 'utf8' });
  process.stdout.write(r.stdout); process.stderr.write(r.stderr); process.exit(r.status);
};
const view = (r) => ({ id: r.id, run_attempt: r.attempt, status: r.status, conclusion: r.status === 'completed' ? r.result : null, head_sha: r.head });
const [where, query] = url.split('?');
const R = 'repos/o/r/';
if (call === 'GET ' + R + 'pulls/7') answer(s.pr);
if (method === 'GET' && where === R + 'actions/workflows/pr-gate.yml/runs') {
  const q = new URLSearchParams(query);
  if (q.get('event') !== 'pull_request_target') fail('the event is not named');
  s.lists = (s.lists ?? 0) + 1;
  if ([].concat(s.newRunAtList ?? []).includes(s.lists)) s.runs.push({ id: 900 + s.lists, head: s.pr.head.sha, attempt: 1, status: 'in_progress', result: null, gates: { 1: null } });
  if (s.newRunsAlways && s.lists > 1) s.runs.push({ id: 900 + s.lists, head: s.pr.head.sha, attempt: 1, status: 'completed', result: 'success', gates: { 1: 'success' } });
  // the order is not one that the script may count on; a page has 30 rows when nobody asks for more
  answer({ workflow_runs: s.runs.filter((r) => r.head === q.get('head_sha')).slice(0, Number(q.get('per_page') ?? 30)).map(view) });
}
const m = /^repos\\/o\\/r\\/actions\\/runs\\/(\\d+)(?:\\/(rerun|cancel|attempts\\/(\\d+)\\/jobs))?$/.exec(where);
const run = m && s.runs.find((r) => r.id === Number(m[1]));
if (!run) refuse('HTTP 404');
const finish = (result) => { run.status = 'completed'; run.result = result; if (run.attempt in run.gates) run.gates[run.attempt] = result; run.ending = 0; };
if (method === 'GET' && !m[2]) {
  // the gate can end by itself just after a read: \`green.times\` attempts do, each after \`green.at\` reads
  run.reads = (run.reads ?? 0) + 1;
  const ends = run.status !== 'completed' && s.green && s.green.times > 0 && run.reads === s.green.at;
  if (run.ending) { run.ending -= 1; if (run.ending === 0) finish('cancelled'); }
  if (run.status !== 'completed' && !run.ending && run.jobIn) { run.jobIn -= 1; if (run.jobIn === 0) { run.gates[run.attempt] = null; run.status = 'in_progress'; } }
  const seen = view(run);
  if (ends) { s.green.times -= 1; run.gates[run.attempt] = null; finish('success'); }
  answer(seen);
}
if (method === 'GET' && m[3]) {
  const jobs = m[3] in run.gates ? [{ name: 'gate', status: run.gates[m[3]] === null ? 'in_progress' : 'completed', conclusion: run.gates[m[3]] }] : [];
  answer({ total_count: jobs.length, jobs: s.otherJob ? [{ name: 'other', status: 'completed', conclusion: 'failure' }, ...jobs] : jobs });
}
if (method === 'POST' && m[2] === 'cancel') {
  if (run.status === 'completed') refuse('HTTP 409');
  if (!s.neverEnds) run.ending = 2;
  answer({});
}
if (method === 'POST' && m[2] === 'rerun') {
  if (run.status !== 'completed' || run.old || run.attempt > 50) refuse('HTTP 403');
  if (!s.neverStarts) { run.attempt += 1; run.status = 'queued'; run.result = null; run.ending = 0; run.reads = 0; run.jobIn = s.jobAfter ?? 1; }
  answer({});
}
fail('HTTP 404');
`;

const run = (id, more = {}) => {
  const r = { id, head: HEAD, attempt: 1, status: 'completed', result: 'success', ...more };
  return { ...r, gates: { [r.attempt]: r.status === 'completed' ? r.result : null, ...more.gates } };
};
/** What the required check says: the job `gate` of the last attempt that has one (`undefined`: there is none, `null`: it is under way). */
const check = (r) => r.gates[Math.max(...Object.keys(r.gates).map(Number))];

const sum = (waits) => waits.reduce((a, b) => a + b, 0);

/** Runs the job on a state and returns the exit status, the output, the calls and the state that is left (kept in RUNNER_TEMP). */
function play(state = {}, event = { issue: { number: 7, pull_request: {} } }) {
  const first = { pr: { state: 'open', head: { sha: HEAD, repo: { full_name: 'o/r' } } }, runs: [run(10)], faults: [], calls: [], ...state };
  const r = runJob({
    steps: workflow().jobs.rerun.steps, ctx: { 'github.token': 'the-token' }, ev: event, base: OTHER, repo: 'o/r', makeWork: (dir) => dir,
    pre: ({ dir, bin, runnerTemp }) => {
      const file = path.join(runnerTemp, 'state.json');
      writeFileSync(file, JSON.stringify(first));
      writeFileSync(path.join(dir, 'gh.cjs'), FAKE);
      writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nFAKE_STATE='${file}' exec '${process.execPath}' '${path.join(dir, 'gh.cjs')}' "$@"\n`, { mode: 0o755 });
      writeFileSync(path.join(runnerTemp, 'waits'), '');
      writeFileSync(path.join(bin, 'sleep'), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${path.join(runnerTemp, 'waits')}'\n`, { mode: 0o755 });
    },
  });
  const left = JSON.parse(r.leftFiles['state.json']);
  const waits = r.leftFiles.waits.split('\n').filter((w) => w !== '');
  // every wait is some seconds, and together they leave the job time to end with its own words
  for (const w of waits) assert.match(w, /^[1-9]\d?$/);
  assert.ok(sum(waits.map(Number)) <= 420, `the waits are ${waits.join(' ')}`);
  const posts = left.calls.filter((c) => c.startsWith('POST ')).map((c) => c.replace('POST repos/o/r/actions/runs/', ''));
  return { status: r.status, out: r.out, runs: left.runs, calls: left.calls, posts, waits: waits.map(Number) };
}
/** The newest run of the head: what a required check reads. */
const newestOf = (runs) => runs.filter((r) => r.head === HEAD).sort((a, b) => b.id - a.id)[0];

describe('gate-rerun: what starts it and what it may do', () => {
  it('starts on a comment that is added, edited or deleted, and on nothing else', () => {
    assert.deepEqual(workflow().on, { issue_comment: { types: ['created', 'edited', 'deleted'] } });
  });
  it('may write to the runs and read pull requests, and nothing more', () => {
    const w = workflow();
    assert.deepEqual(w.permissions, { actions: 'write', 'pull-requests': 'read' });
    // a `defaults` or an `env` of the whole file would change how the script runs, and the script here would not see it
    assert.deepEqual(Object.keys(w), ['name', 'on', 'permissions', 'concurrency', 'jobs']);
    assert.deepEqual(Object.keys(w.jobs), ['rerun']);
    const { if: _, steps, ...rest } = w.jobs.rerun;
    assert.deepEqual(rest, { 'runs-on': 'ubuntu-latest', 'timeout-minutes': '10' });
    assert.deepEqual(steps.map((x) => Object.keys(x).sort()), [['env', 'name', 'run']]);
  });
  it('runs only for a comment of the owner on a pull request', () => {
    assert.equal(workflow().jobs.rerun.if, `github.event.issue.pull_request && ${OWNER_IS_AUTHOR}`);
  });
  it('waits in a group that a comment of somebody else, or of another pull request, is not in, and never stops a run under way', () => {
    assert.deepEqual(workflow().concurrency, { group: `gate-rerun-\${{ github.event.issue.number }}-\${{ ${OWNER_IS_AUTHOR} }}`, 'cancel-in-progress': 'false' });
  });
  it('uses no action, so it checks nothing out, and its one step takes only the token', () => {
    const { steps } = workflow().jobs.rerun;
    assert.deepEqual(steps[0].env, { GH_TOKEN: '${{ github.token }}' });
    assert.doesNotMatch(steps[0].run, /\bgit\b|\.comment|\.body|\.title/);
    // of the event it reads the number and nothing else
    assert.deepEqual(steps[0].run.match(/.*GITHUB_EVENT.*/g).map((l) => l.trim().split(' || ')[0]), ['n=$(jq -r \'.issue.number\' "$GITHUB_EVENT_PATH")']);
  });
});

describe('gate-rerun: the run of the gate runs again', () => {
  for (const result of ['success', 'failure', 'cancelled', 'timed_out', 'startup_failure', 'action_required']) {
    it(`a run that ended as ${result} gets one attempt more, on the same run`, () => {
      const r = play({ runs: [run(10, { result })] });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(r.posts, ['10/rerun']);
      assert.deepEqual([r.runs.length, r.runs[0].attempt, r.runs[0].status], [1, 2, 'in_progress']);
    });
  }
  it('the newest run of the head is the one, wherever the list has it; the runs of another head and older runs are left', () => {
    const runs = [run(11), run(13), run(12), run(99, { head: OTHER })];
    const r = play({ runs });
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(r.posts, ['13/rerun']);
    assert.deepEqual(r.runs.map((x) => x.attempt), [1, 2, 1, 1]);
  });
  it('the newest run is found among more than 30 runs of the head', () => {
    const r = play({ runs: [...Array(39).keys()].map((k) => run(20 + k)).concat(run(90)) });
    assert.deepEqual([r.status, r.posts], [0, ['90/rerun']], r.out);
  });
  for (const status of ['queued', 'in_progress', 'pending', 'waiting', 'requested']) {
    it(`a run that is ${status} may have read the comments already: it is cancelled, and runs again when it has ended`, () => {
      const r = play({ runs: [run(10, { status, result: null })] });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(r.posts, ['10/cancel', '10/rerun']);
      assert.equal(r.runs[0].attempt, 2);
    });
  }
  it('a run that an event starts in the meantime is run again too', () => {
    const r = play({ newRunAtList: 2 });
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(r.posts, ['10/rerun', '902/cancel', '902/rerun']);
    assert.deepEqual([newestOf(r.runs).id, newestOf(r.runs).attempt], [902, 2]);
    const twice = play({ newRunAtList: [2, 3] });
    assert.equal(twice.status, 0, twice.out);
    assert.deepEqual(twice.posts, ['10/rerun', '902/cancel', '902/rerun', '903/cancel', '903/rerun']);
    const near = play({ newRunAtList: 2, runs: [run(10, { attempt: 45 })] });
    assert.deepEqual([near.status, near.posts], [0, ['10/rerun', '10/cancel', '902/cancel', '902/rerun']], near.out);
  });
  it('a call that fails once is made again', () => {
    for (const match of ['GET repos/o/r/pulls/7', 'pr-gate.yml/runs', 'GET repos/o/r/actions/runs/10', '/rerun']) {
      const r = play({ faults: [{ match, times: 3 }] });
      assert.equal(r.status, 0, `${match}: ${r.out}`);
      assert.equal(r.runs[0].attempt, 2, match);
      assert.deepEqual(r.waits.slice(0, 3), [2, 5, 15], match);
    }
    const jobs = play({ faults: [{ match: '/jobs', times: 3 }], runs: [run(10, { attempt: 45 })] });
    assert.deepEqual([jobs.status, check(jobs.runs[0])], [0, 'cancelled'], jobs.out);
  });
  it('a run that ends green between the read and the cancel refuses the cancel, and runs again', () => {
    const r = play({ green: { at: 2, times: 1 }, runs: [run(10, { status: 'in_progress', result: null })] });
    assert.equal(r.status, 0, r.out);
    assert.deepEqual([r.runs[0].attempt, r.posts], [2, ['10/cancel', '10/rerun']]);
  });
  it('a cancel that is refused while the run is under way is made again', () => {
    for (const attempt of [1, 45]) {
      const r = play({ runs: [run(10, { attempt, status: 'in_progress', result: null })], faults: [{ match: '/cancel', times: 5 }] });
      assert.equal(r.status, 0, r.out);
      assert.equal(r.posts.filter((p) => p === '10/cancel').length, 6);
      assert.equal(check(r.runs[0]), attempt === 1 ? null : 'cancelled');
    }
  });
  it('a re-run that was done although its answer was lost counts as done, and is not done twice', () => {
    const r = play({ faults: [{ match: '/rerun', times: 1, after: true }] });
    assert.equal(r.status, 0, r.out);
    assert.equal(r.runs[0].attempt, 2);
  });
  it('a head repository that is gone, or whose name only starts or ends like this one, is a fork: nothing is written', () => {
    for (const repo of [null, { full_name: 'o/r2' }, { full_name: 'xo/r' }]) {
      const r = play({ pr: { state: 'open', head: { sha: HEAD, repo } } });
      assert.deepEqual([r.status, r.posts], [0, []], r.out);
    }
  });
  it('the log holds neither the token, nor a text of the event, nor the body of an answer', () => {
    const event = { issue: { number: 7, title: 'TITLE-$(id)', pull_request: {} }, comment: { body: 'BODY-`id`\n::set-env name=X::y' } };
    const refusedCancel = { runs: [run(10, { status: 'in_progress', result: null })], faults: [{ match: '/cancel', times: 1 }] };
    for (const state of [{}, refusedCancel, { faults: [{ match: '/rerun', times: 99 }] }, { faults: [{ match: 'pulls/7', times: 99 }] }]) {
      assert.doesNotMatch(play(state, event).out, /the-token|TITLE|BODY|set-env|"message"/);
    }
  });
  it('a pull request that is closed, comes from a fork, or has no run yet: nothing is written', () => {
    const pr = (state, from) => ({ state, head: { sha: HEAD, repo: { full_name: from } } });
    for (const state of [{ pr: pr('closed', 'o/r') }, { pr: pr('open', 'x/r') }, { runs: [] }, { runs: [run(99, { head: OTHER })] }]) {
      const r = play(state);
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(r.posts, []);
    }
  });
});

describe('gate-rerun: the re-runs come to their end', () => {
  const EDIT = /edit the description to start a new run/;
  it('below the limit a green run just runs again; from it on, it is run again and cancelled, so no green is left', () => {
    const below = play({ runs: [run(10, { attempt: 44 })] });
    assert.deepEqual([below.status, below.posts, below.runs[0].attempt], [0, ['10/rerun'], 45], below.out);
    for (const attempt of [45, 50]) {
      const r = play({ otherJob: true, runs: [run(10, { attempt })] });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(r.posts, ['10/rerun', '10/cancel']);
      assert.deepEqual([r.runs[0].attempt, r.runs[0].status, check(r.runs[0])], [attempt + 1, 'completed', 'cancelled']);
      assert.match(r.out, EDIT);
    }
  });
  it('the cancel waits for the job: a run cancelled before it leaves the green of the attempt before', () => {
    const r = play({ jobAfter: 6, runs: [run(10, { attempt: 45 })] });
    assert.deepEqual([r.status, r.posts, check(r.runs[0])], [0, ['10/rerun', '10/cancel'], 'cancelled'], r.out);
    assert.ok(sum(r.waits) >= 12, 'it waits between the reads');
  });
  it('near the limit a check that is not green is left as it is, and one under way is cancelled', () => {
    for (const result of ['failure', 'cancelled', 'timed_out']) {
      const r = play({ runs: [run(10, { attempt: 45, result })] });
      assert.deepEqual([r.status, r.posts, check(r.runs[0])], [0, [], result], r.out);
      assert.match(r.out, EDIT);
    }
    const r = play({ runs: [run(10, { attempt: 45, status: 'in_progress', result: null })] });
    assert.deepEqual([r.status, r.posts, check(r.runs[0])], [0, ['10/cancel'], 'cancelled'], r.out);
    assert.match(r.out, EDIT);
  });
  it('near the limit a run that ended without the job, or under way without it, still shows the green before: it runs again', () => {
    const ended = { ...run(10, { attempt: 45, result: 'cancelled' }), gates: { 44: 'success' } };
    const waiting = { ...run(10, { attempt: 45, status: 'pending', result: null }), gates: { 44: 'success' } };
    for (const [first, posts] of [[ended, ['10/rerun', '10/cancel']], [waiting, ['10/cancel', '10/rerun', '10/cancel']]]) {
      const r = play({ runs: [first] });
      assert.deepEqual([r.status, r.posts, r.runs[0].attempt, check(r.runs[0])], [0, posts, 46, 'cancelled'], r.out);
    }
  });
  it('the job is read, not the run: a run that ended as cancelled with a green job runs again', () => {
    const r = play({ runs: [{ ...run(10, { attempt: 45, result: 'cancelled' }), gates: { 45: 'success' } }] });
    assert.deepEqual([r.status, r.posts, check(r.runs[0])], [0, ['10/rerun', '10/cancel'], 'cancelled'], r.out);
  });
  it('the last attempt, which cannot run again: under way it is cancelled, and not green it is left', () => {
    const under = play({ runs: [run(10, { attempt: 51, status: 'in_progress', result: null })] });
    assert.deepEqual([under.status, under.posts, check(under.runs[0])], [0, ['10/cancel'], 'cancelled'], under.out);
    const failed = play({ runs: [run(10, { attempt: 51, result: 'failure' })] });
    assert.deepEqual([failed.status, failed.posts, check(failed.runs[0])], [0, [], 'failure'], failed.out);
  });
  it('a conclusion that a required check takes as passed is not left', () => {
    for (const result of ['skipped', 'neutral']) assert.equal(check(play({ runs: [run(10, { attempt: 45, result })] }).runs[0]), 'cancelled');
  });
  it('a run near the limit that ends green before the cancel is run again while re-runs are left', () => {
    for (const at of [1, 2, 3]) {
      const r = play({ green: { at, times: 1 }, runs: [run(10, { attempt: 45 })] });
      assert.deepEqual([r.status, r.runs[0].attempt, check(r.runs[0])], [0, 47, 'cancelled'], r.out);
    }
  });
  it('comment after comment never leaves a green on a run that cannot run again', () => {
    let runs = [run(10, { attempt: 40 })];
    for (let k = 0; k < 20; k += 1) {
      const r = play({ runs });
      assert.equal(r.status, 0, r.out);
      // the gate runs to its end, green each time it was not cancelled
      runs = r.runs.map((x) => (x.status === 'completed' ? x : { ...x, status: 'completed', result: 'success', gates: { ...x.gates, [x.attempt]: 'success' } }));
      if (runs[0].attempt > 45) assert.equal(check(runs[0]), 'cancelled');
    }
    assert.equal(runs[0].attempt, 46);
  });
});

describe('gate-rerun: what cannot be done is red, and says that a green may still stand', () => {
  const red = (r, why) => {
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /^gate-rerun: could not run \(.+\); an older green of the gate may still stand$/m);
    assert.ok(r.out.includes(why), r.out);
  };
  it('a call that keeps failing', () => {
    red(play({ faults: [{ match: 'pulls/7', times: 99 }] }), 'cannot read the pull request');
    red(play({ faults: [{ match: 'pr-gate.yml/runs', times: 99 }] }), 'cannot list the runs');
    red(play({ faults: [{ match: 'GET repos/o/r/actions/runs/10', times: 99 }] }), 'cannot read the run');
    red(play({ faults: [{ match: '/rerun', times: 99 }] }), 'did not start again');
  });
  it('a run that is too old to run again, one that never starts, one that never ends', () => {
    red(play({ runs: [run(10, { old: true })] }), 'did not start again');
    // the state is read for a while before it counts as not coming
    for (const [state, why] of [[{ neverStarts: true }, 'did not start again'], [{ neverEnds: true, runs: [run(10, { status: 'in_progress', result: null })] }, 'does not end']]) {
      const r = play(state);
      red(r, why);
      assert.ok(sum(r.waits) >= 45, `${why}: ${r.waits.join(' ')}`);
    }
  });
  it('a cancel that keeps failing near the limit, or a job that cannot be read', () => {
    red(play({ faults: [{ match: '/cancel', times: 999 }], runs: [run(10, { attempt: 45 })] }), 'does not end');
    red(play({ faults: [{ match: '/jobs', times: 999 }], runs: [run(10, { attempt: 45 })] }), 'job of the gate');
  });
  it('waits that would take longer than the job has', () => {
    red(play({ jobAfter: 999, faults: [{ match: '/cancel', times: 30 }], runs: [run(10, { attempt: 45 })] }), 'out of time');
  });
  it('a run near the limit that ends green before each cancel, and newer runs without an end', () => {
    red(play({ green: { at: 1, times: 99 }, runs: [run(10, { attempt: 45 })] }), 'used up');
    red(play({ runs: [run(10, { attempt: 51 })] }), 'used up');
    // the job of the last attempt does not come before the cancel: the green of the attempt before stays
    red(play({ jobAfter: 999, runs: [run(10, { attempt: 50 })] }), 'the last one says none');
    red(play({ newRunsAlways: true }), 'newer runs keep starting');
  });
  it('a value of another form', () => {
    for (const number of [0, -1, 1.5, '7/../8', 'x', null]) red(play({}, { issue: { number } }), 'number');
    for (const sha of ['dev', 'g'.repeat(40), 'A'.repeat(40), 'a'.repeat(39), 'a'.repeat(41)]) red(play({ pr: { state: 'open', head: { sha, repo: { full_name: 'o/r' } } } }), 'head sha');
    red(play({ runs: [run(10, { attempt: 'x' })] }), 'attempt');
    red(play({ runs: [run('10/../11')] }), 'id of a run');
  });
  it('an event that cannot be read', () => {
    red(play({}, 'x'), 'cannot read the pull request number');
  });
  it('an answer with an empty or unknown field is not taken as "closed", "a fork" or "no run"', () => {
    const pr = (state, sha) => ({ state, head: { sha, repo: { full_name: 'o/r' } } });
    for (const state of [null, 'other']) red(play({ pr: pr(state, HEAD) }), 'state');
    for (const sha of ['', null]) red(play({ pr: pr('open', sha) }), 'head sha');
    red(play({ runs: [run(null)] }), 'id of a run');
  });
});
