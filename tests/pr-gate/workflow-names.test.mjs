/**
 * Tests of the rule of scripts/check-workflows.mjs about workflow names: a row of scripts/privileged-workflows.tsv on `workflow_run` lists
 * the workflows that its file waits for (`name=owner file`); the file waits for exactly those, the owner file has that `name:`, and no other
 * workflow file has it. Each test runs the real script on a git fixture (this repository's workflows plus one change) with a table of the base.
 * A case and its control differ in one place.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readWorkflow } from '../../scripts/check-workflows.mjs';
import { GIT_ENV, gitIn, repoRoot } from './harness.mjs';

const SCRIPT = path.join(repoRoot, 'scripts/check-workflows.mjs');
const CONTEXTS = path.join(repoRoot, 'scripts/required-contexts.tsv');
const PRIVILEGED = path.join(repoRoot, 'scripts/privileged-workflows.tsv');
const WORKFLOWS = path.join(repoRoot, '.github/workflows');
const real = (name) => readFileSync(path.join(WORKFLOWS, name), 'utf8');

const ROOT = mkdtempSync(path.join(tmpdir(), 'workflow-names-'));
process.on('exit', () => rmSync(ROOT, { recursive: true, force: true }));
let counter = 0;

/** Runs the script on a head that holds this repository's workflows with `changes` applied (a file name to its text, or to null for none). */
function guard(changes, privileged = PRIVILEGED) {
  const dir = path.join(ROOT, `f${counter++}`);
  const folder = path.join(dir, '.github/workflows');
  mkdirSync(folder, { recursive: true });
  gitIn(dir, 'init', '-q', '-b', 'main');
  const files = { ...Object.fromEntries(readdirSync(WORKFLOWS).map((f) => [f, real(f)])), ...changes };
  for (const [name, text] of Object.entries(files)) if (text !== null) writeFileSync(path.join(folder, name), text);
  gitIn(dir, 'add', '-A');
  gitIn(dir, 'commit', '-q', '-m', 'head');
  const r = spawnSync(process.execPath, [SCRIPT, '--head', gitIn(dir, 'rev-parse', 'HEAD'), '--contexts', CONTEXTS, '--privileged', privileged], { cwd: dir, env: GIT_ENV, encoding: 'utf8' });
  return { status: r.status, lines: (r.stdout + r.stderr).split('\n').filter((l) => l !== '') };
}

/** A table of the base: the real rows, with the row of tag.yml ending in `after` (undefined for no such column), and `more` rows. */
function table(after, { gateAfter, event = 'workflow_run', more = [] } = {}) {
  const file = path.join(mkdtempSync(path.join(ROOT, 't')), 'p.tsv');
  const row = (cells) => cells.filter((c) => c !== undefined).join('\t');
  writeFileSync(file, `${row(['.github/workflows/pr-gate.yml', 'pull_request_target', 'none', gateAfter])}\n${row(['.github/workflows/tag.yml', event, 'contents', after])}\n${more.map((r) => `${row(r)}\n`).join('')}`);
  return file;
}

const CI = '.github/workflows/ci.yml';
/** The text with one replacement; an anchor that is not there would prove nothing. */
const edit = (text, from, to) => { assert.ok(text.includes(from), `the real file has no ${from}`); return text.replace(from, to); };
const ciNamed = (line) => edit(real('ci.yml'), 'name: ci\n', line);
const tagWaits = (text) => edit(real('tag.yml'), '    workflows: [ci]\n', text);
const extra = (nameLine, on = 'pull_request') => `${nameLine}on: ${on}\npermissions:\n  contents: read\njobs:\n  extra:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n`;

const HELD = (file) => `workflow-guard: .github/workflows/${file} holds the workflow name "ci", which only ${CI} may hold`;
const NOT_HELD = `workflow-guard: ${CI} does not hold the workflow name "ci", which .github/workflows/tag.yml waits for (the file is missing, cannot be read, or has another name)`;
const NOT_WAITED = 'workflow-guard: .github/workflows/tag.yml does not wait for exactly the workflows that the list declares';
const UNREAD = (file) => `workflow-guard: .github/workflows/${file} is of a form that the reader does not read`;
const passes = (r) => assert.equal(r.status, 0, r.lines.join('\n'));
const finds = (r, lines) => { assert.deepEqual(r.lines, lines); assert.equal(r.status, 1); };

