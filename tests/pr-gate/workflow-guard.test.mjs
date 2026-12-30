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
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { readWorkflow } from '../../scripts/check-workflows.mjs';
import { GIT_ENV, gitIn, repoRoot, standInForMissingWorkflows } from './harness.mjs';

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
    assert.deepEqual(ci.events.sort(), ['pull_request', 'push', 'schedule']);
    for (const id of ['secrets', 'checks', 'db', 'plan', 'full', 'finish']) assert.ok(ci.jobs.some((j) => j.id === id), id);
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
  standInForMissingWorkflows(dir);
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
    assert.ok(/^workflow-guard: passed \(4 workflow files, 3 on a privileged event\)$/m.test(r.out), r.out);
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

  describe('the job of a required check cannot be made to skip or to pass a failure (a skipped required check counts as passed)', () => {
    const ci = real('ci.yml');
    const gateWf = real('pr-gate.yml');
    const COND = "github.event_name != 'schedule' || needs.plan.outputs.run == 'true'";
    /** Replaces the first text in `ci.yml` and checks that something changed (a toy that changes nothing proves nothing). */
    const edit = (text, from, to) => { assert.ok(text.includes(from), `the real file has no ${from}`); return text.replace(from, to); };
    const jobStart = (id) => `\n  ${id}:\n`;

    it('the real jobs hold the shape of the table', () => {
      const jobs = readWorkflow(ci, { strictList: true }).jobs;
      assert.equal(jobs.find((j) => j.id === 'checks').condition, 'always()');
      assert.deepEqual(jobs.find((j) => j.id === 'secrets').needs, ['plan']);
      assert.equal(jobs.find((j) => j.id === 'db').condition, COND);
      assert.equal(readWorkflow(gateWf, { strictList: true }).jobs.find((j) => j.id === 'gate').condition, null);
    });
    for (const id of ['secrets', 'checks', 'db']) {
      it(`${id}: an \`if:\` that is false, changed, or removed is a finding (canary: the job of a required check made to skip)`, () => {
        const cond = id === 'checks' ? 'always()' : COND;
        const withIf = (to) => edit(ci, `${jobStart(id)}${id === 'checks' ? '    needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]\n' : '    needs: plan\n'}    if: ${cond}\n`, `${jobStart(id)}${id === 'checks' ? '    needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]\n' : '    needs: plan\n'}${to}`);
        found(guard(fixture({ '.github/workflows/ci.yml': withIf('    if: false\n') })), `${id} if false`);
        found(guard(fixture({ '.github/workflows/ci.yml': withIf("    if: github.event_name == 'never'\n") })), `${id} if changed`);
        found(guard(fixture({ '.github/workflows/ci.yml': withIf('') })), `${id} if removed`);
        found(guard(fixture({ '.github/workflows/ci.yml': withIf(`    if: \${{ ${cond} }}\n`) })), `${id} if in an expression wrapper`);
        const r = guard(fixture({ '.github/workflows/ci.yml': withIf('    if: false\n') }));
        assert.ok(r.out.includes(`"${id}"`), r.out);
      });
    }
    it('an `if:` the table does not have, on the gate job, is a finding', () => {
      found(guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}    runs-on: ubuntu-latest\n`, `${jobStart('gate')}    if: false\n    runs-on: ubuntu-latest\n`) })), 'gate if');
    });
    it('a changed `needs:` is a finding: a needed job that is skipped or fails skips the required job', () => {
      found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('secrets')}    needs: plan\n`, `${jobStart('secrets')}    needs: [plan, framework]\n`) })), 'secrets needs more');
      found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}`) })), 'db needs removed');
      found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, 'needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]', 'needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test]') })), 'checks needs less');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}`, `${jobStart('gate')}    needs: nothing\n`) })), 'gate needs');
    });
    it('the order, the form (flow, block list, a single id) and a repeated id of `needs:` do not matter', () => {
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': edit(ci, 'needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]', 'needs:\n      - unit\n      - bin\n      - plan\n      - framework\n      - spec-tools-heavy\n      - spec-tools-test\n      - spec-tools-static\n      - plan') })).status, 0);
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: [plan]\n`) })).status, 0);
    });
    for (const [what, key] of [['`continue-on-error: true`', 'continue-on-error: true'], ['`continue-on-error: false` (the key alone is refused: its value may be an expression)', 'continue-on-error: false'], ['an expression', "continue-on-error: ${{ true }}"]]) {
      it(`${what}, on the job of a required check, is a finding`, () => {
        found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: plan\n    ${key}\n`) })), `db ${key}`);
        found(guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}`, `${jobStart('gate')}    ${key}\n`) })), `gate ${key}`);
      });
    }
    it('a job that defines the required check by its `name:` (another id) is held to the same shape', () => {
      const named = (extra) => edit(ci, `${jobStart('db')}    needs: plan\n    if: ${COND}\n`, `\n  db2:\n    name: db\n    needs: plan\n${extra}`);
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': named(`    if: ${COND}\n`) })).status, 0);
      found(guard(fixture({ '.github/workflows/ci.yml': named('    if: false\n') })), 'name-defined, if false');
      found(guard(fixture({ '.github/workflows/ci.yml': named(`    if: ${COND}\n    continue-on-error: true\n`) })), 'name-defined, continue-on-error');
    });
    it('a job of a required check that calls a reusable workflow is a finding', () => {
      found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: plan\n    uses: ./.github/workflows/other.yml\n`) })), 'db uses');
    });
    it('`continue-on-error` on a job that is not a required check, and an `if:` on one, are not findings', () => {
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('bin')}`, `${jobStart('bin')}    continue-on-error: true\n`) })).status, 0);
    });
    it('a table of 2 columns fixes no `if:` and no `needs:`, but still refuses `continue-on-error`; a row of 3 columns or a bad needs column is not read', () => {
      const two = 'gate\t.github/workflows/pr-gate.yml\nsecrets\t.github/workflows/ci.yml\nchecks\t.github/workflows/ci.yml\ndb\t.github/workflows/ci.yml\n';
      const dir = mkdtempSync(path.join(ROOT, 't'));
      const table = (text) => { const f = path.join(dir, `c${counter++}.tsv`); writeFileSync(f, text); return f; };
      const skipped = fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n    if: ${COND}\n`, `${jobStart('db')}    needs: plan\n    if: false\n`) });
      assert.equal(guard(skipped, { contexts: table(two) }).status, 0);
      found(guard(skipped), 'the real table, 4 columns');
      found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}`, `${jobStart('db')}    continue-on-error: true\n`) }), { contexts: table(two) }), '2 columns, continue-on-error');
      found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}`, `${jobStart('db')}    uses: ./.github/workflows/other.yml\n`) }), { contexts: table(two) }), '2 columns, uses');
      couldNot(guard(fixture(), { contexts: table('gate\t.github/workflows/pr-gate.yml\t-\n') }), '3 columns');
      couldNot(guard(fixture(), { contexts: table('gate\t.github/workflows/pr-gate.yml\t-\tbad id\n') }), 'a needs column with a space');
      couldNot(guard(fixture(), { contexts: table('gate\t.github/workflows/pr-gate.yml\t-\t\n') }), 'an empty column');
    });
    it('a table widened or loosened only in the head does not help: the table is the base\'s', () => {
      const loosened = readFileSync(CONTEXTS, 'utf8').replace(/^(db\t\.github\/workflows\/ci\.yml)\t.*$/m, '$1');
      found(guard(fixture({ 'scripts/required-contexts.tsv': loosened, '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n    if: ${COND}\n`, `${jobStart('db')}    needs: plan\n    if: false\n`) })), 'table loosened in the head');
    });
    it('a line break other than LF in a comment, which a YAML 1.1 reader (PyYAML, go-yaml, YamlDotNet) reads as the end of the comment, is a finding (the key after it is code for them)', () => {
      for (const ch of ['\u2028', '\u2029', '\u0085', '\ufeff', '\u000b', '\u0001', '\u00a0', '\u3000', '\u2003', '\u1680', '\u202f', '\u0080', '\ufffe', '\u65e5']) {
        found(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: plan\n    # note${ch}    continue-on-error: true\n`) })), `ci.yml ${ch.codePointAt(0)}`);
        found(guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}`, `${jobStart('gate')}    # note${ch}    if: false\n`) })), `pr-gate.yml ${ch.codePointAt(0)}`);
      }
    });
    it('a character outside the readable set (printable ASCII, LF, tab) is a finding in every workflow file and at every position', () => {
      const chars = ['\u65e5\u672c', '\u00e9', '\u0001', '\u007f', '\u2003', '\ufeff'];
      const files = { 'extra.yml': WORKFLOW('pull_request', JOB('lint', null)), 'tag.yml': real('tag.yml'), 'ci.yml': ci, 'pr-gate.yml': gateWf };
      for (const [name, text] of Object.entries(files)) {
        const at = (n) => text.indexOf('\n', n) + 1;
        const positions = { start: (c) => `${c}${text}`, 'after the first line': (c) => `${text.slice(0, at(0))}# ${c}\n${text.slice(at(0))}`, middle: (c) => `${text.slice(0, at(text.length >> 1))}# ${c}\n${text.slice(at(text.length >> 1))}`, end: (c) => `${text}# ${c}\n` };
        for (const [where, put] of Object.entries(positions)) {
          for (const c of chars) {
            const r = guard(fixture({ [`.github/workflows/${name}`]: put(c) }));
            found(r, `${name} ${where} ${c.codePointAt(0)}`);
          }
        }
      }
    });
    it('the other forms that only the files of the required checks are held to (a job `if:` or `needs:` over lines, a flow entry with a `#` or a quote) are read as before in a workflow that owns none, and are findings in a file that owns one', () => {
      const forms = {
        'an if of a block scalar': '    if: >-\n      github.event_name == \'push\'\n',
        'an if that continues on the next line': '    if: github.event_name\n      == \'push\'\n',
        'needs as a flow list over lines': '    needs: [a,\n      b]\n',
      };
      for (const [what, form] of Object.entries(forms)) {
        const job = `  lint:\n    runs-on: ubuntu-latest\n${form}    steps:\n      - run: echo ok\n`;
        const r = guard(fixture({ '.github/workflows/extra.yml': WORKFLOW('pull_request', `${JOB('a', null)}${JOB('b', null)}${job}`) }));
        assert.equal(r.status, 0, `${what} in a file that owns none: ${r.out}`);
        // the job `gate` of pr-gate.yml has no `if:` and no `needs:`, so the form is the only reason for the finding
        const g = guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}`, `${jobStart('gate')}${form}`) }));
        found(g, `${what} in pr-gate.yml`);
        assert.ok(/does not read/.test(g.out), `${what} in pr-gate.yml: ${g.out}`);
      }
      for (const entry of ['a#b', "a'b"]) {
        const flowOn = (path, wf) => ({ [path]: wf });
        const extra = `name: extra\non: {push: {branches: [${entry}]}}\npermissions:\n  contents: read\njobs:\n${JOB('lint', null)}`;
        const r = guard(fixture(flowOn('.github/workflows/extra.yml', extra)));
        assert.equal(r.status, 0, `${entry}: ${r.out}`);
        const g = guard(fixture(flowOn('.github/workflows/pr-gate.yml', gateWf.replace(/^on:.*(?:\n(?: .*|))*?(?=^[a-z])/m, `on: {push: {branches: [${entry}]}}\n`))));
        found(g, `a flow entry ${entry} in pr-gate.yml`);
        assert.ok(/does not read/.test(g.out), `a flow entry ${entry} in pr-gate.yml: ${g.out}`);
      }
    });
    it('the reader refuses a character outside the readable set whatever the list it is asked for, and reads the other forms as before unless it is asked for the closed list', () => {
      const text = `# \u65e5\u672c\u8a9e\n${WORKFLOW('push', JOB('a', null))}`;
      assert.throws(() => readWorkflow(text), /./);
      assert.throws(() => readWorkflow(text, { strictList: true }), /./);
      const multiline = WORKFLOW('push', `${JOB('a', null)}  b:\n    runs-on: ubuntu-latest\n    if: >-\n      github.event_name == 'push'\n    steps:\n      - run: echo ok\n`);
      assert.deepEqual(readWorkflow(multiline).events, ['push']);
      assert.throws(() => readWorkflow(multiline, { strictList: true }), /./);
    });
    it('a value that does not end on its line, in the file of a required check, is a finding (a key after it is read as text by this reader and as code by a YAML reader)', () => {
      const hide = (extra) => edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: plan\n${extra}`);
      found(guard(fixture({ '.github/workflows/ci.yml': hide('    env:\n      A: "\n') })), 'an open quote');
      found(guard(fixture({ '.github/workflows/ci.yml': hide('    env: {A: 1\n      , B: 2}\n') })), 'a flow map over lines');
      found(guard(fixture({ '.github/workflows/ci.yml': hide('    env:\n      foo: |\n        text\n') })), 'a block scalar that is not a run');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}`, `${jobStart('gate')}    env:\n      A: '\n`) })), 'an open quote in pr-gate.yml');
    });
    it('a line of a file of a required check that this reader and a YAML reader would read differently is a finding, whatever the way to open the quote (a closed list of forms that are read, not a list of ways out)', () => {
      const forms = ['    env: {A: a"b, B: "c}\n', '    env:\n      A: &x "\n', '    env:\n      A: !!str "\n', '    steps:\n      - a:b: "\n', '    steps:\n      - ? "\n', '    steps:\n      - "a\\"b": "\n', '    os: [a"b, "c]\n', "    os: [it's, 'c]\n", '    env:\n      A: "x" y\n', '    os: [#]\n', '    os: [a,#]\n', '    os: {Z: [a,#]}\n'];
      for (const form of forms) {
        const r = guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: plan\n${form}`) }));
        found(r, `ci.yml ${form}`);
        assert.ok(/does not read/.test(r.out), `ci.yml ${form}: ${r.out}`);
        const g = guard(fixture({ '.github/workflows/pr-gate.yml': edit(gateWf, `${jobStart('gate')}`, `${jobStart('gate')}${form}`) }));
        found(g, `pr-gate.yml ${form}`);
        assert.ok(/does not read/.test(g.out), `pr-gate.yml ${form}: ${g.out}`);
      }
      for (const where of ['defaults:\n  run: |\n    x\n', 'run: |\n  x\n']) {
        const t = guard(fixture({ '.github/workflows/ci.yml': `${ci}${where}` }));
        found(t, `a block scalar of run outside a step: ${where}`);
      }
      const top = guard(fixture({ '.github/workflows/ci.yml': `${ci}run: |\n  x\n` }));
      found(top, 'a top-level run');
      assert.ok(/does not read/.test(top.out), top.out);
      for (const ok of ['    env:\n      A: "x" # c\n', "    env:\n      A: 'it''s'\n", '    env:\n      A: it\'s fine\n', '    os: [a, "b", \'c\']\n']) assert.equal(guard(fixture({ '.github/workflows/ci.yml': edit(ci, `${jobStart('db')}    needs: plan\n`, `${jobStart('db')}    needs: plan\n${ok}`) })).status, 0, ok);
    });
    it('a document that starts on the line of its `---` marker (a flow map that the reader would drop) is a finding; a bare `---` or one with a comment is read', () => {
      const hidden = `--- {jobs: {db: {if: false}}, env: {A: "\n${edit(ci, 'on:', 'on:')}\n# "}}\n`;
      found(guard(fixture({ '.github/workflows/ci.yml': hidden })), '--- with a flow map');
      found(guard(fixture({ '.github/workflows/extra.yml': `--- {on: {pull_request_target: {}}}\n${WORKFLOW('push', JOB('extra'))}` })), '--- in a new file');
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': `---\n${ci}` })).status, 0);
      assert.equal(guard(fixture({ '.github/workflows/ci.yml': `--- # a comment\n${ci}` })).status, 0);
      assert.throws(() => readWorkflow(`--- {a: 1}\nname: t\non: push\njobs:\n  a:\n    steps: []\n`), /./);
    });
    it('the reader gives the `if`, the `needs` and `continue-on-error` of a job, and refuses the forms it cannot read', () => {
      const w = readWorkflow(wf(' push', '  a:\n    if: x == "y" || z\n    needs:\n      - c\n      - b\n    continue-on-error: false\n    steps:\n      - run: x\n  b:\n    needs: [a]\n    steps:\n      - run: x\n  c:\n    needs: a\n    steps:\n      - run: x\n'), { strictList: true });
      assert.deepEqual(w.jobs.map((j) => [j.id, j.condition, j.needs, j.continueOnError]), [['a', 'x == "y" || z', ['b', 'c'], true], ['b', null, ['a'], false], ['c', null, ['a'], false]]);
      for (const job of ['    if:\n    steps: []\n', '    if: a\n    if: b\n    steps: []\n', '    needs: [a, [b]]\n    steps: []\n', '    needs:\n    steps: []\n', '    needs: ${{ x }}\n    steps: []\n', '    needs: a\n    needs: b\n    steps: []\n', '    If: x\n    steps: []\n', '    Needs: a\n    steps: []\n']) {
        assert.throws(() => readWorkflow(wf(' push', `  a:\n${job}`), { strictList: true }), /./, job);
      }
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
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('permissions:\n  contents: read\n  issues: read\n  pull-requests: read', 'permissions: write-all') })), 'write-all');
      found(guard(fixture({ '.github/workflows/pr-gate.yml': real('pr-gate.yml').replace('permissions:\n  contents: read\n  issues: read\n  pull-requests: read\n\n', '') })), 'no permissions');
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('  contents: write', '  contents: write\n  pull-requests: write') })), 'tag.yml writes more than contents');
      found(guard(fixture({ '.github/workflows/tag.yml': real('tag.yml').replace('permissions:\n  contents: write\n\n', '') })), 'tag.yml with no permissions');
    });
    it('a listed workflow that is not in the head is a finding', () => {
      const r = guard(fixture({ '.github/workflows/gate-rerun.yml': null }));
      found(r, 'gate-rerun.yml removed');
      assert.match(r.out, /^workflow-guard: \.github\/workflows\/gate-rerun\.yml is in the list of privileged workflows and is missing$/m);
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

// ---- 4. the real ci.yml: the events, the stages, and what starts them (development-flow, 「検査の段」「いつ回すか」) ----

/**
 * THE PROPERTY this section keeps (one sentence; every check below is a way to hold it):
 *   every required check (each check of scripts/required-contexts.tsv, and each job it depends on) runs on every push and every pull request,
 *   and when one of its commands fails, the job fails.
 * The way it is kept is a CLOSED WORLD: ALLOWED_* below is the one table of the forms that ci.yml may have (the keys at the top, the set of
 * jobs, the keys of a job and of a step, the actions and their inputs, the env, the shell, and the whole text of every command of every job),
 * and ciFindings compares ci.yml to it with one rule: what the table does not have is a finding. A form that nobody has thought of is red the
 * same as one that was thought of. The tests that run the three deciding steps in bash are kept for another reason: they show that the text
 * the table holds does what the property needs. A mutation that is a list of known ways out is never the guard; the table is.
 */

/**
 * A reader of the YAML that ci.yml is written in, strict on purpose: block maps, block sequences (of maps or of plain words), flow sequences of
 * plain words, `|` literal blocks, plain and quoted scalars; it throws on anything else (a tab, an anchor, a flow map, a line it does not know).
 * It is a reader of this one file's shape, not a YAML parser. The checks of check-workflows read the same file for a different purpose.
 */
function parseCi(text) {
  // a character that a YAML reader may read as a line break, a space or a part of a value (U+2028, U+0085, U+00A0, a tab, a carriage return, ...) is not read at all:
  // ci.yml is printable ASCII and line feeds alone, and this reader and a real parser then cut the file into the same lines
  if (/[^\x20-\x7e\n]/.test(text)) throw new Error('a character that is not printable ASCII or a line feed');
  const lines = text.split('\n');
  let i = 0;
  const indentOf = (l) => l.length - l.trimStart().length;
  const skip = () => { while (i < lines.length && (lines[i].trim() === '' || lines[i].trim().startsWith('#'))) i += 1; };
  const scalar = (raw) => {
    if (raw.startsWith('"')) {
      // the file is ASCII, but an escape (\u00a0, \ufeff, \u2028, \r, \f, \u000b, ...) decodes to a character that bash passes on as a part of a word and that trim() drops:
      // a decoded value is printable ASCII too, or it is not read
      const v = JSON.parse(raw.replace(/\s+#.*$/, ''));
      if (/[^\x20-\x7e]/.test(v)) throw new Error(`a double-quoted value that decodes to a character that is not printable ASCII: ${raw}`);
      return v;
    }
    if (raw.startsWith("'")) throw new Error(`a single-quoted value is not read: ${raw}`);
    if (/^[&*!{|>%@`]/.test(raw)) throw new Error(`a value that starts with an indicator: ${raw}`);
    if (raw.startsWith('[')) {
      if (!raw.endsWith(']')) throw new Error(`a flow sequence that is not closed: ${raw}`);
      const inner = raw.slice(1, -1).trim();
      return inner === '' ? [] : inner.split(',').map((x) => x.trim());
    }
    return raw.replace(/\s+#.*$/, '');
  };
  const literal = (keyIndent) => {
    const body = [];
    let blockIndent = -1;
    while (i < lines.length) {
      const l = lines[i];
      if (l.trim() === '') { body.push(''); i += 1; continue; }
      const ind = indentOf(l);
      if (ind <= keyIndent) break;
      if (blockIndent < 0) blockIndent = ind;
      if (ind < blockIndent) throw new Error('a literal block that dedents');
      body.push(l.slice(blockIndent));
      i += 1;
    }
    while (body.length > 0 && body[body.length - 1] === '') body.pop();
    return `${body.join('\n')}\n`;
  };
  const block = (parent) => {
    skip();
    if (i >= lines.length || indentOf(lines[i]) <= parent) return null;
    const t = lines[i].trimStart();
    return t.startsWith('- ') ? seq(indentOf(lines[i])) : map(indentOf(lines[i]));
  };
  const map = (indent) => {
    const o = {};
    for (;;) {
      skip();
      if (i >= lines.length || indentOf(lines[i]) < indent) break;
      const l = lines[i];
      if (indentOf(l) > indent) throw new Error(`an indent that is not expected, line ${i + 1}`);
      const m = /^([A-Za-z0-9_.-]+):(?: +(.*))?$/.exec(l.slice(indent));
      if (m === null) throw new Error(`a line that is not read, line ${i + 1}: ${l}`);
      const [, key, v] = m;
      if (key in o) throw new Error(`a key twice: ${key}`);
      i += 1;
      if (v === undefined) o[key] = block(indent);
      else if (v === '|') o[key] = literal(indent);
      else o[key] = scalar(v);
    }
    return o;
  };
  const seq = (indent) => {
    const a = [];
    for (;;) {
      skip();
      if (i >= lines.length || indentOf(lines[i]) !== indent || !lines[i].trimStart().startsWith('- ')) break;
      const rest = lines[i].slice(indent + 2);
      if (/^[A-Za-z0-9_.-]+:(?: |$)/.test(rest)) {
        lines[i] = `${' '.repeat(indent + 2)}${rest}`;
        a.push(map(indent + 2));
      } else { i += 1; a.push(scalar(rest)); }
    }
    return a;
  };
  return map(0);
}

/** The `${{ x }}` of an env value is the whole value, and `x` is a name the runner gives (never a part of a longer text). */
function envValue(value, ctx) {
  const m = /^\$\{\{ ([A-Za-z0-9_.-]+) \}\}$/.exec(value);
  if (m === null) {
    if (value.includes('${{')) throw new Error(`an expression that is not a whole value: ${value}`);
    return value;
  }
  if (!(m[1] in ctx)) throw new Error(`an expression that is not known: ${m[1]}`);
  return ctx[m[1]];
}

/** Runs the `run` steps of a job in bash, in order, the way the runner does (`bash -e`, or `-eo pipefail` for `shell: bash`); `uses` steps are not run. */
function runJob(job, ctx, env, cwd, tmp) {
  const outs = {};
  for (const [n, s] of job.steps.entries()) {
    if (s.run === undefined) continue;
    if ('if' in s || 'continue-on-error' in s || s.run.includes('${{')) throw new Error('a judged step has an if, a continue-on-error or an expression in its body');
    const file = path.join(tmp, `out${n}`);
    writeFileSync(file, '');
    const e = { ...env, GITHUB_OUTPUT: file };
    for (const [k, v] of Object.entries({ ...job.env, ...s.env })) e[k] = envValue(v, ctx);
    const args = s.shell === 'bash' ? ['--noprofile', '--norc', '-eo', 'pipefail', '-c', s.run] : ['-e', '-c', s.run];
    const r = spawnSync('bash', args, { env: e, cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    outs[s.id ?? String(n)] = Object.fromEntries(readFileSync(file, 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    if (r.status !== 0) return { status: r.status, outs };
  }
  return { status: 0, outs };
}

const GH_FAKE = `#!/bin/sh
# a gh that answers one question: the list of runs of ci.yml, from the file in FAKE_RUNS (no file: the call fails)
[ "$1" = api ] || exit 1
path=$2
[ "$3" = --jq ] || exit 1
expr=$4
[ -s "$FAKE_RUNS" ] || exit 1
case "$path" in repos/o/r/actions/workflows/ci.yml/runs\\?*) ;; *) exit 1 ;; esac
ev=; br=; st=; pp=30
for kv in $(printf '%s' "\${path#*\\?}" | tr '&' ' '); do
  case "$kv" in
    event=*) ev=\${kv#event=} ;; branch=*) br=\${kv#branch=} ;; status=*) st=\${kv#status=} ;; per_page=*) pp=\${kv#per_page=} ;;
    *) exit 1 ;;
  esac
done
jq -c --arg ev "$ev" --arg br "$br" --arg st "$st" --argjson pp "$pp" '[.[] | select(($ev == "" or .event == $ev) and ($br == "" or .head_branch == $br) and ($st == "" or .status == $st or .conclusion == $st))] | {total_count: length, workflow_runs: .[:$pp]}' "$FAKE_RUNS" | jq -r "$expr"
`;

/** What the runner puts in the environment of every step, whether or not the file declares it (a body that reads one of these is a body that decides by the runner). */
const RUNNER = { GITHUB_ACTIONS: 'true', CI: 'true', GITHUB_ACTOR: 'someone', GITHUB_WORKFLOW: 'ci', GITHUB_REF: 'refs/heads/dev', GITHUB_REF_NAME: 'dev', GITHUB_HEAD_REF: 'topic', GITHUB_BASE_REF: 'dev', ImageOS: 'ubuntu24', GITHUB_RUN_ID: '1', GITHUB_RUN_NUMBER: '1', GITHUB_RUN_ATTEMPT: '1', GITHUB_JOB: 'job', GITHUB_ACTION: 'step', GITHUB_WORKSPACE: '/w', GITHUB_EVENT_PATH: '/e.json', GITHUB_SERVER_URL: 'https://example.invalid', GITHUB_API_URL: 'https://example.invalid/api', GITHUB_REF_TYPE: 'branch', GITHUB_TRIGGERING_ACTOR: 'someone', RUNNER_NAME: 'r', RUNNER_ARCH: 'X64', GITHUB_SHA: '0'.repeat(40), GITHUB_REPOSITORY: 'o/r', RUNNER_OS: 'Linux' };

/** The step `plan` on a fixture (a repository whose origin has, or has not, the tag of the version): [exit status, run, full]. */
function planStep(ci, { event = 'push', ref = 'refs/heads/dev', tag = true, withPackage = true, originReadable = true, laterDev = false, runs = [], later = [], version = '9.9.9', tags = ['v9.9.8', 'v9.9.90', 'v9.9.9-rc.1'] } = {}) {
  const tmp = mkdtempSync(path.join(ROOT, 'p'));
  const work = path.join(tmp, 'work');
  const bare = path.join(tmp, 'origin.git');
  const bin = path.join(tmp, 'bin');
  gitIn(tmp, 'init', '-q', '-b', 'dev', work);
  gitIn(tmp, 'init', '-q', '--bare', '-b', 'dev', bare);
  writeFileSync(path.join(work, withPackage ? 'package.json' : 'README'), JSON.stringify({ version }));
  gitIn(work, 'add', '-A');
  gitIn(work, 'commit', '-q', '-m', 'x');
  const sha = gitIn(work, 'rev-parse', 'HEAD');
  gitIn(work, 'remote', 'add', 'origin', bare);
  gitIn(work, 'push', '-q', 'origin', 'dev');
  // other tags are always there (a repository has old ones): a lookup that reads "some tag" or "a tag that begins with the version" is not the tag of the version
  for (const t of [...tags, ...(tag === true ? ['v9.9.9'] : tag ? [tag] : [])]) gitIn(bare, 'tag', '-a', '-m', t, t, sha);
  if (laterDev) {
    // dev has moved on in origin to a commit of another version (which has its tag); the working tree is the commit of the event: the version is the one of the commit
    writeFileSync(path.join(work, 'package.json'), JSON.stringify({ version: '9.9.8' }));
    gitIn(work, 'commit', '-q', '-a', '-m', 'y');
    gitIn(work, 'push', '-q', 'origin', 'dev');
    gitIn(work, 'checkout', '-q', '--detach', sha);
  }
  if (!originReadable) gitIn(work, 'remote', 'set-url', 'origin', path.join(tmp, 'missing.git'));
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'gh'), GH_FAKE);
  chmodSync(path.join(bin, 'gh'), 0o755);
  const row = (id, e, status, conclusion, same) => ({ id, event: e, status, conclusion, head_sha: same ? sha : '0'.repeat(40), head_branch: 'dev', run_attempt: 1 });
  // a conclusion of 'in_progress' is a run that has not finished; `later` are runs after the current one (it is a re-run of a past run)
  const made = (id, [e, c, same]) => (c === 'in_progress' ? row(id, e, 'in_progress', null, same) : row(id, e, 'completed', c, same));
  const rows = runs === null ? null : [...later.map((l, n) => made(901 + later.length - 1 - n, l)), ...(event === 'schedule' ? [row(900, 'schedule', 'in_progress', null, true)] : []), ...runs.map((r, n) => made(899 - n, r))];
  if (rows !== null) writeFileSync(path.join(tmp, 'runs.json'), JSON.stringify(rows));
  const ctx = { 'github.token': 't' };
  const env = {
    ...RUNNER, PATH: `${bin}${path.delimiter}${process.env.PATH}`, HOME: tmp, LC_ALL: 'C', GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null',
    GITHUB_EVENT_NAME: event, GITHUB_REF: ref, GITHUB_REF_NAME: ref.replace(/^refs\/heads\//, ''), GITHUB_SHA: sha, GITHUB_RUN_ID: '900', GITHUB_REPOSITORY: 'o/r', RUNNER_TEMP: tmp, FAKE_RUNS: path.join(tmp, 'runs.json'),
  };
  const r = runJob(ci.jobs.plan, ctx, env, work, tmp);
  const out = r.outs.decide ?? {};
  return [r.status, out.run, out.full];
}

/** A job that only gathers results (`checks`, `finish`): its exit status, for the given contexts of `needs`. */
function gatherStep(job, ctx) {
  const tmp = mkdtempSync(path.join(ROOT, 'g'));
  return runJob(job, ctx, { ...RUNNER, PATH: process.env.PATH, LC_ALL: 'C' }, tmp, tmp).status;
}

const SPLIT_JOBS = ['framework', 'spec-tools-static', 'bin', 'unit', 'spec-tools-test', 'spec-tools-heavy'];
const GATED_JOBS = ['secrets', 'v3-tree', 'db', ...SPLIT_JOBS];
const GATE_IF = "github.event_name != 'schedule' || needs.plan.outputs.run == 'true'";
const TOOLS_INSTALL = 'sh scripts/setup-dev-env.sh --bin-dir "$RUNNER_TEMP/bin" --no-hooks --no-path-check\necho "$RUNNER_TEMP/bin" >> "$GITHUB_PATH"';
const SETUP = ['npm ci', 'npm --prefix legacy/spec-tools ci', 'npm --prefix docs ci', TOOLS_INSTALL];
/** What a split job runs before the common setup: the check of the lockfiles comes before the first install from them. */
const BEFORE_SETUP = { framework: [['node --import ./cli/ts-js-resolve.mjs cli/deps-check-offline.ts --root "$GITHUB_WORKSPACE"', 'legacy/spec-tools']] };
const VITEST = (set) => ['./node_modules/.bin/vitest run --config vitest' + set + '.config.ts', 'legacy/spec-tools'];
/** The commands of each split job after the common setup: together they are the former `checks` job, and `npm run test:spec-tools` as its two sets. */
const SPLIT_STEPS = {
  framework: [['npm run typecheck:framework'], ['npm run lint:framework'], ['npm run check:fence']],
  'spec-tools-static': [['npm run typecheck:spec-tools'], ['npm run lint:spec-tools']],
  bin: [['npm run test:bin']],
  unit: [['npm run verify -- --fail-on-unclassified'], ['npm run test:unit']],
  'spec-tools-test': [VITEST('')],
  'spec-tools-heavy': [VITEST('.heavy')],
};

/** A body is compared by its text, one line feed at its end aside; a command is [body, `if`, working directory, shell] and the steps of a job are in order. */
const L = (...lines) => lines.join('\n');
const rows = (commands) => commands.map(([c, wd]) => [c, null, wd ?? null, null]);
const split = (id) => [...rows(BEFORE_SETUP[id] ?? []), ...rows(SETUP.map((c) => [c])), ...rows(SPLIT_STEPS[id])];
const FROZEN_STEP = L(
  'base=$(git merge-base "origin/$BASE_REF" HEAD)',
  'git diff --no-renames --diff-filter=A --name-only -z "$base" HEAD -- records/ > "$RUNNER_TEMP/added-records"',
  'git diff --no-renames --name-only -z "$base" HEAD > "$RUNNER_TEMP/changed-paths"',
  "mapfile -d '' -t added < \"$RUNNER_TEMP/added-records\"",
  "mapfile -d '' -t changed < \"$RUNNER_TEMP/changed-paths\"",
  'options=()',
  'for record in "${added[@]}"; do options+=(--record "$record"); done',
  'if [ "${#options[@]}" -gt 0 ]; then options+=(--); fi',
  'status=0',
  'for ((from = 0; from < ${#changed[@]}; from += 1000)); do',
  '  node tools/arch/src/cli.ts frozen "${options[@]}" "${changed[@]:from:1000}" || status=1',
  'done',
  'exit "$status"',
);
const CONTRACT_MINIMAL_STEP = L(
  'base=$(git merge-base "origin/$BASE_REF" HEAD)',
  "git diff --no-renames --diff-filter=A --name-only -z \"$base\" HEAD -- ':(glob)records/*.json' > \"$RUNNER_TEMP/added-records\"",
  "mapfile -d '' -t added < \"$RUNNER_TEMP/added-records\"",
  'if [ "${#added[@]}" -ne 1 ]; then',
  '  echo "contract-minimal: the pull request adds ${#added[@]} record files, and it must add exactly one"',
  '  exit 1',
  'fi',
  "kind=$(node -p 'const r = JSON.parse(require(\"node:fs\").readFileSync(process.argv[1], \"utf8\")); typeof r.kind === \"string\" ? r.kind : \"\"' \"${added[0]}\")",
  'if [ -z "$kind" ]; then',
  '  echo "contract-minimal: the kind of ${added[0]} is not read"',
  '  exit 1',
  'fi',
  'if [ "$kind" != contract ]; then',
  '  echo "contract-minimal: the kind is $kind, so there is no contract to judge"',
  '  exit 0',
  'fi',
  "place=$(node -p 'const r = JSON.parse(require(\"node:fs\").readFileSync(process.argv[1], \"utf8\")); typeof r.place === \"string\" ? r.place : \"\"' \"${added[0]}\")",
  'module=${place%%/*}',
  'if [ -z "$module" ]; then',
  '  echo "contract-minimal: a contract record has no module (place) in ${added[0]}"',
  '  exit 1',
  'fi',
  'node tools/contract-minimal/src/cli.ts "$module" "$base" "$(git rev-parse HEAD)"',
);
/**
 * ALLOWED_STEPS: every command of every job, in order: the allowed text of its body, its condition, its working directory and its shell. A command
 * that is changed, added, dropped, reordered or given an other condition is a finding. (The `uses` steps are in ALLOWED_USES below.)
 */
const ALLOWED_STEPS = {
  plan: [
    [L(
      "run=true",
      "full=false",
      "if [ \"$GITHUB_EVENT_NAME\" = push ] && [ \"$GITHUB_REF\" = refs/heads/dev ]; then",
      "  version=$(node -p \"require('./package.json').version\")",
      "  git fetch --tags --force --quiet origin",
      "  if ! git rev-parse -q --verify \"refs/tags/v$version\" >/dev/null; then",
      "    full=true",
      "  fi",
      "elif [ \"$GITHUB_EVENT_NAME\" = schedule ]; then",
      "  rows=$(gh api \"repos/$GITHUB_REPOSITORY/actions/workflows/ci.yml/runs?event=schedule&branch=dev&per_page=30\" --jq '.workflow_runs[] | [.id, .head_sha, .status, .conclusion] | join(\" \")')",
      "  last=$(printf '%s\\n' \"$rows\" | awk -v id=\"$GITHUB_RUN_ID\" '!seen && $1 + 0 < id + 0 { print $2, $3, $4; seen = 1 }')",
      "  if [ \"$last\" = \"$GITHUB_SHA completed success\" ]; then",
      "    run=false",
      "  fi",
      "  full=$run",
      "fi",
      "echo \"run=$run\" >> \"$GITHUB_OUTPUT\"",
      "echo \"full=$full\" >> \"$GITHUB_OUTPUT\"",
    ), null, null, 'bash'],
  ],
  secrets: [
    ["curl -sSfL -o gl.tgz https://github.com/gitleaks/gitleaks/releases/download/v8.30.0/gitleaks_8.30.0_linux_x64.tar.gz\necho \"79a3ab579b53f71efd634f3aaf7e04a0fa0cf206b7ed434638d1547a2470a66e  gl.tgz\" | sha256sum -c -\ntar -xzf gl.tgz gitleaks", null, null, null],
    ["words=\"$RUNNER_TEMP/scan-words\"\numask 077\nif [ -n \"$SCAN_WORDS\" ]; then\n  printf '%s\\n' \"$SCAN_WORDS\" > \"$words\"\n  export SCAN_WORDS_FILE=\"$words\"\nelif [ \"$IS_FORK\" = \"true\" ]; then\n  echo \"fork pull request: the word list is not available; only the generic checks run\"\nelse\n  echo \"SCAN_WORDS is not set\"; exit 1\nfi\nSCAN_QUIET=1 sh scripts/scan-public.sh\nrm -f \"$words\"", "github.event_name != 'schedule'", null, null],
    ["curl -sSfL -o al.tgz https://github.com/rhysd/actionlint/releases/download/v1.7.7/actionlint_1.7.7_linux_amd64.tar.gz\necho \"023070a287cd8cccd71515fedc843f1985bf96c436b7effaecce67290e7e0757  al.tgz\" | sha256sum -c -\nmkdir -p \"$RUNNER_TEMP/bin\"\ntar -xzf al.tgz -C \"$RUNNER_TEMP/bin\" actionlint\ncp gitleaks \"$RUNNER_TEMP/bin/gitleaks\"\necho \"$RUNNER_TEMP/bin\" >> \"$GITHUB_PATH\"", null, null, null],
    ["sh scripts/push-gate.sh --mode general --all", null, null, null],
    ["words=\"$RUNNER_TEMP/scan-words\"\numask 077\n[ -n \"$SCAN_WORDS\" ] || { echo \"SCAN_WORDS is not set\"; exit 1; }\nprintf '%s\\n' \"$SCAN_WORDS\" > \"$words\"\nexport SCAN_WORDS_FILE=\"$words\"\nrc=0\nsh scripts/push-gate.sh --mode words --all || rc=$?\nrm -f \"$words\"\nexit \"$rc\"", "github.event_name == 'push' && github.ref == 'refs/heads/dev'", null, null],
  ],
  'v3-tree': [
    ["npm ci --ignore-scripts", null, null, null],
    ["python3 arch/v3/module-tree-check.py", null, null, null],
    ["npm run v3:typecheck", null, null, null],
    ["npm run v3:lint", null, null, null],
    ["npm run v3:test", null, null, null],
    ["npm run v3:arch", null, null, null],
    [FROZEN_STEP, "github.event_name == 'pull_request'", null, "bash"],
    ["node tools/gate/src/cli.ts pr-scope tools/gate/fixtures/contract-legal/input.json > \"$RUNNER_TEMP/legal.out\"\ncat \"$RUNNER_TEMP/legal.out\"\ntest \"$(cat \"$RUNNER_TEMP/legal.out\")\" = 'gate pr-scope: green'\nrc=0\nnode tools/gate/src/cli.ts pr-scope tools/gate/fixtures/contract-illegal/input.json > \"$RUNNER_TEMP/illegal.out\" || rc=$?\ncat \"$RUNNER_TEMP/illegal.out\"\ntest \"$rc\" = 1\ngrep -q 'packages/runtime/src/index.ts' \"$RUNNER_TEMP/illegal.out\"", null, null, "bash"],
    [L(
      "node --input-type=module -e '",
      "import { readdirSync, readFileSync } from \"node:fs\";",
      "import { spawnSync } from \"node:child_process\";",
      "const dir = \"tools/gate/fixtures\";",
      "const bad = [];",
      "let red = 0;",
      "for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {",
      "  if (!entry.isDirectory()) continue;",
      "  let expected;",
      "  try {",
      "    expected = JSON.parse(readFileSync(dir + \"/\" + entry.name + \"/expected.json\", \"utf8\"));",
      "  } catch {",
      "    bad.push(entry.name + \": expected.json is missing or is not JSON\");",
      "    continue;",
      "  }",
      "  if (expected.exit !== 1) continue;",
      "  red += 1;",
      "  if (typeof expected.command !== \"string\" || !Array.isArray(expected.findings) || expected.findings.length === 0) {",
      "    bad.push(entry.name + \": expected.json has no command or no finding\");",
      "    continue;",
      "  }",
      "  const run = spawnSync(process.execPath, [\"tools/gate/src/cli.ts\", expected.command, dir + \"/\" + entry.name + \"/input.json\"], { encoding: \"utf8\" });",
      "  const lines = String(run.stdout).split(\"\\n\");",
      "  const missed = expected.findings.filter((f) => !lines.some((l) => l.startsWith(f.rule + \" \" + f.path + \":\")));",
      "  if (run.status !== 1) bad.push(entry.name + \": exit status \" + run.status + \", not 1\");",
      "  for (const f of missed) bad.push(entry.name + \": the output does not name \" + f.rule + \" \" + f.path);",
      "}",
      "if (red === 0) bad.push(\"no red fixture\");",
      "for (const b of bad) console.error(b);",
      "console.log(red + \" red fixtures, \" + bad.length + \" failures\");",
      "process.exitCode = bad.length === 0 ? 0 : 1;",
      "'",
      "",
    ), "github.event_name == 'schedule'", null, "bash"],
  ],
  db: [
    [L('kept=$(sysctl -n net.ipv4.ip_local_reserved_ports)', 'sudo sysctl -w "net.ipv4.ip_local_reserved_ports=${kept:+$kept,}54320-54329"'), null, null, null],
    ["npm ci", null, null, null],
    ["npm --prefix legacy/spec-tools ci", null, null, null],
    [L(
      'for run in "17 postgres:17.12@sha256:00bac32e99d4924150fa2a55aa5ae7ef0cea493b04f9484af55219ca20152a57" "16 postgres:16.16@sha256:8c56a5f8982cf54400049fdfa1887ac6c3894f9a3c2e1c96646a69a7b9751084"; do',
      '  image=',
      '  for from in public.ecr.aws/docker/library docker.io/library mirror.gcr.io/library; do',
      '    if docker pull -q "$from/${run#* }"; then image="$from/${run#* }"; break; fi',
      '  done',
      '  if [ -z "$image" ]; then echo "no registry handed out ${run#* }"; exit 1; fi',
      '  docker run -d --pull never --name v3-db -e POSTGRES_HOST_AUTH_METHOD=trust -p 127.0.0.1:15432:5432 "$image"',
      '  for try in $(seq 60); do',
      '    if docker exec v3-db pg_isready -q -h 127.0.0.1; then break; fi',
      '    if [ "$try" = 60 ]; then echo "PostgreSQL ${run%% *} did not answer in 60 tries"; exit 1; fi',
      '    sleep 1',
      '  done',
      '  V3_DB_URL=postgres://postgres@127.0.0.1:15432/postgres V3_DB_MAJOR="${run%% *}" npm run v3:db',
      '  docker rm -f v3-db',
      'done',
    ), null, null, null],
    ["curl -sSfL -o sb.tgz https://github.com/supabase/cli/releases/download/v2.111.0/supabase_linux_amd64.tar.gz\necho \"31ee8a152e9c8c8eddae072c6bc7c9119748a96c8cdaf21a6d31c9ce7e62cc18  sb.tgz\" | sha256sum -c -\nmkdir -p \"$RUNNER_TEMP/sbbin\"\ntar -xzf sb.tgz -C \"$RUNNER_TEMP/sbbin\" supabase supabase-go\necho \"$RUNNER_TEMP/sbbin\" >> \"$GITHUB_PATH\"", null, null, null],
    ["supabase --version", null, null, null],
    ["supabase start", null, null, null],
    ["npm --prefix legacy/spec-tools run test:integration", null, null, null],
    ["npm run samples:db -- --no-restore", null, null, null],
  ],
  full: [
    ["npm ci", null, null, null],
    ["npm --prefix legacy/spec-tools ci", null, null, null],
    ["npm --prefix docs ci", null, null, null],
    ["npm --prefix tools ci", null, null, null],
    ["npm run build:framework", null, null, null],
    ["npm run deps:check -- --complete", null, null, null],
  ],

  checks: [
    [L(
      "if [ \"$PLAN\" != success ]; then",
      "  echo \"plan: $PLAN\"",
      "  exit 1",
      "fi",
      "if [ \"$EVENT\" = schedule ] && [ \"$RUN\" = false ]; then",
      "  want=skipped",
      "elif [ \"$RUN\" = true ]; then",
      "  want=success",
      "else",
      "  echo \"plan: run is '$RUN' for the event $EVENT\"",
      "  exit 1",
      "fi",
      "bad=0",
      "for pair in \"framework=$FRAMEWORK\" \"spec-tools-static=$SPEC_TOOLS_STATIC\" \"bin=$BIN\" \"unit=$UNIT\" \"spec-tools-test=$SPEC_TOOLS_TEST\" \"spec-tools-heavy=$SPEC_TOOLS_HEAVY\"; do",
      "  if [ \"${pair#*=}\" != \"$want\" ]; then",
      "    echo \"${pair%%=*}: ${pair#*=} (expected $want)\"",
      "    bad=1",
      "  fi",
      "done",
      "exit \"$bad\"",
    ), null, null, null],
  ],
  finish: [
    [L(
      "if [ \"$PLAN\" != success ]; then",
      "  echo \"plan: $PLAN\"",
      "  exit 1",
      "fi",
      "case \"$FULL\" in",
      "  true) want=success ;;",
      "  false) want=skipped ;;",
      "  *)",
      "    echo \"plan: full is '$FULL'\"",
      "    exit 1",
      "    ;;",
      "esac",
      "if [ \"$RESULT\" != \"$want\" ]; then",
      "  echo \"full: $RESULT (expected $want)\"",
      "  exit 1",
      "fi",
    ), null, null, null],
  ],
  'contract-minimal': [
    ['git checkout --detach "$HEAD_SHA"', null, null, null],
    ['npm ci --ignore-scripts', null, null, null],
    [CONTRACT_MINIMAL_STEP, null, null, 'bash'],
  ],
  ...Object.fromEntries(SPLIT_JOBS.map((id) => [id, split(id)])),
};

/** The keys that a job may have, by job (the deciding job alone holds a permission and outputs), and the keys of a step that runs and of a step that uses an action. */
const ALLOWED_JOB_KEYS = Object.fromEntries(['plan', 'checks', 'full', 'finish', 'contract-minimal', ...GATED_JOBS].map((id) => [id, id === 'plan' ? ['runs-on', 'timeout-minutes', 'steps', 'permissions', 'outputs'] : ['needs', 'if', 'runs-on', 'timeout-minutes', 'steps']]));
/** The minutes a job may take, by job (a value that is shorter cuts a check that is running, a missing one is six hours, an expression is not a value). */
const ALLOWED_TIMEOUTS = { plan: '10', secrets: '30', 'v3-tree': '15', 'contract-minimal': '15', checks: '5', finish: '5', full: '45', db: '45', ...Object.fromEntries(SPLIT_JOBS.map((id) => [id, '45'])) };
/**
 * The action of each `uses` step as the whole text of its value, by job: the tag of the major version, or the commit that it was pinned to. A pin that is
 * moved (to a tag, or to an other commit) is a change of this table in the same pull request, the way a change of the text of a command is.
 */
const CHECKOUT_PIN = 'actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683';
const SETUP_NODE_PIN = 'actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020';
const ALLOWED_PINS = {
  plan: { checkout: CHECKOUT_PIN },
  secrets: { checkout: 'actions/checkout@v4' },
  'v3-tree': { checkout: 'actions/checkout@v4', 'setup-node': 'actions/setup-node@v4' },
  'contract-minimal': { checkout: CHECKOUT_PIN, 'setup-node': SETUP_NODE_PIN },
  db: { checkout: CHECKOUT_PIN, 'setup-node': SETUP_NODE_PIN },
  full: { checkout: CHECKOUT_PIN, 'setup-node': SETUP_NODE_PIN },
  ...Object.fromEntries(SPLIT_JOBS.map((id) => [id, { checkout: 'actions/checkout@v4', 'setup-node': 'actions/setup-node@v4' }])),
};
const ALLOWED_RUN_KEYS = ['name', 'id', 'if', 'env', 'shell', 'working-directory', 'run'];
const ALLOWED_USES_KEYS = ['name', 'uses', 'with'];

/** What is wrong with a ci.yml, as a list of sentences (empty: nothing). The structure is read from the text; the three deciding steps are run in bash. */
function ciFindings(text, { behaviourOnly = false } = {}) {
  let ci;
  try { ci = parseCi(text); } catch (e) { return [`ci.yml is not read: ${e.message}`]; }
  const out = [];
  const bad = (what) => out.push(what);
  const list = (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);
  // the order of the keys of a mapping is not a meaning (the order of a list is)
  const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
  const same = (a, b) => canon(a) === canon(b);
  // what a step reads: its name is a label and not a use of anything
  const body = (st) => { const { name: _name, ...rest } = st; return JSON.stringify(rest); };

  // the events: push and pull_request as before (no path, branch or type filter that selects by the kind of change), and one nightly cron
  const on = ci.on ?? {};
  if (!same(Object.keys(on).sort(), ['pull_request', 'push', 'schedule'])) bad(`the events are ${Object.keys(on)}`);
  if (on.push !== null) bad('the push trigger has a filter');
  if (!same(on.pull_request, { types: ['opened', 'synchronize', 'reopened'] })) bad('the pull_request trigger is not the types opened, synchronize and reopened alone');
  if (!(Array.isArray(on.schedule) && on.schedule.length === 1 && /^\d{1,2} \d{1,2} \* \* \*$/.test(on.schedule[0]?.cron ?? ''))) bad('the schedule is not one daily cron');

  // the keys at the top are closed (a name is what tag.yml starts from; a concurrency would cancel runs), and the name is the one that tag.yml waits for
  if (!same(Object.keys(ci).sort(), ['jobs', 'name', 'on', 'permissions'])) bad(`the keys at the top are ${Object.keys(ci)}`);
  if (ci.name !== 'ci') bad('the name of the workflow is not ci');

  const J = ci.jobs ?? {};
  const names = ['plan', 'checks', 'full', 'finish', 'contract-minimal', ...GATED_JOBS];
  if (!same(Object.keys(J).sort(), [...names].sort())) bad(`the jobs are ${Object.keys(J)}`);
  if (out.length > 0) return out;

  // the keys of a job and of a step are closed: a name (it would be the name that a required check is matched by), a container, a runner of its own,
  // a matrix, outputs that read the secrets, and so on are all out
  for (const [id, job] of Object.entries(J)) {
    const extra = Object.keys(job).filter((k) => !ALLOWED_JOB_KEYS[id].includes(k));
    if (extra.length > 0) bad(`${id} has a key that a job of it does not have (${extra})`);
    if (job['runs-on'] !== 'ubuntu-latest') bad(`${id} does not run on ubuntu-latest`);
    if (job['timeout-minutes'] !== ALLOWED_TIMEOUTS[id]) bad(`${id} does not have the timeout of ${ALLOWED_TIMEOUTS[id]} minutes`);
    for (const st of job.steps ?? []) {
      const keys = Object.keys(st).filter((k) => !(st.uses !== undefined ? ALLOWED_USES_KEYS : ALLOWED_RUN_KEYS).includes(k));
      if (keys.length > 0) bad(`${id}: a step has a key that a step does not have (${keys})`);
    }
  }
  if (out.length > 0) return out;

  // no job and no step may be allowed to fail (a failure that does not fail the job is a pass), and nothing but plan holds a permission or an env
  for (const [id, job] of Object.entries(J)) {
    if ('continue-on-error' in job || (job.steps ?? []).some((st) => 'continue-on-error' in st)) bad(`${id} has a continue-on-error (of the job or of a step)`);
    if (id !== 'plan' && 'permissions' in job) bad(`${id} has permissions of its own`);
    if ('env' in job) bad(`${id} has an env at the job`);
  }
  if ('permissions' in ci && !same(ci.permissions, { contents: 'read' })) bad('the permissions at the top are not contents: read');
  if ('env' in ci) bad('ci.yml has an env at the top');
  // a checkout never takes a ref or a repository (the commit of the event is the one that is checked), and the word list has exactly two readers
  for (const [id, job] of Object.entries(J)) {
    for (const st of job.steps ?? []) {
      if (/^actions\/checkout@/.test(st.uses ?? '') && ('ref' in (st.with ?? {}) || 'repository' in (st.with ?? {}))) bad(`${id}: a checkout takes a ref or a repository`);
    }
  }
  const readers = Object.entries(J).flatMap(([id, job]) => (job.steps ?? []).filter((st) => body(st).includes('SCAN_WORDS')).map((st) => [id, st.if]));
  if (!same(readers, [['secrets', "github.event_name != 'schedule'"], ['secrets', "github.event_name == 'push' && github.ref == 'refs/heads/dev'"]])) bad('the word list is read by a step other than the two (the scan, and the words mode on a push to dev), or by one that the night runs');
  if (Object.values(J).some((job) => (job.steps ?? []).some((st) => /\bsecrets\b/i.test(body(st)) && !body(st).includes('SCAN_WORDS')))) bad('a step reads a secret that is not the word list');
  // no defaults (a shell or a working directory that every command would take) at the top or at a job; a step that is a `uses` is one of two actions
  // with the inputs that it has now; the shell of a step is the one that is declared (plan's deciding step and the three steps of v3-tree: bash; none other)
  if ('defaults' in ci) bad('ci.yml has defaults at the top');
  const CHECKOUT_WITH = { plain: { 'persist-credentials': 'false' }, deep: { 'fetch-depth': '0', 'persist-credentials': 'false' } };
  // the actions of each job, in order and before its first command: plan and secrets take a checkout of the whole history alone, v3-tree that and setup-node, the parts and db
  // and full a checkout and setup-node, checks and finish none
  const ALLOWED_USES = Object.fromEntries(Object.keys(J).map((id) => [id, ['plan', 'secrets'].includes(id) ? [['checkout', 'deep']] : ['v3-tree', 'contract-minimal'].includes(id) ? [['checkout', 'deep'], ['setup-node', null]] : ['checks', 'finish'].includes(id) ? [] : [['checkout', 'plain'], ['setup-node', null]]]));
  for (const [id, job] of Object.entries(J)) {
    if ('defaults' in job) bad(`${id} has defaults`);
    const steps = job.steps ?? [];
    const lead = steps.slice(0, ALLOWED_USES[id].length);
    if (steps.some((st, i) => st.uses !== undefined && i >= ALLOWED_USES[id].length)) bad(`${id}: an action is used after the place it has`);
    for (const [i, [kind, w]] of ALLOWED_USES[id].entries()) {
      const st = lead[i] ?? {};
      if (st.uses !== ALLOWED_PINS[id]?.[kind]) bad(`${id}: step ${i + 1} is not ${kind} as the table has it (${ALLOWED_PINS[id]?.[kind]})`);
      else if (kind === 'checkout' && !same(st.with, CHECKOUT_WITH[w])) bad(`${id}: a checkout takes inputs other than the ones it has`);
      else if (kind === 'setup-node' && !same(st.with, { 'node-version-file': '.nvmrc' })) bad(`${id}: setup-node takes inputs other than the version file`);
    }
    for (const st of steps) {
      if (st.uses === undefined) continue;
      if (!/^actions\/(checkout|setup-node)@/.test(st.uses)) bad(`${id}: a step uses an action that is not checkout or setup-node (${st.uses})`);
      if (Object.keys(st).some((k) => !['uses', 'with', 'name'].includes(k))) bad(`${id}: a step that uses an action has a key other than uses, with and name`);
    }
  }
  const shellsOf = (id) => (J[id]?.steps ?? []).filter((st) => st.shell !== undefined).map((st) => st.shell);
  for (const id of Object.keys(J)) {
    const want = id === 'plan' ? ['bash'] : id === 'v3-tree' ? ['bash', 'bash', 'bash'] : id === 'contract-minimal' ? ['bash'] : [];
    if (!same(shellsOf(id), want)) bad(`${id}: the shells of its steps are not ${want.length === 0 ? 'the default' : want}`);
  }
  // the env of every step that has one: the value too (the fork flag, the results that the two gathering jobs read, the base of the pull request)
  const ALLOWED_ENVS = [
    ['plan', { GH_TOKEN: '${{ github.token }}' }],
    ['secrets', { SCAN_WORDS: '${{ secrets.SCAN_WORDS }}', IS_FORK: '${{ github.event.pull_request.head.repo.fork == true }}' }],
    ['secrets', { SCAN_WORDS: '${{ secrets.SCAN_WORDS }}' }],
    ['checks', { EVENT: '${{ github.event_name }}', PLAN: '${{ needs.plan.result }}', RUN: '${{ needs.plan.outputs.run }}', FRAMEWORK: '${{ needs.framework.result }}', SPEC_TOOLS_STATIC: '${{ needs.spec-tools-static.result }}', BIN: '${{ needs.bin.result }}', UNIT: '${{ needs.unit.result }}', SPEC_TOOLS_TEST: '${{ needs.spec-tools-test.result }}', SPEC_TOOLS_HEAVY: '${{ needs.spec-tools-heavy.result }}' }],
    ['v3-tree', { BASE_REF: '${{ github.base_ref }}' }],
    ['contract-minimal', { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }],
    ['contract-minimal', { BASE_REF: '${{ github.base_ref }}' }],
    ['finish', { PLAN: '${{ needs.plan.result }}', FULL: '${{ needs.plan.outputs.full }}', RESULT: '${{ needs.full.result }}' }],
  ];
  const envs = Object.entries(J).flatMap(([id, job]) => (job.steps ?? []).filter((st) => st.env !== undefined).map((st) => [id, st.env]));
  const order = (e) => [...e].sort((a, b) => Object.keys(J).indexOf(a[0]) - Object.keys(J).indexOf(b[0]));
  if (!same(order(envs), order(ALLOWED_ENVS))) bad('the env of the steps (a name or a value) is not what it is');
  // plan: always runs, nothing before it; two outputs that each point at one step output; the history of the night is the only thing it may read beyond contents
  const plan = J.plan;
  if ('needs' in plan || 'if' in plan || 'continue-on-error' in plan) bad('plan has needs, an if or a continue-on-error');
  if (!same(plan.outputs, { run: '${{ steps.decide.outputs.run }}', full: '${{ steps.decide.outputs.full }}' })) bad('plan does not give run and full from the one deciding step');
  if (!same(plan.permissions, { contents: 'read', actions: 'read' })) bad('plan does not hold contents and actions at read');
  // every other job waits for plan and is left out together with the others of a night that plan omits
  for (const id of GATED_JOBS) {
    if (J[id].needs !== 'plan' || J[id].if !== GATE_IF || 'continue-on-error' in J[id] || 'strategy' in J[id]) bad(`${id} is not gated by plan alone`);
  }
  // contract-minimal runs on a pull request alone, after plan, and nothing else
  if (J['contract-minimal'].needs !== 'plan' || J['contract-minimal'].if !== "github.event_name == 'pull_request'" || 'strategy' in J['contract-minimal']) bad('contract-minimal does not run on a pull request alone, after plan');
  // every command of every job is the one of the table, with its condition, working directory and shell (the one rule: what the table does not have is red)
  for (const id of Object.keys(J)) {
    const have = J[id].steps.filter((st) => st.run !== undefined).map((st) => [st.run.replace(/\n$/, ''), st.if ?? null, st['working-directory'] ?? null, st.shell ?? null]);
    const want = ALLOWED_STEPS[id].map(([b, c, w, sh]) => [b.replace(/\n$/, ''), c, w, sh]);
    if (!behaviourOnly && !same(have, want)) bad(`${id} does not run its commands as they are (body, if, working directory, shell)`);
  }
  if (!same(list(J.checks.needs), ['plan', ...SPLIT_JOBS])) bad('checks does not gather plan and every part of the former checks job');
  if (J.checks.if !== 'always()' || J.checks.steps.some((s) => s.run === undefined || 'if' in s)) bad('checks does not always run, or has a step that is not a command');
  // full: after the same run's other stages, only when plan says so, with the build and the complete audit; finish: always, after plan and full
  if (!same([...list(J.full.needs)].sort(), ['checks', 'db', 'plan', 'secrets', 'v3-tree'])) bad('full does not wait for secrets, checks, v3-tree and db');
  if (J.full.if !== "needs.plan.outputs.full == 'true'" || 'strategy' in J.full) bad('full does not run exactly when plan says so');
  if (!same(list(J.finish.needs), ['plan', 'full']) || J.finish.if !== 'always()' || J.finish.steps.some((s) => s.run === undefined || 'if' in s)) bad('finish does not always run after plan and full, with commands alone');
  if (out.length > 0) return out;

  // behaviour of the deciding step: what a push, a pull request and a night ask for, and what a failure does
  const wantPlan = (name, got, { run, full }) => {
    if (got[0] !== 0 || (run !== undefined && got[1] !== run) || got[2] !== full) bad(`plan, ${name}: got ${got}`);
  };
  const notFalse = (name, got, night = false) => {
    if (got[0] === 0 && (got[2] !== 'true' || (night && got[1] !== 'true'))) bad(`plan, ${name}: read as nothing to do (${got})`);
  };
  try {
    wantPlan('a push to dev, no tag', planStep(ci, { tag: false }), { full: 'true' });
    wantPlan('a push to dev, with the tag', planStep(ci), { full: 'false' });
    wantPlan('a push to dev, only another tag (the next one) is there', planStep(ci, { tag: false, tags: ['v9.9.9-rc.1', 'v9.9.90', 'v9.10.0', 'v10.0.0'] }), { full: 'true' });
    wantPlan('a push to dev, a prerelease version whose release tag alone is there', planStep(ci, { version: '9.9.9-rc.1', tag: 'v9.9.9', tags: ['v9.9.8'] }), { full: 'true' });
    wantPlan('a push to dev, a prerelease version with its own tag', planStep(ci, { version: '9.9.9-rc.1', tag: 'v9.9.9-rc.1', tags: ['v9.9.8', 'v9.9.9'] }), { full: 'false' });
    wantPlan('a push to dev, a version that is the start of another tag', planStep(ci, { version: '9.9', tag: 'v9.9.9', tags: [] }), { full: 'true' });
    wantPlan('a push to dev, dev has moved on to a version with a tag', planStep(ci, { tag: false, laterDev: true }), { full: 'true' });
    wantPlan('a push to another branch', planStep(ci, { ref: 'refs/heads/topic', tag: false }), { full: 'false' });
    wantPlan('a pull request', planStep(ci, { event: 'pull_request', ref: 'refs/pull/7/merge', tag: false }), { run: 'true', full: 'false' });
    notFalse('a push to dev, the tags cannot be read', planStep(ci, { tag: false, originReadable: false }));
    notFalse('a push to dev, no version', planStep(ci, { tag: false, withPackage: false }));
    const S = ['schedule', 'success', true];
    const Z = ['schedule', 'success', false];
    wantPlan('the first night', planStep(ci, { event: 'schedule' }), { run: 'true', full: 'true' });
    wantPlan('the same commit, green', planStep(ci, { event: 'schedule', runs: [S, Z] }), { run: 'false', full: 'false' });
    wantPlan('dev moved', planStep(ci, { event: 'schedule', runs: [Z] }), { run: 'true', full: 'true' });
    wantPlan('the same commit, cancelled', planStep(ci, { event: 'schedule', runs: [['schedule', 'cancelled', true], Z] }), { run: 'true', full: 'true' });
    wantPlan('the same commit, failed', planStep(ci, { event: 'schedule', runs: [['schedule', 'failure', true], Z] }), { run: 'true', full: 'true' });
    wantPlan('the same commit, cancelled, with a success of the same commit before it', planStep(ci, { event: 'schedule', runs: [['schedule', 'cancelled', true], S] }), { run: 'true', full: 'true' });
    wantPlan('the same commit, failed, with a success of the same commit before it', planStep(ci, { event: 'schedule', runs: [['schedule', 'failure', true], S] }), { run: 'true', full: 'true' });
    for (const c of ['timed_out', 'startup_failure', 'neutral', 'skipped', 'action_required', 'stale', 'unknown_to_this_test']) {
      wantPlan(`the same commit, ${c}`, planStep(ci, { event: 'schedule', runs: [['schedule', c, true], Z] }), { run: 'true', full: 'true' });
      wantPlan(`the same commit, ${c}, with a success of the same commit before it`, planStep(ci, { event: 'schedule', runs: [['schedule', c, true], S] }), { run: 'true', full: 'true' });
    }
    wantPlan('the same commit, a push alone', planStep(ci, { event: 'schedule', runs: [['push', 'success', true], Z] }), { run: 'true', full: 'true' });
    const P = ['schedule', 'in_progress', true];
    wantPlan('the last night is still running, and the one before it succeeded on the same commit', planStep(ci, { event: 'schedule', runs: [P, S] }), { run: 'true', full: 'true' });
    wantPlan('the last night is still running, and the one before it is another commit', planStep(ci, { event: 'schedule', runs: [P, Z] }), { run: 'true', full: 'true' });
    wantPlan('a re-run of a past night: the runs after it are not the last run', planStep(ci, { event: 'schedule', runs: [Z], later: [S, S] }), { run: 'true', full: 'true' });
    wantPlan('a re-run of a past night: the run before it is the last run', planStep(ci, { event: 'schedule', runs: [S, Z], later: [Z] }), { run: 'false', full: 'false' });
    notFalse('the history cannot be read', planStep(ci, { event: 'schedule', runs: null }), true);
  } catch (e) { bad(`plan is not run: ${e.message}`); }

  // behaviour of the two jobs that gather results
  try {
    const gather = (job, needsOf) => (event, plan, rest, over = {}) => {
      const ctx = { 'github.event_name': event, 'needs.plan.result': plan.result, 'needs.plan.outputs.run': plan.run ?? '', 'needs.plan.outputs.full': plan.full ?? '' };
      for (const n of needsOf) ctx[`needs.${n}.result`] = n in over ? over[n] : rest;
      return gatherStep(job, ctx);
    };
    const checks = gather(J.checks, SPLIT_JOBS);
    const ok = (name, code) => { if (code !== 0) bad(`checks, ${name}: red`); };
    const red = (name, code) => { if (code === 0) bad(`checks, ${name}: green`); };
    const EVENTS = ['push', 'pull_request', 'schedule'];
    for (const e of EVENTS) ok(`all green, ${e}`, checks(e, { result: 'success', run: 'true' }, 'success'));
    ok('an omitted night', checks('schedule', { result: 'success', run: 'false' }, 'skipped'));
    for (const n of SPLIT_JOBS) {
      for (const r of ['failure', 'cancelled', 'skipped']) for (const e of EVENTS) red(`${n} ${r}, ${e}`, checks(e, { result: 'success', run: 'true' }, 'success', { [n]: r }));
      for (const r of ['failure', 'cancelled']) red(`${n} ${r} in an omitted night`, checks('schedule', { result: 'success', run: 'false' }, 'skipped', { [n]: r }));
    }
    for (const e of EVENTS) {
      red(`all skipped, ${e}`, checks(e, { result: 'success', run: 'true' }, 'skipped'));
      for (const r of ['failure', 'cancelled', 'skipped']) red(`plan ${r}, ${e}`, checks(e, { result: r, run: '' }, 'skipped'));
      for (const r of ['failure', 'cancelled']) red(`plan ${r} after its output, ${e}`, checks(e, { result: r, run: 'true' }, 'success'));
    }
    for (const e of ['push', 'pull_request']) red(`an omission outside the night, ${e}`, checks(e, { result: 'success', run: 'false' }, 'skipped'));
    for (const r of ['', 'unknown']) red('an undecided night', checks('schedule', { result: 'success', run: r }, 'skipped'));

    const finish = gather(J.finish, ['full']);
    const done = (name, code) => { if (code !== 0) bad(`finish, ${name}: red`); };
    const stop = (name, code) => { if (code === 0) bad(`finish, ${name}: green`); };
    for (const e of ['push', 'schedule']) done(`full needed and green, ${e}`, finish(e, { result: 'success', full: 'true' }, 'success'));
    done('full not needed', finish('push', { result: 'success', full: 'false' }, 'skipped'));
    for (const r of ['skipped', 'cancelled', 'failure']) stop(`full needed and ${r}`, finish('push', { result: 'success', full: 'true' }, r));
    for (const r of ['failure', 'cancelled', 'skipped']) stop(`plan ${r}`, finish('push', { result: r, full: '' }, 'skipped'));
    for (const r of ['failure', 'cancelled']) stop(`plan ${r} after its output`, finish('push', { result: r, full: 'false' }, 'skipped'));
    for (const f of ['', 'unknown']) stop('an undecided full', finish('push', { result: 'success', full: f }, 'skipped'));
  } catch (e) { bad(`a gathering job is not run: ${e.message}`); }
  return out;
}

describe('ci.yml: `full` installs the dependencies of every tracked lockfile (the audit marks a lockfile without node_modules as not done, and `--complete` reads that as red)', () => {
  it('every tracked package-lock.json has an install in the full job', () => {
    const locks = execFileSync('git', ['ls-files', '--', 'package-lock.json', '**/package-lock.json'], { cwd: repoRoot, encoding: 'utf8' }).split('\n').filter(Boolean);
    assert.ok(locks.length > 0, 'no tracked lockfile was found');
    const installs = ALLOWED_STEPS.full.map(([body]) => body);
    for (const lock of locks) {
      const dir = path.dirname(lock);
      const want = dir === '.' ? 'npm ci' : `npm --prefix ${dir} ci`;
      assert.ok(installs.includes(want), `${lock} has no \`${want}\` in full`);
    }
  });
});

