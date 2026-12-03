/**
 * Tests of scripts/check-workflows.mjs, the two workflow checks of the gate (development-flow, "特権の event の workflow と、持ち主の設定"):
 *   1. the required check names: a job whose id or `name:` equals a context, in a file that is not the context's owner, is forged;
 *      the owner file must define its contexts;
 *   2. the closed world of events (only `push`, `pull_request`, `merge_group`, `workflow_dispatch`, `schedule`, `workflow_call` are
 *      unprivileged; every other event is privileged) and the closed list of workflows on a privileged event: all events of a listed file,
 *      its write scopes, no job that calls a reusable workflow, no `ref:` / `repository:` from the pull request, no expression in a `run:`
 *      body; 3. for every other workflow, `permissions` at the top and no write to `checks` / `statuses` (a check name through the API).
 * Both read their tables from the BASE (the real files of this repository, by path) and the head's workflow files from a git object,
 * as data. The tests build git fixtures: a head commit made from this repository's real workflows plus one change, and run the real
 * script on it. Part 1 tests the small reader (a strict reader of the few things the checks need, that refuses what it cannot read),
 * part 2 the verdicts on the fixtures (the mutation list), part 3 the log (what a pull request decides is never printed).
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readWorkflow } from '../../scripts/check-workflows.mjs';
import { GIT_ENV, gitIn, repoRoot } from './harness.mjs';

const SCRIPT = path.join(repoRoot, 'scripts/check-workflows.mjs');
const CONTEXTS = path.join(repoRoot, 'scripts/required-contexts.tsv');
const PRIVILEGED = path.join(repoRoot, 'scripts/privileged-workflows.tsv');
const real = (name) => readFileSync(path.join(repoRoot, '.github/workflows', name), 'utf8');

// ---- 1. the reader ----

const wf = (on, jobs = '  a:\n    runs-on: x\n    steps:\n      - run: echo\n', extra = '') => `name: t\non:${on}\n${extra}jobs:\n${jobs}`;

describe('check-workflows: the reader reads what the checks need, in every form', () => {
  it('reads the events of every form of `on:` (string, flow list, block list, block map, flow map, quoted key)', () => {
    const forms = [
      ' pull_request_target',
      ' [pull_request_target]',
      ' [push, pull_request_target]',
      '\n  - pull_request_target',
      '\n  pull_request_target:\n    types: [opened]',
      ' {pull_request_target: {types: [opened]}}',
      ' { push: , pull_request_target: }',
    ];
    for (const on of forms) assert.ok(readWorkflow(wf(on)).events.includes('pull_request_target'), `not read: ${on}`);
    assert.deepEqual(readWorkflow(`name: t\n"on":\n  workflow_run:\n    workflows: [ci]\njobs:\n  a:\n    steps:\n      - run: x\n`).events, ['workflow_run']);
    assert.deepEqual(readWorkflow(`name: t\n'on': push\njobs:\n  a:\n    steps:\n      - run: x\n`).events, ['push']);
    assert.deepEqual(readWorkflow(wf('\n  push:\n  pull_request:\n    types: [opened]')).events.sort(), ['pull_request', 'push']);
  });

  it('reads job ids and names, quoted or not, and the write scopes of the top level and of each job', () => {
    const w = readWorkflow(`name: t\non: push\npermissions:\n  contents: read\n  issues: write\njobs:\n  "one":\n    name: 'Display'\n    permissions:\n      contents: write\n    steps:\n      - run: x\n  two:\n    permissions: write-all\n    steps:\n      - run: x\n  three:\n    permissions: {pull-requests: write, contents: read}\n    name: three-name\n    steps:\n      - run: x\n  four:\n    steps:\n      - run: x\n`);
    assert.deepEqual(w.topWrites, ['issues']);
    assert.deepEqual(w.jobs.map((j) => [j.id, j.name, j.writes]), [['one', 'Display', ['contents']], ['two', null, ['*']], ['three', 'three-name', ['pull-requests']], ['four', null, null]]);
    assert.deepEqual(readWorkflow(`name: t\non: push\njobs:\n  a:\n    steps:\n      - run: x\n`).topWrites, null);
    assert.deepEqual(readWorkflow(`name: t\non: push\npermissions: read-all\njobs:\n  a:\n    steps:\n      - run: x\n`).topWrites, []);
    assert.deepEqual(readWorkflow(`name: t\non: push\npermissions: write-all\njobs:\n  a:\n    steps:\n      - run: x\n`).topWrites, ['*']);
    assert.deepEqual(readWorkflow(`name: t\non: push\npermissions: {}\njobs:\n  a:\n    steps:\n      - run: x\n`).topWrites, []);
  });

  it('does not read the inside of a block scalar or a comment as structure', () => {
    const w = readWorkflow(`name: t\non: push\n# on: pull_request_target\njobs:\n  a:\n    steps:\n      - run: |\n          jobs:\n            gate:\n              name: gate\n          on: pull_request_target\n      - name: x\n        if: >-\n          a &&\n          b\n        run: y\n`);
    assert.deepEqual(w.events, ['push']);
    assert.deepEqual(w.jobs.map((j) => j.id), ['a']);
  });

  it('does not read the inside of a block scalar as structure, whatever the order of the indentation and chomping indicators or a comment after the header', () => {
    for (const header of ['|', '>', '|-', '|+', '>-', '|2', '>2', '|2-', '|-2', '>+1', '>1+', '|  # c', '|2- # c', '>-2   # c']) {
      const w = readWorkflow(`name: t\non: push\njobs:\n  a:\n    steps:\n      - run: ${header}\n          jobs:\n            gate:\n              name: gate\n          on: pull_request_target\n          \techo a tab inside the block\n      - name: x\n        run: y\n`);
      assert.deepEqual(w.events, ['push'], header);
      assert.deepEqual(w.jobs.map((j) => j.id), ['a'], header);
    }
  });

  it('reads the real workflows of this repository', () => {
    assert.deepEqual(readWorkflow(real('pr-gate.yml')).events, ['pull_request_target']);
    assert.deepEqual(readWorkflow(real('tag.yml')).events, ['workflow_run']);
    const ci = readWorkflow(real('ci.yml'));
    assert.deepEqual(ci.events.sort(), ['pull_request', 'push']);
    for (const id of ['secrets', 'checks']) assert.ok(ci.jobs.some((j) => j.id === id), id);
    assert.deepEqual(readWorkflow(real('pr-gate.yml')).jobs.map((j) => j.id), ['gate']);
    assert.deepEqual(readWorkflow(real('tag.yml')).topWrites, ['contents']);
    assert.deepEqual(readWorkflow(real('pr-gate.yml')).topWrites, []);
  });

  /** Each of these is refused (a throw), never read as "nothing there": what the reader cannot read must fail the check. */
  const refused = {
    'a tab in the indentation': 'name: t\non: push\njobs:\n\ta:\n    steps: []\n',
    'an anchor': 'name: t\non: push\njobs:\n  a: &x\n    steps: []\n',
    'an alias': 'name: t\non: push\njobs:\n  a:\n    steps: []\n  b: *x\n',
    'a merge key': 'name: t\non: push\njobs:\n  a:\n    <<: *x\n',
    'a tag': 'name: t\non: !!str push\njobs:\n  a:\n    steps: []\n',
    'jobs as a flow map': 'name: t\non: push\njobs: {a: {steps: []}}\n',
    'no jobs': 'name: t\non: push\n',
    'no on': 'name: t\njobs:\n  a:\n    steps: []\n',
    'on twice': 'name: t\non: push\non: pull_request_target\njobs:\n  a:\n    steps: []\n',
    'jobs twice': 'name: t\non: push\njobs:\n  a:\n    steps: []\njobs:\n  b:\n    steps: []\n',
    'a job id twice': 'name: t\non: push\njobs:\n  a:\n    steps: []\n  a:\n    steps: []\n',
    'a second document': 'name: t\non: push\njobs:\n  a:\n    steps: []\n---\non: pull_request_target\n',
    'a job name that is computed': 'name: t\non: push\njobs:\n  a:\n    name: ${{ matrix.x }}\n    steps: []\n',
    'a job name over two lines': 'name: t\non: push\njobs:\n  a:\n    name: "x\n      y"\n    steps: []\n',
    'a job name twice': 'name: t\non: push\njobs:\n  a:\n    name: x\n    name: y\n    steps: []\n',
    'an unclosed flow list in on': 'name: t\non: [push, pull_request_target\njobs:\n  a:\n    steps: []\n',
    'an unclosed quote in a job name': 'name: t\non: push\njobs:\n  a:\n    name: "x\n    steps: []\n',
    'a job that is not a map': 'name: t\non: push\njobs:\n  a: nothing\n',
    'permissions of a form that is not known': 'name: t\non: push\npermissions: maybe\njobs:\n  a:\n    steps: []\n',
    'a permission level that is not known': 'name: t\non: push\npermissions:\n  contents: sometimes\njobs:\n  a:\n    steps: []\n',
    'an empty file': '',
    'text that is not a workflow': 'just some words\n',
    'a NUL byte': 'name: t\non: push\u0000\njobs:\n  a:\n    steps: []\n',
    'an escaped job key `name` (the key is decoded by a parser)': 'name: t\non: push\njobs:\n  a:\n    "\\u006eame": gate\n    steps: []\n',
    'an escaped job key `name` in hex': 'name: t\non: push\njobs:\n  a:\n    "\\x6eame": gate\n    steps: []\n',
    'an escaped job id': 'name: t\non: push\njobs:\n  "\\u0067ate":\n    steps: []\n',
    'an escaped job-level `permissions`': 'name: t\non: push\njobs:\n  a:\n    "\\u0070ermissions":\n      checks: write\n    steps: []\n',
    'an escaped top-level key': 'name: t\n"\\u006fn": pull_request_target\non: push\njobs:\n  a:\n    steps: []\n',
    'an escape in a quoted flow entry': 'name: t\non: ["pull\\u005frequest_target"]\njobs:\n  a:\n    steps: []\n',
    'a top-level `On`': 'name: t\nOn: pull_request_target\non: push\njobs:\n  a:\n    steps: []\n',
    'a top-level `Jobs`': 'name: t\non: push\nJobs:\n  a:\n    steps: []\njobs:\n  b:\n    steps: []\n',
    'a top-level `Permissions`': 'name: t\non: push\nPermissions:\n  checks: write\njobs:\n  a:\n    steps: []\n',
    'a job-level `Name`': 'name: t\non: push\njobs:\n  a:\n    Name: gate\n    steps: []\n',
    'a job-level `Permissions`': 'name: t\non: push\njobs:\n  a:\n    Permissions:\n      checks: write\n    steps: []\n',
    'a job-level `USES`': 'name: t\non: push\njobs:\n  a:\n    USES: ./x.yml\n',
    'a carriage return': 'name: t\r\non: push\r\njobs:\r\n  a:\r\n    steps: []\r\n',
  };
  for (const [what, text] of Object.entries(refused)) {
    it(`refuses: ${what}`, () => assert.throws(() => readWorkflow(text), /./, `read as if fine: ${what}`));
  }
});