describe('workflow names: the reader', () => {
  const text = (name, on = ' push') => `${name}on:${on}\njobs:\n  a:\n    steps: []\n`;
  it('reads the name of a workflow, quoted or not, with a comment after it, and null when there is none', () => {
    for (const line of ['name: ci\n', 'name: "ci"\n', "name: 'ci'\n", '"name": ci\n', 'name: ci # the checks\n', 'name:   ci  \n']) assert.equal(readWorkflow(text(line)).name, 'ci', line);
    assert.equal(readWorkflow(text('')).name, null);
  });
  it('refuses a name that is not one plain text on one line', () => {
    for (const line of ['name:\n', 'name: ""\n', 'name: # ci\n', 'name:\n  ci\n', 'name: ci\n  two\n', 'name: |\n  ci\n', 'name: >-\n  ci\n', 'name: "c\\x69"\n', 'name: "ci\n', 'name: [ci]\n', 'name: !!str ci\n', 'name: &a ci\n', 'name: ${{ github.ref }}\n', 'Name: ci\n', 'name: a\nname: ci\n', '? name\n: ci\n']) {
      assert.throws(() => readWorkflow(text(line)), /./, line);
    }
  });
  it('reads the names that workflow_run waits for: a list on one line, a list over lines, one text', () => {
    for (const [value, names] of [[' [ci]', ['ci']], [' [ci, "nightly"]', ['ci', 'nightly']], ['\n      - nightly\n      - ci', ['ci', 'nightly']], ['\n    - ci', ['ci']], [' ci', ['ci']]]) {
      assert.deepEqual(readWorkflow(text('', `\n  workflow_run:\n    types: [completed]\n    workflows:${value}`)).after, names, value);
    }
  });
  it('gives no names for another event, and for a workflow_run that is not a block map with one `workflows`', () => {
    for (const on of [' push', ' workflow_run', ' [workflow_run]', '\n  - workflow_run', ' {workflow_run: {workflows: [ci]}}', '\n  workflow_run:', '\n  workflow_run: {workflows: [ci]}', '\n  workflow_run: x\n    workflows: [ci]', '\n  workflow_run:\n    types: [completed]', '\n  workflow_run:\n    workflows: [ci]\n    workflows: [other]', '\n  workflow_run:\n    workflows: [ci]\n  workflow_run:\n    workflows: [other]',
      '\n  workflow_run:\n    Workflows: [ci]', '\n  workflow_run:\n    workflows: [ci]\n    Workflows: [other]', '\n  Workflow_run:\n    workflows: [ci]', '\n  workflow_run:\n    workflows: [ci]\n  Workflow_run:\n    workflows: [other]']) {
      assert.equal(readWorkflow(text('', on)).after, null, on);
    }
  });
});