describe('ci.yml: `framework` checks the lockfiles before it installs from them', () => {
  const manifests = execFileSync('git', ['ls-files', '-z', '--', '*package.json', '*package-lock.json'], { cwd: repoRoot, encoding: 'utf8', env: GIT_ENV }).split('\0').filter((f) => /(^|\/)package(-lock)?\.json$/.test(f));
  const FILES = ['product.md', 'legacy/spec-tools/cli', 'legacy/spec-tools/lib', ...manifests];
  const HIDDEN = 'NOT_FOR_THE_LOG';
  /** The first command of the job, run as the job runs it on a tree without any installed dependency, with `added` put into the tree: [exit status, the paths that it is red on]. */
  const firstCommand = (added = {}, env = {}) => {
    const step = parseCi(real('ci.yml')).jobs.framework.steps.find((s) => s.run !== undefined);
    // Another command would run for real, and `npm ci` asks the network.
    assert.deepEqual([[step.run, step['working-directory']]], BEFORE_SETUP.framework);
    const tree = mkdtempSync(path.join(ROOT, 'lock files-'));
    for (const f of FILES) cpSync(path.join(repoRoot, f), path.join(tree, f), { recursive: true });
    for (const [f, text] of Object.entries(added)) {
      mkdirSync(path.join(tree, path.dirname(f)), { recursive: true });
      writeFileSync(path.join(tree, f), text);
    }
    const r = spawnSync('bash', ['-e', '-c', step.run], { cwd: path.join(tree, step['working-directory']), encoding: 'utf8', env: { ...RUNNER, GITHUB_WORKSPACE: tree, PATH: process.env.PATH, HOME: tree, LC_ALL: 'C.UTF-8', ...env } });
    rmSync(tree, { recursive: true });
    const locks = manifests.filter((f) => f.endsWith('package-lock.json')).length;
    assert.ok(r.stdout.includes(`deps:check:offline: lockfile ${locks} `), `exit ${r.status}: ${r.stdout}${r.stderr}`);
    assert.ok(!`${r.stdout}${r.stderr}`.includes(HIDDEN), 'the log holds a value of the added file');
    return [r.status, r.stdout.split('\n').filter((l) => l.startsWith('赤 ')).map((l) => l.split(' ')[1])];
  };

  it('is green on the lockfiles of the repository', () => {
    assert.deepEqual(firstCommand(), [0, []]);
  });

  for (const f of ['yarn.lock', 'packages/contract/data.lock', 'packages/contract/npm-shrinkwrap.json', '.npmrc', 'legacy/spec-tools/.npmrc']) {
    it(`is red on ${f}, and names it`, () => {
      assert.deepEqual(firstCommand({ [f]: 'x\n' }), [1, [f]]);
    });
  }

  for (const f of ['legacy/product.md', 'legacy/spec-tools/product.md']) {
    it(`reads the whole repository when a second declaration is added at ${f}`, () => {
      assert.deepEqual(firstCommand({ [f]: 'x\n', 'yarn.lock': 'x\n' }), [1, ['yarn.lock']]);
    });
  }

  it('reads the whole repository when INIT_CWD names another directory', () => {
    assert.deepEqual(firstCommand({ 'yarn.lock': 'x\n' }, { INIT_CWD: '/' }), [1, ['yarn.lock']]);
  });

  it('is red without the path of the checkout', () => {
    assert.throws(() => firstCommand({}, { GITHUB_WORKSPACE: '' }), /exit 1: deps:check:offline: --root /);
  });

  it('does not print the user part of a source, or what a configuration file holds', () => {
    const lock = JSON.parse(readFileSync(path.join(repoRoot, 'tools/package-lock.json'), 'utf8'));
    const name = Object.keys(lock.packages).find((k) => k !== '');
    lock.packages[name].resolved = `https://${HIDDEN}@example.invalid/x.tgz`;
    assert.deepEqual(firstCommand({ 'tools/package-lock.json': JSON.stringify(lock), '.npmrc': `${HIDDEN}\n` }), [1, ['.npmrc', 'tools/package-lock.json']]);
  });

  it('is red on an entry of a lockfile that is not from the registry', () => {
    const lock = JSON.parse(readFileSync(path.join(repoRoot, 'tools/package-lock.json'), 'utf8'));
    const name = Object.keys(lock.packages).find((k) => k !== '');
    lock.packages[name].resolved = 'https://example.invalid/x.tgz';
    assert.deepEqual(firstCommand({ 'tools/package-lock.json': JSON.stringify(lock) }), [1, ['tools/package-lock.json']]);
  });
});