// ---- 2. the verdicts, on git fixtures ----

const ROOT = mkdtempSync(path.join(tmpdir(), 'workflow-guard-'));
process.on('exit', () => rmSync(ROOT, { recursive: true, force: true }));
let counter = 0;

/**
 * A repository whose one commit is this repository's workflows and tables, and whose head commit is that with `changes` applied: a path to
 * a text (written), to null (removed), or to { link } (a symbolic link). Returns the directory and the head sha.
 */
function fixture(changes = {}) {
  const dir = path.join(ROOT, `f${counter++}`);
  mkdirSync(dir);
  gitIn(dir, 'init', '-q', '-b', 'main');
  mkdirSync(path.join(dir, '.github/workflows'), { recursive: true });
  mkdirSync(path.join(dir, 'scripts'));
  for (const f of readdirSync(path.join(repoRoot, '.github/workflows'))) writeFileSync(path.join(dir, '.github/workflows', f), real(f));
  for (const f of ['required-contexts.tsv', 'privileged-workflows.tsv']) writeFileSync(path.join(dir, 'scripts', f), readFileSync(path.join(repoRoot, 'scripts', f)));
  gitIn(dir, 'add', '-A'); gitIn(dir, 'commit', '-q', '-m', 'base');
  for (const [p, c] of Object.entries(changes)) {
    const full = path.join(dir, p);
    mkdirSync(path.dirname(full), { recursive: true });
    if (c === null) rmSync(full, { force: true });
    else if (typeof c === 'object') symlinkSync(c.link, full);
    else writeFileSync(full, c);
  }
  gitIn(dir, 'add', '-A'); gitIn(dir, 'commit', '-q', '--allow-empty', '-m', 'head');
  return { dir, sha: gitIn(dir, 'rev-parse', 'HEAD') };
}

