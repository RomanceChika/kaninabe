/**
 * The Supabase CLI version that the `db` job installs is the version that
 * framework/runtime/testing/local/supabase-cli-version.mts pins (the one place the local tools read).
 * CI cannot import the constant, so the two strings are compared here: a mismatch is red.
 *
 * Only the `run:` bodies of the `db` job count. A URL in a comment, or an install in another job, does not install the CLI
 * for the `db` job, so neither can make this test pass (see the negative cases below).
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf-8');

const indentOf = (line) => line.length - line.trimStart().length;

/**
 * The text of the `run:` bodies of one job: a block scalar's lines (deeper than the `run:` key) or the value of a one-line `run:`.
 * Comment lines (and blank lines) are not part of it. The job's block is the lines under `  {id}:` up to the next key at the same indent.
 */
export function runBodiesOfJob(workflow, id) {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line === `  ${id}:`);
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (lines[i].trim() !== '' && indentOf(lines[i]) <= 2 && !lines[i].trimStart().startsWith('#')) { end = i; break; }
  }
  const out = [];
  for (let i = start + 1; i < end; i += 1) {
    const m = /^(\s*)(?:- )?run:\s*(.*)$/.exec(lines[i]);
    if (m === null || lines[i].trimStart().startsWith('#')) continue;
    const keyIndent = indentOf(lines[i]) + (lines[i].trimStart().startsWith('- ') ? 2 : 0);
    if (/^[|>][+-]?\d*\s*(#.*)?$/.test(m[2])) {
      for (let j = i + 1; j < end && (lines[j].trim() === '' || indentOf(lines[j]) > keyIndent); j += 1) {
        if (!lines[j].trimStart().startsWith('#')) out.push(lines[j]);
      }
    } else out.push(m[2]);
  }
  return out.join('\n');
}

/** The versions in the CLI release URLs that the `db` job's run bodies fetch. */
export function installedVersions(workflow) {
  const body = runBodiesOfJob(workflow, 'db');
  if (body === null) return null;
  return [...body.matchAll(/github\.com\/supabase\/cli\/releases\/download\/v(\d+\.\d+\.\d+)\//g)].map((m) => m[1]);
}

const FETCH = '          curl -sSfL -o sb.tgz https://github.com/supabase/cli/releases/download/v2.111.0/supabase_linux_amd64.tar.gz';
const jobs = (db, other = '') => `jobs:\n${other}  db:\n    runs-on: ubuntu-latest\n    steps:\n${db}`;

describe('the db job installs the pinned Supabase CLI', () => {
  it('ci.yml: the fetch in the db job names the version that supabase-cli-version.mts pins', () => {
    const pinned = /SUPABASE_CLI_VERSION\s*=\s*'(\d+\.\d+\.\d+)'/.exec(read('framework/runtime/testing/local/supabase-cli-version.mts'));
    assert.ok(pinned, 'the pinned version is not readable');
    const versions = installedVersions(read('.github/workflows/ci.yml'));
    assert.ok(versions !== null, 'ci.yml has no db job');
    assert.ok(versions.length > 0, 'the db job does not fetch the Supabase CLI from a release URL');
    for (const version of versions) assert.equal(version, pinned[1], `the db job installs ${version}; the pinned version is ${pinned[1]}`);
  });

  it('reads a fetch in a block scalar and a one-line run', () => {
    assert.deepEqual(installedVersions(jobs(`      - name: x\n        run: |\n${FETCH}\n          echo done\n`)), ['2.111.0']);
    assert.deepEqual(installedVersions(jobs('      - run: curl https://github.com/supabase/cli/releases/download/v1.2.3/x.tgz\n')), ['1.2.3']);
  });

  it('negative: the URL only in a comment is not an install (the fetch line is removed)', () => {
    const text = jobs(`      # ${FETCH.trim()}\n      - run: echo nothing\n`);
    assert.deepEqual(installedVersions(text), []);
    const inBlock = jobs(`      - run: |\n          # ${FETCH.trim()}\n          echo nothing\n`);
    assert.deepEqual(installedVersions(inBlock), []);
  });

  it('negative: an install that only another job has does not count for the db job', () => {
    const other = `  checks:\n    runs-on: ubuntu-latest\n    steps:\n      - run: |\n${FETCH}\n`;
    assert.deepEqual(installedVersions(jobs('      - run: echo nothing\n', other)), []);
    assert.equal(installedVersions(`jobs:\n${other}`), null);
  });

  it('negative: a different version in the db job is reported as that version', () => {
    assert.deepEqual(installedVersions(jobs(`      - run: |\n${FETCH.replace('v2.111.0', 'v9.9.9')}\n`)), ['9.9.9']);
  });
});