describe('workflow names: a name that a listed workflow waits for belongs to its owner file', () => {
  it('passes the real workflows, and a new workflow with a name of its own or with none', () => {
    passes(guard({}));
    for (const line of ['name: extra\n', 'name: ci-extra\n', 'name: my ci\n', '']) passes(guard({ 'extra.yml': extra(line) }));
  });
  for (const line of ['name: ci\n', 'name: "ci"\n', "name: 'ci'\n", 'name: CI\n', "name: ' ci '\n", 'name: ci # x\n', '"name": ci\n']) {
    it(`another file with the line ${JSON.stringify(line)} is a finding`, () => finds(guard({ 'extra.yml': extra(line) }), [HELD('extra.yml')]));
  }
  it('is a finding wherever the top-level name stands', () => {
    for (const line of ['name : ci\n', 'name:\tci\n', '---\nname: ci\n', '# a comment\n\nname: ci\n']) finds(guard({ 'extra.yml': extra(line) }), [HELD('extra.yml')]);
    finds(guard({ 'extra.yml': `${extra('')}name: ci\n` }), [HELD('extra.yml')]);
  });
  it('a name that is not the top-level `name:` is not the name of the workflow', () => {
    passes(guard({ 'extra.yml': extra('run-name: ci\nname: extra\nenv:\n  name: ci\n') }));
    passes(guard({ 'extra.yml': extra('name: extra\n').replace('  extra:\n', '  ci:\n    name: ci\n') }));
  });
  it('prints a path reduced to safe characters', () => finds(guard({ 'e $(x)\u001b.yml': extra('name: ci\n') }), [HELD('e???x??.yml')]));
  it('is a finding for a file that ends in .yaml or in capitals, and names every file that holds it', () => {
    for (const file of ['extra.yaml', 'extra.YML', 'ci.yaml', 'CI.yml']) finds(guard({ [file]: extra('name: ci\n') }), [HELD(file)]);
    finds(guard({ 'a.yml': extra('name: ci\n'), 'b.yml': extra('name: ci\n') }), [HELD('a.yml'), HELD('b.yml')]);
  });
  it('is a finding whatever the events of the other file', () => {
    for (const on of ['push', 'schedule', 'workflow_dispatch', 'workflow_call', '[push, merge_group]']) finds(guard({ 'extra.yml': extra('name: ci\n', on) }), [HELD('extra.yml')]);
  });
  it('is a finding for another listed file', () => {
    finds(guard({ 'pr-gate.yml': edit(real('pr-gate.yml'), 'name: pr-gate\n', 'name: ci\n') }), [HELD('pr-gate.yml')]);
    finds(guard({ 'tag.yml': edit(real('tag.yml'), 'name: tag\n', 'name: ci\n') }), [HELD('tag.yml')]);
  });
  it('a name in a form that is not read is a finding', () => {
    for (const line of ['name:\n  ci\n', 'name: >-\n  ci\n', 'name: "c\\x69"\n']) finds(guard({ 'extra.yml': extra(line) }), [UNREAD('extra.yml')]);
  });
  it('the owner file without its exact name is a finding', () => {
    for (const line of ['name: checks\n', 'name: CI\n', "name: 'ci '\n", '']) finds(guard({ 'ci.yml': ciNamed(line) }), [NOT_HELD]);
    passes(guard({ 'ci.yml': ciNamed('name: "ci"\n') }));
  });
  it('a name that moves from the owner to another file is two findings', () => {
    finds(guard({ 'ci.yml': ciNamed('name: checks\n'), 'extra.yml': extra('name: ci\n') }), [NOT_HELD, HELD('extra.yml')]);
  });
  it('each owner file is held to the closed list of line forms, whatever the place of its name in the table', () => {
    const [build, nightly] = ['build', 'nightly'].map((name) => `${name}=.github/workflows/${name}.yml`);
    const waits = (file, names) => ({ [`${file}.yml`]: extra(`name: ${file}\n`, `\n  workflow_run:\n    workflows: [${names}]`) });
    const row = (file, after) => [`.github/workflows/${file}.yml`, 'workflow_run', 'none', after];
    const owner = (name, list) => extra(`name: ${name}\n`).replace('    steps:\n', `    strategy:\n      matrix:\n        a: ${list}\n    steps:\n`);
    const tables = [
      [table(`ci=${CI}`, { more: [row('one', build), row('two', nightly)] }), { ...waits('one', 'build'), ...waits('two', 'nightly') }],
      [table(`ci=${CI}`, { more: [row('one', `${build},${nightly}`)] }), waits('one', 'build, nightly')],
    ];
    for (const [rows, files] of tables) {
      const owners = { 'build.yml': owner('build', '[1, 2]'), 'nightly.yml': owner('nightly', '[1, 2]') };
      passes(guard({ ...files, ...owners }, rows));
      for (const name of ['build', 'nightly']) {
        finds(guard({ ...files, ...owners, [`${name}.yml`]: owner(name, '[1,\n          2]') }, rows), [`workflow-guard: .github/workflows/${name}.yml is written in a form that the scan does not read (a value that does not end on its line), so its name and the jobs of the required checks cannot be judged`]);
      }
    }
  });
  it('a name with capitals in the table belongs to its owner in every spelling', () => {
    const rows = table(`ci=${CI}`, { more: [['.github/workflows/after.yml', 'workflow_run', 'none', 'Night_ly-2=.github/workflows/nightly.yaml']] });
    const files = { 'after.yml': extra('name: after\n', '\n  workflow_run:\n    workflows: [Night_ly-2]'), 'nightly.yaml': extra('name: Night_ly-2\n') };
    passes(guard(files, rows));
    for (const name of ['Night_ly-2', 'night_ly-2', 'NIGHT_LY-2']) finds(guard({ ...files, 'extra.yml': extra(`name: ${name}\n`) }, rows), ['workflow-guard: .github/workflows/extra.yml holds the workflow name "Night_ly-2", which only .github/workflows/nightly.yaml may hold']);
  });
  it('a missing owner file is a finding', () => {
    const r = guard({ 'ci.yml': null });
    assert.equal(r.status, 1);
    assert.ok(r.lines.includes(NOT_HELD), r.lines.join('\n'));
  });
});