describe('ci.yml: `db` reserves the ports of the local Supabase before an outgoing connection can take them', () => {
  /** Runs the step of `db` that reserves the ports in bash, with a `sysctl` and a `sudo` of its own: `present` is the list the runner has (undefined: it cannot be read), `refuse` makes the write fail. */
  function reserve(ciText, { present, refuse = false } = {}) {
    const steps = parseCi(ciText).jobs.db.steps.filter((st) => st.run?.includes('ip_local_reserved_ports'));
    assert.equal(steps.length, 1, 'db does not have one step that reserves ports');
    const tmp = mkdtempSync(path.join(ROOT, 'r'));
    const written = path.join(tmp, 'written');
    writeFileSync(path.join(tmp, 'sudo'), '#!/bin/sh\nexec "$@"\n', { mode: 0o755 });
    writeFileSync(path.join(tmp, 'sysctl'), '#!/bin/sh\nif [ "$1" = -n ]; then [ -n "${PRESENT+x}" ] || exit 1; echo "$PRESENT"; exit 0; fi\n[ "$1" = -w ] && [ -z "$REFUSE" ] || exit 1\necho "$2" > "$WRITTEN"\n', { mode: 0o755 });
    const env = { PATH: `${tmp}:${process.env.PATH}`, WRITTEN: written, REFUSE: refuse ? '1' : '', ...(present === undefined ? {} : { PRESENT: present }) };
    const { status } = runJob({ steps }, {}, env, tmp, tmp);
    return { status, written: existsSync(written) ? readFileSync(written, 'utf8').trim() : null };
  }
  /** The port numbers of the lines of config.toml that are in effect, inside the range that Linux hands out to outgoing connections, and those of them that the step of `db` does not reserve. */
  function ports(ciText, configText) {
    const found = /^net\.ipv4\.ip_local_reserved_ports=(\d+)-(\d+)$/.exec(reserve(ciText, { present: '' }).written);
    assert.ok(found, 'db does not reserve one range of ports when the runner has none');
    const [from, to] = [Number(found[1]), Number(found[2])];
    const automatic = [...configText.matchAll(/^[ \t]*\w*port[ \t]*=[ \t]*(\d+)/gm)].map((m) => Number(m[1])).filter((n) => n >= 32768 && n <= 60999);
    return { automatic, unreserved: automatic.filter((n) => n < from || n > to) };
  }
  const config = () => readFileSync(path.join(repoRoot, 'supabase/config.toml'), 'utf8');

  it('every port of supabase/config.toml that is in the automatic range is reserved', () => {
    const r = ports(real('ci.yml'), config());
    assert.ok(r.automatic.length > 0, 'no port was read from supabase/config.toml');
    assert.deepEqual(r.unreserved, []);
  });

  it('refuses a port outside the reservation, and asks for none outside the automatic range or in a comment (control)', () => {
    const made = '[db]\nport = 54422\nshadow_port = 54320\n# smtp_port = 54999\ninspector_port = 8083\n';
    assert.deepEqual(ports(real('ci.yml'), made), { automatic: [54422, 54320], unreserved: [54422] });
  });

  it('writes the range alone when the runner has no reserved port, and after the ranges that it has', () => {
    assert.deepEqual(reserve(real('ci.yml'), { present: '' }), { status: 0, written: 'net.ipv4.ip_local_reserved_ports=54320-54329' });
    assert.deepEqual(reserve(real('ci.yml'), { present: '8000,9000-9010' }), { status: 0, written: 'net.ipv4.ip_local_reserved_ports=8000,9000-9010,54320-54329' });
  });

  it('fails the step when the present list cannot be read, with nothing written, and when the write fails', () => {
    const unread = reserve(real('ci.yml'));
    assert.notEqual(unread.status, 0);
    assert.equal(unread.written, null);
    assert.notEqual(reserve(real('ci.yml'), { present: '', refuse: true }).status, 0);
  });
});

