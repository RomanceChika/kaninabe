/**
 * Static rules for the workflows that run on a privileged event (every event but the unprivileged ones), read from the tree: the files listed in
 * scripts/privileged-workflows.tsv (the table the gate reads from the base). They run with the base's rights, so the rules are about what a
 * pull request could steer: it never gets its code checked out or run, and nothing it names (branch, title, body) is spliced into a script.
 * The rules that the reader can judge run in the gate itself, from the base (scripts/check-workflows.mjs, `listedFindings`, and
 * tests/pr-gate/workflow-guard.test.mjs sees them on git fixtures): all events of the file equal the row, the write scopes (the table is a
 * ceiling; `permissions` at the top), no job that calls a reusable workflow, no `ref:` / `repository:` from the pull request, no expression
 * in a `run:` body. This file runs those same functions on the real files and adds what only these two files can say, which runs from the
 * HEAD (a pull request can change this file in the same diff; review of `.github/**` is what stops that):
 *   1. the declared checkout of the tag workflow (the commit of a successful run of a push to dev) is pinned exactly, with the conditions
 *      of its job, and the gate's checkout is `github.sha`;
 *   2. every expression in the file is on a list for that file;
 *   3. a workflow on `pull_request_target` stops a pull request from another repository.
 * Each rule has mutations on the text, seen by the same function that judges the real files.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { listedFindings, readWorkflow } from '../../scripts/check-workflows.mjs';
import { repoRoot } from './harness.mjs';

const rows = readFileSync(path.join(repoRoot, 'scripts/privileged-workflows.tsv'), 'utf8').split('\n').filter((l) => l !== '' && !l.startsWith('#')).map((l) => l.split('\t'));
const textOf = (file) => readFileSync(path.join(repoRoot, file), 'utf8');

/** The bodies of the `run:` keys of a workflow text: a block scalar's lines (deeper than the key), or the rest of a one-line `run:`. */
function runBodies(text) {
  const lines = text.split('\n');
  const out = [];
  lines.forEach((l, k) => {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(l);
    if (!m) return;
    if (!/^[|>](?:[1-9][-+]?|[-+][1-9]?)?\s*(#.*)?$/.test(m[2])) { out.push(m[2]); return; }
    const keyIndent = m[1].length + (l.includes('- run:') ? 2 : 0);
    const body = [];
    for (let i = k + 1; i < lines.length && (lines[i].trim() === '' || lines[i].search(/\S/) > keyIndent); i++) body.push(lines[i]);
    out.push(body.join('\n'));
  });
  return out;
}
const code = (text) => text.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
const expressionsOf = (text) => [...code(text).matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)].map((m) => m[1]);

/** What each listed file may splice in as an expression. A new expression is a change to this table, which a review sees. */
const ALLOWED_EXPRESSIONS = {
  '.github/workflows/gate-rerun.yml': ['github.event.issue.number', 'github.event.comment.user.id == github.event.repository.owner.id', 'github.token'],
  '.github/workflows/pr-gate.yml': ['github.sha', 'github.event.pull_request.number', 'github.event.pull_request.head.sha', 'secrets.SCAN_WORDS', 'github.token'],
  '.github/workflows/tag.yml': ['github.event.workflow_run.head_sha', 'github.event.workflow_run.conclusion', 'github.event.workflow_run.event', 'github.event.workflow_run.head_repository.full_name', 'github.repository', 'github.event.workflow_run.head_branch'],
};
const TAG_CONDITIONS = ["github.event.workflow_run.conclusion == 'success'", "github.event.workflow_run.event == 'push'", 'github.event.workflow_run.head_repository.full_name == github.repository', "github.event.workflow_run.head_branch == 'dev'"];

/** The problems of one listed workflow (empty for the real ones): the gate's own rules, then what only this file pins. */
function problems(file, text, [event, write]) {
  let w;
  try { w = readWorkflow(text); } catch (e) { return [`${file}: cannot be read: ${e.message}`]; }
  const out = listedFindings(text, w, { file, event: event.split(',').sort(), write });
  // 1: the checkouts are pinned exactly
  code(text).split('\n').forEach((l) => {
    const m = /^\s*(ref|repository):\s*(.*)$/.exec(l);
    if (m && file.endsWith('pr-gate.yml') && !(m[1] === 'ref' && m[2] === '${{ github.sha }}')) out.push(`${file}: ${m[1]} is not github.sha`);
  });
  if (file.endsWith('tag.yml')) {
    if (code(text).split('\n').some((l) => /^\s*repository:/.test(l))) out.push(`${file}: a checkout names a repository`);
    const refs = code(text).split('\n').filter((l) => /^\s*ref:/.test(l)).map((l) => l.trim());
    if (JSON.stringify(refs) !== JSON.stringify(['ref: ${{ github.event.workflow_run.head_sha }}'])) out.push(`${file}: the declared checkout of the run's commit is not exactly one`);
    const conditions = code(text).split('\n').filter((l) => /^\s*if:/.test(l)).map((l) => l.trim());
    if (JSON.stringify(conditions) !== JSON.stringify([`if: ${TAG_CONDITIONS.join(' && ')}`])) out.push(`${file}: the job condition is not exactly the four operands, in order, on one line`);
  }
  // 2: every expression on the list of the file
  for (const x of expressionsOf(text)) if (!(ALLOWED_EXPRESSIONS[file] ?? []).includes(x)) out.push(`${file}: the expression ${x} is not on the list`);
  // 3: a pull request from another repository is stopped
  if (event === 'pull_request_target') {
    const stop = runBodies(text).filter((b) => b.includes('head.repo.full_name') && b.includes('"$GITHUB_REPOSITORY"') && /\bexit 1\b/.test(b));
    if (stop.length !== 1) out.push(`${file}: ${stop.length} steps stop a pull request from another repository`);
  }
  return out;
}

describe('privileged workflows: the table and the files', () => {
  it('lists the three workflows that exist, once each', () => {
    assert.deepEqual(rows.map((r) => r.join(' ')), ['.github/workflows/gate-rerun.yml issue_comment actions', '.github/workflows/pr-gate.yml pull_request_target none', '.github/workflows/tag.yml workflow_run contents']);
  });
  for (const [file, event, write] of rows) {
    it(`${file}: the event, the write scopes, the checkout, the expressions and the fork stop follow the rules`, (t) => {
      // a row is merged before its file; a row without its file is a finding of the gate itself (scripts/check-workflows.mjs)
      if (!existsSync(path.join(repoRoot, file))) return t.skip('the file is not in the tree yet');
      assert.deepEqual(problems(file, textOf(file), [event, write]), []);
    });
  }
});

describe('privileged workflows: each rule sees its mutation', () => {
  const gate = '.github/workflows/pr-gate.yml';
  const tag = '.github/workflows/tag.yml';
  const seen = (file, from, to, spec) => {
    const text = textOf(file);
    assert.ok(text.includes(from), `anchor not in ${file}: ${from}`);
    assert.ok(problems(file, text.replace(from, to), spec).length > 0, `not seen: ${to}`);
  };
  const G = ['pull_request_target', 'none'];
  const T = ['workflow_run', 'contents'];
  it('checkout of the pull request: its ref, its repository, github.head_ref', () => {
    seen(gate, 'ref: ${{ github.sha }}', 'ref: ${{ github.event.pull_request.head.sha }}', G);
    seen(gate, 'ref: ${{ github.sha }}', 'ref: ${{ github.head_ref }}', G);
    seen(gate, 'ref: ${{ github.sha }}', 'ref: ${{ github.sha }}\n          repository: ${{ github.event.pull_request.head.repo.full_name }}', G);
    seen(tag, 'ref: ${{ github.event.workflow_run.head_sha }}\n          fetch-depth', 'ref: ${{ github.event.pull_request.head.sha }}\n          fetch-depth', T);
    seen(tag, 'ref: ${{ github.event.workflow_run.head_sha }}\n          fetch-depth', 'ref: ${{ github.event.workflow_run.head_sha }}\n          repository: x/y\n          fetch-depth', T);
  });
  it('a ref that is computed: env, format(), a literal pull ref', () => {
    seen(gate, 'ref: ${{ github.sha }}', 'ref: ${{ env.R }}', G);
    seen(gate, 'ref: ${{ github.sha }}', "ref: ${{ format('refs/{0}/{1}/head', 'pull', github.event.number) }}", G);
    seen(gate, 'ref: ${{ github.sha }}', 'ref: refs/pull/1/head', G);
  });
  it('a run that the scan could not read as one line: a tag, an anchor, a quote, a continuation line', () => {
    seen(gate, '        run: |\n', '        run: !!str |\n', G);
    seen(gate, '        run: |\n', '        run: &a |\n', G);
    seen(gate, '      - name: ', '      - run: "echo\n          ${{ github.head_ref }}"\n      - name: ', G);
    seen(gate, '      - name: ', '      - run: echo\n          ${{ github.head_ref }}\n      - name: ', G);
  });
  it('an anchor, an alias or a tag', () => {
    seen(gate, 'ref: ${{ github.sha }}', 'ref: *h', G);
    seen(gate, 'ref: ${{ github.sha }}', 'ref: &h ${{ github.sha }}', G);
    seen(gate, 'ref: ${{ github.sha }}', 'ref: !!str ${{ github.sha }}', G);
    seen(tag, 'ref: ${{ github.event.workflow_run.head_sha }}\n          fetch-depth', 'ref: *h\n          fetch-depth', T);
  });
  it('the tag workflow: a weaker condition on the job', () => {
    for (const c of TAG_CONDITIONS) seen(tag, c, 'true', T);
    seen(tag, TAG_CONDITIONS.join(' && '), TAG_CONDITIONS.slice().reverse().join(' && '), T);
    seen(tag, `if: ${TAG_CONDITIONS.join(' && ')}`, '', T);
  });
  it('a pull request value inside a run body', () => {
    seen(gate, 'echo "pr-gate: pr $n"', 'echo "${{ github.event.pull_request.title }}"', G);
    seen(gate, 'echo "pr-gate: pr $n"', 'echo "${{ github.head_ref }}"', G);
    seen(tag, 'echo "package.json version', 'echo "${{ github.event.workflow_run.head_branch }} package.json version', T);
  });
  it('an expression that is not on the list, in env', () => {
    seen(gate, 'HEAD_SHA: ${{ github.event.pull_request.head.sha }}', 'HEAD_SHA: ${{ github.event.pull_request.title }}', G);
  });
  it('permissions: absent, widened, or a job that writes', () => {
    // the whole block, and every scope that is in it
    const block = textOf(gate).match(/^permissions:\n((?:  [a-z-]+: read\n)+)/m);
    seen(gate, block[0], '', G);
    for (const line of block[1].match(/.+\n/g)) seen(gate, line, line.replace('read', 'write'), G);
    seen(tag, 'permissions:\n  contents: write\n', 'permissions:\n  contents: write\n  actions: write\n', T);
  });
  it('the fork stop removed or weakened', () => {
    seen(gate, '[ "$from" = "$GITHUB_REPOSITORY" ] ||', 'true ||', G);
    seen(gate, 'echo "pr-gate: a pull request from a fork is not gated here (push the branch to this repository)"; exit 1;', 'echo "x"; exit 0;', G);
  });
  it('the event changed in the file, or another event added, privileged or not', () => {
    seen(gate, 'on:\n  pull_request_target:', 'on:\n  pull_request:', G);
    seen(gate, 'on:\n  pull_request_target:', 'on:\n  pull_request:\n  pull_request_target:', G);
    seen(gate, 'on:\n  pull_request_target:', 'on:\n  workflow_dispatch:\n  pull_request_target:', G);
    seen(tag, 'on:\n  workflow_run:', 'on:\n  push:\n  workflow_run:', T);
    seen(tag, 'on:\n  workflow_run:', 'on:\n  issue_comment:\n  workflow_run:', T);
  });
  it('a job that calls a reusable workflow', () => {
    seen(gate, '\njobs:\n  gate:\n', '\njobs:\n  gate:\n    uses: ./.github/workflows/helper.yml\n', G);
    seen(tag, '\njobs:\n  tag:\n', '\njobs:\n  tag:\n    uses: ./.github/workflows/helper.yml\n    secrets: inherit\n', T);
  });
  it('a checkout ref or repository from the pull request in flow form', () => {
    seen(gate, 'with:\n          ref: ${{ github.sha }}', 'with: { ref: "${{ github.event.pull_request.head.sha }}" }', G);
    seen(gate, 'with:\n          ref: ${{ github.sha }}', 'with: { ref: "${{ github.sha }}", repository: "${{ github.event.pull_request.head.repo.full_name }}" }', G);
    seen(tag, 'ref: ${{ github.event.workflow_run.head_sha }}', 'ref: ${{ github.event.workflow_run.pull_requests[0].head.sha }}', T);
  });
  it('an expression in a run body behind a header with an indentation indicator or a comment', () => {
    for (const header of ['|2', '>-2', '|2-', '|  # c', '>+1 # c']) {
      // an expression that is on the list of the file, so that only the run-body rule can see it
      const text = textOf(gate).replace('run: |\n', `run: ${header}\n`).replace('echo "pr-gate: pr $n"', 'echo "${{ github.sha }}"');
      assert.ok(problems(gate, text, G).some((p) => p.includes('run body')), `not seen: run: ${header}`);
    }
  });
});