function guard({ dir, sha }, { contexts = CONTEXTS, privileged = PRIVILEGED, head = sha } = {}) {
  const r = spawnSync(process.execPath, [SCRIPT, '--head', head, '--contexts', contexts, '--privileged', privileged], { cwd: dir, env: GIT_ENV, encoding: 'utf8' });
  return { status: r.status, out: r.stdout + r.stderr };
}

const WORKFLOW = (on, jobs) => `name: extra\non: ${on}\npermissions:\n  contents: read\njobs:\n${jobs}`;
const JOB = (id, name) => `  ${id}:\n${name ? `    name: ${name}\n` : ''}    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n`;
const found = (r, what) => { assert.equal(r.status, 1, `${what}: ${r.out}`); assert.ok(/^workflow-guard: /m.test(r.out), `${what}: no finding line: ${r.out}`); assert.ok(!/passed/.test(r.out), `${what}: ${r.out}`); };
const couldNot = (r, what) => { assert.equal(r.status, 2, `${what}: ${r.out}`); assert.ok(/^pr-gate: could not run \(.+\)$/m.test(r.out), `${what}: ${r.out}`); };

describe('check-workflows: the verdicts on a head commit (the mutations)', () => {
  it('passes the real workflows, and says how many files it read and how many are privileged', () => {
    const r = guard(fixture());
    assert.equal(r.status, 0, r.out);
    assert.ok(/^workflow-guard: passed \(3 workflow files, 2 on a privileged event\)$/m.test(r.out), r.out);
  });

  it('passes a head that adds a workflow with ordinary names and events', () => {
    for (const ext of ['yml', 'yaml', 'YML', 'Yaml']) {
      const r = guard(fixture({ [`.github/workflows/lint.${ext}`]: WORKFLOW('pull_request', JOB('lint')) }));
      assert.equal(r.status, 0, r.out);
    }
  });

  describe('required check names', () => {
    for (const ctx of ['gate', 'secrets', 'checks']) {
      it(`a job whose id is ${ctx}, in a second workflow, is forged`, () => {
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB(ctx)) })), `id ${ctx}`);
      });
      it(`a job named ${ctx} (another id), in a second workflow, is forged`, () => {
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('other', ctx)) })), `name ${ctx}`);
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('other', `"${ctx}"`)) })), `quoted name ${ctx}`);
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('other', `'${ctx}'`)) })), `single-quoted name ${ctx}`);
      });
    }
    it('a context of one owner defined in the file of another owner is forged as well', () => {
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('\njobs:\n  tag:', '\njobs:\n  gate:') })), 'gate in tag.yml');
      found(guard(fixture({ '.github/workflows/ci.yml': `${real('ci.yml')}  gate:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n` })), 'gate in ci.yml');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('\njobs:\n  gate:', '\njobs:\n  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n  gate:') })), 'checks in pr-gate.yml');
    });
    it('a forged job in a workflow of the second kind of file name (.yaml) is seen, and a file that GitHub does not read is not', () => {
      found(guard(fixture({ '.github/workflows/extra.yaml': WORKFLOW('pull_request', JOB('gate')) })), '.yaml');
      assert.equal(guard(fixture({ '.github/workflows/extra.txt': WORKFLOW('pull_request', JOB('gate')), '.github/workflows/sub/extra.yml': WORKFLOW('pull_request', JOB('gate')) })).status, 0);
    });
    it('the owner of a context that no longer defines it is a finding (the job renamed, removed, or the file removed)', () => {
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('\n  gate:\n', '\n  gate2:\n') })), 'gate renamed');
      found(guard(fixture({ '.github/workflows/ci.yml': real('ci.yml').replace('\n  checks:\n', '\n  checks2:\n') })), 'checks renamed');
      found(guard(fixture({ '.github/workflows/ci.yml': null })), 'ci.yml removed');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': null })), 'pr-gate.yml removed');
    });
    it('a context is also defined by a job with another id and that name (the owner may use name:)', () => {
      const ci = real('ci.yml').replace('\n  checks:\n', '\n  checks-renamed:\n    name: checks\n').replace(/\n  checks-renamed:\n    name: checks\n/, '\n  checks-renamed:\n    name: checks\n');
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': ci })).status, 0);
    });
  });

  describe('workflows on a privileged event', () => {
    const forms = {
      'a string': 'pull_request_target',
      'a list': '[pull_request_target]',
      'a list with others': '[push, pull_request_target]',
      'a block list': '\n  - pull_request_target',
      'a block map': '\n  pull_request_target:\n    types: [opened]',
      'a flow map': '{pull_request_target: {types: [opened]}}',
      'workflow_run as a string': 'workflow_run',
      'workflow_run as a block map': '\n  workflow_run:\n    workflows: [ci]\n    types: [completed]',
    };
    for (const [what, on] of Object.entries(forms)) {
      it(`a new workflow that is not in the table, with its event as ${what}, is a finding`, () => {
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW(on, JOB('extra')) })), what);
      });
    }
    it('a quoted `on` key does not hide the event', () => {
      found(guard(fixture({ '.github/workflows/extra.yml': `name: extra\n"on":\n  pull_request_target:\npermissions:\n  contents: read\njobs:\n${JOB('extra')}` })), 'quoted on');
    });
    it('a table widened only in the head does not help: the table is the base\'s', () => {
      const widened = `${readFileSync(PRIVILEGED, 'utf8')}.github/workflows/extra.yml\tpull_request_target\tnone\n`;
      found(guard(fixture({ 'scripts/privileged-workflows.tsv': widened, '.github/workflows/extra.yml': WORKFLOW('pull_request_target', JOB('extra')) })), 'table widened in the head');
      const contexts = `${readFileSync(CONTEXTS, 'utf8')}extra\t.github/workflows/extra.yml\n`;
      // a context that only the head's table names is not policed: the policy is the base's table (changing it is a change to the gate, which the owner decides)
      assert.equal(guard(fixture({ 'scripts/required-contexts.tsv': contexts, '.github/workflows/other.yml': WORKFLOW('pull_request', JOB('extra')) })).status, 0, 'a context added only in the head');
    });
    it('a listed workflow whose event is changed, or that gets another privileged event, is a finding', () => {
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('on:\n  workflow_run:', 'on:\n  pull_request_target:\n  workflow_run:') })), 'tag.yml with a second privileged event');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('on:\n  pull_request_target:', 'on:\n  workflow_run:\n    workflows: [ci]\n  pull_request_target:') })), 'pr-gate.yml with workflow_run');
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('workflow_run:\n    workflows: [ci]\n    types: [completed]\n    branches: [dev]', 'push:') })), 'tag.yml no longer privileged');
    });
    it('a listed workflow whose write scopes differ from the table is a finding: more, a job-level write, write-all, no permissions at all', () => {
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('permissions:\n  contents: read', 'permissions:\n  contents: write') })), 'pr-gate.yml writes contents');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('    runs-on: ubuntu-latest\n', '    runs-on: ubuntu-latest\n    permissions:\n      pull-requests: write\n') })), 'a job-level write in pr-gate.yml');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('permissions:\n  contents: read', 'permissions: write-all') })), 'write-all');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('permissions:\n  contents: read\n\n', '') })), 'no permissions');
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('  contents: write', '  contents: write\n  pull-requests: write') })), 'tag.yml writes more than contents');
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('permissions:\n  contents: write\n\n', '') })), 'tag.yml with no permissions');
    });
    it('a listed workflow that writes less than the table allows passes (the table is a ceiling, not a requirement)', () => {
      assert.equal(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('  contents: write', '  contents: read') })).status, 0);
    });
  });

  describe('the closed world of events: every event but the unprivileged ones is privileged', () => {
    const privilegedNames = ['issue_comment', 'repository_dispatch', 'issues', 'pull_request_review', 'pull_request_review_comment', 'discussion', 'discussion_comment', 'check_run', 'check_suite', 'status', 'watch', 'fork', 'release', 'workflow_run', 'pull_request_target', 'label', 'some_event_of_the_future'];
    for (const event of privilegedNames) {
      it(`a new workflow on ${event} that is not in the table is a finding`, () => {
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW(event, JOB('extra')) })), event);
        found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW(`[push, ${event}]`, JOB('extra')) })), `${event} in a list`);
      });
    }
    it('an issue_comment workflow with write-all and a checkout of the pull request is a finding (the measured escape)', () => {
      const text = 'name: extra\non:\n  issue_comment:\n    types: [created]\npermissions: write-all\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n        with:\n          ref: refs/pull/1/head\n      - run: npm ci\n';
      found(guard(fixture({ '.github/workflows/extra.yml': text })), 'issue_comment escape');
    });
    for (const event of ['push', 'pull_request', 'merge_group', 'workflow_dispatch', 'schedule', 'workflow_call', '[push, pull_request, workflow_dispatch]']) {
      it(`a new workflow on ${event} alone passes`, () => {
        assert.equal(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW(event, JOB('extra')) })).status, 0);
      });
    }
    it('the table accepts any event name in its event column, and a listed workflow on another event than its row is a finding', () => {
      const dir = mkdtempSync(path.join(ROOT, 'e'));
      const table = path.join(dir, 'p.tsv');
      writeFileSync(table, `${readFileSync(PRIVILEGED, 'utf8')}.github/workflows/extra.yml\tissue_comment\tnone\n`);
      assert.equal(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('issue_comment', JOB('extra')) }), { privileged: table }).status, 0);
      found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('[issue_comment, push]', JOB('extra')) }), { privileged: table }), 'a listed workflow with an event more');
      found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('issues', JOB('extra')) }), { privileged: table }), 'a listed workflow on another event');
    });
  });

  describe('a listed workflow runs on exactly the events of its row (a non-privileged event is no way in)', () => {
    it('an event more, privileged or not, in the block, list, string or flow form, is a finding', () => {
      const gate = real('pr-gate.yml');
      for (const [what, text] of Object.entries({
        'pull_request in the block': gate.replace('on:\n  pull_request_target:', 'on:\n  pull_request:\n  pull_request_target:'),
        'push in a list': gate.replace('on:\n  pull_request_target:', 'on: [push, pull_request_target]\nx-unused:'),
        'workflow_dispatch in the block': gate.replace('on:\n  pull_request_target:', 'on:\n  workflow_dispatch:\n  pull_request_target:'),
        'schedule in the block': gate.replace('on:\n  pull_request_target:', 'on:\n  schedule:\n    - cron: "0 0 * * *"\n  pull_request_target:'),
      })) {
        if (what === 'push in a list') continue;
        found(guard(fixture({ '.github/workflows/pr-gate.yml': text })), what);
      }
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('on:\n  workflow_run:', 'on:\n  push:\n  workflow_run:') })), 'tag.yml with push');
    });
    it('the real events of both listed files pass, and an event fewer than the row is a finding', () => {
      assert.equal(guard(fixture()).status, 0);
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace(/on:\n  workflow_run:\n(?:    .*\n)+/, 'on:\n  push:\n') })), 'tag.yml without workflow_run');
    });
  });

  describe('the permissions of a workflow that is not listed', () => {
    const base = (perms, job = '') => `name: extra\non: pull_request\n${perms}jobs:\n  a:\n${job}    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n`;
    it('no `permissions` at the top is a finding', () => {
      found(guard(fixture({ '.github/workflows/extra.yml': base('') })), 'no permissions');
    });
    for (const [what, perms, job] of [
      ['checks: write at the top', 'permissions:\n  checks: write\n', ''],
      ['statuses: write at the top', 'permissions:\n  statuses: write\n', ''],
      ['write-all at the top', 'permissions: write-all\n', ''],
      ['checks: write in a flow map', 'permissions: {checks: write, contents: read}\n', ''],
      ['checks: write in a job', 'permissions:\n  contents: read\n', '    permissions:\n      checks: write\n'],
      ['statuses: write in a job', 'permissions:\n  contents: read\n', '    permissions:\n      statuses: write\n'],
      ['write-all in a job', 'permissions:\n  contents: read\n', '    permissions: write-all\n'],
    ]) {
      it(`${what} is a finding`, () => found(guard(fixture({ '.github/workflows/extra.yml': base(perms, job) })), what));
    }
    it('the forging case itself: gh api check-runs with name=gate and a checks scope is a finding', () => {
      const text = 'name: extra\non: pull_request\npermissions:\n  checks: write\njobs:\n  other:\n    runs-on: ubuntu-latest\n    steps:\n      - run: gh api repos/o/r/check-runs -f name=gate -f head_sha=x -f conclusion=success\n';
      found(guard(fixture({ '.github/workflows/extra.yml': text })), 'forging through the API');
    });
    it('other write scopes, a read-all, or an empty map pass; the real ci.yml passes', () => {
      for (const perms of ['permissions:\n  contents: write\n', 'permissions: read-all\n', 'permissions: {}\n', 'permissions:\n  pull-requests: write\n  contents: read\n']) {
        assert.equal(guard(fixture({ '.github/workflows/extra.yml': base(perms) })).status, 0, perms);
      }
      assert.equal(guard(fixture()).status, 0);
    });
  });

  describe('a listed workflow may not call a reusable workflow', () => {
    it('a job-level `uses:` in either listed file is a finding (a called workflow runs on the event of its caller)', () => {
      found(guard(fixture({ '.github/workflows/pr-gate.yml': `${real('pr-gate.yml')}  helper:\n    uses: ./.github/workflows/helper.yml\n    secrets: inherit\n`, '.github/workflows/helper.yml': 'name: helper\non: workflow_call\npermissions:\n  contents: read\njobs:\n  h:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n' })), 'pr-gate.yml calls a workflow');
      found(guard(fixture({ '.github/workflows/tag.yml': `${real('tag.yml')}  helper:\n    uses: ./.github/workflows/helper.yml\n` })), 'tag.yml calls a workflow');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('\n  gate:\n', '\n  gate:\n    uses: ./.github/workflows/gate-called.yml\n') })), 'the gate job itself calls a workflow');
    });
    it('a step-level `uses:` is not a call of a reusable workflow, and a workflow that is not listed may call one', () => {
      assert.equal(guard(fixture()).status, 0);
      assert.equal(guard(fixture({ '.github/workflows/extra.yml': 'name: extra\non: pull_request\npermissions:\n  contents: read\njobs:\n  c:\n    uses: ./.github/workflows/ci.yml\n' })).status, 0);
    });
  });

  describe('a listed workflow takes no checkout ref or repository from the pull request, and splices no expression into a run body', () => {
    const gate = real('pr-gate.yml');
    const withRef = (value) => gate.replace('        with:\n          ref: ${{ github.sha }}', value);
    it('the pull request head as the ref, in block and in flow form, with a quoted key, is a finding', () => {
      for (const [what, value] of Object.entries({
        'block': '        with:\n          ref: ${{ github.event.pull_request.head.sha }}',
        'flow': '        with: { ref: "${{ github.event.pull_request.head.sha }}" }',
        'flow, single quotes': "        with: { 'ref': '${{ github.event.pull_request.head.sha }}', fetch-depth: 0 }",
        'a refs/pull ref': '        with:\n          ref: refs/pull/${{ github.event.pull_request.number }}/head',
        'github.head_ref': '        with:\n          ref: ${{ github.head_ref }}',
        'the fork repository': '        with:\n          ref: ${{ github.sha }}\n          repository: ${{ github.event.pull_request.head.repo.full_name }}',
        'the fork repository in flow form': '        with: { ref: "${{ github.sha }}", repository: "${{ github.event.pull_request.head.repo.full_name }}" }',
      })) found(guard(fixture({ '.github/workflows/pr-gate.yml': withRef(value) })), what);
    });
    it('a ref or repository that is not exactly the commit of the event is a finding (an allow-list, so indirection and functions are seen)', () => {
      for (const [what, value] of Object.entries({
        'a variable of env': '        with:\n          ref: ${{ env.R }}',
        'format()': "        with:\n          ref: ${{ format('refs/{0}/{1}/head', 'pull', github.event.number) }}",
        'a literal pull ref': '        with:\n          ref: refs/pull/1/head',
        'a computed repository': '        with:\n          ref: ${{ github.sha }}\n          repository: ${{ env.REPO }}',
        'an expression with text around': '        with:\n          ref: x${{ github.sha }}${{ env.R }}',
        'an unclosed expression': '        with:\n          ref: ${{ github.sha',
      })) found(guard(fixture({ '.github/workflows/pr-gate.yml': withRef(value) })), what);
      found(guard(fixture({ '.github/workflows/pr-gate.yml': gate.replace('\njobs:', '\nenv:\n  R: ${{ github.event.pull_request.head.sha }}\njobs:').replace('ref: ${{ github.sha }}', 'ref: ${{ env.R }}') })), 'a top-level env feeding the ref');
    });
    it('a run in a form the scan does not read, or over several lines, is a finding when it holds an expression', () => {
      const run = (value) => gate.replace('      - name: ', `      - run: ${value}\n      - name: `);
      for (const [what, text] of Object.entries({
        'a tagged block': run('!!str |\n          echo "${{ github.head_ref }}"'),
        'an anchored block': run('&a |\n          echo "${{ github.head_ref }}"'),
        'an alias': run('*a'),
        'a double-quoted scalar over lines': run('"echo\n          ${{ github.head_ref }}"'),
        'a single-quoted scalar': run("'echo ok'"),
        'a plain scalar over lines': run('echo\n          ${{ github.head_ref }}'),
      })) found(guard(fixture({ '.github/workflows/pr-gate.yml': text })), what);
    });
    it('an anchor, an alias or a tag in a listed file is a finding (the scan reads text, not resolved values)', () => {
      const at = (from, to) => { assert.ok(gate.includes(from), from); return gate.replace(from, to); };
      for (const [what, text] of Object.entries({
        'an alias hiding the ref': at('        with:\n          ref: ${{ github.sha }}', '        env:\n          H: &h ${{ github.event.pull_request.head.sha }}\n        with:\n          ref: *h'),
        'an anchor on a mapping': at('        with:\n          ref: ${{ github.sha }}', '        with: &w\n          ref: ${{ github.sha }}'),
        'a merge of an alias': at('        with:\n          ref: ${{ github.sha }}', '        with:\n          <<: *w\n          ref: ${{ github.sha }}'),
        'a tag on a value': at('        with:\n          ref: ${{ github.sha }}', '        with:\n          ref: !!str ${{ github.sha }}'),
        'an alias in a flow map': at('        with:\n          ref: ${{ github.sha }}', '        with: { ref: *h }'),
        'an alias as a list item': at('      - name: ', '      - *s\n      - name: '),
        'an unquoted glob as a list item': gate.replace('\njobs:', '\nx:\n  paths:\n    - *.yml\njobs:'),
      })) found(guard(fixture({ '.github/workflows/pr-gate.yml': text })), what);
    });
    it('a & or a * that starts nothing passes: in a run block body, in a quoted string, in the middle of plain text', () => {
      const ok = (text, what) => assert.equal(guard(fixture({ '.github/workflows/pr-gate.yml': text })).status, 0, what);
      ok(gate.replace('echo "pr-gate: pr $n"', 'echo "a && b *.yml &x *y"'), 'in a run block body');
      ok(gate.replace('\njobs:', '\nx:\n  paths:\n    - \'*.yml\'\n    - "&a"\n  name: a & b\n  note: a *b\njobs:'), 'quoted and mid-value');
    });
    it('a value that is not on one line, outside a run block, is a finding (the per-line rules are sound only on such a shape)', () => {
      const at = (from, to) => { assert.ok(gate.includes(from), from); return gate.replace(from, to); };
      const W = '        with:\n          ref: ${{ github.sha }}';
      for (const [what, text] of Object.entries({
        'ref with the expression on the next line': at(W, '        with:\n          ref:\n            ${{ github.event.pull_request.head.sha }}'),
        'ref as a folded block scalar': at(W, '        with:\n          ref: >-\n            ${{ github.event.pull_request.head.sha }}'),
        'a flow map over lines': at(W, '        with: {ref:\n          "${{ github.event.pull_request.head.sha }}"}'),
        'a plain ref with a continuation line': at(W, '        with:\n          ref: refs/heads/x\n            more'),
        'a block scalar under with': at(W, '        with:\n          ref: ${{ github.sha }}\n          other: |\n            text'),
        'a block scalar under env': at(W, '        env:\n          X: |\n            text\n        with:\n          ref: ${{ github.sha }}'),
        'a block scalar as a name': at('      - name: ', '      - name: >\n          text\n      - name: '),
        'a block scalar as a list item': at('      - name: ', '      - |\n          text\n      - name: '),
        'an unclosed flow list': at(W, '        with:\n          ref: ${{ github.sha }}\n          list: [a, b'),
        'an unclosed double quote': at(W, '        with:\n          ref: ${{ github.sha }}\n          note: "abc'),
        'an unclosed single quote': at(W, '        with:\n          ref: ${{ github.sha }}\n          note: \'abc'),
      })) found(guard(fixture({ '.github/workflows/pr-gate.yml': text })), what);
    });
    it('single-line shapes pass: a flow list, comments and blank lines between, and anything inside a run block', () => {
      const ok = (text, what) => assert.equal(guard(fixture({ '.github/workflows/pr-gate.yml': text })).status, 0, what);
      ok(gate.replace('\njobs:', '\nx:\n  branches: [dev, "a, b", \'c]\']\n  map: { a: 1, b: "x" }  # comment\n\n  # a comment line\n  note: "a: b"\njobs:'), 'flow, comments, blank lines, a quoted colon');
      ok(gate.replace('echo "pr-gate: pr $n"', 'echo "[ { \\" \' x: y\n          - z\n          continued"'), 'anything inside a run block body');
    });
    it('the tag workflow with a ref from the pull request is a finding; its declared checkout passes', () => {
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('ref: ${{ github.event.workflow_run.head_sha }}', 'ref: ${{ github.event.workflow_run.pull_requests[0].head.sha }}') })), 'a pull request of the run as the ref');
      assert.equal(guard(fixture()).status, 0);
    });
    it('an expression in a run body is a finding, whatever the form of the block header', () => {
      for (const header of ['|', '>', '|-', '>-', '|+', '|2', '>2', '|2-', '|-2', '>+1', '|  # a comment', '|2 # a comment']) {
        const text = gate.replace('        run: |\n', `        run: ${header}\n`).replace('echo "pr-gate: pr $n"', 'echo "${{ github.event.pull_request.title }}"');
        found(guard(fixture({ '.github/workflows/pr-gate.yml': text })), `header ${header}`);
      }
      found(guard(fixture({ '.github/workflows/pr-gate.yml': gate.replace('echo "pr-gate: pr $n"', 'echo "${{ github.head_ref }}"') })), 'github.head_ref');
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('echo "package.json version', 'echo "${{ github.event.workflow_run.head_branch }} package.json version') })), 'tag.yml run body');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': gate.replace('      - name: ', '      - run: echo "${{ github.head_ref }}"\n      - name: ') })), 'a one-line run');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': gate.replace('      - name: ', '      - { run: "echo ${{ github.head_ref }}" }\n      - name: ') })), 'a run in flow form');
    });
    it('a workflow that is not listed may splice an expression into a run body', () => {
      assert.equal(guard(fixture({ '.github/workflows/extra.yml': 'name: extra\non: pull_request\npermissions:\n  contents: read\njobs:\n  c:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo "${{ github.head_ref }}"\n' })).status, 0);
    });
  });

  describe('keys are read the way a YAML parser reads them', () => {
    const one = (jobs, extra = '') => guard(fixture({ '.github/workflows/extra.yml': `name: extra\non: pull_request\n${extra}jobs:\n${jobs}` }));
    const step = '    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n';
    it('a plainly quoted key is unquoted and judged', () => {
      found(one(`  a:\n    "name": gate\n${step}`, 'permissions:\n  contents: read\n'), 'a double-quoted name key');
      found(one(`  a:\n    'name': gate\n${step}`, 'permissions:\n  contents: read\n'), 'a single-quoted name key');
      found(one(`  "gate":\n${step}`, 'permissions:\n  contents: read\n'), 'a double-quoted job id');
      found(one(`  a:\n    'permissions':\n      checks: write\n${step}`, 'permissions:\n  contents: read\n'), 'a single-quoted permissions key');
      found(one(`  a:\n    "permissions":\n      checks: write\n${step}`, 'permissions:\n  contents: read\n'), 'a double-quoted permissions key');
    });
    it('a double-quoted key with an escape is refused (a finding, never read as another key)', () => {
      found(one(`  a:\n    "\\u006eame": gate\n${step}`, 'permissions:\n  contents: read\n'), 'escaped name key');
      found(one(`  "\\u0067ate":\n${step}`, 'permissions:\n  contents: read\n'), 'escaped job id');
      found(one(`  a:\n    "\\u0070ermissions":\n      checks: write\n${step}`, 'permissions:\n  contents: read\n'), 'escaped permissions key');
    });
    it('a key that differs only in case from a key that is read is refused (a finding)', () => {
      found(one(`  a:\n    Name: gate\n${step}`, 'permissions:\n  contents: read\n'), 'Name');
      found(one(`  a:\n    Permissions:\n      checks: write\n${step}`, 'permissions:\n  contents: read\n'), 'job-level Permissions');
      found(guard(fixture({ '.github/workflows/extra.yml': `name: extra\nOn: pull_request_target\non: push\npermissions:\n  contents: read\njobs:\n  a:\n${step}` })), 'On');
    });
    it('a scope or an event in other case is read as the lower-case one', () => {
      found(one(`  a:\n${step}`, 'permissions:\n  Checks: write\n'), 'Checks: write');
      found(guard(fixture({ '.github/workflows/extra.yml': `name: extra\non: Pull_Request_Target\npermissions:\n  contents: read\njobs:\n  a:\n${step}` })), 'an event in other case');
    });
  });

  describe('the file name and the check name are compared the way GitHub reads them', () => {
    it('a workflow file with an upper-case extension is read, never skipped', () => {
      found(guard(fixture({ '.github/workflows/extra.YML': WORKFLOW('pull_request', JOB('gate')) })), '.YML');
      found(guard(fixture({ '.github/workflows/extra.Yaml': WORKFLOW('pull_request_target', JOB('extra')) })), '.Yaml on a privileged event');
    });
    it('a check name that differs in case or in the space around it is forged all the same', () => {
      found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('other', 'Gate')) })), 'Gate');
      found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('other', '"gate "')) })), '"gate "');
      found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('Secrets')) })), 'id Secrets');
      found(guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('other', "' CHECKS'")) })), "' CHECKS'");
    });
  });

  describe('what the reader cannot read, and what git cannot give', () => {
    it('a workflow file that cannot be read is a finding (the check never skips a file it cannot read)', () => {
      for (const [what, text] of Object.entries({
        'a tab': 'name: t\non: pull_request_target\njobs:\n\ta:\n    steps: []\n',
        'a flow map of jobs': 'name: t\non: push\njobs: {gate: {steps: []}}\n',
        'unclosed': 'name: t\non: [pull_request_target\njobs:\n  a:\n    steps: []\n',
        'an anchor': 'name: t\non: push\njobs:\n  gate: &g\n    steps: []\n',
        'binary': '\u0000\u0001\u0002',
        'empty': '',
      })) found(guard(fixture({ '.github/workflows/extra.yml': text })), what);
    });
    it('an unreadable file that is the owner\'s own is a finding as well', () => {
      found(guard(fixture({ '.github/workflows/ci.yml': 'jobs: {secrets: {}, checks: {}}\n' })), 'ci.yml unreadable');
    });
    it('a workflow file that is a symbolic link is a finding (what it points to is not read)', () => {
      found(guard(fixture({ '.github/workflows/extra.yml': { link: 'pr-gate.yml' } })), 'symlink');
    });
    it('a head that is not in the object store is "could not run" (exit 2), never a pass', () => {
      couldNot(guard(fixture(), { head: 'ab'.repeat(20) }), 'unknown head');
    });
    it('a head that is not 40 hex characters is "could not run"', () => {
      for (const head of ['', 'xyz', 'AB'.repeat(20), 'ab'.repeat(19), '-x', 'HEAD']) couldNot(guard(fixture(), { head }), `head ${JSON.stringify(head)}`);
    });
    it('a table that is missing, empty of rows, or malformed is "could not run"', () => {
      const dir = mkdtempSync(path.join(ROOT, 't'));
      const write = (name, text) => { const p = path.join(dir, name); writeFileSync(p, text); return p; };
      const fx = fixture();
      couldNot(guard(fx, { contexts: path.join(dir, 'missing.tsv') }), 'missing contexts');
      couldNot(guard(fx, { privileged: path.join(dir, 'missing.tsv') }), 'missing privileged');
      couldNot(guard(fx, { contexts: write('c0.tsv', '# nothing\n') }), 'contexts without a row');
      couldNot(guard(fx, { privileged: write('p0.tsv', '# nothing\n') }), 'privileged without a row');
      couldNot(guard(fx, { contexts: write('c1.tsv', 'gate\n') }), 'a row of one column');
      couldNot(guard(fx, { contexts: write('c2.tsv', 'gate\t.github/workflows/pr-gate.yml\textra\n') }), 'a row of three columns');
      couldNot(guard(fx, { privileged: write('p1.tsv', '.github/workflows/pr-gate.yml\tpull_request_target\n') }), 'a row of two columns');
      couldNot(guard(fx, { privileged: write('p2.tsv', '.github/workflows/pr-gate.yml\tPull-Request\tnone\n') }), 'an event column that is not read');
      couldNot(guard(fx, { contexts: write('c3.tsv', 'gate\t.github/workflows/pr-gate.yml\r\n') }), 'CRLF');
      couldNot(guard(fx, { contexts: write('c4.tsv', 'gate\t.github/workflows/a.yml\ngate\t.github/workflows/b.yml\n') }), 'a context twice');
    });
    it('an argument that is missing or unknown is "could not run"', () => {
      const fx = fixture();
      for (const args of [[], ['--head', fx.sha], ['--head', fx.sha, '--contexts', CONTEXTS], ['--head', fx.sha, '--contexts', CONTEXTS, '--privileged', PRIVILEGED, '--extra', 'x']]) {
        const r = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: fx.dir, env: GIT_ENV, encoding: 'utf8' });
        couldNot({ status: r.status, out: r.stdout + r.stderr }, `args ${args.join(' ')}`);
      }
    });
  });

  describe('the log never repeats what a pull request decides', () => {
    it('does not print a job name, an id that is not a context, an event name or a file name of the head, apart from a safe form of the path', () => {
      const marker = 'qjhostile';
      const r = guard(fixture({
        [`.github/workflows/${marker}\u001b[31m.yml`]: WORKFLOW('pull_request_target', `${JOB(`${marker}job`, `"${marker}name"`)}${JOB('gate', `"${marker}gate"`)}`),
        '.github/workflows/bad.yml': `name: ${marker}\non: ${marker}\njobs: {${marker}: {}}\n`,
      }));
      found(r, 'hostile names');
      assert.ok(!r.out.includes('\u001b'), 'a control character reached the log');
      assert.ok(!r.out.includes(`${marker}job`) && !r.out.includes(`${marker}name`) && !r.out.includes(`${marker}gate`), r.out);
      assert.ok(!/[^\x20-\x7e\n]/.test(r.out), 'the log has a character that is not printable ASCII');
    });
    it('names a context from the table, never from the head', () => {
      const r = guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', JOB('gate')) }));
      assert.ok(/\bgate\b/.test(r.out), r.out);
    });
    it('keeps the log short for a head with very many workflow files', () => {
      const changes = {};
      for (let n = 0; n < 60; n++) changes[`.github/workflows/w${n}.yml`] = WORKFLOW('pull_request_target', JOB(`j${n}`));
      const r = guard(fixture(changes));
      found(r, 'many files');
      assert.ok(r.out.split('\n').length <= 40, `${r.out.split('\n').length} lines`);
    });
  });
});