describe('ci.yml: `db` runs the database tests of the v3 tree on PostgreSQL 17 and then 16', () => {
  /** Runs the step of `db` that calls `v3:db` in bash, with a `docker`, an `npm` and a `sleep` of its own that write each call down: `red` is the major whose `v3:db` fails, `refused` is how many of the registries refuse the image (`docker run` starts any image, as if each were on the machine already), `missing` the major that all of them refuse, `ready` is the number of the question at which the server answers (0: never). */
  function runV3Db({ red = '', refused = 0, missing = 'none', ready = 1 } = {}) {
    const steps = parseCi(real('ci.yml')).jobs.db.steps.filter((st) => st.run?.includes('v3:db'));
    assert.equal(steps.length, 1, 'db does not have one step that runs v3:db');
    const tmp = mkdtempSync(path.join(ROOT, 'v'));
    const calls = path.join(tmp, 'calls');
    writeFileSync(calls, '');
    const stub = (name, body) => writeFileSync(path.join(tmp, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
    stub('docker', 'echo "docker $*" >> "$CALLS"\ncase $1 in\n  pull) echo x >> "$CALLS.pulls"; case $3 in *"postgres:$MISSING."*) exit 1;; esac; [ "$(wc -l < "$CALLS.pulls")" -gt "$REFUSED" ] ;;\n  run) rm -f "$CALLS.asked" "$CALLS.pulls";;\n  exec) echo x >> "$CALLS.asked"; [ "$(wc -l < "$CALLS.asked")" = "$READY" ];;\nesac');
    stub('npm', 'echo "npm $* on $V3_DB_URL as $V3_DB_MAJOR" >> "$CALLS"\n[ "$V3_DB_MAJOR" != "$RED" ]');
    stub('sleep', 'echo "sleep $*" >> "$CALLS"');
    const { status } = runJob({ steps }, {}, { PATH: `${tmp}:${process.env.PATH}`, CALLS: calls, RED: red, REFUSED: String(refused), MISSING: missing, READY: String(ready) }, tmp, tmp);
    return { status, calls: readFileSync(calls, 'utf8').trim().split('\n') };
  }
  const tests = (calls) => calls.filter((c) => c.startsWith('npm '));

  it('gives each major a server of its own, open to the loopback alone, from an image of that major pinned by digest, and removes it before the next', () => {
    const { status, calls } = runV3Db();
    assert.equal(status, 0);
    assert.equal(calls.length, 10);
    for (const [major, [pull, run, ask, test, remove]] of [['17', calls.slice(0, 5)], ['16', calls.slice(5)]]) {
      const [, host, port, image] = /^docker run -d --pull never --name v3-db -e POSTGRES_HOST_AUTH_METHOD=trust -p ([\d.]+):(\d+):5432 (\S+)$/.exec(run) ?? [];
      assert.equal(pull, `docker pull -q ${image}`);
      assert.equal(host, '127.0.0.1');
      assert.ok(Number(port) < 32768, `the port ${port} is one that Linux hands out to outgoing connections`);
      assert.match(image, new RegExp(`^public\\.ecr\\.aws/docker/library/postgres:${major}\\.\\d+@sha256:[0-9a-f]{64}$`));
      assert.equal(ask, 'docker exec v3-db pg_isready -q -h 127.0.0.1');
      assert.equal(test, `npm run v3:db on postgres://postgres@127.0.0.1:${port}/postgres as ${major}`);
      assert.equal(remove, 'docker rm -f v3-db');
    }
  });

  it('fails when the tests fail on 17, without a run on 16, and when they fail on 16 alone', () => {
    const first = runV3Db({ red: '17' });
    assert.notEqual(first.status, 0);
    assert.equal(tests(first.calls).length, 1);
    const second = runV3Db({ red: '16' });
    assert.notEqual(second.status, 0);
    assert.equal(tests(second.calls).length, 2);
  });

  it('asks the next registry when one refuses the image, for the same digest, and runs the image that came', () => {
    for (const [refused, registry] of [[1, 'docker.io/library'], [2, 'mirror.gcr.io/library']]) {
      const { status, calls } = runV3Db({ refused });
      assert.equal(status, 0);
      const pulls = calls.filter((c) => c.startsWith('docker pull '));
      assert.equal(pulls.length, 2 * (refused + 1));
      assert.equal(new Set(pulls.map((c) => c.slice(c.indexOf('/postgres:')))).size, 2);
      for (const run of calls.filter((c) => c.startsWith('docker run '))) assert.ok(run.split(' ').at(-1).startsWith(`${registry}/postgres:`), run);
    }
  });

  it('fails when all three registries refuse the image, with no server started, also when the image is on the machine already', () => {
    const r = runV3Db({ refused: 3 });
    assert.notEqual(r.status, 0);
    assert.deepEqual(r.calls.map((c) => c.split(' ').slice(0, 2).join(' ')), ['docker pull', 'docker pull', 'docker pull']);
  });

  it('fails when all three refuse the image of 16 alone, after the tests on 17', () => {
    const r = runV3Db({ missing: '16' });
    assert.notEqual(r.status, 0);
    assert.equal(r.calls.filter((c) => c.startsWith('docker run ')).length, 1);
    assert.deepEqual(tests(r.calls).map((c) => c.slice(-2)), ['17']);
  });

  it('asks 60 times at most, a second apart, and fails with no test run when the server never answers', () => {
    const count = (r, word) => r.calls.filter((c) => c.startsWith(word)).length;
    const last = runV3Db({ ready: 60 });
    assert.deepEqual([last.status, count(last, 'docker exec'), count(last, 'sleep 1'), tests(last.calls).length], [0, 120, 118, 2]);
    const never = runV3Db({ ready: 0 });
    assert.notEqual(never.status, 0);
    assert.deepEqual([count(never, 'docker exec'), count(never, 'sleep 1'), tests(never.calls)], [60, 59, []]);
  });
});

describe('ci.yml: the deciding step of a night reads the list of runs to its end', () => {
  // Under `pipefail` a reader that stops early can end the step: the writer of the list is then stopped by SIGPIPE (exit 141). Whether that happens
  // depends on the awk of the runner and on the moment, so what is judged here is the number of lines that the program of the step has read.
  const answer = (ciText, { ids = [5, 4, 3, 2, 1], own = 5, change = (program) => program } = {}) => {
    const input = ids.map((id) => `${id} sha${id} completed success\n`).join('');
    const body = parseCi(ciText).jobs.plan.steps.find((s) => s.id === 'decide').run;
    const programs = [...body.matchAll(/\| awk -v id="\$GITHUB_RUN_ID" '([^']+)'/g)].map((m) => change(m[1]));
    assert.equal(programs.length, 1);
    const r = spawnSync('awk', ['-v', `id=${own}`, `${programs[0]} END { print NR " lines read" }`], { input, encoding: 'utf8', env: { PATH: process.env.PATH, LC_ALL: 'C' } });
    return { status: r.status, out: r.stdout.split('\n').slice(0, -1) };
  };

  it('takes the newest run before this one, and reads the lines after it too', () => {
    assert.deepEqual(answer(real('ci.yml')), { status: 0, out: ['sha4 completed success', '5 lines read'] });
  });

  it('takes none of the runs after this one', () => {
    assert.deepEqual(answer(real('ci.yml'), { own: 1 }), { status: 0, out: ['5 lines read'] });
  });

  it('compares the ids as numbers: 999 is before 1000, and 1001 is after 1000 and after 999', () => {
    assert.deepEqual(answer(real('ci.yml'), { ids: [1001, 1000, 999], own: 1000 }), { status: 0, out: ['sha999 completed success', '3 lines read'] });
    assert.deepEqual(answer(real('ci.yml'), { ids: [1001, 1000, 999], own: 999 }), { status: 0, out: ['3 lines read'] });
  });

  it('sees a program that stops at that run (control)', () => {
    assert.deepEqual(answer(real('ci.yml'), { change: (program) => program.replace('seen = 1', 'exit') }), { status: 0, out: ['sha4 completed success', '2 lines read'] });
  });
});

/** The step of `framework` that checks the lockfiles, as `ci.yml` holds it. */
const LOCKFILE_STEP = '      - name: The lockfiles, before the first install from them\n        working-directory: legacy/spec-tools\n        run: node --import ./cli/ts-js-resolve.mjs cli/deps-check-offline.ts --root "$GITHUB_WORKSPACE"\n';

describe('ci.yml: the stages are in parallel, a night and a version without a tag run the full stage, and a failed stage is never read as a pass', () => {
  it('the real ci.yml has no finding (events, the split of the former checks job, the conditions, and the behaviour of the three deciding steps run in bash)', () => {
    assert.deepEqual(ciFindings(real('ci.yml')), []);
  });

  /** Each change breaks one thing that the stages rely on: the test must name it. */
  const mutations = {
    'the nightly trigger is removed': (t) => t.replace(/  schedule:\n    - cron: "[^"]+"\n/, ''),
    'a path filter is added to the push trigger': (t) => t.replace('on:\n  push:\n', 'on:\n  push:\n    paths: [docs/**]\n'),
    'the synchronize type of a pull request is dropped': (t) => t.replace('types: [opened, synchronize, reopened]', 'types: [opened, reopened]'),
    'a manual trigger is added': (t) => t.replace('  schedule:\n', '  workflow_dispatch:\n  schedule:\n'),
    'the heavy set of the legacy tests is dropped': (t) => t.replace('      - run: ./node_modules/.bin/vitest run --config vitest.heavy.config.ts\n        working-directory: legacy/spec-tools\n', ''),
    'the strict verify is dropped': (t) => t.replace('      - run: npm run verify -- --fail-on-unclassified\n', ''),
    'the unit tests are dropped': (t) => t.replace('      - run: npm run test:unit\n', ''),
    'the database tests of the v3 tree are dropped': (t) => t.replace(/      - name: Run the database tests of the v3 tree[^\n]*\n        run: \|\n(?: {10}[^\n]*\n)+/, ''),
    'the database tests of the v3 tree are allowed to fail': (t) => t.replace(/(      - name: Run the database tests of the v3 tree[^\n]*\n)/, '$1        continue-on-error: true\n'),
    'the integration tests of the database job are dropped': (t) => t.replace('      - run: npm --prefix legacy/spec-tools run test:integration\n', ''),
    'the sample run of the database job is dropped': (t) => t.replace('      - run: npm run samples:db -- --no-restore\n', ''),
    'a job is split but the job `checks` does not gather it': (t) => t.replace('needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]', 'needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test]'),
    'the job `checks` can be skipped itself': (t) => t.replace('    needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]\n    if: always()\n', '    needs: [plan, framework, spec-tools-static, bin, unit, spec-tools-test, spec-tools-heavy]\n'),
    'the job `checks` reads a skipped job as a pass on every event': (t) => t.replace('          if [ "$EVENT" = schedule ] && [ "$RUN" = false ]; then\n            want=skipped\n', '          if [ "$RUN" = false ]; then\n            want=skipped\n'),
    'the job `checks` does not look at the result of the deciding job': (t) => t.replace('          if [ "$PLAN" != success ]; then\n            echo "plan: $PLAN"\n            exit 1\n          fi\n          if [ "$EVENT"', '          if [ "$EVENT"'),
    'the job after `full` can be skipped itself': (t) => t.replace('    needs: [plan, full]\n    if: always()\n', '    needs: [plan, full]\n'),
    'a needed full that was skipped is read as a pass': (t) => t.replace('            true) want=success ;;', '            true) want=skipped ;;'),
    'an undecided full is read as not needed': (t) => t.replace('            *)\n              echo "plan: full is \'$FULL\'"\n              exit 1\n              ;;', '            *) want=skipped ;;'),
    'the full stage starts without a decision': (t) => t.replace("    if: needs.plan.outputs.full == 'true'\n", ''),
    'the full stage does not wait for the database job': (t) => t.replace('    needs: [plan, secrets, checks, v3-tree, db]', '    needs: [plan, secrets, checks, v3-tree]'),
    'the full stage does not audit the dependencies completely': (t) => t.replace('npm run deps:check -- --complete', 'npm run deps:check'),
    'the tags are not fetched again before they are read': (t) => t.replace('            git fetch --tags --force --quiet origin\n', ''),
    'a failure to read the tags is read as "no full needed"': (t) => t.replace('            git fetch --tags --force --quiet origin\n', '            git fetch --tags --force --quiet origin || { echo "run=true" >> "$GITHUB_OUTPUT"; echo "full=false" >> "$GITHUB_OUTPUT"; exit 0; }\n'),
    'the full stage is asked for when the tag is there': (t) => t.replace('            if ! git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then', '            if git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then'),
    'any tag at all is read as the tag of the version': (t) => t.replace('if ! git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then', 'if ! git tag | grep -q .; then'),
    'a tag that begins with the version is read as the tag of the version': (t) => t.replace('if ! git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then', 'if ! git tag -l "v$version*" | grep -q .; then'),
    'a tag of the same minor version is read as the tag of the version': (t) => t.replace('if ! git rev-parse -q --verify "refs/tags/v$version" >/dev/null; then', 'if ! git tag -l "v${version%.*}.*" | grep -q .; then'),
    'the tag of the version is a fixed one': (t) => t.replace('"refs/tags/v$version"', '"refs/tags/v9.9.9"'),
    'the prerelease of the version is dropped before the tag is looked up': (t) => t.replace('"refs/tags/v$version"', '"refs/tags/v${version%%-*}"'),
    'the night reads every conclusion but failure and cancelled as a success': (t) => t.replace('if [ "$last" = "$GITHUB_SHA completed success" ]; then', 'if [ "${last%% *}" = "$GITHUB_SHA" ] && [ "${last##* }" != failure ] && [ "${last##* }" != cancelled ]; then'),
    'the job `checks` is green on a push to dev (it reads GITHUB_REF)': (t) => t.replace(/(  checks:[\s\S]*?        run: \|\n)/, '$1          if [ "$GITHUB_REF" = refs/heads/dev ]; then exit 0; fi\n'),
    'the job `finish` is green on a push to dev (it reads GITHUB_REF)': (t) => t.replace(/(  finish:[\s\S]*?        run: \|\n)/, '$1          if [ "$GITHUB_REF" = refs/heads/dev ]; then exit 0; fi\n'),
    'the job `checks` is green on the runner (it reads GITHUB_ACTIONS)': (t) => t.replace(/(  checks:[\s\S]*?        run: \|\n)/, '$1          [ -n "$GITHUB_ACTIONS" ] && exit 0\n'),
    'the job `finish` is green on the runner (it reads GITHUB_ACTIONS)': (t) => t.replace(/(  finish:[\s\S]*?        run: \|\n)/, '$1          [ -n "$GITHUB_ACTIONS" ] && exit 0\n'),
    'the job `checks` is green on the runner (it reads ImageOS, by a name that is mixed case)': (t) => t.replace(/(  checks:[\s\S]*?        run: \|\n)/, '$1          if [ -n "$ImageOS" ]; then exit 0; fi\n'),
    'the job `finish` is green on the runner (it asks whether GITHUB_RUN_ID is set)': (t) => t.replace(/(  finish:[\s\S]*?        run: \|\n)/, '$1          if [[ -v GITHUB_RUN_ID ]]; then exit 0; fi\n'),
    'the job `checks` is green on the runner (it asks printenv)': (t) => t.replace(/(  checks:[\s\S]*?        run: \|\n)/, '$1          if printenv GITHUB_JOB >/dev/null; then exit 0; fi\n'),
    'the job `checks` is green on the runner (it reads a variable by a name that is built)': (t) => t.replace(/(  checks:[\s\S]*?        run: \|\n)/, '$1          x=GITHUB_HEAD_REF; if [ -n "${!x}" ]; then exit 0; fi\n'),
    'the deciding step ends as a night by the attempt of the runner (in node -e)': (t) => t.replace('          full=false\n          if [ "$GITHUB_EVENT_NAME" = push ]', '          full=false\n          node -e \'process.exit(process.env.GITHUB_RUN_ATTEMPT ? 3 : 0)\' || full=false\n          if [ "$GITHUB_EVENT_NAME" = push ]'),
    'the deciding step reads the version of the tip of dev and not of its commit': (t) => t.replace("version=$(node -p \"require('./package.json').version\")", "version=$(git show origin/dev:package.json | node -pe 'JSON.parse(require(\"fs\").readFileSync(0, \"utf8\")).version')"),
    'the workflow is renamed (tag.yml starts from its name)': (t) => t.replace('name: ci\n', 'name: ci2\n'),
    'a concurrency is added at the top': (t) => t.replace('permissions:\n  contents: read\n\njobs:', 'permissions:\n  contents: read\n\nconcurrency:\n  group: ci\n  cancel-in-progress: true\n\njobs:'),
    'the deciding step asks for nothing when there is an actor (it reads GITHUB_ACTOR)': (t) => t.replace('          run=true\n          full=false\n', '          run=true\n          full=false\n          if [ -n "$GITHUB_ACTOR" ]; then echo "run=$run" >> "$GITHUB_OUTPUT"; echo "full=$full" >> "$GITHUB_OUTPUT"; exit 0; fi\n'),
    'a pull request asks for the full stage': (t) => t.replace('if [ "$GITHUB_EVENT_NAME" = push ] && [ "$GITHUB_REF" = refs/heads/dev ]; then', 'if [ "$GITHUB_EVENT_NAME" != schedule ]; then'),
    'the night omits a commit without reading the conclusion of the last run': (t) => t.replace("$2, $3, $4; seen", "$2; seen").replace('[ "$last" = "$GITHUB_SHA completed success" ]', '[ "$last" = "$GITHUB_SHA" ]'),
    'the night skips the run that has not finished and takes the one before it': (t) => t.replace('runs?event=schedule&branch=dev&per_page=30', 'runs?event=schedule&branch=dev&status=completed&per_page=30'),
    'the night counts the runs after the current one': (t) => t.replace("$1 + 0 < id + 0 { print", "$1 != id { print"),
    'the night counts a push as the last run': (t) => t.replace('runs?event=schedule&branch=dev', 'runs?branch=dev'),
    'the night reads an unreadable history as the same commit': (t) => t.replace("--jq '.workflow_runs[] | [.id, .head_sha, .status, .conclusion] | join(\" \")')", "--jq '.workflow_runs[] | [.id, .head_sha, .status, .conclusion] | join(\" \")' || echo \"1 $GITHUB_SHA completed success\")"),
    'the night omits a commit when any earlier run of it succeeded': (t) => t.replace("awk -v id=\"$GITHUB_RUN_ID\" '!seen && $1 + 0 < id + 0 { print $2, $3, $4; seen = 1 }'", "awk -v id=\"$GITHUB_RUN_ID\" -v sha=\"$GITHUB_SHA\" '!seen && $1 != id && $2 == sha && $4 == \"success\" { print $2, \"completed\", $4; seen = 1 }'"),
    'the night asks only for the runs that succeeded': (t) => t.replace('&per_page=30', '&status=success&per_page=30'),
    'the job `finish` is allowed to fail': (t) => t.replace('    needs: [plan, full]\n    if: always()\n', '    needs: [plan, full]\n    if: always()\n    continue-on-error: true\n'),
    'the job `checks` is allowed to fail': (t) => t.replace('    if: always()\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - name: Every job', '    if: always()\n    continue-on-error: true\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - name: Every job'),
    'the check of the lockfiles is dropped': (t) => t.replace(LOCKFILE_STEP, ''),
    'the check of the lockfiles comes after the first install': (t) => t.replace(`${LOCKFILE_STEP}      - run: npm ci\n`, `      - run: npm ci\n${LOCKFILE_STEP}`),
    'the check of the lockfiles is switched off': (t) => t.replace(LOCKFILE_STEP, LOCKFILE_STEP.replace('        working-directory:', '        if: false\n        working-directory:')),
    'the check of the lockfiles is allowed to fail': (t) => t.replace(LOCKFILE_STEP, `${LOCKFILE_STEP}        continue-on-error: true\n`),
    'the check of the lockfiles runs in another directory': (t) => t.replace(LOCKFILE_STEP, LOCKFILE_STEP.replace('working-directory: legacy/spec-tools', 'working-directory: docs')),
    'the dependency audit of `full` is switched off': (t) => t.replace('      - run: npm run deps:check -- --complete', '      - if: false\n        run: npm run deps:check -- --complete'),
    'the dependency audit of `full` is allowed to fail': (t) => t.replace('      - run: npm run deps:check -- --complete', '      - run: npm run deps:check -- --complete\n        continue-on-error: true'),
    'the integration tests of the database job run on a push alone': (t) => t.replace('      - run: npm --prefix legacy/spec-tools run test:integration', "      - if: github.event_name == 'push'\n        run: npm --prefix legacy/spec-tools run test:integration"),
    'the sample run of the database job is allowed to fail': (t) => t.replace('      - run: npm run samples:db -- --no-restore', '      - run: npm run samples:db -- --no-restore\n        continue-on-error: true'),
    'the v3 lint is allowed to fail': (t) => t.replace('      - run: npm run v3:lint', '      - run: npm run v3:lint\n        continue-on-error: true'),
    'the v3 lint is switched off': (t) => t.replace('      - run: npm run v3:lint', '      - if: false\n        run: npm run v3:lint'),
    'the v3 lint is dropped': (t) => t.replace('      - run: npm run v3:lint\n', ''),
    'the v3 unit tests are allowed to fail': (t) => t.replace('      - run: npm run v3:test', '      - run: npm run v3:test\n        continue-on-error: true'),
    'the contract-change inputs of v3-tree are dropped': (t) => t.replace(/      - name: The two contract-change inputs[\s\S]*?(?=\n      # The night only|\n  # The real-database)/, ''),
    'the failing contract-change input of v3-tree is not asked to fail': (t) => t.replace('          test "$rc" = 1\n', ''),
    'the job contract-minimal is dropped': (t) => t.replace(/  # A pull request that changes a contract[\s\S]*?(?=  # The real-database)/, ''),
    'the call of contract-minimal is dropped': (t) => t.replace('          node tools/contract-minimal/src/cli.ts "$module" "$base" "$(git rev-parse HEAD)"\n', ''),
    'contract-minimal also runs on a push': (t) => t.replace("  contract-minimal:\n    needs: plan\n    if: github.event_name == 'pull_request'\n", '  contract-minimal:\n    needs: plan\n'),
    'contract-minimal gets a permission of its own': (t) => t.replace('  contract-minimal:\n    needs: plan\n', '  contract-minimal:\n    permissions:\n      contents: write\n    needs: plan\n'),
    'contract-minimal reads a secret': (t) => t.replace('        env:\n          BASE_REF: ${{ github.base_ref }}\n        shell: bash\n        run: |\n          base=$(git merge-base "origin/$BASE_REF" HEAD)\n          git diff --no-renames --diff-filter=A --name-only -z "$base" HEAD -- \':(glob)records/*.json\' > "$RUNNER_TEMP/added-records"\n          mapfile -d \'\' -t added < "$RUNNER_TEMP/added-records"\n          if', '        env:\n          BASE_REF: ${{ github.base_ref }}\n          SCAN_WORDS: ${{ secrets.SCAN_WORDS }}\n        shell: bash\n        run: |\n          base=$(git merge-base "origin/$BASE_REF" HEAD)\n          git diff --no-renames --diff-filter=A --name-only -z "$base" HEAD -- \':(glob)records/*.json\' > "$RUNNER_TEMP/added-records"\n          mapfile -d \'\' -t added < "$RUNNER_TEMP/added-records"\n          if'),
    'the checkout of contract-minimal keeps the credentials': (t) => t.replace(/(  contract-minimal:[\s\S]*?persist-credentials: )false/, '$1true'),
    'contract-minimal does not check out the head commit of the pull request': (t) => t.replace('      - name: Check out the head commit of the pull request\n        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n        run: git checkout --detach "$HEAD_SHA"\n', ''),
    'contract-minimal takes a record that it does not read for a green one': (t) => t.replace('            echo "contract-minimal: the kind of ${added[0]} is not read"\n            exit 1', '            echo "contract-minimal: the kind of ${added[0]} is not read"\n            exit 0'),
    'contract-minimal counts every added file under records/ as a record': (t) => t.replace(/(  contract-minimal:[\s\S]*?HEAD -- )':\(glob\)records\/\*\.json'/, '$1records/'),
    'the checkout of contract-minimal is a moving tag': (t) => t.replace(/(  contract-minimal:[\s\S]*?uses: actions\/checkout)@[0-9a-f]{40} # v4\.2\.2/, '$1@v4'),
    'contract-minimal takes any number of records': (t) => t.replace('if [ "${#added[@]}" -ne 1 ]; then', 'if [ "${#added[@]}" -gt 1 ]; then'),
    'contract-minimal judges against the tip of the base branch': (t) => t.replace(/(  contract-minimal:[\s\S]*?)base=\$\(git merge-base "origin\/\$BASE_REF" HEAD\)/, '$1base=$(git rev-parse "origin/$BASE_REF")'),
    'contract-minimal runs its judging step in a shell that always succeeds': (t) => t.replace(/(  contract-minimal:[\s\S]*?)shell: bash\n/, '$1shell: bash -c "bash {0} || true"\n'),
    'the word scan ignores its exit status': (t) => t.replace('          SCAN_QUIET=1 sh scripts/scan-public.sh', '          SCAN_QUIET=1 sh scripts/scan-public.sh || true'),
    'the push gate, general mode, is allowed to fail': (t) => t.replace('        run: sh scripts/push-gate.sh --mode general --all', '        continue-on-error: true\n        run: sh scripts/push-gate.sh --mode general --all'),
    'the push gate, words mode, ignores its exit status': (t) => t.replace('          exit "$rc"', '          exit 0'),
    'a checkout takes the ref of the pull request': (t) => t.replace('      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false', '      - uses: actions/checkout@v4\n        with:\n          ref: ${{ github.head_ref }}\n          persist-credentials: false'),
    'a third step reads the word list': (t) => t.replace('      - run: npm run check:fence', '      - run: npm run check:fence\n        env:\n          SCAN_WORDS: ${{ secrets.SCAN_WORDS }}'),
    'the job `checks` runs its gathering step in a shell that always succeeds': (t) => t.replace('      - name: Every job that the former checks job was split into succeeded\n', '      - name: Every job that the former checks job was split into succeeded\n        shell: bash -c "bash {0} || true"\n'),
    'the unit tests run in a shell that always succeeds': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit\n        shell: bash -c "bash {0} || true"\n'),
    'every command takes a shell that always succeeds (defaults at the top)': (t) => t.replace('permissions:\n  contents: read\n\njobs:', 'permissions:\n  contents: read\n\ndefaults:\n  run:\n    shell: bash -c "bash {0} || true"\n\njobs:'),
    'a job takes a working directory by its defaults': (t) => t.replace('  bin:\n    needs: plan\n', '  bin:\n    defaults:\n      run:\n        working-directory: docs\n    needs: plan\n'),
    'the frozen-tree step of v3-tree loses its bash (pipefail)': (t) => t.replace('        env:\n          BASE_REF: ${{ github.base_ref }}\n        shell: bash\n', '        env:\n          BASE_REF: ${{ github.base_ref }}\n'),
    'a checkout keeps the credentials': (t) => t.replace('      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false', '      - uses: actions/checkout@v4\n        with:\n          persist-credentials: true'),
    'the fork flag is fixed to true': (t) => t.replace('          IS_FORK: ${{ github.event.pull_request.head.repo.fork == true }}', '          IS_FORK: "true"'),
    'a job is given a name (the name of a required check is a name of a job)': (t) => t.replace('  framework:\n    needs: plan\n', '  framework:\n    name: checks\n    needs: plan\n').replace('  checks:\n    needs:', '  checks:\n    name: gathered\n    needs:'),
    'a job runs in a container': (t) => t.replace('  unit:\n    needs: plan\n', '  unit:\n    container: evil/x\n    needs: plan\n'),
    'a job runs on a runner of its own': (t) => t.replace('  unit:\n    needs: plan\n    if: github.event_name != \'schedule\' || needs.plan.outputs.run == \'true\'\n    runs-on: ubuntu-latest', '  unit:\n    needs: plan\n    if: github.event_name != \'schedule\' || needs.plan.outputs.run == \'true\'\n    runs-on: self-hosted'),
    'a job gives outputs that read every secret': (t) => t.replace('  bin:\n    needs: plan\n', '  bin:\n    outputs:\n      x: ${{ toJSON(secrets) }}\n    needs: plan\n'),
    'a job takes a matrix': (t) => t.replace('  checks:\n    needs:', '  checks:\n    strategy:\n      matrix:\n        x: [1]\n    needs:'),
    'setup-node is dropped from a part': (t) => t.replace(/(  bin:[\s\S]*?)      - uses: actions\/setup-node@v4\n        with:\n          node-version-file: .nvmrc\n/, '$1'),
    'a second checkout comes before the unit tests': (t) => t.replace('      - run: npm run test:unit\n', '      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false\n      - run: npm run test:unit\n'),
    'a step uses an unknown action': (t) => t.replace('      - run: npm run check:fence', '      - uses: evil/x@main\n      - run: npm run check:fence'),
    'a step reads the secrets by an index': (t) => t.replace('      - run: npm run check:fence', "      - run: npm run check:fence\n        env:\n          X: ${{ secrets['SCAN_WORDS'] }}"),
    'a step reads every secret': (t) => t.replace('      - run: npm run check:fence', '      - run: npm run check:fence\n        env:\n          X: ${{ toJSON(secrets) }}'),
    'a job other than plan holds a permission': (t) => t.replace('  bin:\n    needs: plan\n', '  bin:\n    permissions:\n      contents: write\n    needs: plan\n'),
    'the word list is read by the night': (t) => t.replace("        if: github.event_name != 'schedule'\n        env:\n          SCAN_WORDS", '        env:\n          SCAN_WORDS'),
    'the database job is not omitted with the other jobs of an omitted night': (t) => t.replace("  db:\n    needs: plan\n    if: github.event_name != 'schedule' || needs.plan.outputs.run == 'true'\n", '  db:\n'),
  };
  /**
   * The generic mutation: a text put into the body of a command, in ANY job and at ANY command of it (not a list of known ways out: the closed
   * table has to turn red for all of them). The four forms are the ones that make a failure not fail: `|| true` at the end, `set +e` and
   * `exit 0` at the start, and a line of any kind at the end.
   */
  const INSERTIONS = {
    '|| true at the end': { one: (v) => `${v} || true`, block: (lines) => [...lines.slice(0, -1), `${lines.at(-1)} || true`] },
    'set +e at the start': { one: (v) => `set +e; ${v}`, block: (lines) => ['set +e', ...lines] },
    'exit 0 at the start': { one: (v) => `exit 0; ${v}`, block: (lines) => ['exit 0', ...lines] },
    'another line at the end': { one: (v) => `${v}; echo extra`, block: (lines) => [...lines, 'echo extra'] },
  };
  /** The text with `insert` applied to the `n`th command (a `run`) of the job `id`; null when the job has no such command. */
  const inserted = (text, id, n, insert) => {
    const lines = text.split('\n');
    let job = null;
    let seen = -1;
    for (let i = 0; i < lines.length; i += 1) {
      const j = /^ {2}([a-z0-9-]+):$/.exec(lines[i]);
      if (j) job = j[1];
      const m = job === id ? /^( *)(?:- )?run: (.*)$/.exec(lines[i]) : null;
      if (!m) continue;
      seen += 1;
      if (seen !== n) continue;
      const keyIndent = lines[i].indexOf('run:');
      if (m[2] !== '|') { lines[i] = `${lines[i].slice(0, lines[i].indexOf('run: ') + 5)}${insert.one(m[2])}`; return lines.join('\n'); }
      let end = i + 1;
      while (end < lines.length && (lines[end].trim() === '' || lines[end].length - lines[end].trimStart().length > keyIndent)) end += 1;
      while (lines[end - 1].trim() === '') end -= 1;
      const pad = ' '.repeat(keyIndent + 2);
      const body = insert.block(lines.slice(i + 1, end).map((l) => l.slice(pad.length))).map((l) => (l === '' ? l : pad + l));
      lines.splice(i + 1, end - i - 1, ...body);
      return lines.join('\n');
    }
    return null;
  };
  for (const id of ['plan', 'secrets', 'checks', 'v3-tree', 'contract-minimal', 'db', 'full', 'finish', ...SPLIT_JOBS]) {
    for (const [what, insert] of Object.entries(INSERTIONS)) {
      it(`a finding when: ${what} is put into any command of the job \`${id}\``, () => {
        const text = real('ci.yml');
        let n = 0;
        for (; ; n += 1) {
          const mutated = inserted(text, id, n, insert);
          if (mutated === null) break;
          assert.notEqual(mutated, text, `${id} ${n}`);
          assert.notDeepEqual(ciFindings(mutated), [], `${what}, command ${n} of ${id}`);
        }
        assert.ok(n > 0, `${id} has no command`);
      });
    }
  }

  /** The text with the line `from` of the job `id` (the first line of it that is exactly `from`) replaced by `to` (null: dropped). */
  const inJob = (text, id, from, to) => {
    const lines = text.split('\n');
    let job = null;
    for (let i = 0; i < lines.length; i += 1) {
      const j = /^ {2}([a-z0-9-]+):$/.exec(lines[i]);
      if (j) job = j[1];
      if (job === id && lines[i].replace(/ +#.*$/, '') === from) {
        if (to === null) lines.splice(i, 1); else lines[i] = to;
        return lines.join('\n');
      }
    }
    return null;
  };
  for (const [id, minutes] of Object.entries(ALLOWED_TIMEOUTS)) {
    for (const [what, to] of [['is dropped', null], ['is 1', '    timeout-minutes: 1'], ['is an expression', '    timeout-minutes: ${{ 1 }}'], ['is longer', `    timeout-minutes: ${Number(minutes) + 1}`]]) {
      it(`a finding when: the timeout of the job \`${id}\` ${what}`, () => {
        const text = real('ci.yml');
        const mutated = inJob(text, id, `    timeout-minutes: ${minutes}`, to);
        assert.ok(mutated !== null && mutated !== text, `${id} has no such line`);
        assert.notDeepEqual(ciFindings(mutated), [], `${what}, ${id}`);
      });
    }
  }
  for (const [id, pins] of Object.entries(ALLOWED_PINS)) {
    for (const [kind, value] of Object.entries(pins)) {
      for (const [what, to] of [['another version tag', `${value.split('@')[0]}@v3`], ['another commit', `${value.split('@')[0]}@${'a'.repeat(40)}`], ['the other form of the pin', value.endsWith('@v4') ? `${value.split('@')[0]}@${'b'.repeat(40)}` : `${value.split('@')[0]}@v4`]]) {
        it(`a finding when: ${kind} of the job \`${id}\` is ${what}`, () => {
          const text = real('ci.yml');
          const mutated = inJob(text, id, `      - uses: ${value}`, `      - uses: ${to}`);
          assert.ok(mutated !== null && mutated !== text, `${id} has no such line`);
          assert.notDeepEqual(ciFindings(mutated), [], `${what}, ${kind}, ${id}`);
        });
      }
    }
  }

  /** The reader of the file reads it as a real YAML parser does, or does not read it: a character that a parser takes for a line break, a space, or a quote. */
  const reading = {
    'a comment holds U+2028 and a key follows it on the same physical line': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit\n        # note\u2028        continue-on-error: true\n'),
    'a comment holds U+0085 and a key follows it': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit\n        # note\u0085        continue-on-error: true\n'),
    'a comment holds U+2028 and the job gets a continue-on-error': (t) => t.replace('  unit:\n', '  unit:\n    # note\u2028    continue-on-error: true\n'),
    'a single-quoted command holds a space and a comment mark and a background `&`': (t) => t.replace('      - run: npm run test:unit\n', "      - run: 'npm run test:unit& # x'\n"),
    'a double-quoted command holds a comment mark that ends it in an other reader': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\" #\\" || true"\n'),
    'a line continues with U+00A0 before a comment mark': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit\n        \u00a0# || true\n'),
    'a command ends with U+00A0 and a comment mark': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit \u00a0# || true\n'),
    'a carriage return ends a line': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit\r        continue-on-error: true\n'),
    'a double-quoted command ends with \\u00a0 (trim() drops it, bash keeps it)': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\u00a0"\n'),
    'a double-quoted command ends with \\ufeff': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\ufeff"\n'),
    'a double-quoted command ends with \\u2028': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\u2028"\n'),
    'a double-quoted command ends with \\r': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\r"\n'),
    'a double-quoted command ends with \\f': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\f"\n'),
    'a double-quoted command ends with \\u000b': (t) => t.replace('      - run: npm run test:unit\n', '      - run: "npm run test:unit\\u000b"\n'),
    'a tab is an indent': (t) => t.replace('      - run: npm run test:unit\n', '      - run: npm run test:unit\n\t# x\n'),
  };
  for (const [what, mutate] of Object.entries(reading)) {
    it(`a finding when: ${what}`, () => {
      const text = real('ci.yml');
      const mutated = mutate(text);
      assert.notEqual(mutated, text, what);
      assert.notDeepEqual(ciFindings(mutated), [], what);
    });
  }

  /**
   * The text of a command is compared to the table first, so a change of it is red before anything runs. These changes are put through the
   * behaviour alone (the comparison of the commands is off): the runs of the three deciding steps have to turn red for what they decide
   * by themselves, so that the behaviour is a guard of its own and not a rest of the comparison.
   */
  const behaviour = {
    ...Object.fromEntries(Object.entries(mutations).filter(([k]) => [
      'the job `checks` reads a skipped job as a pass on every event', 'the job `checks` does not look at the result of the deciding job', 'a needed full that was skipped is read as a pass',
      'an undecided full is read as not needed', 'the tags are not fetched again before they are read', 'a failure to read the tags is read as "no full needed"',
      'the full stage is asked for when the tag is there', 'any tag at all is read as the tag of the version', 'a tag that begins with the version is read as the tag of the version',
      'a tag of the same minor version is read as the tag of the version', 'the tag of the version is a fixed one', 'the prerelease of the version is dropped before the tag is looked up',
      'the night reads every conclusion but failure and cancelled as a success', 'the job `checks` is green on a push to dev (it reads GITHUB_REF)', 'the job `finish` is green on a push to dev (it reads GITHUB_REF)',
      'the job `checks` is green on the runner (it reads GITHUB_ACTIONS)', 'the job `finish` is green on the runner (it reads GITHUB_ACTIONS)',
      'the job `checks` is green on the runner (it reads ImageOS, by a name that is mixed case)', 'the job `finish` is green on the runner (it asks whether GITHUB_RUN_ID is set)',
      'the job `checks` is green on the runner (it asks printenv)', 'the job `checks` is green on the runner (it reads a variable by a name that is built)',
      'the deciding step reads the version of the tip of dev and not of its commit',
      'the deciding step asks for nothing when there is an actor (it reads GITHUB_ACTOR)', 'a pull request asks for the full stage', 'the night omits a commit without reading the conclusion of the last run',
      'the night counts a push as the last run', 'the night reads an unreadable history as the same commit', 'the night omits a commit when any earlier run of it succeeded',
      'the night asks only for the runs that succeeded',
      'the night skips the run that has not finished and takes the one before it', 'the night counts the runs after the current one',
    ].includes(k))),
    'the job `checks` ends green at its start': (t) => inJob(t, 'checks', '          if [ "$PLAN" != success ]; then', '          exit 0\n          if [ "$PLAN" != success ]; then'),
    'the job `finish` ends green at its start': (t) => inJob(t, 'finish', '          if [ "$PLAN" != success ]; then', '          exit 0\n          if [ "$PLAN" != success ]; then'),
    'the deciding step ends at its start with no output': (t) => inJob(t, 'plan', '          run=true', '          exit 0\n          run=true'),
    'the job `checks` leaves the last part out of its pairs': (t) => t.replace(' "spec-tools-heavy=$SPEC_TOOLS_HEAVY"', ''),
    'the job `finish` reads the result of nothing (a want that is always met)': (t) => t.replace('if [ "$RESULT" != "$want" ]; then', 'if [ "$want" != "$want" ]; then'),
    'the job `checks` takes the failing pair as a pass': (t) => t.replace('            bad=1\n', '            bad=0\n'),
  };
  for (const [what, mutate] of Object.entries(behaviour)) {
    it(`a finding of the behaviour alone when: ${what}`, () => {
      const text = real('ci.yml');
      const mutated = mutate(text);
      assert.ok(mutated !== null && mutated !== text, `the mutation did not change ci.yml: ${what}`);
      assert.notDeepEqual(ciFindings(mutated, { behaviourOnly: true }), [], what);
    });
  }

  for (const [what, mutate] of Object.entries(mutations)) {
    it(`a finding when: ${what}`, () => {
      const text = real('ci.yml');
      const mutated = mutate(text);
      assert.notEqual(mutated, text, `the mutation did not change ci.yml: ${what}`);
      assert.notDeepEqual(ciFindings(mutated), [], what);
    });
  }
});

// ---- the frozen-tree step of v3-tree, run in bash on a real git tree (ST-112) ----

/** The step is run in bash on a git tree: a closed case is [the files that the head commit adds or changes, whether the step is red (1) or green (0), a text of its output]; the base ref is `origin/base`. */
describe('ci.yml: the frozen-tree step of v3-tree, run on git trees', () => {
  const fix = 'frozen-security-fix';
  const lock = 'docs/package-lock.json';
  const odd = '$(touch${IFS}PWNED) x';
  const rec = (id, kind) => `${JSON.stringify({ record: 1, id, kind, unit: id, rounds: [] })}\n`;
  const one = { 'records/ST-900.json': rec('ST-900', fix), [lock]: '{}\n' };
  const none = 'arch frozen: 0 frozen path(s)';
  const red = `frozen ${lock}`;
  const stepBody = () => {
    const lines = real('ci.yml').split('\n');
    const at = lines.indexOf('      - name: No changed path is of a frozen tree');
    const from = lines.indexOf('        run: |', at);
    assert.ok(at >= 0 && from >= 0, 'the step is not read');
    const body = [];
    for (const l of lines.slice(from + 1)) {
      if (l !== '' && !l.startsWith('          ')) break;
      body.push(l.slice(10));
    }
    return body.join('\n');
  };
  // git reads nothing of the caller: every GIT_ variable is dropped (GIT_DIR and the like would make it commit to the real repository), and no user or system config is read
  const cleanEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  const sandbox = (fn) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'st112-'));
    try {
      const repo = path.join(dir, 'r');
      const env = { ...cleanEnv, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't', RUNNER_TEMP: dir };
      const sh = (cmd, args, more = {}) => {
        const r = spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', env: { ...env, ...more } });
        if (r.error || r.status === null) throw r.error ?? new Error('signal');
        return r;
      };
      const git = (...a) => {
        const r = sh('git', a);
        assert.equal(r.status, 0, `git ${a[0]}: ${r.stderr}`);
        return r.stdout.trim();
      };
      const top = execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd: repoRoot, encoding: 'utf8', env: cleanEnv }).trim();
      const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repoRoot, encoding: 'utf8', env: cleanEnv }).trim();
      execFileSync('git', ['clone', '-q', top, repo], { env: cleanEnv });
      git('checkout', '-q', '--detach', head);
      symlinkSync(path.join(top, 'node_modules'), path.join(repo, 'node_modules'));
      const put = (files, msg) => {
        for (const [p, t] of Object.entries(files)) {
          mkdirSync(path.join(repo, path.dirname(p)), { recursive: true });
          writeFileSync(path.join(repo, p), t);
        }
        git('add', '-A', '--', ...Object.keys(files));
        return commit(msg);
      };
      const commit = (msg) => {
        git('-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '-m', msg);
        return git('rev-parse', 'HEAD');
      };
      const drop = (paths, msg) => {
        git('rm', '-q', '--', ...paths);
        return commit(msg);
      };
      const move = (from, to, msg) => {
        mkdirSync(path.join(repo, path.dirname(to)), { recursive: true });
        git('mv', from, to);
        return commit(msg);
      };
      const base = put({ 'records/ST-901.json': rec('ST-901', fix) }, 'base');
      git('update-ref', 'refs/remotes/origin/base', base);
      return fn({ dir, repo, sh, git, put, drop, move, base });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };
  const run = (box, files, ref, more = {}) => {
    box.git('checkout', '-q', '--detach', box.base);
    box.put(files, 'case');
    return runStep(box, ref, more);
  };
  const runStep = (box, ref, more = {}) => {
    const r = box.sh('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', stepBody()], { BASE_REF: ref, ...more });
    const made = existsSync(path.join(box.repo, 'PWNED')) || existsSync(path.join(box.dir, 'PWNED'));
    return { r, made };
  };
  const closedCases = {
    'a tree that adds no record': [{ [lock]: '{}\n' }, 1, red],
    'a record of an other kind': [{ 'records/ST-900.json': rec('ST-900', 'stopper'), [lock]: '{}\n' }, 1, red],
    'two added records': [{ ...one, 'records/ST-902.json': rec('ST-902', fix) }, 1, red],
    'a record of the base that is only changed': [{ 'records/ST-901.json': `${rec('ST-901', fix)}\n`, [lock]: '{}\n' }, 1, red],
    'an added record that is not JSON': [{ 'records/ST-900.json': '{', [lock]: '{}\n' }, 1, red],
    'an added record and no frozen path': [{ 'records/ST-900.json': rec('ST-900', fix), 'docs/known-gaps.md': 'x\n' }, 0, none],
    'no record and no frozen path': [{ 'docs/known-gaps.md': 'x\n' }, 0, none],
  };

  it('opens for exactly one added record of kind frozen-security-fix', () => {
    sandbox((box) => {
      const { r, made } = run(box, one, 'base');
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.ok(r.stdout.includes(none) && !made);
    });
  });

  for (const [what, [files, red1, text]] of Object.entries(closedCases)) {
    it(`does not open for ${what}`, () => {
      sandbox((box) => {
        const { r, made } = run(box, files, 'base');
        assert.equal(r.status !== 0, red1 === 1, r.stdout + r.stderr);
        assert.ok(r.stdout.includes(text) && !made);
      });
    });
  }

  it('is red when the base ref is missing, even with a record that opens', () => {
    sandbox((box) => {
      const { r } = run(box, one, 'missing');
      assert.notEqual(r.status, 0);
    });
  });

  it('takes a name with a command substitution and a space as data, in records/ and outside it', () => {
    sandbox((box) => {
      const inside = run(box, { [`records/${odd}.json`]: rec('ST-900', fix), [lock]: '{}\n' }, 'base');
      assert.notEqual(inside.r.status, 0);
      assert.ok(inside.r.stdout.includes(red) && !inside.made);
      const outside = run(box, { ...one, [`docs/handoffs/${odd}.md`]: 'x\n' }, 'base');
      assert.equal(outside.r.status, 0, outside.r.stdout + outside.r.stderr);
      assert.ok(outside.r.stdout.includes(none) && !outside.made);
    });
  });

  const afterBase = (box, build) => {
    box.git('checkout', '-q', '--detach', box.base);
    build();
  };
  const verdict = (box, ref, want, text) => {
    const { r, made } = runStep(box, ref);
    assert.equal(r.status, want, r.stdout + r.stderr);
    assert.ok(r.stdout.includes(text) && !made);
  };

  it('is green when the base ref moved on and a frozen path changed there (the pull request changed none)', () => {
    sandbox((box) => {
      box.git('checkout', '-q', '--detach', box.base);
      const moved = box.put({ [lock]: 'base side\n' }, 'the base moves on');
      box.git('update-ref', 'refs/remotes/origin/moved', moved);
      afterBase(box, () => box.put({ 'docs/known-gaps.md': 'x\n' }, 'the pull request'));
      verdict(box, 'moved', 0, none);
    });
  });

  it('does not open for a record that a later commit removed, and is red on a frozen path', () => {
    sandbox((box) => {
      afterBase(box, () => {
        box.put(one, 'adds the record');
        box.drop(['records/ST-900.json'], 'removes it');
      });
      verdict(box, 'base', 1, red);
    });
  });

  it('is green with no record when the pull request changes no frozen path, after a record was added and removed', () => {
    sandbox((box) => {
      afterBase(box, () => {
        box.put({ 'records/ST-900.json': rec('ST-900', fix), 'docs/known-gaps.md': 'x\n' }, 'adds the record');
        box.drop(['records/ST-900.json'], 'removes it');
      });
      verdict(box, 'base', 0, none);
    });
  });

  // the record is decided by the tree of the head against the merge base, not by what the history added on the way
  it('opens for a record added with another that a later commit removed (the head adds one)', () => {
    sandbox((box) => {
      afterBase(box, () => {
        box.put({ 'records/ST-900.json': rec('ST-900', fix), 'records/ST-902.json': rec('ST-902', fix) }, 'adds two records');
        box.drop(['records/ST-902.json'], 'removes one');
        box.put({ [lock]: '{}\n' }, 'changes a frozen path');
      });
      verdict(box, 'base', 0, none);
    });
  });

  it('is red for a record of the base that was removed and put back changed (the head adds none)', () => {
    sandbox((box) => {
      afterBase(box, () => {
        box.drop(['records/ST-901.json'], 'removes the record of the base');
        box.put({ 'records/ST-901.json': `${rec('ST-901', fix)}\n` }, 'puts it back, changed');
        box.put({ [lock]: '{}\n' }, 'changes a frozen path');
      });
      verdict(box, 'base', 1, red);
    });
  });

  it('is red for a record of the base renamed, with one more record added (the head adds two)', () => {
    sandbox((box) => {
      afterBase(box, () => {
        box.move('records/ST-901.json', 'records/ST-902.json', 'renames the record of the base');
        box.put({ 'records/ST-900.json': rec('ST-900', fix), [lock]: '{}\n' }, 'adds a record and changes a frozen path');
      });
      verdict(box, 'base', 1, red);
    });
  });

  it('is red for a deleted frozen path, and opens for it when the one record that opens is added', () => {
    sandbox((box) => {
      afterBase(box, () => box.drop([lock], 'deletes it'));
      verdict(box, 'base', 1, red);
      afterBase(box, () => {
        box.put({ 'records/ST-900.json': rec('ST-900', fix) }, 'adds the record');
        box.drop([lock], 'deletes it');
      });
      verdict(box, 'base', 0, none);
    });
  });

  it('is red for a frozen path renamed to an unfrozen place (the old path is a change), and opens with the record', () => {
    sandbox((box) => {
      const to = 'docs/handoffs/moved.json';
      afterBase(box, () => box.move(lock, to, 'moves it'));
      verdict(box, 'base', 1, red);
      afterBase(box, () => {
        box.put({ 'records/ST-900.json': rec('ST-900', fix) }, 'adds the record');
        box.move(lock, to, 'moves it');
      });
      verdict(box, 'base', 0, none);
    });
  });

  // the records are read against the merge base, not against the tip of the base ref: a record of the merge base that the base ref removed since still counts as the base's own
  it('is red on a frozen path when the base ref removed a record of the merge base (the pull request adds no record)', () => {
    sandbox((box) => {
      box.git('checkout', '-q', '--detach', box.base);
      const moved = box.drop(['records/ST-901.json'], 'the base removes the record');
      box.git('update-ref', 'refs/remotes/origin/moved', moved);
      afterBase(box, () => box.put({ [lock]: '{}\n' }, 'the pull request'));
      verdict(box, 'moved', 1, red);
    });
  });

  // every name goes to the command as one word and as data: a glob, a space or a `--` in a name changes nothing
  it('takes a record named with a glob as data: it does not open as the record of the base it would expand to', () => {
    sandbox((box) => {
      const { r, made } = run(box, { 'records/[S]T-901.json': rec('ST-901', fix), [lock]: '{}\n' }, 'base');
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.ok(r.stdout.includes(red) && !made);
    });
  });

  it('takes a record named with a space and `--` as data', () => {
    sandbox((box) => {
      const { r, made } = run(box, { 'records/ST-901.json -- x.json': rec('ST-901', fix), [lock]: '{}\n' }, 'base');
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.ok(r.stdout.includes(red) && !made);
    });
  });

  it('takes a changed path named with a glob as data: it is not read as the allowed path it would expand to', () => {
    sandbox((box) => {
      const { r, made } = run(box, { 'docs/handoffs/ST-112.md': 'x\n', '[d]ocs/handoffs/ST-112.md': 'x\n' }, 'base');
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.ok(r.stdout.includes('frozen [d]ocs/handoffs/ST-112.md') && !made);
    });
  });

  // more than 1000 changed paths are handed over in batches of 1000: a frozen path in the first batch only, or in the second only, is red without the record and green with it
  const many = (n, dir) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`${dir}/f${String(i).padStart(4, '0')}.md`, 'x\n']));
  const batches = {
    'the first batch only': { ...many(1000, 'docs/rules/zz-bulk'), [lock]: '{}\n' },
    'the second batch only': { ...many(1000, 'docs/handoffs/bulk'), [lock]: '{}\n' },
  };
  for (const [what, files] of Object.entries(batches)) {
    it(`with more than 1000 changed paths, a frozen path in ${what} is red without a record and green with the one that opens`, () => {
      sandbox((box) => {
        // the bulk itself is in the allowed places: without the frozen path, every batch is green
        afterBase(box, () => box.put(Object.fromEntries(Object.entries(files).filter(([p]) => p !== lock)), 'the bulk only'));
        verdict(box, 'base', 0, none);
        afterBase(box, () => box.put(files, 'many'));
        verdict(box, 'base', 1, red);
        afterBase(box, () => box.put({ ...files, 'records/ST-900.json': rec('ST-900', fix) }, 'many with the record'));
        verdict(box, 'base', 0, none);
      });
    });
  }

  // a git that fails at its k-th call (the calls of merge-base pass): the step is red at every k, on a tree with a frozen path and on one without
  const failing = { 'a record that opens and a frozen path': one, 'a record that opens and no frozen path': { 'records/ST-900.json': rec('ST-900', fix), 'docs/known-gaps.md': 'x\n' } };
  for (const [what, files] of Object.entries(failing)) {
    it(`is red whenever one git call fails: ${what}`, () => {
      sandbox((box) => {
        const realGit = box.sh('bash', ['-c', 'command -v git']).stdout.trim();
        assert.ok(realGit.startsWith('/'));
        mkdirSync(path.join(box.dir, 'bin'));
        const calls = path.join(box.dir, 'calls');
        writeFileSync(path.join(box.dir, 'bin/git'), `#!/bin/bash\nfor a in "$@"; do if [ "$a" = merge-base ]; then exec "${realGit}" "$@"; fi; done\nn=1\nwhile ! ( set -C; : > "${calls}/$n" ) 2> /dev/null; do n=$((n+1)); if [ "$n" -gt 99 ]; then exit 99; fi; done\nif [ "$n" = "$FAIL_AT" ]; then exit 128; fi\nexec "${realGit}" "$@"\n`, { mode: 0o755 });
        const shimmed = (k) => {
          rmSync(calls, { recursive: true, force: true });
          mkdirSync(calls);
          return run(box, files, 'base', { PATH: `${path.join(box.dir, 'bin')}:${process.env.PATH}`, FAIL_AT: String(k) }).r;
        };
        const clean = shimmed(0);
        assert.equal(clean.status, 0, clean.stdout + clean.stderr);
        const total = readdirSync(calls).length;
        assert.ok(total >= 1);
        for (let k = 1; k <= total; k++) assert.notEqual(shimmed(k).status, 0, `the call ${k} of ${total} failed and the step was green`);
      });
    });
  }
});