describe('workflow names: a listed workflow waits for exactly the workflows of its row', () => {
  it('another name, a name more, no name and a form that is not read are findings', () => {
    for (const text of ['    workflows: [extra]\n', '    workflows: [ci, extra]\n', '    workflows: [CI]\n', '    workflows: ["*"]\n', '', '    workflows: [ci]\n    workflows: [extra]\n', '    workflows: [ci]\n    Workflows: [extra]\n', '    Workflows: [ci]\n', '    workflows: []\n']) finds(guard({ 'tag.yml': tagWaits(text) }), [NOT_WAITED]);
    finds(guard({ 'tag.yml': edit(real('tag.yml'), '  workflow_run:\n    workflows: [ci]\n    types: [completed]\n    branches: [dev]\n', '  workflow_run: {workflows: [ci], types: [completed], branches: [dev]}\n') }), [NOT_WAITED]);
    for (const on of ['on:\n  - workflow_run\n', 'on:\n  workflow_run:\n', 'on: workflow_run\n']) finds(guard({ 'tag.yml': edit(real('tag.yml'), 'on:\n  workflow_run:\n    workflows: [ci]\n    types: [completed]\n    branches: [dev]\n', on) }), [NOT_WAITED]);
    for (const text of ['    workflows: ci\n      extra\n', '    workflows: [ci]\n      - extra\n']) {
      const r = guard({ 'tag.yml': tagWaits(text) });
      assert.equal(r.status, 1);
      assert.ok(r.lines.includes(UNREAD('tag.yml')), r.lines.join('\n'));
    }
  });
  it('the same names in another form pass', () => {
    for (const text of ['    workflows: ["ci"]\n', '    workflows:\n      - ci\n', '    workflows: [ci] # the checks\n']) passes(guard({ 'tag.yml': tagWaits(text) }));
  });
  it('the names of every row are held, whatever the place of the row', () => {
    const rows = table(`ci=${CI}`, { more: [['.github/workflows/after.yml', 'workflow_run', 'none', 'nightly=.github/workflows/nightly.yml']] });
    const files = { 'after.yml': extra('name: after\n', '\n  workflow_run:\n    workflows: [nightly]'), 'nightly.yml': extra('name: nightly\n') };
    passes(guard(files, rows));
    finds(guard({ ...files, 'extra.yml': extra('name: nightly\n') }, rows), ['workflow-guard: .github/workflows/extra.yml holds the workflow name "nightly", which only .github/workflows/nightly.yml may hold']);
    finds(guard({ ...files, 'extra.yml': extra('name: ci\n') }, rows), [HELD('extra.yml')]);
    for (const nightly of [extra('name: other\n'), null]) finds(guard({ ...files, 'nightly.yml': nightly }, rows), ['workflow-guard: .github/workflows/nightly.yml does not hold the workflow name "nightly", which .github/workflows/after.yml waits for (the file is missing, cannot be read, or has another name)']);
    finds(guard({ ...files, 'after.yml': extra('name: after\n', '\n  workflow_run:\n    workflows: [ci]') }, rows), ['workflow-guard: .github/workflows/after.yml does not wait for exactly the workflows that the list declares']);
    finds(guard({ ...files, 'ci.yml': ciNamed('name: checks\n') }, rows), [NOT_HELD]);
    finds(guard({ ...files, 'tag.yml': tagWaits('    workflows: [nightly]\n') }, rows), [NOT_WAITED]);
  });
  it('two rows may wait for one name of one owner, which is reported once', () => {
    const rows = table(`ci=${CI}`, { more: [['.github/workflows/after.yml', 'workflow_run', 'none', `ci=${CI}`]] });
    const files = { 'after.yml': extra('name: after\n', '\n  workflow_run:\n    workflows: [ci]') };
    passes(guard(files, rows));
    finds(guard({ ...files, 'extra.yml': extra('name: ci\n') }, rows), [HELD('extra.yml')]);
  });
  it('a row of two workflows holds both names, in any order', () => {
    const two = table(`nightly=.github/workflows/nightly.yml,ci=${CI}`);
    const both = tagWaits('    workflows: [ci, nightly]\n');
    passes(guard({ 'tag.yml': both, 'nightly.yml': extra('name: nightly\n') }, two));
    finds(guard({ 'tag.yml': both, 'nightly.yml': extra('name: nightly\n'), 'extra.yml': extra('name: nightly\n') }, two), ['workflow-guard: .github/workflows/extra.yml holds the workflow name "nightly", which only .github/workflows/nightly.yml may hold']);
    finds(guard({ 'tag.yml': both, 'nightly.yml': extra('name: nightly\n'), 'extra.yml': extra('name: ci\n') }, two), [HELD('extra.yml')]);
    finds(guard({ 'nightly.yml': extra('name: nightly\n') }, two), [NOT_WAITED]);
    finds(guard({ 'tag.yml': both, 'nightly.yml': extra('name: nightly\n'), 'ci.yml': ciNamed('name: checks\n') }, two), [NOT_HELD]);
    finds(guard({ 'tag.yml': both, 'nightly.yml': extra('name: other\n') }, two), ['workflow-guard: .github/workflows/nightly.yml does not hold the workflow name "nightly", which .github/workflows/tag.yml waits for (the file is missing, cannot be read, or has another name)']);
  });
});

