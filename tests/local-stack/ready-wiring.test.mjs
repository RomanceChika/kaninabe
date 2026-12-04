// The two callers of the local-stack readiness wait must go through `readyAfterReset` (which restarts Kong first),
// not through the bare `waitForServices`. A structural check: the import and the call are there, and the bare wait is not.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const ROOT = join(import.meta.dirname, '..', '..');
const CALLERS = [
  'framework/runtime/testing/local/global-setup.mts',
  'legacy/spec-tools/lib/targets/supabase/samples/db-reset.ts',
];

for (const file of CALLERS) {
  test(`${file} waits through readyAfterReset`, () => {
    const code = readFileSync(join(ROOT, file), 'utf-8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/u.test(line)).join('\n');
    assert.match(code, /import\s*\{[^}]*\breadyAfterReset\b[^}]*\}\s*from\s*'[^']*supabase-ready/u, 'readyAfterReset is imported');
    assert.match(code, /\breadyAfterReset\(/u, 'readyAfterReset is called');
    assert.match(code, /\bguard\b/u, 'the lock re-acquire is passed as the guard');
    assert.doesNotMatch(code, /\bwaitForServices\b/u, 'the bare wait is not used by a caller');
  });
}

// The samples CLI must stop on a lost lease: leave the sample loop, skip the restoring reset, and exit 1.
test('samples-db.ts stops the loop and skips the restore when the lease is lost', () => {
  const code = readFileSync(join(ROOT, 'legacy/spec-tools/cli/samples-db.ts'), 'utf-8');
  assert.match(code, /if \(!leaseHeld\(lease\)\) \{[\s\S]{0,300}?break;/su, 'the sample loop breaks on a lost lease');
  assert.match(code, /if \(!leaseHeld\(lease\)\) \{[\s\S]{0,300}?\} else if \(restore\)/su, 'the restoring reset is skipped on a lost lease');
  assert.match(code, /leaseHeld\(lease\) \? 0 : 1/u, 'the exit code is 1 on a lost lease');
});
