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

// The samples CLI goes through runSamples / exitCodeOf (the behaviour is pinned by db-run.test.ts), and globalSetup wraps its
// post-lock work in runLocked (pinned by lock-scope.test.ts).
test('samples-db.ts runs through runSamples and exitCodeOf', () => {
  const code = readFileSync(join(ROOT, 'legacy/spec-tools/cli/samples-db.ts'), 'utf-8');
  assert.match(code, /\brunSamples\(/u);
  assert.match(code, /\bexitCodeOf\(/u);
});

test('global-setup.mts wraps the work after the lock in runLocked', () => {
  const code = readFileSync(join(ROOT, 'framework/runtime/testing/local/global-setup.mts'), 'utf-8');
  assert.match(code, /\brunLocked\(/u);
});