describe('ci.yml: the night runs every red fixture of the gate through the gate command line, on the real configuration (the step of v3-tree)', () => {
  const FIXTURES = 'tools/gate/fixtures';
  const step = () => {
    const found = parseCi(real('ci.yml'))['jobs']['v3-tree'].steps.filter((st) => st.run?.includes(FIXTURES) && st.if === "github.event_name == 'schedule'");
    assert.equal(found.length, 1, 'v3-tree has not one step of the night that runs the fixtures');
    assert.equal(found[0].shell, 'bash');
    assert.ok(!('working-directory' in found[0]) && !('env' in found[0]) && !('continue-on-error' in found[0]), 'the step has a working directory, an env or a continue-on-error');
    assert.ok(!found[0].run.includes('${{'), 'the step holds an expression');
    return found[0].run;
  };
  const names = (dir) => readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const expectedOf = (tree, name) => JSON.parse(readFileSync(path.join(tree, FIXTURES, name, 'expected.json'), 'utf8'));
  const putExpected = (tree, name, value) => writeFileSync(path.join(tree, FIXTURES, name, 'expected.json'), typeof value === 'string' ? value : JSON.stringify(value));

  /** A copy of the tree of the step's reach: the fixtures are copied (a case changes them), everything else is a link to this repository's file. */
  const makeTree = () => {
    const tree = mkdtempSync(path.join(ROOT, 't'));
    const link = (rel, skip) => {
      mkdirSync(path.join(tree, rel), { recursive: true });
      for (const n of readdirSync(path.join(repoRoot, rel))) {
        if (skip.includes(n)) continue;
        symlinkSync(path.join(repoRoot, rel, n), path.join(tree, rel, n));
      }
    };
    link('.', ['tools', 'node_modules', '.git']);
    link('tools', ['gate']);
    link('tools/gate', ['fixtures']);
    symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tree, 'node_modules'));
    cpSync(path.join(repoRoot, FIXTURES), path.join(tree, FIXTURES), { recursive: true });
    return tree;
  };
  const runStep = (tree) => spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', step()], { cwd: tree, encoding: 'utf8', env: { ...process.env, RUNNER_TEMP: tree } });
  const red = (tree) => names(path.join(tree, FIXTURES)).filter((n) => expectedOf(tree, n).exit === 1);

  it('succeeds on the real tree', () => {
    const tree = makeTree();
    const r = runStep(tree);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(red(tree).length > 0);
  });

  it('fails when a red fixture gives green (the input of the legal change put in the place of the illegal one)', () => {
    const tree = makeTree();
    cpSync(path.join(tree, FIXTURES, 'contract-legal/input.json'), path.join(tree, FIXTURES, 'contract-illegal/input.json'));
    assert.equal(runStep(tree).status, 1);
  });

  it('fails when one expected finding is not named by the output, whichever of its rule and its path is wrong', () => {
    const tree = makeTree();
    const n = red(tree).find((x) => !x.startsWith('contract-'));
    const e = expectedOf(tree, n);
    const f = e.findings[0];
    for (const extra of [{ rule: 'st118-absent', path: f.path }, { rule: f.rule, path: 'st118/absent' }]) {
      putExpected(tree, n, { ...e, findings: [...e.findings, extra] });
      assert.equal(runStep(tree).status, 1, `${n}: ${extra.rule} ${extra.path}`);
      putExpected(tree, n, e);
    }
  });

  it('fails when the gate prints every expected finding but does not exit 1 (a fake command line that exits 0, and one that exits 2)', () => {
    for (const code of [0, 2]) {
      const tree = makeTree();
      // `tools/gate/src` is a link to this repository's directory: the copy is made so that only the copy gets the fake
      rmSync(path.join(tree, 'tools/gate/src'));
      cpSync(path.join(repoRoot, 'tools/gate/src'), path.join(tree, 'tools/gate/src'), { recursive: true });
      writeFileSync(path.join(tree, 'tools/gate/src/cli.ts'), [
        'import { readFileSync } from "node:fs";',
        'const e = JSON.parse(readFileSync(process.argv[3].replace(/input\\.json$/, "expected.json"), "utf8"));',
        'for (const f of e.findings ?? []) console.log(f.rule + " " + f.path + ": fake");',
        `process.exit(${code});`,
        '',
      ].join('\n'));
      assert.equal(runStep(tree).status, 1, `exit ${code}`);
    }
  });

  it('fails when there is no red fixture', () => {
    const tree = makeTree();
    for (const n of red(tree)) putExpected(tree, n, { ...expectedOf(tree, n), exit: 0 });
    assert.equal(runStep(tree).status, 1);
  });

  it('fails when a directory has no expected.json', () => {
    const tree = makeTree();
    rmSync(path.join(tree, FIXTURES, red(tree)[0], 'expected.json'));
    assert.equal(runStep(tree).status, 1);
  });

  it('fails when an expected.json is not JSON', () => {
    const tree = makeTree();
    putExpected(tree, red(tree)[0], '{');
    assert.equal(runStep(tree).status, 1);
  });

  it('runs a fixture that is added, with no change of the step (and fails for it)', () => {
    const tree = makeTree();
    const n = red(tree).find((x) => !x.startsWith('contract-'));
    cpSync(path.join(tree, FIXTURES, n), path.join(tree, FIXTURES, 'st118-added'), { recursive: true });
    assert.equal(runStep(tree).status, 0);
    putExpected(tree, 'st118-added', { ...expectedOf(tree, n), findings: [...expectedOf(tree, n).findings, { rule: 'st118-absent', path: 'st118/absent' }] });
    assert.equal(runStep(tree).status, 1);
  });

  it('reads the configuration of the tree: it fails when one of the files that the commands read is not there', () => {
    for (const c of ['architecture.json', 'arch/v3/rider-paths.json', 'arch/v3/interfaces.md', 'bindings.yaml', 'basis-paths.tsv', 'tools/gate/ai-tool-config.tsv', 'tools/gate/fixtures/carry-moves.json']) {
      const tree = makeTree();
      // `arch` is a link to this repository's directory: the copy is made so that only the copy loses the file
      if (c.startsWith('arch/')) {
        rmSync(path.join(tree, 'arch'));
        cpSync(path.join(repoRoot, 'arch'), path.join(tree, 'arch'), { recursive: true });
      }
      rmSync(path.join(tree, c));
      assert.equal(runStep(tree).status, 1, c);
    }
  });
});

