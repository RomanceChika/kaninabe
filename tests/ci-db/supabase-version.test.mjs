/**
 * The Supabase CLI version that the `db` job installs is the version that
 * framework/runtime/testing/local/supabase-cli-version.mts pins (the one place the local tools read).
 * CI cannot import the constant, so the two strings are compared here: a mismatch is red.
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf-8');

test('the db job installs the CLI version that supabase-cli-version.mts pins', () => {
  const pinned = /SUPABASE_CLI_VERSION\s*=\s*'(\d+\.\d+\.\d+)'/.exec(read('framework/runtime/testing/local/supabase-cli-version.mts'));
  assert.ok(pinned, 'the pinned version is not readable');
  const ci = read('.github/workflows/ci.yml');
  const urls = [...ci.matchAll(/github\.com\/supabase\/cli\/releases\/download\/v(\d+\.\d+\.\d+)\//g)].map((m) => m[1]);
  assert.ok(urls.length > 0, 'ci.yml does not install the Supabase CLI from a release URL');
  for (const version of urls) assert.equal(version, pinned[1], `ci.yml installs ${version}; the pinned version is ${pinned[1]}`);
});