describe('workflow names: the after column of the table', () => {
  const stops = (privileged, why) => assert.deepEqual(guard({}, privileged), { status: 2, lines: [`pr-gate: could not run (${why})`] });
  it('is on a row on workflow_run, and only there', () => {
    passes(guard({}, table(`ci=${CI}`)));
    const why = 'a privileged workflow row has the after column exactly when it is on workflow_run';
    stops(table(undefined), why);
    stops(table(`ci=${CI}`, { gateAfter: `ci=${CI}` }), why);
  });
  it('is on a row that holds workflow_run among other events, in any order', () => {
    const why = 'a privileged workflow row has the after column exactly when it is on workflow_run';
    const both = edit(real('tag.yml'), 'on:\n', 'on:\n  release:\n');
    for (const event of ['release,workflow_run', 'workflow_run,release']) {
      stops(table(undefined, { event }), why);
      passes(guard({ 'tag.yml': both }, table(`ci=${CI}`, { event })));
      finds(guard({ 'tag.yml': both, 'extra.yml': extra('name: ci\n') }, table(`ci=${CI}`, { event })), [HELD('extra.yml')]);
    }
  });
  it('is not on a row whose event only looks like workflow_run', () => stops(table(`ci=${CI}`, { event: 'workflow_runs' }), 'a privileged workflow row has the after column exactly when it is on workflow_run'));
  it('gives one owner to a name', () => {
    for (const after of ['ci=.github/workflows/other.yml', `CI=${CI}`]) stops(table(`ci=${CI}`, { more: [['.github/workflows/after.yml', 'workflow_run', 'none', after]] }), 'two privileged workflow rows give one workflow name two owners');
  });
  it('is checked on every row, whatever its place', () => {
    const more = (after) => ({ more: [['.github/workflows/after.yml', 'workflow_run', 'none', after]] });
    const missing = 'a privileged workflow row has the after column exactly when it is on workflow_run';
    const unread = 'a privileged workflow row has an after column that is not read';
    const twice = 'a privileged workflow row names a workflow twice';
    for (const [bad, why] of [[undefined, missing], ['ci', unread], [`ci=${CI},ci=${CI}`, twice]]) {
      stops(table(bad, more(`ci=${CI}`)), why);
      stops(table(`ci=${CI}`, more(bad)), why);
    }
  });
  it('is read in one form', () => {
    for (const after of ['ci', `=${CI}`, 'ci=', 'ci=ci.yml', 'ci=.github/workflows/sub/ci.yml', `ci =${CI}`, `ci=${CI},`, `my ci=${CI}`, `*=${CI}`, `ci=${CI};x=${CI}`, ` ci=${CI}`, `ci=${CI} `, `1=${CI}`, `-ci=${CI}`, `c.i=${CI}`]) stops(table(after), 'a privileged workflow row has an after column that is not read');
    stops(table(''), 'a row of the privileged workflows table does not have 3 or 4 columns');
    stops(table(`ci=${CI}\tmore`), 'a row of the privileged workflows table does not have 3 or 4 columns');
    stops(table(`ci=${CI},CI=.github/workflows/extra.yml`), 'a privileged workflow row names a workflow twice');
  });
});