// ---- the job contract-minimal, its two steps run in bash on a toy project of two modules (S0-2b-R2) ----

/**
 * The toy is made from strings in a directory of its own: module `m` is the place of the contract, module `d` depends on it, `d/src/use.ts` calls `size` of `m`.
 * The real tool (`tools/`) and the real `node_modules` are linked into it, so the step runs the real `contract-minimal` on a real git history. The head
 * of a case is a commit on the base; `moved` is a later commit of the base branch (a change of `d/src/other.ts`, which the pull request does not touch).
 */
describe('ci.yml: the job contract-minimal, run on a toy project', () => {
  const compilerOptions = { module: 'NodeNext', moduleResolution: 'NodeNext', target: 'ES2023', strict: true, allowImportingTsExtensions: true, skipLibCheck: true, composite: true, emitDeclarationOnly: true };
  const project = (name, references) => JSON.stringify({ compilerOptions: { ...compilerOptions, outDir: `../.build/${name}`, tsBuildInfoFile: `../.build/${name}/tsconfig.tsbuildinfo` }, include: ['src'], references: references.map((p) => ({ path: `../${p}` })) });
  const BASE = {
    'architecture.json': JSON.stringify({ tree: { modules: [{ name: 'm', dir: 'm', imports: [] }, { name: 'd', dir: 'd', imports: ['m'] }] } }),
    'tsconfig.json': JSON.stringify({ files: [], references: [{ path: 'm' }, { path: 'd' }] }),
    'm/tsconfig.json': project('m', []),
    'd/tsconfig.json': project('d', ['m']),
    'm/src/index.ts': 'export const size = (text: string): number => text.length;\n',
    'd/src/use.ts': 'import { size } from "../../m/src/index.ts";\nexport const used: number = size("abc");\n',
    'd/src/other.ts': 'export const other = 1;\n',
  };
  const M_CHANGE = { 'm/src/index.ts': 'export const size = (text: string, pad: number): number => text.length + pad;\n' };
  const USE_FOLLOWS = { 'd/src/use.ts': 'import { size } from "../../m/src/index.ts";\nexport const used: number = size("abc", 0);\n' };
  const FREE_CHANGE = { 'd/src/other.ts': 'export const other = 2;\n' };
  const MOVED = { 'd/src/other.ts': 'export const other = 3;\n' };
  const record = (id, kind, place) => `${JSON.stringify({ record: 1, id, ...(kind === undefined ? {} : { kind }), ...(place === undefined ? {} : { place }), unit: id, rounds: [] })}\n`;
  const CONTRACT = { 'records/S0-9.json': record('S0-9', 'contract', 'm') };
  const GREEN = 'contract-minimal: green';

  const stepBody = (name) => {
    const lines = real('ci.yml').split('\n');
    const at = lines.indexOf(`      - name: ${name}`);
    assert.ok(at >= 0, `the step ${name} is not read`);
    const from = lines.findIndex((l, i) => i > at && (l.startsWith('        run: |') || l.startsWith('        run: ')));
    assert.ok(from >= 0, 'the step has no command');
    if (!lines[from].startsWith('        run: |')) return lines[from].slice('        run: '.length);
    const body = [];
    for (const l of lines.slice(from + 1)) {
      if (l !== '' && !l.startsWith('          ')) break;
      body.push(l.slice(10));
    }
    return body.join('\n');
  };
  const DETACH = () => stepBody('Check out the head commit of the pull request');
  const JUDGE = () => stepBody('A contract change has no changed dependent file that needs no change of the contract');

  const cleanEnv = { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_'))), GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
  /** A case: the files of the head commit over the base, the files of a later commit of the base branch (or none), the checkout at the start (the merge commit of the two, or the head). Returns [status of the two steps, output]. */
  const run = ({ head, moved, merge = false }) => {
    const dir = mkdtempSync(path.join(tmpdir(), 'cm-'));
    try {
      const repo = path.join(dir, 'r');
      mkdirSync(repo);
      const env = { ...cleanEnv, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't', RUNNER_TEMP: dir };
      const sh = (cmd, args, more = {}) => {
        const r = spawnSync(cmd, args, { cwd: repo, encoding: 'utf8', env: { ...env, ...more } });
        if (r.error || r.status === null) throw r.error ?? new Error('signal');
        return r;
      };
      const git = (...a) => {
        const r = sh('git', a);
        assert.equal(r.status, 0, `git ${a[0]}: ${r.stderr}`);
        return r.stdout.trim();
      };
      const put = (files, msg) => {
        for (const [p, text] of Object.entries(files)) {
          mkdirSync(path.join(repo, path.dirname(p)), { recursive: true });
          writeFileSync(path.join(repo, p), text);
        }
        git('add', '-A', '--', ...Object.keys(files));
        git('-c', 'commit.gpgsign=false', 'commit', '-q', '--no-verify', '-m', msg);
        return git('rev-parse', 'HEAD');
      };
      git('init', '-q', '-b', 'base');
      symlinkSync(path.join(repoRoot, 'tools'), path.join(repo, 'tools'));
      symlinkSync(path.join(repoRoot, 'node_modules'), path.join(repo, 'node_modules'));
      writeFileSync(path.join(repo, '.git', 'info', 'exclude'), 'tools\nnode_modules\n');
      const base = put(BASE, 'base');
      let tip = base;
      git('checkout', '-q', '-b', 'topic');
      const headSha = Object.keys(head).length === 0 ? base : put(head, 'head');
      if (moved !== undefined) {
        git('checkout', '-q', 'base');
        tip = put(moved, 'moved');
      }
      git('update-ref', 'refs/remotes/origin/base', tip);
      let start = headSha;
      if (merge) {
        git('checkout', '-q', '--detach', headSha);
        git('-c', 'commit.gpgsign=false', 'merge', '-q', '--no-ff', '--no-edit', tip);
        start = git('rev-parse', 'HEAD');
      }
      git('checkout', '-q', '--detach', start);
      const envs = { BASE_REF: 'base', HEAD_SHA: headSha };
      const d = sh('bash', ['--noprofile', '--norc', '-e', '-c', DETACH()], envs);
      assert.equal(d.status, 0, `the checkout step: ${d.stderr}`);
      assert.equal(git('rev-parse', 'HEAD'), headSha, 'the step checks out the head commit of the pull request');
      const r = sh('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', JUDGE()], envs);
      return [r.status, `${r.stdout}${r.stderr}`];
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  const greenHead = { ...M_CHANGE, ...USE_FOLLOWS, ...CONTRACT };
  it('is green for a contract change whose dependent follows it', () => {
    const [status, out] = run({ head: greenHead });
    assert.equal(status, 0, out);
    assert.ok(out.includes(GREEN), out);
  });
  it('is green when the module of the place is the part of a place before the slash', () => {
    const [status, out] = run({ head: { ...M_CHANGE, ...USE_FOLLOWS, 'records/S0-9.json': record('S0-9', 'contract', 'm/unit') } });
    assert.equal(status, 0, out);
  });
  it('is red, and names the file, for a changed dependent file that the build reports no diagnostic for', () => {
    const [status, out] = run({ head: { ...greenHead, ...FREE_CHANGE } });
    assert.equal(status, 1, out);
    assert.ok(out.includes('dependent-compiles d/src/other.ts'), out);
  });
  it('is green for a pull request whose base branch moved on after it (the merge base is the base, not the tip)', () => {
    const [status, out] = run({ head: greenHead, moved: MOVED });
    assert.equal(status, 0, out);
  });
  it('is green when the checkout is the merge commit of the pull request (the step checks out the head commit)', () => {
    const [status, out] = run({ head: greenHead, moved: MOVED, merge: true });
    assert.equal(status, 0, out);
  });
  it('counts only the files `records/*.json` that the pull request adds (a file of another name and a file in a directory of records are not records)', () => {
    const [status, out] = run({ head: { ...greenHead, 'records/NOTES.md': 'x\n', 'records/sub/other.json': record('S0-8', 'contract', 'm') } });
    assert.equal(status, 0, out);
    assert.ok(out.includes(GREEN), out);
  });
  it('does nothing, and is green, for a record of another kind', () => {
    const [status, out] = run({ head: { ...M_CHANGE, ...USE_FOLLOWS, ...FREE_CHANGE, 'records/S0-9.json': record('S0-9', 'stopper', 'm') } });
    assert.equal(status, 0, out);
    assert.ok(out.includes('there is no contract to judge'), out);
  });
  const reds = {
    'a pull request that adds no record': {},
    'two added records': { ...CONTRACT, 'records/S0-8.json': record('S0-8', 'contract', 'm') },
    'a record that is not JSON': { 'records/S0-9.json': '{' },
    'a record with no kind': { 'records/S0-9.json': record('S0-9', undefined, 'm') },
    'a contract record with no place': { 'records/S0-9.json': record('S0-9', 'contract') },
    'a contract record whose place is a slash alone': { 'records/S0-9.json': record('S0-9', 'contract', '/x') },
    'a contract record of a module that is not in the table': { 'records/S0-9.json': record('S0-9', 'contract', 'nothing') },
  };
  for (const [what, files] of Object.entries(reds)) {
    it(`is red for ${what}`, () => {
      const [status, out] = run({ head: { ...M_CHANGE, ...USE_FOLLOWS, ...files } });
      assert.notEqual(status, 0, out);
      assert.ok(!out.includes(GREEN), out);
    });
  }
});
