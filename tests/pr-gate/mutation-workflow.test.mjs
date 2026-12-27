/**
 * The workflow that runs tools/mutation on a pull request (.github/workflows/mutation.yml). It runs the code of the pull request, so what it
 * must never have (another event, a write scope, a secret, an expression inside a command) is held by one closed text: every line of the file that is
 * not a comment is the line below. The text of the command is then run in bash, with a program in the place of node, to show what the job does.
 */
import { strict as assert } from 'node:assert';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../../.github/workflows/mutation.yml', import.meta.url));
/** The limit of the program is a constant of this file. The tests under tests/ do not import a program of tools/, so it is read as text. */
const PROGRAM = fileURLToPath(new URL('../../tools/mutation/src/node-io.ts', import.meta.url));

const CLOSED = `name: mutation
on:
  pull_request:
permissions:
  contents: read
jobs:
  mutation:
    runs-on: ubuntu-latest
    timeout-minutes: 25
    steps:
      - uses: actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683 # v4.2.2
        with:
          ref: \${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4.4.0
        with:
          node-version-file: .nvmrc
      - run: npm ci --ignore-scripts
      - name: List the changes that no test turned red
        env:
          BASE_REF: \${{ github.base_ref }}
        shell: bash
        run: node tools/mutation/src/cli.ts "origin/$BASE_REF" | tee -a "$GITHUB_STEP_SUMMARY"`;

/** The lines that are neither blank nor a comment. No command of the file is longer than its line, so a line that starts with `#` is a comment. */
const codeOf = (text) => text.split('\n').filter((line) => !/^\s*(#|$)/.test(line)).join('\n');

/** The last step in bash, as the runner starts it for `shell: bash`, with a node that prints its arguments and ends with `code`. */
const runLastStep = (code, baseRef) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mutation-workflow-'));
  try {
    writeFileSync(path.join(dir, 'node'), `#!/bin/sh\nprintf '%s\\n' "$@"\nexit ${code}\n`, { mode: 0o755 });
    const summary = path.join(dir, 'summary');
    const command = codeOf(readFileSync(FILE, 'utf8')).split('\n').at(-1).replace(/^ +run: /, '');
    const r = spawnSync('bash', ['--noprofile', '--norc', '-eo', 'pipefail', '-c', command], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}:${process.env.PATH}`, BASE_REF: baseRef, GITHUB_STEP_SUMMARY: summary } });
    return { status: r.status, log: r.stdout, summary: readFileSync(summary, 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe('mutation.yml: the mutation run of a pull request', () => {
  it('is the closed text, line for line, and has no character that a YAML reader could take for another line', () => {
    const text = readFileSync(FILE, 'utf8');
    assert.equal(codeOf(text), CLOSED);
    assert.match(text, /^[\x20-\x7e\n]*$/);
  });

  it('writes what the program prints to the log and to the summary, and is green when the program is', () => {
    const lines = 'tools/mutation/src/cli.ts\norigin/dev\n';
    assert.deepEqual(runLastStep(0, 'dev'), { status: 0, log: lines, summary: lines });
  });

  it('is red when the program is, and still writes the summary', () => {
    const { status, summary } = runLastStep(2, 'dev');
    assert.equal(status, 2);
    assert.match(summary, /origin\/dev/);
  });

  it('takes the name of the base branch as one word of data', () => {
    assert.equal(runLastStep(0, 'a b$(echo c);d').log, 'tools/mutation/src/cli.ts\norigin/a b$(echo c);d\n');
  });

  it('gives the program its whole limit of time and five minutes for the steps before it, so that the job never ends a run without its list', () => {
    const minutes = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(readFileSync(FILE, 'utf8'))?.[1]);
    const limit = Number(/^const RUN_SECONDS = (\d+) \* 60;$/m.exec(readFileSync(PROGRAM, 'utf8'))?.[1]);
    assert.ok(minutes >= limit + 5, `${minutes} minutes for a limit of ${limit}`);
  });
});
