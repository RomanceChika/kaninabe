/**
 * Tests of .github/workflows/pr-gate.yml, the workflow whose shell decides whether a merge is allowed. It comes under the
 * same class rule as the scripts it calls (a step that fails must never read as "passed"):
 *   1. wiring: the triggers, the permissions, the checkout, what is read from the event, where the secret goes;
 *   2. the class rule applied mechanically to every `run:` block (the detector of no-pipes.test.mjs, plus a `$(...)` that sits
 *      directly in an argument of echo / printf, where its status is lost);
 *   3. behaviour: the `run:` blocks are executed the way Actions runs them (`bash -e`), in order, in a temp dir, against a fake
 *      event file and a private PATH, and each tool that can fail is made to fail. The job runs in a copy of a fixture base checkout
 *      (the scripts and basis-paths.tsv of this repository, committed; origin is a bare repository that serves any sha), so that the
 *      basis step really fetches the head commit and really runs scripts/check-basis-record.sh.
 * Division of roles. The syntax of the real file is checked by actionlint (with its shellcheck and pyflakes integrations off): CI
 * installs it pinned and runs scripts/push-gate.sh, whose first step runs actionlint over every workflow file of HEAD
 * (ci.yml, job with `push-gate.sh --mode general --all`); the pre-push hook runs the same script. This test does not check the
 * syntax with a standard YAML library: the repository has no YAML dependency at its root, so the workflow is read by a small
 * purpose-built reader that is the only guard of what it reads here, and it is strict on purpose: block maps and sequences,
 * `|` literal blocks, flow sequences of plain words, and plain scalars of a closed form (a small character set, no indicator
 * at the start, no `:` or ` #`, no tab); a word or number that YAML would type (true, no, null, 5 ...) is accepted only where
 * this workflow has exactly that (`persist-credentials: false`, `cancel-in-progress: true`, `timeout-minutes: 10`, the key `on`);
 * an expression is accepted only if it is one of the known four; a quoted scalar, an anchor, a tag, a folded block or a flow map
 * is refused. Anything else throws, so a new shape stops the test instead of being skipped. What this test checks: the key sets
 * of the file, its wiring, the class rule on its shell, and the behaviour of the extracted shell.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { COULD_NOT, FRAMEWORK_READER, PASSED, REAL, codeLines, continuationProblems, gitIn, hexOf, inspect, logicalLines, parseYaml, repoRoot, runJob as runJobWith, runnerFileProblems } from './harness.mjs';

// The detector, the YAML reader, the executor of run blocks and the git helpers are shared with the test of the product template: ./harness.mjs.
const workflowText = readFileSync(path.join(repoRoot, '.github/workflows/pr-gate.yml'), 'utf8');

// The reader of the framework's own gate: its job has 10 minutes (and the 5 of the commit before, until the next unit removes it).
const read = (text) => parseYaml(text, FRAMEWORK_READER);
const wf = read(workflowText);
const job = wf.jobs?.gate;
const steps = job?.steps ?? [];
const runs = steps.filter((s) => s.run !== undefined);

// ---- the pinned steps: every run step of the gate, as its exact lines ----

// A pin is a step as the gate must have it: its name, its env (or none) and its non-comment lines, exactly. The workflow is written to
// be this, line for line, and the lists below are copied from it, not rewritten. The shape is closed on purpose: a line that starts with
// `#` is dropped as a comment by `codeLines`, but inside a string that runs over a line, or inside a here-document, the shell reads it
// and a `$(...)` in it runs; a rule that walks quotes cannot be made closed. Every such form needs a change of a code line before
// the `#` line, and a pinned step sees that. (A comment line that ends with a backslash, and a blank that is not ASCII before a `#`,
// need no such change: `continuationProblems` and the rule on printable ASCII see them.)
const pinned = (name, env, lines) => ({ name, env, lines });
const NAME_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") || stop "cannot read the pull request number"',
  'case $n in \'\'|*[!0-9]*) stop "the pull request number is not a number" ;; esac',
  'echo "pr-gate: pr $n"',
];
const NAME_PIN = pinned('Name the pull request (first, so that a run that fails later can still be told apart)', undefined, NAME_STEP_LINES);
const FORK_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'from=$(jq -r \'.pull_request.head.repo.full_name // ""\' "$GITHUB_EVENT_PATH") || stop "cannot read the head repository"',
  '[ "$from" = "$GITHUB_REPOSITORY" ] || { echo "pr-gate: a pull request from a fork is not gated here (push the branch to this repository)"; exit 1; }',
];
const FORK_PIN = pinned('Only pull requests from this repository', undefined, FORK_STEP_LINES);
const ASIDE_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'umask 077',
  'real="$RUNNER_TEMP/pr-text"; raw="$RUNNER_TEMP/pr-body-raw"; body="$RUNNER_TEMP/pr-body"; title="$RUNNER_TEMP/pr-title"; checked="$RUNNER_TEMP/pr-text-checked"',
  'jq -r \'.pull_request.title, "", (.pull_request.body // "")\' "$GITHUB_EVENT_PATH" > "$real" || stop "cannot read the title and body"',
  'jq -r \'.pull_request.body // ""\' "$GITHUB_EVENT_PATH" > "$raw" || stop "cannot read the body"',
  'jq -r \'.pull_request.title, ""\' "$GITHUB_EVENT_PATH" > "$title" || stop "cannot read the title"',
  'rc=0',
  'sh scripts/strip-pr-signature.sh "$raw" "$body" || rc=$?',
  'case $rc in',
  '0|1) ;;',
  '2) stop "the signature script could not run" ;;',
  '*) stop "the signature script ended with status $rc" ;;',
  'esac',
  'cat "$title" "$body" > "$checked" || stop "cannot write the checked text"',
];
const ASIDE_PIN = pinned('Set aside the trailing signature block (the checked text is made here, the hashed text stays as stored)', undefined, ASIDE_STEP_LINES);
const SCAN_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'words="$RUNNER_TEMP/scan-words"; text="$RUNNER_TEMP/pr-text-checked"; umask 077',
  '[ -n "$SCAN_WORDS" ] || stop "the word list secret SCAN_WORDS is not set"',
  'why=',
  'printf \'%s\\n\' "$SCAN_WORDS" > "$words" || why="cannot write the word list"',
  'rc=0',
  'if [ -z "$why" ]; then',
  'SCAN_WORDS_FILE="$words" sh scripts/scan-pr-text.sh "$text" || rc=$?',
  'fi',
  'rm -f "$words" || stop "cannot remove the word list"',
  '[ -z "$why" ] || stop "$why"',
  'case $rc in',
  '0|1|2) exit "$rc" ;;',
  '*) stop "the scan ended with status $rc" ;;',
  'esac',
];
const SCAN_PIN = pinned('Scan the title and body (the squash commit message)', { SCAN_WORDS: '${{ secrets.SCAN_WORDS }}' }, SCAN_STEP_LINES);
const REVIEW_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'body="$RUNNER_TEMP/pr-body"',
  'sh scripts/check-review-record.sh "$body" "$HEAD_SHA"',
];
const REVIEW_PIN = pinned('The review record names the head commit', { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }, REVIEW_STEP_LINES);
const GUARD_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'is_hex() { case $1 in \'\'|*[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = "$2" ]; }',
  'is_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"',
  'rc=0',
  'node scripts/check-workflows.mjs --head "$HEAD_SHA" --contexts scripts/required-contexts.tsv --privileged scripts/privileged-workflows.tsv || rc=$?',
  'case $rc in',
  '0|1|2) exit "$rc" ;;',
  '*) stop "the workflow check ended with status $rc" ;;',
  'esac',
];
const GUARD_PIN = pinned('The workflows of the head keep the required check names and the list of privileged workflows', { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }, GUARD_STEP_LINES);
const TIE_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'is_hex() { case $1 in \'\'|*[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = "$2" ]; }',
  'text="$RUNNER_TEMP/pr-text"',
  'n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") || stop "cannot read the pull request number"',
  'head=$(jq -r \'.pull_request.head.sha\' "$GITHUB_EVENT_PATH") || stop "cannot read the head sha"',
  'sha256sum < "$text" > "$text.sum" || stop "cannot hash the title and body"',
  'IFS= read -r line < "$text.sum" || stop "cannot read the hash record"',
  'hash=${line%  -}',
  '[ "$hash" != "$line" ] || stop "the hash record does not end in two blanks and a dash"',
  'printf \'%s  -\\n\' "$hash" > "$text.want" || stop "cannot write the expected hash record"',
  'cmp -s "$text.want" "$text.sum" || stop "the hash record is not exactly one line"',
  'case $n in \'\'|*[!0-9]*) stop "the pull request number is not a number" ;; esac',
  'is_hex "$head" 40 || stop "the head sha is not 40 hex characters"',
  'is_hex "$GITHUB_SHA" 40 || stop "the base sha is not 40 hex characters"',
  'is_hex "$hash" 64 || stop "the hash is not 64 hex characters"',
  'printf \'pr-gate: passed pr %s head %s base %s text sha256 %s\\n\' "$n" "$head" "$GITHUB_SHA" "$hash"',
];
const TIE_PIN = pinned('Tie the result to what was checked', undefined, TIE_STEP_LINES);
const BASIS_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'is_hex() { case $1 in \'\'|*[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = "$2" ]; }',
  'is_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"',
  'is_hex "$GITHUB_SHA" 40 || stop "the base sha is not 40 hex characters"',
  'body="$RUNNER_TEMP/pr-body"',
  'n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") || stop "cannot read the pull request number"',
  'case $n in \'\'|*[!0-9]*) stop "the pull request number is not a number" ;; esac',
  'fetchlog="$RUNNER_TEMP/fetch-log"',
  'git fetch --no-tags --no-recurse-submodules origin "$HEAD_SHA" > "$fetchlog" 2>&1 || stop "cannot fetch the head commit"',
  'rc=0',
  'sh scripts/check-basis-record.sh --body "$body" --head "$HEAD_SHA" --base "$GITHUB_SHA" --repo "$GITHUB_REPOSITORY" --pr "$n" --list basis-paths.tsv || rc=$?',
  'case $rc in',
  '0|1|2) exit "$rc" ;;',
  '*) stop "the basis check ended with status $rc" ;;',
  'esac',
];
const BASIS_PIN = pinned('The basis record matches the commits of the pull request', { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }, BASIS_STEP_LINES);
const NODE_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'umask 077',
  'want="2fc22187ff0f84142061112bb34fa8e1f5161172f0735b8aa98ba45917fa2369"',
  'dir="$RUNNER_TEMP/gate-node"; archive="$RUNNER_TEMP/gate-node.tar.xz"; log="$RUNNER_TEMP/gate-node-log"',
  'curl --fail --silent --show-error --proto \'=https\' --tlsv1.2 --max-time 120 --output "$archive" "https://nodejs.org/dist/v24.23.0/node-v24.23.0-linux-x64.tar.xz" > "$log" 2>&1 || stop "cannot download Node"',
  'sha256sum < "$archive" > "$archive.sum" || stop "cannot hash the Node archive"',
  'printf \'%s  -\\n\' "$want" > "$archive.want" || stop "cannot write the expected hash record"',
  'cmp -s "$archive.want" "$archive.sum" || stop "the Node archive does not have the pinned sha256"',
  'mkdir "$dir" || stop "cannot make the Node directory"',
  'tar -xJf "$archive" -C "$dir" --strip-components=1 > "$log" 2>&1 || stop "cannot unpack Node"',
];
const INSTALL_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'umask 077',
  'node="$RUNNER_TEMP/gate-node/bin"; log="$RUNNER_TEMP/gate-install-log"',
  'PATH="$node:$PATH" "$node/npm" ci --ignore-scripts --prefix tools > "$log" 2>&1 || stop "cannot install the dependencies of the gate"',
];
const JUDGE_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'is_hex() { case $1 in \'\'|*[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = "$2" ]; }',
  'umask 077',
  'is_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"',
  'is_hex "$BASE_SHA" 40 || stop "the base sha is not 40 hex characters"',
  'n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") || stop "cannot read the pull request number"',
  'case $n in \'\'|0*|*[!0-9]*) stop "the pull request number is not a number" ;; esac',
  'case $GITHUB_REPOSITORY in \'\'|*[!A-Za-z0-9._/-]*) stop "the repository name has another form" ;; esac',
  'node="$RUNNER_TEMP/gate-node/bin/node"; request="$RUNNER_TEMP/gate-request.json"; out="$RUNNER_TEMP/gate-out"; text="$RUNNER_TEMP/gate-judge-out"',
  'jq -n --arg base "$BASE_SHA" --arg head "$HEAD_SHA" --arg repository "$GITHUB_REPOSITORY" --argjson pr "$n" --arg out "$out" \'{base: $base, head: $head, repository: $repository, pr: $pr, out: $out}\' > "$request" || stop "cannot write the request"',
  'rc=0',
  '"$node" tools/gate/src/cli.ts judge "$request" > "$text" 2> "$text.err" || rc=$?',
  'LC_ALL=C tr -c \'\\n -~\' \'?\' < "$text" > "$text.ascii" || stop "cannot make the output of the gate printable"',
  'sed -e \'s/##\\[/## [/g\' -e \'s/^/gate> /\' -e \'$a\\\' "$text.ascii" || stop "cannot print the output of the gate"',
  '[ ! -s "$text.err" ] || echo "pr-gate: the gate wrote to its error stream (kept in a file of the runner, not printed)"',
  'tail -n 1 "$text" > "$text.last" || stop "cannot read the last line of the gate"',
  'case $rc in',
  '0) printf \'gate judge: green\\n\' > "$text.want" || stop "cannot write the expected last line" ;;',
  '1) printf \'gate judge: red\\n\' > "$text.want" || stop "cannot write the expected last line" ;;',
  '2) exit 2 ;;',
  '*) stop "the gate ended with status $rc" ;;',
  'esac',
  'cmp -s "$text.want" "$text.last" || stop "the gate ended with status $rc without the last line of that status"',
  'exit "$rc"',
];

const NODE_PIN = pinned('Node for the v3 gates (one exact version, its sha256 written here)', undefined, NODE_STEP_LINES);
const INSTALL_PIN = pinned('The dependencies of the v3 gates (the lockfile, no script of any package)', undefined, INSTALL_STEP_LINES);
const JUDGE_PIN = pinned('The v3 gates judge the pull request', { BASE_SHA: '${{ github.sha }}', HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }, JUDGE_STEP_LINES);

/** The eleven pinned run steps, in the order of the workflow. */
const PINS = [NAME_PIN, FORK_PIN, ASIDE_PIN, SCAN_PIN, REVIEW_PIN, BASIS_PIN, NODE_PIN, INSTALL_PIN, JUDGE_PIN, GUARD_PIN, TIE_PIN];
const V3_PINS = [NODE_PIN, INSTALL_PIN, JUDGE_PIN];
/** What marks each of the three new steps: a piece of text that is in the step of that pin and in no other step. */
const MARKS = [['gate-node.tar.xz', NODE_PIN], ['/npm" ci', INSTALL_PIN], ['cli.ts judge', JUDGE_PIN]];
const isNode = (s) => (s.run ?? '').includes(MARKS[0][0]);
const isInstall = (s) => (s.run ?? '').includes(MARKS[1][0]);
const isJudge = (s) => (s.run ?? '').includes(MARKS[2][0]);
const isV3 = (s) => isNode(s) || isInstall(s) || isJudge(s);
/** A pin as a step (the run text is its lines, each followed by a line feed, as today's basis step is built). */
const stepOf = (pin) => ({ name: pin.name, ...(pin.env === undefined ? {} : { env: { ...pin.env } }), run: `${pin.lines.join('\n')}\n` });
const sameStep = (s, pin) => s.name === pin.name && JSON.stringify(s.env ?? null) === JSON.stringify(pin.env ?? null) && JSON.stringify(codeLines(s.run)) === JSON.stringify(pin.lines);
const CHECKOUT = steps.find((s) => 'uses' in s);
/**
 * The reference list: the eleven pinned run steps (name, env, run text) in the order of the workflow, with a copy of the real workflow's one
 * `uses` step at the second place; then `mutate(copy)`. Every mutation case of the closed shape is made on this list, never on the real steps.
 */
const referenceList = (mutate = () => {}) => {
  const list = PINS.map(stepOf);
  list.splice(1, 0, JSON.parse(JSON.stringify(CHECKOUT)));
  mutate(list);
  return list;
};
/** The reference list after a mutation, having asserted that the list before it has no problem. */
const mutatedList = (mutate) => {
  assert.deepEqual(runClosureProblems(referenceList()), [], 'the list before the mutation has a problem');
  return referenceList(mutate);
};
const stepNamed = (list, pin) => list.find((s) => s.name === pin.name);
const basisOf = (list) => list.find((s) => (s.run ?? '').includes('check-basis-record'));

/** The kinds of step, in the order of the workflow. */
const KINDS = [
  ['name the pull request', (s) => s.run?.includes('pr-gate: pr ')],
  ['checkout', (s) => (s.uses ?? '').startsWith('actions/checkout@')],
  ['fork', (s) => s.run?.includes('head.repo.full_name')],
  ['set aside', (s) => s.run?.includes('scripts/strip-pr-signature.sh')],
  ['scan', (s) => s.run?.includes('scripts/scan-pr-text.sh')],
  ['review', (s) => s.run?.includes('scripts/check-review-record.sh')],
  ['basis', (s) => s.run?.includes('scripts/check-basis-record.sh')],
  ['Node', isNode],
  ['install', isInstall],
  ['judge', isJudge],
  ['workflow guard', (s) => s.run?.includes('scripts/check-workflows.mjs')],
  ['tie', (s) => s.run?.includes('pr-gate: passed')],
];
/** What is wrong with the order of a list of steps. */
const orderProblems = (list) => {
  const out = [];
  if (list.length !== KINDS.length) out.push(`${list.length} steps, not ${KINDS.length}`);
  KINDS.forEach(([what, is], k) => {
    if (!list[k] || !is(list[k])) out.push(`step ${k + 1} is not the ${what} step`);
    if (list.filter((x) => is(x)).length !== 1) out.push(`the ${what} step is not the only one of its kind`);
  });
  return out;
};

/** The one line that runs node: the workflow guard, with the base's own two tables. */
const GUARD_CALL = 'node scripts/check-workflows.mjs --head "$HEAD_SHA" --contexts scripts/required-contexts.tsv --privileged scripts/privileged-workflows.tsv || rc=$?';
/** The words that no line of a run block of the gate may hold, unless the step is exactly one of the three pins of the v3 steps (or it is the guard call). */
const FORBIDDEN_WORDS = /\b(tar|unzip|bash|source|eval|exec|curl|wget|gh|node|python3?|perl|ruby|xargs|nohup)\b|\/(sh|dash|zsh|ksh|busybox)(?![\w.-])/;

/** What is wrong with the run blocks of a list of steps (empty when the shape is the closed one). */
function runClosureProblems(list) {
  const out = [];
  const rs = list.filter((s) => s.run !== undefined);
  const basis = rs.filter((s) => s.run.includes('check-basis-record'));
  if (basis.length !== 1) out.push(`${basis.length} steps run the basis check`);
  else if (JSON.stringify(codeLines(basis[0].run)) !== JSON.stringify(BASIS_STEP_LINES)) out.push('the basis step is not exactly the pinned lines');
  // every run step is one of the eleven pinned ones, once, with its pinned env and code lines
  for (const pin of PINS) {
    const found = rs.filter((s) => s.name === pin.name);
    if (found.length !== 1) out.push(`${found.length} steps are named "${pin.name}"`);
    else if (!sameStep(found[0], pin)) out.push(`the step "${pin.name}" is not exactly the pinned lines`);
  }
  for (const s of rs) if (!PINS.some((p) => p.name === s.name)) out.push(`a step that is not pinned: "${s.name}"`);
  for (const [mark, pin] of MARKS) {
    const holders = rs.filter((s) => s.run.includes(mark));
    if (holders.length !== 1 || holders[0].name !== pin.name) out.push(`the mark "${mark}" is not in exactly the step "${pin.name}"`);
  }
  const gitLines = rs.flatMap((s) => codeLines(s.run)).filter((l) => /\bgit\b/.test(l));
  if (gitLines.length !== 1) out.push(`the word git is on ${gitLines.length} lines`);
  for (const s of rs) {
    for (const p of continuationProblems(s.run)) out.push(`${s.name}: ${p}`);
    const pinnedV3 = V3_PINS.some((pin) => sameStep(s, pin));
    for (const l of codeLines(s.run)) {
      if (!pinnedV3 && l !== GUARD_CALL && FORBIDDEN_WORDS.test(l)) out.push(`a command that must not be here: ${l}`);
      if (/(^|[;&({]\s*|\bthen\s+|\bdo\s+)\.\s/.test(l)) out.push(`a dot command: ${l}`);
      for (const m of l.matchAll(/(?<![\w./$-])sh(?![\w.-])/g)) {
        if (!/^ scripts\/[a-z][a-z0-9-]*\.sh(?: |$)/.test(l.slice(m.index + 2))) out.push(`a sh that is not "sh scripts/NAME.sh": ${l}`);
      }
    }
  }
  return out;
}

describe('the YAML subset parser fails loudly on what it does not understand', () => {
  it('reads the shapes it supports', () => {
    const d = parseYaml('on:\n  x: [a, b_c]\njobs:\n  g:\n    timeout-minutes: 5\n    steps:\n      - name: N (one, two)\n        run: |\n          echo "a"\n\n          echo b\n      - uses: actions/checkout@v4\n        with:\n          persist-credentials: false\n          ref: ${{ github.sha }}\n# c\n');
    assert.deepEqual(d, { on: { x: ['a', 'b_c'] }, jobs: { g: { 'timeout-minutes': '5', steps: [{ name: 'N (one, two)', run: 'echo "a"\n\necho b\n' }, { uses: 'actions/checkout@v4', with: { 'persist-credentials': 'false', ref: '${{ github.sha }}' } }] } } });
  });
  it('throws on anchors, folded blocks, flow maps, tabs and stray indent', () => {
    for (const bad of ['a: &x b\n', 'a: >\n  x\n', 'a: {b: c}\n', 'a:\n\tb: c\n', 'a: b\n  c: d\n', 'a: b\na: c\n', 'just text\n', 'a: |-\n  x\n', 'a: |2\n  x\n']) {
      assert.throws(() => parseYaml(bad), /yaml:/, JSON.stringify(bad));
    }
  });
  describe('refuses a plain value that YAML would reject or read differently', () => {
    const refused = [
      ['a trailing comment', 'a: b # c\n'], ['a comment as the whole value', 'a: # c\n'], ['a colon and a blank inside', 'a: b: c\n'], ['a trailing colon', 'a: b:\n'],
      ['an alias', 'a: *x\n'], ['an anchor', 'a: &x b\n'], ['a tag', 'a: !!str b\n'], ['a block indicator', 'a: |\n'.replace('|', '>')],
      ['a percent', 'a: %b\n'], ['an at sign', 'a: @b\n'], ['a backtick', 'a: `b\n'], ['a question mark', 'a: ?b\n'], ['a dash and a blank', 'a: - b\n'], ['a dash', 'a: -b\n'],
      ['a single-quoted value', "a: 'b'\n"], ['a double-quoted value', 'a: "b"\n'], ['a double-quoted value with an escape', 'a: "b\\n"\n'], ['a quoted value and a comment', 'a: "b" # c\n'],
      ['a flow map', 'a: {b: c}\n'], ['a flow sequence with a quote', 'a: ["b"]\n'], ['an unclosed flow sequence', 'a: [b\n'], ['a flow sequence with a nested one', 'a: [[b]]\n'],
      ['true', 'a: true\n'], ['yes', 'a: yes\n'], ['no', 'a: no\n'], ['off', 'a: off\n'], ['null', 'a: null\n'], ['a tilde', 'a: ~\n'], ['False', 'a: False\n'], ['a number', 'a: 1\n'], ['a float', 'a: 1.5\n'], ['a hex number', 'a: 0x1f\n'],
      ['a character outside the set', 'a: b;c\n'], ['a pipe inside', 'a: b|c\n'], ['a backslash inside', 'a: b\\c\n'], ['an unknown expression', 'a: ${{ github.token }}\n'], ['an unbalanced expression', 'a: ${{ github.sha\n'], ['a bare dollar brace', 'a: x}\n'],
      ['an expression with other spacing', 'a: ${{github.sha}}\n'], ['a trailing blank', 'a: b \n'],
      ['the wrong value for a pinned key', 'timeout-minutes: 6\n'], ['a fetch depth of 1', 'fetch-depth: 1\n'], ['a fetch depth of 0 in another form', 'fetch-depth: 00\n'], ['the right word in another case for a pinned key', 'persist-credentials: False\n'], ['yes for a pinned key', 'persist-credentials: no\n'], ['quoted for a pinned key', 'cancel-in-progress: "true"\n'],
      ['a key YAML types', 'yes: b\n'], ['a numeric key', '1: b\n'], ['a null key', 'null: b\n'],
      ['a literal block header with a comment', 'a: | # c\n  x\n'],
    ];
    for (const [what, text] of refused) {
      it(`${what}`, () => { assert.throws(() => parseYaml(text), /yaml:/, JSON.stringify(text)); });
    }
    it('accepts the pinned values and the key on', () => {
      assert.deepEqual(parseYaml('on: x\ntimeout-minutes: 5\npersist-credentials: false\ncancel-in-progress: true\nfetch-depth: 0\n'), { on: 'x', 'timeout-minutes': '5', 'persist-credentials': 'false', 'cancel-in-progress': 'true', 'fetch-depth': '0' });
    });
    it('takes a list of exact texts for a pinned key: each text of the list and no other (the framework gate\'s job: 10, and 5 until the next unit)', () => {
      const own = { pinned: { 'timeout-minutes': ['10', '5'] } };
      assert.deepEqual(parseYaml('timeout-minutes: 10\n', own), { 'timeout-minutes': '10' });
      assert.deepEqual(parseYaml('timeout-minutes: 5\n', own), { 'timeout-minutes': '5' });
      for (const bad of ['6', '1', '100', '10 ', 'ten']) assert.throws(() => parseYaml(`timeout-minutes: ${bad}\n`, own), /yaml:/, bad);
      assert.throws(() => parseYaml('timeout-minutes: 10\n'), /yaml:/, 'the default reader still has 5 alone');
      assert.deepEqual(FRAMEWORK_READER, { pinned: { 'timeout-minutes': ['10', '5'] } });
    });
    it('refuses the same shapes when they are put into the real workflow text', () => {
      for (const [from, to] of [['timeout-minutes: 10', 'timeout-minutes: 6'], ['runs-on: ubuntu-latest', 'runs-on: ubuntu-latest # c'], ['runs-on: ubuntu-latest', 'runs-on: "ubuntu-latest"'],
        ['persist-credentials: false', 'persist-credentials: no'], ['fetch-depth: 0', 'fetch-depth: 1'], ['ref: ${{ github.sha }}', 'ref: ${{ github.event.pull_request.head.ref }}'], ['runs-on: ubuntu-latest', 'runs-on: ubuntu: latest']]) {
        assert.ok(workflowText.includes(from), from);
        assert.throws(() => read(workflowText.replace(from, to)), /yaml:/, to);
      }
      assert.throws(() => read(workflowText.replace('runs-on: ubuntu-latest', 'runs-on:\tubuntu-latest')), /yaml:/);
    });
  });
});

// ---- 0. the shape: every key must be on a list of allowed ones (a key that changes the verdict is not on it) ----

const sameKeys = (obj, allowed, where, out) => {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) out.push(`${where}: key "${k}" is not allowed`);
};

/** The problems of a parsed workflow's shape. Allowed: only what is listed here; anything else (continue-on-error, if, shell, defaults, ...) is a problem. */
function shapeProblems(doc) {
  const out = [];
  const required = (obj, keys, where) => { for (const k of keys) if (!(k in obj)) out.push(`${where}: key "${k}" is missing`); };
  if (doc === null || typeof doc !== 'object') return ['the workflow is not a map'];
  sameKeys(doc, ['name', 'on', 'permissions', 'concurrency', 'jobs'], 'workflow', out);
  required(doc, ['name', 'on', 'permissions', 'concurrency', 'jobs'], 'workflow');
  const j = doc.jobs?.gate;
  if (!j || Object.keys(doc.jobs).length !== 1) { out.push('jobs: exactly one job, named gate'); return out; }
  sameKeys(j, ['runs-on', 'timeout-minutes', 'steps'], 'job gate', out);
  required(j, ['runs-on', 'timeout-minutes', 'steps'], 'job gate');
  // the reader still takes 5 beside 10 (until the next unit); the job's value is exactly 10
  if (j['timeout-minutes'] !== '10') out.push('job gate: timeout-minutes is exactly 10');
  (j.steps ?? []).forEach((st, n) => {
    const where = `step ${n + 1}`;
    if ('uses' in st) {
      sameKeys(st, ['uses', 'with'], where, out);
      sameKeys(st.with ?? {}, ['ref', 'persist-credentials', 'fetch-depth'], `${where} with`, out);
    } else {
      sameKeys(st, ['name', 'run', 'env'], where, out);
      required(st, ['name', 'run'], where);
      sameKeys(st.env ?? {}, ['SCAN_WORDS', 'HEAD_SHA', 'BASE_SHA'], `${where} env`, out);
      // BASE_SHA is the base commit of the run, and only the step that judges has it
      if (st.env && 'BASE_SHA' in st.env && !(isJudge(st) && st.env.BASE_SHA === '${{ github.sha }}')) out.push(`${where} env: BASE_SHA is only ever \`github.sha\`, and only in the step that judges`);
    }
  });
  return out;
}

describe('pr-gate.yml: the shape is closed (only allowed keys)', () => {
  it('the workflow has only allowed keys at every level', () => {
    assert.deepEqual(shapeProblems(wf), []);
  });

  /** Each mutation edits the text of the workflow in the test (never the file) and must be seen. */
  const mutations = [
    ['continue-on-error on the job', '    timeout-minutes: 10\n', '    timeout-minutes: 10\n    continue-on-error: later\n'],
    ['continue-on-error on the scan step', '        env:\n          SCAN_WORDS:', '        continue-on-error: later\n        env:\n          SCAN_WORDS:'],
    ['if: always() on the last step', '      - name: Tie the result to what was checked\n', "      - name: Tie the result to what was checked\n        if: always()\n"],
    ['if on the first step', '      - name: Name the pull request', "      - if: later\n        name: Name the pull request"],
    ['shell on a step', '      - name: The review record names the head commit\n', '      - name: The review record names the head commit\n        shell: sh\n'],
    ['working-directory on a step', '      - name: The review record names the head commit\n', '      - name: The review record names the head commit\n        working-directory: tmp\n'],
    ['defaults at the top', 'permissions:\n  contents: read\n', 'permissions:\n  contents: read\ndefaults:\n  run:\n    shell: sh\n'],
    ['env at the top', 'permissions:\n  contents: read\n', 'permissions:\n  contents: read\nenv:\n  X: val\n'],
    ['a key nobody listed on the job', '    timeout-minutes: 10\n', '    timeout-minutes: 10\n    outputs:\n      x: val\n'],
    ['the job\'s timeout-minutes changed to 5 (the reader accepts it, so only the rule of the job stops it)', '    timeout-minutes: 10\n', '    timeout-minutes: 5\n'],
    ['BASE_SHA of the judging step given the head sha', '          BASE_SHA: ${{ github.sha }}\n', '          BASE_SHA: ${{ github.event.pull_request.head.sha }}\n'],
    ['a BASE_SHA added to the review step', '        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n        run: |\n          stop() { echo "pr-gate: could not run ($1)"; exit 2; }\n          body="$RUNNER_TEMP/pr-body"\n          sh scripts/check-review-record.sh', '        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n          BASE_SHA: ${{ github.sha }}\n        run: |\n          stop() { echo "pr-gate: could not run ($1)"; exit 2; }\n          body="$RUNNER_TEMP/pr-body"\n          sh scripts/check-review-record.sh'],
    ['an env name that is not allowed', '          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n', '          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n          TITLE: x\n'],
    ['a with key that is not allowed', '          persist-credentials: false\n', '          persist-credentials: false\n          submodules: val\n'],
    ['a second job', 'jobs:\n', 'jobs:\n  other:\n    runs-on: ubuntu-latest\n    steps:\n      - name: x\n        run: |\n          true\n'],
  ];
  for (const [what, from, to] of mutations) {
    it(`fires on: ${what}`, () => {
      assert.ok(workflowText.includes(from), `the anchor for "${what}" is not in the workflow`);
      const problems = shapeProblems(read(workflowText.replace(from, to)));
      assert.ok(problems.length > 0, `not seen: ${what}`);
    });
  }
  it('BASE_SHA given the base sha of the event makes the reader throw (that body is not one of its expressions)', () => {
    const from = '          BASE_SHA: ${{ github.sha }}\n';
    assert.ok(workflowText.includes(from));
    assert.throws(() => read(workflowText.replace(from, '          BASE_SHA: ${{ github.event.pull_request.base.sha }}\n')), /yaml:/);
  });
  it('fires on a mutated parsed structure as well', () => {
    const copy = JSON.parse(JSON.stringify(wf));
    copy.jobs.gate.steps.at(-1)['continue-on-error'] = 'true';
    assert.ok(shapeProblems(copy).length > 0);
  });
});

// ---- 1. wiring ----

describe('pr-gate.yml: wiring', () => {
  it('is triggered by pull_request_target with exactly these types and nothing else', () => {
    assert.deepEqual(Object.keys(wf.on), ['pull_request_target']);
    assert.deepEqual(wf.on.pull_request_target, { types: ['opened', 'edited', 'synchronize', 'reopened', 'ready_for_review'] });
  });

  it('has top-level permissions of exactly contents: read, and no job widens them', () => {
    assert.deepEqual(wf.permissions, { contents: 'read' });
    assert.equal(job.permissions, undefined);
    assert.equal(Object.keys(wf.jobs).length, 1);
    assert.deepEqual(Object.keys(wf.jobs), ['gate']);
  });

  it('keeps the concurrency group of the pull request and cancels the older run', () => {
    assert.deepEqual(wf.concurrency, { group: 'pr-gate-${{ github.event.pull_request.number }}', 'cancel-in-progress': 'true' });
  });

  it('checks out github.sha only, with the whole history of the base, without credentials, and never the pull request', () => {
    const checkouts = steps.filter((s) => (s.uses ?? '').startsWith('actions/checkout@'));
    assert.equal(checkouts.length, 1);
    assert.deepEqual(checkouts[0].with, { ref: '${{ github.sha }}', 'persist-credentials': 'false', 'fetch-depth': '0' });
    assert.ok(steps.filter((s) => s.uses !== undefined).every((s) => s === checkouts[0]), 'no other action is used');
    for (const forbidden of ['github.event.pull_request.head.ref', 'refs/pull/', 'github.head_ref', 'github.event.pull_request.head.repo']) {
      const where = workflowText.split('\n').map((l, k) => [l, k + 1]).filter(([l]) => !l.trim().startsWith('#') && l.includes(forbidden));
      // reading the head repo's name as data (the fork step) is allowed in a run block through the event file, not through an expression
      assert.deepEqual(where, [], `${forbidden} must not appear outside comments`);
    }
    for (const s of steps) {
      if (s === checkouts[0]) continue;
      assert.ok(!JSON.stringify(s.with ?? {}).includes('head'), 'only the checkout takes a ref');
    }
  });

  it('hands the head sha of the pull request to the review check and runs the scan script on the text', () => {
    const review = runs.filter((s) => s.run.includes('scripts/check-review-record.sh'));
    assert.equal(review.length, 1);
    assert.equal(review[0].env.HEAD_SHA, '${{ github.event.pull_request.head.sha }}');
    assert.match(review[0].run, /check-review-record\.sh\s+\S+\s+"\$HEAD_SHA"/);
    const scan = runs.filter((s) => s.run.includes('scripts/scan-pr-text.sh'));
    assert.equal(scan.length, 1);
  });

  it('exposes the secret only as SCAN_WORDS of the scan step, and puts neither the title nor the body in any env', () => {
    const secretLines = workflowText.split('\n').filter((l) => !l.trim().startsWith('#') && l.includes('secrets.'));
    assert.deepEqual(secretLines.map((l) => l.trim()), ['SCAN_WORDS: ${{ secrets.SCAN_WORDS }}']);
    const scan = runs.find((s) => s.run.includes('scripts/scan-pr-text.sh'));
    assert.deepEqual(scan.env, { SCAN_WORDS: '${{ secrets.SCAN_WORDS }}' });
    for (const s of steps) {
      const env = JSON.stringify(s.env ?? {});
      assert.ok(!/title|body/i.test(env), `env of "${s.name}" names the title or body`);
      assert.ok(!/github\.event\.pull_request\.(title|body)/.test(JSON.stringify(s)), `"${s.name}" reads the title or body through an expression`);
    }
    assert.deepEqual(wf.env ?? null, null);
    assert.equal(job.env ?? null, null);
  });

  it('has no expression inside any run block, and the expressions it has are exactly the known five (the head sha is read four times: by the review, basis, judge and workflow guard steps; github.sha twice: the checkout and the judge)', () => {
    // An expression is substituted into the script text before the shell runs, so one that holds text from the pull request
    // (a branch name, a label) is script injection in a job that runs with the base repository's rights.
    for (const s of runs) assert.ok(!s.run.includes('${{'), `the run block of "${s.name}" holds an expression`);
    const code = workflowText.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    const found = [...code.matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(found, ['github.event.pull_request.head.sha', 'github.event.pull_request.head.sha', 'github.event.pull_request.head.sha', 'github.event.pull_request.head.sha', 'github.event.pull_request.number', 'github.sha', 'github.sha', 'secrets.SCAN_WORDS']);
    assert.equal(code.split('${{').length - 1, found.length, 'an expression that the pattern did not read');
  });

  it('the reader refuses a flow item that YAML would type (true, no, on, null ...), not only a typed scalar', () => {
    for (const w of ['true', 'false', 'yes', 'no', 'on', 'off', 'y', 'n', 'null']) {
      assert.throws(() => parseYaml(`name: x\njobs:\n  gate:\n    steps: [opened, ${w}]\n`), /types differently/, w);
    }
    assert.deepEqual(parseYaml('name: x\njobs:\n  gate:\n    steps: [opened, edited]\n').jobs.gate.steps, ['opened', 'edited']);
  });

  it('has the steps in this order: name, checkout, fork, set aside the signature block, scan, review, basis, Node, install, judge, workflow guard, tie (the passed line is printed last)', () => {
    assert.deepEqual(orderProblems(steps), []);
  });

  it('keeps the review step as a call with two arguments (the basis check runs the review check with --emit itself)', () => {
    const review = steps[5];
    assert.ok(review?.run, 'the sixth step is the review step');
    assert.deepEqual(logicalLines(review.run).map((l) => l.trim()).filter((l) => l.includes('check-review-record.sh')), ['sh scripts/check-review-record.sh "$body" "$HEAD_SHA"']);
    assert.ok(!review.run.includes('--emit'));
  });

  it('has a basis step whose env is HEAD_SHA only, and that calls the base\'s check with the base\'s list, the base commit, this repository and this number', () => {
    const basis = steps[6];
    assert.ok(basis?.run, 'the seventh step is the basis step');
    assert.deepEqual(basis.env, { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' });
    const lines = logicalLines(basis.run).map((l) => l.trim());
    assert.deepEqual(lines.filter((l) => l.includes('check-basis-record.sh')),
      ['sh scripts/check-basis-record.sh --body "$body" --head "$HEAD_SHA" --base "$GITHUB_SHA" --repo "$GITHUB_REPOSITORY" --pr "$n" --list basis-paths.tsv || rc=$?']);
    // the body and the number are read from the event file as data; the base is the commit that is checked out and that the run reports; the head is the env value
    assert.ok(!lines.some((l) => l.includes('.pull_request.body')), 'the basis step takes the body from the step that sets the signature block aside, not from the event');
    assert.ok(lines.some((l) => l.startsWith('n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") ||')), 'the number is read from the event file');
    for (const bad of ['base.sha', 'head.sha', 'head.ref', '--emit', 'check-review-record', 'GITHUB_WORKSPACE']) assert.ok(!basis.run.includes(bad), `the basis step mentions ${bad}`);
    // scripts and list are the checked-out base's own files, by relative path: nothing is taken from a directory under RUNNER_TEMP or from the head
    assert.ok(!/RUNNER_TEMP\/[^"\s]*(scripts|basis-paths)/.test(basis.run));
    // the head and the base are checked to be 40 lowercase hex characters before the head reaches git
    const at = (re) => lines.findIndex((l) => re.test(l));
    const gitLine = at(/^git fetch /);
    assert.ok(gitLine > 0, 'the fetch line is there');
    assert.ok(at(/is_hex "\$HEAD_SHA" 40/) >= 0 && at(/is_hex "\$GITHUB_SHA" 40/) >= 0, 'both shas are validated');
    assert.ok(at(/is_hex "\$HEAD_SHA" 40/) < gitLine && at(/is_hex "\$GITHUB_SHA" 40/) < gitLine, 'the shas are validated before git runs');
  });

  it('has one git call in the whole workflow: the fetch of the head by sha as data, its output in a file that is never printed, its status checked', () => {
    const code = runs.flatMap((s) => logicalLines(s.run).map((l) => l.trim())).filter((l) => !l.startsWith('#'));
    const gits = code.filter((l) => /(^|[\s;&|(`$])git(\s|$)/.test(l));
    assert.equal(gits.length, 1, `${gits.length} lines with git: ${gits.join(' // ')}`);
    const m = /^git fetch --no-tags --no-recurse-submodules origin "\$HEAD_SHA" > "\$([a-z_]+)" 2>&1 \|\| stop "[^"$`]+"$/.exec(gits[0]);
    assert.ok(m, `the fetch line has another form: ${gits[0]}`);
    assert.equal(steps[6].run.split(`$${m[1]}`).length - 1, 1, 'the file of git\'s output is used only as the target of the redirect (never read, never printed)');
    for (const sub of ['show', 'checkout', 'switch', 'worktree', 'reset', 'merge', 'apply', 'restore', 'read-tree', 'submodule', 'clone', 'pull', 'cat-file', 'diff', 'log', 'rev-parse']) {
      assert.ok(!code.some((l) => new RegExp(`\\bgit\\s+(-\\S+\\s+)*${sub}\\b`).test(l)), `git ${sub}`);
    }
    // on the raw text of the run blocks, comment lines included: no gh, no wget, and curl on one line, the pinned download of the Node archive
    const raw = runs.flatMap((s) => s.run.split('\n'));
    assert.deepEqual(raw.filter((l) => /\bgh\b|\bwget\b/.test(l)), [], 'no other way to reach the head');
    assert.deepEqual(raw.filter((l) => /\bcurl\b/.test(l)).map((l) => l.trim()), [NODE_STEP_LINES[4]]);
  });

  it('prints the passed line only in the last step, with its format unchanged', () => {
    assert.deepEqual(steps.filter((s) => s.run?.includes('pr-gate: passed')), [steps.at(-1)]);
    assert.ok(steps.at(-1).run.includes('printf \'pr-gate: passed pr %s head %s base %s text sha256 %s\\n\' "$n" "$head" "$GITHUB_SHA" "$hash"'));
  });

  it('has run blocks of the closed shape: every step is one of the eleven pinned ones, git is on one line, and nothing unpacks or runs other code', () => {
    assert.deepEqual(runClosureProblems(steps), []);
  });

  for (const pin of PINS) {
    it(`has exactly one step named "${pin.name}", with the pinned env and the pinned code lines`, () => {
      const found = steps.filter((s) => s.name === pin.name);
      assert.equal(found.length, 1, `${found.length} steps of that name`);
      assert.equal(JSON.stringify(found[0].env ?? null), JSON.stringify(pin.env ?? null), 'the env');
      assert.deepEqual(codeLines(found[0].run), pin.lines);
    });
  }

  it('the pinned lines themselves are inside that shape (so the checks below find a mutation, not the reference)', () => {
    assert.deepEqual(runClosureProblems(referenceList()), []);
  });

  describe('the closed shape sees a basis step that runs code of the head', () => {
    const four = (git) => `h=$(mktemp -d) || stop "x"\n${git} archive -o "$h.tar" "$HEAD_SHA" 2> "$h.err" || stop "x"\ntar -x -f "$h.tar" -C "$h" || stop "x"\nif [ -f "$h/run-me.sh" ]; then bash "$h/run-me.sh" > "$h.out" 2>&1 || stop "x"; fi\n`;
    const inFront = (extra) => (list) => { const b = basisOf(list); b.run = b.run.replace('rc=0\n', `${extra}rc=0\n`); };
    for (const git of ['git', '"git"', '$(command -v git)', '/usr/bin/git']) {
      it(`archive, extract and run before the pinned call, git written as ${git}`, () => {
        const problems = runClosureProblems(referenceList(inFront(four(git))));
        assert.ok(problems.includes('the basis step is not exactly the pinned lines'), problems.join(' // '));
      });
    }
    it('a changed message, an added line, a removed line and a reordered pair in the basis step', () => {
      const edits = [(r) => r.replace('cannot read the pull request number', 'cannot read it'), (r) => `${r}true\n`, (r) => r.replace('rc=0\n', ''), (r) => r.replace('body="$RUNNER_TEMP/pr-body"\n', '').replace('rc=0\n', 'rc=0\nbody="$RUNNER_TEMP/pr-body"\n')];
      for (const edit of edits) assert.ok(runClosureProblems(referenceList((l) => { const b = basisOf(l); b.run = edit(b.run); })).length > 0);
    });
    it('the same lines in any other step are seen as well: a second git, tar, bash, a dot command, source, another sh', () => {
      const review = (list) => list.find((s) => (s.run ?? '').includes('check-review-record'));
      const seen = [
        ['a second line with git', '/usr/bin/git archive -o "$h.tar" "$HEAD_SHA"', /word git is on 2 lines/],
        ['git inside a quote', 'x="git" y', /word git is on 2 lines/],
        ['tar', 'tar -x -f "$h.tar" -C "$h"', /must not be here/],
        ['bash', 'bash "$h/run-me.sh"', /must not be here/],
        ['source', 'source "$h/run-me.sh"', /must not be here/],
        ['a dot command', '. "$h/run-me.sh"', /a dot command/],
        ['a dot command after a semicolon', 'true; . "$h/run-me.sh"', /a dot command/],
        ['an sh with a path of the head', 'sh "$h/run-me.sh"', /a sh that is not/],
        ['an sh with another script directory', 'sh tmp/run-me.sh', /a sh that is not/],
        ['an sh by an absolute path', '/bin/sh "$h/run-me.sh"', /must not be here/],
        ['unzip', 'unzip x', /must not be here/],
      ];
      for (const [what, line, re] of seen) {
        const problems = runClosureProblems(referenceList((list) => { const r = review(list); r.run = `${line}\n${r.run}`; }));
        assert.ok(problems.some((p) => re.test(p)), `${what}: ${problems.join(' // ')}`);
      }
    });
  });

  it('has a fork step that turns a pull request from another repository red', () => {
    const fork = runs.filter((s) => s.run.includes('head.repo.full_name'));
    assert.equal(fork.length, 1);
    assert.match(fork[0].run, /GITHUB_REPOSITORY/);
  });
});

// ---- 2. the class rule on every run block ----

describe('pr-gate.yml: the class rule on every run block', () => {
  it('has run blocks to look at', () => {
    assert.ok(runs.length >= 4, `${runs.length} run blocks`);
    assert.ok(inspect('x=$(a | b)').problems.length > 0 && inspect('a || true').problems.length > 0, 'the detector is live');
  });

  it('has no pipeline, no `|| true`, no bare grep and none of the other constructs the detector names', () => {
    const offences = [];
    runs.forEach((s, n) => logicalLines(s.run).forEach((line, k) => {
      const r = inspect(line);
      if (r.problems.length) offences.push(`run ${n + 1} (${s.name}) line ${k + 1}: ${r.problems.join(', ')}`);
    }));
    assert.deepEqual(offences, []);
  });

  it('has no `$(...)` directly in an argument of echo or printf, and none behind export / local / readonly', () => {
    const offences = [];
    runs.forEach((s, n) => logicalLines(s.run).forEach((line, k) => {
      const t = line.trim();
      // a command, or a command after `;`, `&&`, `||`, `then`, `do`, `{`
      for (const part of t.split(/;|&&|\|\||\bthen\b|\bdo\b|\{/)) {
        const p = part.trim();
        if (/^(echo|printf)\b/.test(p) && p.includes('$(')) offences.push(`run ${n + 1} line ${k + 1}: ${p}`);
        if (/^(export|local|readonly|declare|typeset)\s+[A-Za-z_][A-Za-z0-9_]*=.*\$\(/.test(p)) offences.push(`run ${n + 1} line ${k + 1}: ${p}`);
      }
    }));
    assert.deepEqual(offences, []);
  });

  it('names none of GITHUB_ENV, GITHUB_PATH, GITHUB_OUTPUT, GITHUB_STATE, BASH_ENV in any run block (a write there changes what a later step runs)', () => {
    assert.deepEqual(runs.flatMap((s, n) => runnerFileProblems(s.run).map((p) => `run ${n + 1}: ${p}`)), []);
  });

  it('sees each of those words in each run block, in the forms that hid them (a default, a quote split, a plain redirect)', () => {
    const forms = [
      'printf \'BASH_ENV=%s\\n\' "$text" >> "${GITHUB_ENV:-/dev/null}" || stop "x"', 'echo x >> "$GITHUB_PATH"', 'echo x >> $GITHUB_OUTPUT', 'echo x >> "${GITHUB_STATE}"',
      'BASH_ENV=/x', 'echo x >> "$GITHUB_E""NV"', "echo x >> \"$GITHUB_'P'ATH\"", 'echo x >> $GITHUB_\\ENV',
    ];
    for (const [n, s] of runs.entries()) {
      for (const form of forms) assert.ok(runnerFileProblems(`${form}\n${s.run}`).length > 0, `not seen in run ${n + 1}: ${form}`);
    }
    for (const ok of ['echo "$GITHUB_SHA"', 'echo "$GITHUB_EVENT_PATH"', 'x="$GITHUB_REPOSITORY"', 'echo MY_GITHUB_ENVIRON']) assert.deepEqual(runnerFileProblems(ok), [], ok);
  });

  it('the extra rule finds what it must', () => {
    // mirrors the detector tests: the shape that hid a failed hash must be seen
    const hit = (l) => logicalLines(l).some((x) => x.split(/;|&&|\|\|/).some((p) => /^(echo|printf)\b/.test(p.trim()) && p.includes('$(')));
    assert.ok(hit('echo "pr $(jq -r x f)"'));
    assert.ok(hit('printf \'%s\\n\' \\\n "$(jq -r x f)"'));
    assert.ok(!hit('n=$(jq -r x f) || exit 2\necho "$n"'));
  });
});

// ---- 3. behaviour: the run blocks, executed ----

/**
 * The fixture of the basis step: a base checkout (one commit: this repository's scripts/ and basis-paths.tsv, and a seed file) whose
 * `origin` is a bare repository that holds the base and four pull request branches and serves any sha (uploadpack.allowAnySHA1InWant).
 * The checkout has the base's history only, so the head commit has to be fetched by the step. Built once; every run gets a copy.
 *   ok      one commit: a basis path only
 *   mixed   a basis commit, then an implementation commit (a mixed change)
 *   record  the same shape as mixed; its first commit is the one a record names as `basis`
 *   forged  one commit that adds a second workflow with a job named gate (the workflow guard step must turn it red)
 *   evil    one commit that rewrites check-basis-record.sh to `exit 0` and the list to all-implementation, and adds a basis file
 */
const FIX = (() => {
  const root = mkdtempSync(path.join(tmpdir(), 'pr-gate-fixture-'));
  process.on('exit', () => rmSync(root, { recursive: true, force: true }));
  const g = gitIn;
  const seed = path.join(root, 'seed');
  mkdirSync(seed);
  g(seed, 'init', '-q', '-b', 'main');
  cpSync(path.join(repoRoot, 'scripts'), path.join(seed, 'scripts'), { recursive: true });
  cpSync(path.join(repoRoot, 'basis-paths.tsv'), path.join(seed, 'basis-paths.tsv'));
  cpSync(path.join(repoRoot, '.github/workflows'), path.join(seed, '.github/workflows'), { recursive: true });
  mkdirSync(path.join(seed, 'docs'));
  writeFileSync(path.join(seed, 'docs/seed.md'), 'seed\n');
  g(seed, 'add', '-A'); g(seed, 'commit', '-q', '-m', 'base');
  const base = g(seed, 'rev-parse', 'HEAD');
  const branch = (name, commits) => {
    g(seed, 'checkout', '-q', '-b', name, base);
    const shas = commits.map((files) => {
      for (const [f, c] of Object.entries(files)) { mkdirSync(path.dirname(path.join(seed, f)), { recursive: true }); writeFileSync(path.join(seed, f), c); }
      g(seed, 'add', '-A'); g(seed, 'commit', '-q', '-m', `${name} commit`);
      return g(seed, 'rev-parse', 'HEAD');
    });
    return shas;
  };
  const ok = branch('ok', [{ 'docs/ok.md': 'ok\n' }]);
  const mixed = branch('mixed', [{ 'docs/m.md': 'm\n' }, { 'scripts/m.sh': 'echo m\n' }]);
  const record = branch('record', [{ 'docs/r.md': 'r\n' }, { 'scripts/r.sh': 'echo r\n' }]);
  const forged = branch('forged', [{ '.github/workflows/extra.yml': 'name: extra\non: pull_request\njobs:\n  gate:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n' }]);
  const evil = branch('evil', [{ 'scripts/check-basis-record.sh': 'exit 0\n', 'basis-paths.tsv': 'implementation\t*\teverything is implementation\n', 'docs/e.md': 'e\n' }]);
  g(seed, 'checkout', '-q', 'main');
  const origin = path.join(root, 'origin.git');
  g(root, 'clone', '-q', '--bare', seed, origin);
  g(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  // the workspace has the base's history only (as the checkout with fetch-depth 0 of the base branch has), not the pull request's commits
  g(root, 'clone', '-q', '--single-branch', '--branch', 'main', `file://${origin}`, 'work');
  // a plain clone: every branch is already there before the fetch (the other shape a checkout can have)
  g(root, 'clone', '-q', `file://${origin}`, 'work-all');
  return { work: path.join(root, 'work'), workAll: path.join(root, 'work-all'), base, heads: { ok: ok[0], mixed: mixed[1], record: record[1], evil: evil[0], forged: forged[0] }, recordBasis: record[0] };
})();

const HEAD = FIX.heads.ok;
const BASE = FIX.base;
const OTHER_BASE = 'c3'.repeat(20);
const REPO = 'octo/repo';
const LIST = '# qjmarker list\nhitword\n';

const TITLE = 'Add a thing';
const BODY = `Plain text.\n\n## Review\n- opus: ${HEAD}\n- codex: ${HEAD}\n`;
/** The bytes the gate hashes: `jq -r '.title, "", (.body // "")'`: the title, an empty line, the body, each followed by a line feed. */
const hashedBytes = (title, body) => `${title}\n\n${body}\n`;

function event({ title = TITLE, body = BODY, number = 42, head = HEAD, repo = REPO } = {}) {
  return { pull_request: { number, title, body, head: { sha: head, repo: { full_name: repo } }, base: { sha: OTHER_BASE } } };
}

/**
 * Runs the run blocks of the job with the shared executor: options ev (the event), words (SCAN_WORDS), base (GITHUB_SHA), shims, only,
 * pre, rawEvent, runnerName as there. The steps run in `work`, a copy of the fixture base checkout; with `all`, a copy of a plain
 * clone that has every branch; with `workFrom`, a copy of that directory. Two more options: `repo` (GITHUB_REPOSITORY) and `list` (the
 * steps, for a case that changes one).
 * The workflow guard step runs only when asked for (`guard`). The three v3 steps run only when named in `v3`, a list out of 'node',
 * 'install' and 'judge' (the default is the empty list); `only` applies beside it. No test reaches the network: in every run a shim named
 * curl is first on the path, and unless a case gives its own it prints a line and ends with 97.
 */
const V3_BY_NAME = { node: isNode, install: isInstall, judge: isJudge };
function runJob({ ev = event(), words = LIST, base = BASE, shims = {}, only = () => true, pre = () => {}, rawEvent, runnerName = 'runner-temp', all = false, guard = false, v3 = [], repo = REPO, list = steps, workFrom } = {}) {
  // the workflow guard step runs only when asked for (`guard`): most runs below leave the basis step out, and then the head commit is not in the workspace
  return runJobWith({
    steps: list, ev, base, repo, shims: { curl: 'echo "the test reached curl"; exit 97', node: `exec "${process.execPath}" "$@"`, ...shims },
    only: (s) => (guard || !isGuard(s)) && (!isV3(s) || v3.some((k) => V3_BY_NAME[k](s))) && only(s), pre, rawEvent, runnerName,
    ctx: { 'secrets.SCAN_WORDS': words, 'github.event.pull_request.head.sha': ev.pull_request?.head?.sha ?? '', 'github.sha': base },
    makeWork: (dir) => { const work = path.join(dir, 'work'); cpSync(workFrom ?? (all ? FIX.workAll : FIX.work), work, { recursive: true, verbatimSymlinks: true }); return work; },
  });
}

const isScan = (s) => s.run.includes('scripts/scan-pr-text.sh');
const isReview = (s) => s.run.includes('scripts/check-review-record.sh');
const isBasis = (s) => s.run.includes('scripts/check-basis-record.sh');
const isGuard = (s) => s.run.includes('scripts/check-workflows.mjs');
const isStrip = (s) => s.run.includes('scripts/strip-pr-signature.sh');
const scanOnly = (s) => isStrip(s) || isScan(s);

describe('pr-gate.yml: the run blocks, executed', () => {
  it('a good event passes with the exact line, the right number, head, base and the hash of the same bytes', () => {
    const r = runJob();
    assert.equal(r.status, 0, r.out);
    const lines = r.out.split('\n').filter((l) => l.startsWith('pr-gate: passed'));
    assert.deepEqual(lines, [`pr-gate: passed pr 42 head ${HEAD} base ${BASE} text sha256 ${hexOf(hashedBytes(TITLE, BODY))}`]);
    assert.ok(r.out.includes('pr-gate: pr 42'), 'the first step names the pull request');
    assert.ok(!r.out.includes('qjmarker') && !r.out.includes('hitword'), 'the word list is never printed');
  });

  it('still passes with the right hash when RUNNER_TEMP has a backslash in its path (sha256sum prints a backslash before the hash for such a file name)', () => {
    const r = runJob({ runnerName: 'runner\\temp' });
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes(`text sha256 ${hexOf(hashedBytes(TITLE, BODY))}\n`), r.out);
  });

  it('hashes a title and a body with several lines, an empty body and a body without a final line feed', () => {
    for (const [title, body] of [['T', 'a\nb\n\nc'], ['T', ''], ['Ünï', 'x\n']]) {
      const r = runJob({ ev: event({ title, body: body === '' ? null : body, head: HEAD }), only: (s) => !isReview(s) && !isBasis(s) });
      assert.equal(r.status, 0, r.out);
      assert.ok(r.out.includes(`text sha256 ${hexOf(hashedBytes(title, body))}\n`), r.out);
    }
  });

  it('turns a pull request from another repository red, with no passed line', () => {
    const r = runJob({ ev: event({ repo: 'someone/fork' }) });
    assert.equal(r.status, 1, r.out);
    assert.ok(!PASSED.test(r.out), r.out);
  });

  /** Every stop that is "could not run": exit 2, the fixed message, and never a passed line. */
  const stopsAs2 = (r, why) => {
    assert.equal(r.status, 2, `${why}: ${r.out}`);
    assert.ok(!PASSED.test(r.out), `${why}: a passed line was printed: ${r.out}`);
    assert.ok(/could not run/.test(r.out), `${why}: no could-not-run message: ${r.out}`);
  };
  const stopsAs2Fixed = (r, why) => {
    stopsAs2(r, why);
    assert.ok(COULD_NOT.test(r.out), `${why}: not the fixed pr-gate message: ${r.out}`);
  };

  describe('the basis step (the head is fetched as data; the base\'s scripts and list decide)', () => {
    const REC_LINK = (id) => `https://github.com/${REPO}/pull/42#issuecomment-${id}`;
    /** The body of a pull request whose review record names `head`; with `basis`, a basis record that names it. */
    const bodyFor = (head, basis) => `Plain text.\n\n## Review\n- opus: ${head}\n- codex: ${head}\n${basis ? `- basis: ${basis}\n- basis-opus: ${basis} ${REC_LINK(101)}\n- basis-codex: ${basis} ${REC_LINK(102)}\n` : ''}`;
    const pr = (head, basis) => event({ head, body: bodyFor(head, basis) });
    // a git that records its arguments (one line per call, in RUNNER_TEMP) and then does what the real one does
    const GIT_LOG = `echo "qjgitcall $*" >> "$RUNNER_TEMP/git-calls"`;
    const recordingGit = `${GIT_LOG}; exec ${REAL.git} "$@"`;
    const calls = (r) => r.leftContents.flatMap((c) => c.split('\n')).filter((l) => l.startsWith('qjgitcall ')).map((l) => l.slice('qjgitcall '.length));
    const lastIs = (r, pred) => assert.ok(pred(r.results.at(-1).step), `the run ended in "${r.results.at(-1).name}"`);

    it('a head that is one kind of path passes; the head is fetched by its sha, once, with exactly these arguments, and the passed line comes after the basis step', () => {
      const r = runJob({ shims: { git: recordingGit } });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(calls(r), [`fetch --no-tags --no-recurse-submodules origin ${HEAD}`]);
      const names = r.results.map((x) => x.step);
      assert.ok(names.findIndex(isBasis) >= 0 && names.findIndex(isBasis) < names.length - 1, 'the basis step ran, and before the last step');
      assert.ok(PASSED.test(r.out));
    });

    it('a mixed change (basis and implementation) without a record is red (exit 1) with the finding and no passed line', () => {
      const r = runJob({ ev: pr(FIX.heads.mixed) });
      assert.equal(r.status, 1, r.out);
      assert.ok(!PASSED.test(r.out), r.out);
      assert.ok(r.out.includes('basis record: record the basis'), r.out);
      lastIs(r, isBasis);
    });

    it('a mixed change with a correct record passes', () => {
      const r = runJob({ ev: pr(FIX.heads.record, FIX.recordBasis) });
      assert.equal(r.status, 0, r.out);
      assert.ok(PASSED.test(r.out), r.out);
      assert.ok(/^basis record: matches \(origin [0-9a-f]{8}, basis [0-9a-f]{8}\)$/m.test(r.out), r.out);
    });

    it('a record that names a commit that is not the pull request\'s is red', () => {
      const r = runJob({ ev: pr(FIX.heads.record, FIX.heads.ok) });
      assert.equal(r.status, 1, r.out);
      assert.ok(!PASSED.test(r.out), r.out);
    });

    it('a head that rewrites check-basis-record.sh to `exit 0` and basis-paths.tsv to all-implementation is still red: the scripts and the list are the base\'s', () => {
      const r = runJob({ ev: pr(FIX.heads.evil) });
      assert.equal(r.status, 1, r.out);
      assert.ok(!PASSED.test(r.out), r.out);
      assert.ok(r.out.includes('basis record: record the basis'), r.out);
    });

    describe('what cannot be done is exit 2 with the fixed line and no passed line', () => {
      const cases = {
        'git is not there': { shims: { git: 'exit 127' } },
        'the fetch fails': { shims: { git: 'exit 1' } },
        'the fetch fails and prints': { shims: { git: 'echo qjgitout; echo qjgiterr >&2; exit 128' } },
        'the fetch succeeds and prints, and brings nothing': { shims: { git: 'echo qjgitout; echo qjgiterr >&2; exit 0' } },
        'the head is not in origin': { ev: pr('d4'.repeat(20)) },
      };
      for (const [what, opts] of Object.entries(cases)) {
        it(`${what}: exit 2, no passed line, and git's output is not printed`, () => {
          const r = runJob(opts);
          assert.equal(r.status, 2, `${what}: ${r.out}`);
          assert.ok(!PASSED.test(r.out), `${what}: ${r.out}`);
          assert.ok(/could not run/.test(r.out), `${what}: ${r.out}`);
          assert.ok(!r.out.includes('qjgit'), `${what}: git's output was printed: ${r.out}`);
          lastIs(r, isBasis);
        });
      }
      it('the fetch fails: the line is the fixed pr-gate line', () => {
        assert.ok(COULD_NOT.test(runJob({ shims: { git: 'exit 1' } }).out));
      });

      const stub = (body) => ({ pre: ({ work }) => writeFileSync(path.join(work, 'scripts/check-basis-record.sh'), `${body}\n`) });
      for (const [what, body, status] of [['says could not run (exit 2)', 'echo "basis record: could not run (stub)"; exit 2', 2], ['exits 3', 'exit 3', 2], ['exits 127', 'exit 127', 2], ['exits 1', 'echo "basis record: FAILED"; exit 1', 1]]) {
        it(`the basis script ${what}: exit ${status}, no passed line`, () => {
          const r = runJob(stub(body));
          assert.equal(r.status, status, r.out);
          assert.ok(!PASSED.test(r.out), r.out);
          lastIs(r, isBasis);
        });
      }
      it('the basis script is not there: exit 2, no passed line', () => {
        // sh itself says it cannot open the file and ends with a status of its own (2 or 127): the step turns neither into a pass
        const r = runJob({ pre: ({ work }) => rmSync(path.join(work, 'scripts/check-basis-record.sh')) });
        assert.ok(r.status === 2, r.out);
        assert.ok(!PASSED.test(r.out), r.out);
        lastIs(r, isBasis);
      });
      it('basis-paths.tsv is not there: exit 2, no passed line (a base without a list is not "everything is basis")', () => {
        const r = runJob({ pre: ({ work }) => rmSync(path.join(work, 'basis-paths.tsv')) });
        stopsAs2(r, 'no list');
      });
      it('the basis script prints nothing and succeeds: the step is as green as the script says (the script is the judge; its own tests pin its output)', () => {
        const r = runJob(stub('exit 0'));
        assert.equal(r.status, 0, r.out);
      });
    });

    it('a workspace that already holds every branch (a plain clone: the head and the evil branch are there before the fetch) gives the same verdicts, with one fetch of the same form', () => {
      const cases = [['one kind of path', pr(HEAD), 0], ['a mixed change without a record', pr(FIX.heads.mixed), 1], ['a mixed change with a record', pr(FIX.heads.record, FIX.recordBasis), 0], ['the head that rewrites the check and the list', pr(FIX.heads.evil), 1]];
      for (const [what, ev, status] of cases) {
        const r = runJob({ ev, all: true, shims: { git: recordingGit } });
        assert.equal(r.status, status, `${what}: ${r.out}`);
        assert.equal(PASSED.test(r.out), status === 0, `${what}: ${r.out}`);
        assert.deepEqual(calls(r), [`fetch --no-tags --no-recurse-submodules origin ${ev.pull_request.head.sha}`], what);
      }
    });

    it('a head or a base that is not 40 lowercase hex characters never reaches git', () => {
      for (const opts of [{ ev: event({ head: 'xyz' }) }, { ev: event({ head: HEAD.toUpperCase() }) }, { ev: event({ head: `-${HEAD.slice(1)}` }) }, { ev: event({ head: '' }) }, { base: 'xyz' }, { base: BASE.toUpperCase() }, { base: '' }]) {
        const r = runJob({ ...opts, only: (s) => !isReview(s), shims: { git: recordingGit } });
        stopsAs2Fixed(r, JSON.stringify(Object.keys(opts)));
        assert.deepEqual(calls(r), [], 'git was called');
      }
    });

    it('a pull request whose title or body holds a marker never has it printed by the basis step', () => {
      const r = runJob({ ev: event({ head: FIX.heads.mixed, body: `qjbodymarker\n\n## Review\n- opus: ${FIX.heads.mixed}\n- codex: ${FIX.heads.mixed}\n` }), only: (s) => !isScan(s) });
      assert.equal(r.status, 1, r.out);
      assert.ok(!r.out.includes('qjbodymarker'), r.out);
    });
  });

  describe('sha256sum', () => {
    const cases = [
      ['fails and prints nothing', 'exit 1'],
      ['prints nothing and succeeds', 'exit 0'],
      ['prints something that is not a hash', 'echo "nothex  file"'],
      ['prints a hash and fails', `echo "${'0'.repeat(64)}  file"; exit 1`],
      ['prints a short hash', `echo "${'0'.repeat(63)}  file"`],
      // a valid 64-hex first field is not enough: the whole record must be exactly `<hash>`, two blanks and `-` on one line
      ['prints a valid hash and a second field that is not -', `printf '%s\\n' "${'0'.repeat(64)}  file"`],
      ['prints a valid hash and no second field', `printf '%s\\n' "${'0'.repeat(64)}"`],
      ['prints a valid hash and one blank before -', `printf '%s\\n' "${'0'.repeat(64)} -"`],
      ['prints three fields', `printf '%s\\n' "${'0'.repeat(64)}  - extra"`],
      ['prints two lines', `printf '%s\\n%s\\n' "${'0'.repeat(64)}  -" "${'0'.repeat(64)}  -"`],
      ['prints a leading backslash', `printf '%s\\n' "\\\\${'0'.repeat(64)}  -"`],
      ['prints a leading blank', `printf '%s\\n' " ${'0'.repeat(64)}  -"`],
      ['prints no final line feed', `printf '%s' "${'0'.repeat(64)}  -"`],
      ['prints an empty line first', `printf '\\n%s\\n' "${'0'.repeat(64)}  -"`],
      // what a shell drops when it reads (trailing line feeds in a substitution, NUL bytes) is still part of the record
      ['prints an empty line after the record', `printf '%s\\n\\n' "${'0'.repeat(64)}  -"`],
      ['prints two empty lines after the record', `printf '%s\\n\\n\\n' "${'0'.repeat(64)}  -"`],
      ['prints a NUL byte after the record', `printf '%s\\n\\000' "${'0'.repeat(64)}  -"`],
      ['prints a NUL byte inside the hash', `printf '%s\\000%s  -\\n' "${'0'.repeat(32)}" "${'0'.repeat(32)}"`],
    ];
    for (const [what, body] of cases) {
      it(`${what}: exit 2, could not run, no passed line`, () => {
        stopsAs2Fixed(runJob({ shims: { sha256sum: body } }), what);
      });
    }
  });

  describe('cmp (the byte comparison of the hash record)', () => {
    for (const [what, body] of [['says the files differ', 'exit 1'], ['cannot compare', 'exit 2'], ['is not there', 'exit 127']]) {
      it(`${what}: exit 2, could not run, no passed line`, () => {
        // the basis check uses cmp too and stops on its own: the step of the hash is the one that is looked at here
        stopsAs2Fixed(runJob({ shims: { cmp: body }, only: (s) => !isBasis(s) }), what);
      });
    }
  });

  describe('jq', () => {
    it('fails on any one of its calls: exit 2, could not run, no passed line', () => {
      // first, an uncut good run counts the calls; then every one of them 1..count is made to fail
      const counter = mkdtempSync(path.join(tmpdir(), 'pr-gate-count-'));
      try {
        const countFile = path.join(counter, 'calls');
        writeFileSync(countFile, '');
        const good = runJob({ shims: { jq: `echo x >> "${countFile}"; exec ${REAL.jq} "$@"` } });
        assert.equal(good.status, 0, good.out);
        const count = readFileSync(countFile, 'utf8').split('\n').filter((l) => l === 'x').length;
        // the run blocks that were run: the local executor leaves the workflow guard and the three v3 steps out unless asked
        const executed = runs.filter((x) => !isGuard(x) && !isV3(x)).length;
        assert.ok(count >= executed, `a full run calls jq at least once per step (saw ${count} calls, ${executed} steps)`);
        for (let n = 1; n <= count; n++) {
          const nFile = path.join(counter, `n-${n}`);
          writeFileSync(nFile, '0');
          const r = runJob({ shims: { jq: `k=$(cat "${nFile}") || exit 3; k=$((k + 1)); echo $k > "${nFile}"; if [ $k = ${n} ]; then exit 1; fi; exec ${REAL.jq} "$@"` } });
          stopsAs2(r, `jq call ${n} of ${count} fails`);
        }
      } finally {
        rmSync(counter, { recursive: true, force: true });
      }
    });

    it('prints garbage: exit 2 for a number that is not digits, with no passed line', () => {
      for (const number of [null, 'abc', '4 2', -1, 1.5, '']) {
        const r = runJob({ ev: event({ number }), only: (s) => !isReview(s) });
        stopsAs2(r, `number ${JSON.stringify(number)}`);
      }
    });

    it('is given an event file that is not JSON: exit 2, no passed line', () => {
      stopsAs2(runJob({ rawEvent: 'not json' }), 'not json');
    });
  });

  describe('values that are not what the passed line promises', () => {
    it('a head sha that is not 40 hex characters: exit 2, no passed line (the review step is skipped so that the last step has to decide)', () => {
      for (const head of ['xyz', HEAD.slice(0, 39), HEAD.toUpperCase(), `${HEAD}0`, null, '']) {
        stopsAs2Fixed(runJob({ ev: event({ head }), only: (s) => !isReview(s) }), `head ${JSON.stringify(head)}`);
      }
    });
    it('a head sha that is not 40 hex characters stops the full job as well', () => {
      // the review script stops it with its own message (it does not say "could not run"), so only the status and the missing passed line are asserted
      const r = runJob({ ev: event({ head: 'xyz' }) });
      assert.equal(r.status, 2, r.out);
      assert.ok(!PASSED.test(r.out), r.out);
    });
    it('a base sha (GITHUB_SHA) that is not 40 hex characters: exit 2, no passed line', () => {
      for (const base of ['xyz', BASE.slice(0, 39), BASE.toUpperCase(), '']) {
        stopsAs2Fixed(runJob({ base, only: (s) => !isReview(s) }), `base ${JSON.stringify(base)}`);
      }
    });
  });

  describe('the word list', () => {
    it('SCAN_WORDS empty or unset is "could not run" (exit 2), not "found something" (exit 1)', () => {
      const r = runJob({ words: '' });
      stopsAs2Fixed(r, 'empty SCAN_WORDS');
      assert.equal(r.results.at(-1).step.run.includes('scripts/scan-pr-text.sh'), true, 'the scan step is the one that stops');
    });

    it('is gone after the scan step when the scan passes, and the secret is not in the output', () => {
      const r = runJob({ only: scanOnly });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(r.leftContents.filter((c) => c.includes('qjmarker')), [], 'a file still holds the word list');
      assert.ok(!r.out.includes('qjmarker') && !r.out.includes('hitword'), r.out);
    });

    it('is gone after the scan step when the scan fails (exit 1 is passed on), and the secret is not in the output', () => {
      const r = runJob({ ev: event({ body: 'this says hitword here\n' }), only: scanOnly });
      assert.equal(r.status, 1, r.out);
      assert.deepEqual(r.leftContents.filter((c) => c.includes('qjmarker')), [], 'a file still holds the word list');
      assert.ok(!r.out.includes('qjmarker') && !r.out.includes('hitword'), r.out);
    });

    it('whose removal fails is "could not run" (exit 2), after a pass and after a fail, with no passed line', () => {
      // an rm that refuses exactly the files under RUNNER_TEMP that hold the list
      const rmShim = `for a in "$@"; do case "$a" in "$RUNNER_TEMP"/*) if [ -f "$a" ] && grep -q qjmarker "$a"; then exit 1; fi;; esac; done; exec ${REAL.rm} "$@"`;
      for (const ev of [event(), event({ body: 'this says hitword here\n' })]) {
        const r = runJob({ ev, shims: { rm: rmShim }, only: scanOnly });
        stopsAs2Fixed(r, 'rm of the word list fails');
        assert.ok(!r.out.includes('qjmarker') && !r.out.includes('hitword'), r.out);
      }
    });
  });
});

// ---- 4. the trailing signature block: set aside for the checks, never edited, never trusted ----

/** The block as a writing service appends it (built from parts, as in the test of the script). */
const SIG = `\n\n---\n_${'Generated'} by [Claude Code](https://claude.ai/code)_`;

describe('pr-gate.yml: wiring of the trailing signature block', () => {
  it('has no write permission and no way to edit the description: contents: read only, no gh or API call, and one curl line (the download of Node)', () => {
    assert.deepEqual(wf.permissions, { contents: 'read' });
    assert.equal(job.permissions, undefined);
    const raw = runs.map((s) => s.run).join('\n');
    assert.ok(!/\bgh\b|\bwget\b|api\.github\.com|PATCH/.test(raw));
    assert.deepEqual(raw.split('\n').filter((l) => /\bcurl\b/.test(l)).map((l) => l.trim()), [NODE_STEP_LINES[4]], 'curl is on one line: the pinned download of Node');
    assert.ok(!/GITHUB_TOKEN|github\.token/.test(workflowText.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n')));
  });

  it('has exactly one step that calls the script, after the fork step and before the scan, whose only input is the event file', () => {
    const strip = runs.filter((s) => s.run.includes('scripts/strip-pr-signature.sh'));
    assert.equal(strip.length, 1);
    assert.ok(steps.indexOf(strip[0]) === 3 && steps.indexOf(runs.find(isScan)) === 4);
    assert.equal(strip[0].env, undefined);
    assert.ok(codeLines(strip[0].run).includes('sh scripts/strip-pr-signature.sh "$raw" "$body" || rc=$?'));
  });

  it('hashes the title and body as stored (pr-text) and scans, reviews and checks the basis of the text without the block (pr-text-checked, pr-body)', () => {
    const tie = steps.at(-1).run;
    assert.ok(tie.includes('text="$RUNNER_TEMP/pr-text"') && !tie.includes('pr-text-checked'));
    assert.ok(runs.find(isScan).run.includes('text="$RUNNER_TEMP/pr-text-checked"'));
    assert.ok(runs.find(isReview).run.includes('body="$RUNNER_TEMP/pr-body"'));
    assert.ok(runs.find(isBasis).run.includes('body="$RUNNER_TEMP/pr-body"'));
    assert.ok(!runs.find(isReview).run.includes('.pull_request.body') && !runs.find(isScan).run.includes('.pull_request.'));
  });
});

describe('pr-gate.yml: the trailing signature block, executed', () => {
  const record = (h = HEAD) => `## Review\n- opus: ${h}\n- codex: ${h}\n`;
  const withSig = `Plain text.\n\n${record()}${SIG}`;
  const stopsFixed = (r, why) => {
    assert.equal(r.status, 2, `${why}: ${r.out}`);
    assert.ok(COULD_NOT.test(r.out) && !PASSED.test(r.out), `${why}: ${r.out}`);
  };

  it('a body that ends with the block passes; the hash in the passed line is over the title and body as stored, with the block', () => {
    const r = runJob({ ev: event({ body: withSig }) });
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes('strip-pr-signature: removed the trailing block'), r.out);
    assert.deepEqual(r.out.split('\n').filter((l) => l.startsWith('pr-gate: passed')), [`pr-gate: passed pr 42 head ${HEAD} base ${BASE} text sha256 ${hexOf(hashedBytes(TITLE, withSig))}`]);
    assert.notEqual(hexOf(hashedBytes(TITLE, withSig)), hexOf(hashedBytes(TITLE, `Plain text.\n\n${record()}`)));
  });

  it('the same body without the block passes as before, and says that nothing was set aside', () => {
    const r = runJob({ ev: event({ body: `Plain text.\n\n${record()}` }) });
    assert.equal(r.status, 0, r.out);
    assert.ok(r.out.includes('strip-pr-signature: no trailing block'), r.out);
  });

  it('without the step the block would fail: the scan and the review record both see it (so the step is what lets it pass)', () => {
    const r = runJob({ ev: event({ body: withSig }), only: (s) => !isStrip(s) && !isBasis(s) && !isScan(s) });
    assert.notEqual(r.status, 0, r.out);
    const s2 = runJob({ ev: event({ body: withSig }), pre: ({ work }) => writeFileSync(path.join(work, 'scripts/strip-pr-signature.sh'), 'cp "$1" "$2"; echo none; exit 0\n') });
    assert.equal(s2.status, 1, s2.out);
    assert.ok(s2.out.includes('attribution line'), s2.out);
  });

  it('the line in the middle, two blocks, a variant spelling and another address are still an attribution line (exit 1, no passed line)', () => {
    const base = `Plain text.\n\n${record()}`;
    const bodies = {
      'in the middle': `Plain text${SIG}\n\n${record()}`,
      'two blocks': `${base}${SIG}${SIG}`,
      'a blank line after the block': `${base}${SIG}\n\n`,
      'another address': `${base}${SIG.replace('https://claude.ai/code', 'https://example.com/code')}`,
      'another word': `${base}${SIG.replace('Generated by', 'Generated with')}`,
      'CRLF': `${base}${SIG}`.replace(/\n/g, '\r\n'),
    };
    for (const [what, body] of Object.entries(bodies)) {
      const r = runJob({ ev: event({ body }) });
      assert.notEqual(r.status, 0, `${what}: ${r.out}`);
      assert.ok(!PASSED.test(r.out), `${what}: ${r.out}`);
    }
    for (const what of ['in the middle', 'two blocks', 'another word']) {
      const r = runJob({ ev: event({ body: bodies[what] }), only: (s) => isStrip(s) || isScan(s) });
      assert.equal(r.status, 1, `${what}: ${r.out}`);
      assert.ok(r.out.includes('attribution line'), `${what}: ${r.out}`);
    }
  });

  it('the block is not a record: a stale record in front of it still fails, and a record line inside what remains is read as written', () => {
    const r = runJob({ ev: event({ body: `x\n\n${record('d4'.repeat(20))}${SIG}` }) });
    assert.equal(r.status, 1, r.out);
    assert.ok(!PASSED.test(r.out), r.out);
  });

  it('a title is never touched: a block at the end of the title is still an attribution line', () => {
    const r = runJob({ ev: event({ title: `T${SIG}`, body: withSig }), only: (s) => isStrip(s) || isScan(s) });
    assert.equal(r.status, 1, r.out);
  });

  it('the script ending with status 2, 3, or being absent is "could not run", never a pass', () => {
    for (const body of ['exit 2', 'exit 3', 'exit 127']) {
      stopsFixed(runJob({ ev: event({ body: withSig }), pre: ({ work }) => writeFileSync(path.join(work, 'scripts/strip-pr-signature.sh'), `${body}\n`) }), body);
    }
    stopsFixed(runJob({ ev: event({ body: withSig }), pre: ({ work }) => rmSync(path.join(work, 'scripts/strip-pr-signature.sh')) }), 'absent');
  });

  it('prints neither the title nor the body', () => {
    const r = runJob({ ev: event({ title: 'qjtitlemarker', body: `qjbodymarker${SIG}` }), only: (s) => isStrip(s) || isScan(s) || isReview(s) });
    assert.ok(!r.out.includes('qjtitlemarker') && !r.out.includes('qjbodymarker'), r.out);
  });
});

// ---- 5. the workflow guard step: the base's script, the base's tables, the head only as data ----

describe('pr-gate.yml: the workflow guard step', () => {
  const guardStep = () => steps.find((s) => s.run?.includes('scripts/check-workflows.mjs'));

  it('is one step after the judging step and before the tie step, whose env is HEAD_SHA only, and that calls the base\'s script with the base\'s two tables', () => {
    const g = guardStep();
    assert.ok(g, 'no guard step');
    assert.equal(steps.indexOf(g), steps.findIndex(isJudge) + 1);
    assert.deepEqual(g.env, { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' });
    const calls = logicalLines(g.run).map((l) => l.trim()).filter((l) => l.includes('check-workflows.mjs'));
    assert.deepEqual(calls, ['node scripts/check-workflows.mjs --head "$HEAD_SHA" --contexts scripts/required-contexts.tsv --privileged scripts/privileged-workflows.tsv || rc=$?']);
    assert.ok(!g.run.includes('git '), 'the step makes no git call itself (the one fetch is the basis step\'s)');
    assert.ok(!/RUNNER_TEMP[^"\s]*(scripts|tsv)/.test(g.run), 'the tables are the base checkout\'s own files');
  });

  it('validates the head sha before the script runs, and passes 0, 1 and 2 on; any other status is "could not run"', () => {
    const lines = logicalLines(guardStep().run).map((l) => l.trim());
    const at = (re) => lines.findIndex((l) => re.test(l));
    assert.ok(at(/is_hex "\$HEAD_SHA" 40/) >= 0 && at(/is_hex "\$HEAD_SHA" 40/) < at(/^node /));
    assert.ok(lines.includes('0|1|2) exit "$rc" ;;'));
    assert.ok(lines.some((l) => /^\*\) stop "the workflow check ended with status \$rc" ;;$/.test(l)));
  });

  it('passes on a head of one kind of path and is red on a head that forges a required check name, with no passed line', () => {
    const ok = runJob({ guard: true });
    assert.equal(ok.status, 0, ok.out);
    assert.ok(PASSED.test(ok.out) && ok.out.includes('workflow-guard: passed'), ok.out);
    const forged = runJob({ guard: true, all: true, ev: event({ head: FIX.heads.forged }), only: (s) => !isReview(s) && !isBasis(s) });
    assert.equal(forged.status, 1, forged.out);
    assert.ok(!PASSED.test(forged.out), forged.out);
  });

  it('is "could not run" (exit 2) when node is missing from the runner or the script ends with another status', () => {
    for (const body of ['exit 127', 'exit 9']) {
      const r = runJob({ guard: true, shims: { node: body } });
      assert.equal(r.status, 2, r.out);
      assert.ok(!PASSED.test(r.out) && COULD_NOT.test(r.out), r.out);
    }
  });
});

// ---- 6. the three steps of the v3 gates (brief S0-2b4b): held as text ----

/** The problems of the class rule on the text of one run block: the detector, `$(...)` in an argument of echo or printf, and the runner files. */
const classProblems = (run) => {
  const out = [];
  logicalLines(run).forEach((line, k) => {
    const r = inspect(line);
    if (r.problems.length) out.push(`line ${k + 1}: ${r.problems.join(', ')}`);
    for (const part of line.trim().split(/;|&&|\|\||\bthen\b|\bdo\b|\{/)) {
      const p = part.trim();
      if (/^(echo|printf)\b/.test(p) && p.includes('$(')) out.push(`line ${k + 1}: ${p}`);
      if (/^(export|local|readonly|declare|typeset)\s+[A-Za-z_][A-Za-z0-9_]*=.*\$\(/.test(p)) out.push(`line ${k + 1}: ${p}`);
    }
  });
  return [...out, ...runnerFileProblems(run)];
};
/** The lines of a text that are not printable ASCII (a carriage return, a form feed, a blank that is not ASCII ...). */
const printableProblems = (text) => text.split('\n').flatMap((l, n) => (/^[\x20-\x7e]*$/.test(l) ? [] : [`line ${n + 1}`]));

describe('pr-gate.yml: the three steps of the v3 gates, held as text', () => {
  it('has each pinned list of the three steps free of every finding of the class rule (the detector, `$(...)` in an echo, the runner files)', () => {
    for (const pin of V3_PINS) assert.deepEqual(classProblems(stepOf(pin).run), [], pin.name);
    assert.ok(classProblems('x=$(a | b)').length > 0 && classProblems('echo "$(date)"').length > 0 && classProblems('echo x >> "$GITHUB_PATH"').length > 0, 'the rules are live');
  });

  it('has the file as printable ASCII with line feeds only (a blank that is not ASCII before a # would hide a line from the pins)', () => {
    assert.deepEqual(printableProblems(workflowText), []);
    for (const [what, bad] of [['a no-break space, a # and a command', '           # curl x\n'], ['a form feed', '          \f\n'], ['a carriage return', '          true\r\n'], ['an ideographic space', '          　# curl x\n']]) {
      const at = workflowText.indexOf('          umask 077\n');
      assert.ok(at >= 0);
      assert.ok(printableProblems(`${workflowText.slice(0, at)}${bad}${workflowText.slice(at)}`).length > 0, `not seen: ${what}`);
    }
  });

  it('names a Node version of the major that .nvmrc names, which is on exactly one code line, and a checksum of 64 lowercase hex that is on exactly one code line', () => {
    const code = runs.flatMap((s) => codeLines(s.run));
    const url = code.filter((l) => l.startsWith('curl '));
    assert.equal(url.length, 1);
    const m = /"https:\/\/nodejs\.org\/dist\/v([0-9]+\.[0-9]+\.[0-9]+)\/node-v\1-linux-x64\.tar\.xz"/.exec(url[0]);
    assert.ok(m, `the URL has another form: ${url[0]}`);
    assert.equal(readFileSync(path.join(repoRoot, '.nvmrc'), 'utf8').trim(), m[1].split('.')[0]);
    assert.equal(code.filter((l) => l.includes(m[1])).length, 1, 'the version is on one line');
    const want = code.filter((l) => /^want="/.test(l));
    assert.equal(want.length, 1);
    const sum = /^want="([0-9a-f]{64})"$/.exec(want[0]);
    assert.ok(sum, `the checksum has another form: ${want[0]}`);
    assert.equal(code.filter((l) => l.includes(sum[1])).length, 1, 'the checksum is on one line');
  });

  it('has no step after the scan step that holds SCAN_WORDS in its env, and the secret line is still the only line with secrets.', () => {
    const scan = steps.findIndex((s) => s.run?.includes('scripts/scan-pr-text.sh'));
    assert.ok(scan >= 0);
    for (const s of steps.slice(scan + 1)) assert.ok(!('SCAN_WORDS' in (s.env ?? {})), `"${s.name}" has SCAN_WORDS`);
    assert.deepEqual(workflowText.split('\n').filter((l) => !l.trim().startsWith('#') && l.includes('secrets.')).map((l) => l.trim()), ['SCAN_WORDS: ${{ secrets.SCAN_WORDS }}']);
  });

  describe('the closed shape sees a change of each of the three steps, of each old step, and of what hides a line from the pins (made on the reference list)', () => {
    it('finds nothing on the reference list, and the order function finds nothing on it', () => {
      assert.deepEqual(runClosureProblems(referenceList()), []);
      assert.deepEqual(orderProblems(referenceList()), []);
    });
    const edits = [
      ['another version in the URL', NODE_PIN, (r) => r.replaceAll('24.23.0', '24.22.3')],
      ['another host', NODE_PIN, (r) => r.replace('https://nodejs.org/', 'https://example.org/')],
      ['http:// in place of https://', NODE_PIN, (r) => r.replace('"https://nodejs.org', '"http://nodejs.org')],
      ['a removed --proto', NODE_PIN, (r) => r.replace(" --proto '=https'", '')],
      ['another checksum value', NODE_PIN, (r) => r.replace('2fc22187', '3fc22187')],
      ['the cmp line removed', NODE_PIN, (r) => r.replace(/cmp -s .*\n/, '')],
      ['--ignore-scripts removed', INSTALL_PIN, (r) => r.replace(' --ignore-scripts', '')],
      ['npm install in place of npm ci', INSTALL_PIN, (r) => r.replace('" ci ', '" install ')],
      ['another --prefix', INSTALL_PIN, (r) => r.replace('--prefix tools', '--prefix .')],
      ['npx as a second command', INSTALL_PIN, (r) => `${r}npx x\n`],
      ['a second command after the install', INSTALL_PIN, (r) => `${r}true\n`],
      ['step C calling another file', JUDGE_PIN, (r) => r.replace('tools/gate/src/cli.ts', 'tools/x.ts')],
      ['judge replaced by another command', JUDGE_PIN, (r) => r.replace(' judge "$request"', ' freeze "$request"')],
      ['the case gaining 1) exit 0', JUDGE_PIN, (r) => r.replace('2) exit 2 ;;', '2) exit 2 ;;\n1) exit 0 ;;')],
      ['a leading zero accepted in the pull request number', JUDGE_PIN, (r) => r.replace("''|0*|*[!0-9]*", "''|*[!0-9]*")],
    ];
    for (const [what, pin, edit] of edits) {
      it(`${what}`, () => {
        const list = mutatedList((l) => { const st = stepNamed(l, pin); const before = st.run; st.run = edit(st.run); assert.notEqual(st.run, before, 'the edit changed nothing'); });
        assert.ok(runClosureProblems(list).some((p) => p.includes(`"${pin.name}"`)), runClosureProblems(list).join(' // '));
      });
    }
    it('a line that puts the directory of Node on GITHUB_PATH is seen by the rule on runner files, asked of the text of the mutated step', () => {
      const list = mutatedList((l) => { const st = stepNamed(l, NODE_PIN); st.run = `${st.run}echo "$dir/bin" >> "$GITHUB_PATH"\n`; });
      assert.ok(runnerFileProblems(stepNamed(list, NODE_PIN).run).length > 0);
      assert.ok(runClosureProblems(list).some((p) => p.includes(`"${NODE_PIN.name}"`)));
    });
    it('the same three steps moved before the fork step are seen by the order function', () => {
      const list = mutatedList((l) => { const three = l.splice(7, 3); l.splice(2, 0, ...three); });
      assert.equal(list.length, 12);
      assert.ok(orderProblems(list).length > 0);
    });
    it('one changed character in each of the eight old steps', () => {
      for (const pin of PINS.filter((p) => !V3_PINS.includes(p))) {
        const list = mutatedList((l) => { const st = stepNamed(l, pin); assert.ok(st.run.includes('stop()'), pin.name); st.run = st.run.replace('stop()', 'stap()'); });
        assert.ok(runClosureProblems(list).includes(`the step "${pin.name}" is not exactly the pinned lines`), pin.name);
      }
    });
    it('a pin without its step, a step twice and a step of no pin', () => {
      assert.ok(runClosureProblems(mutatedList((l) => { l.splice(l.findIndex((x) => x.name === TIE_PIN.name), 1); })).includes(`0 steps are named "${TIE_PIN.name}"`));
      assert.ok(runClosureProblems(mutatedList((l) => { l.push(stepOf(TIE_PIN)); })).includes(`2 steps are named "${TIE_PIN.name}"`));
      assert.ok(runClosureProblems(mutatedList((l) => { l.push({ name: 'Another step', run: 'true\n' }); })).includes('a step that is not pinned: "Another step"'));
    });
    it('each of the marks is in the step of its pin and in no other', () => {
      for (const [mark, pin] of MARKS) {
        const list = mutatedList((l) => { const r = stepNamed(l, REVIEW_PIN); r.run = `# ${mark}\n${r.run}`; });
        assert.ok(runClosureProblems(list).some((p) => p.includes(`the mark "${mark}"`)), pin.name);
      }
    });
    it('a two-line double-quoted string and a here-document that hold a `#` line with a command, put into the review step and into the tie step', () => {
      const forms = [['a double-quoted string over two lines', 'x="a\n#$(node -e 1)"\n'], ['a here-document', 'cat <<EOF\n#$(node -e 1)\nEOF\n']];
      for (const pin of [REVIEW_PIN, TIE_PIN]) {
        for (const [what, text] of forms) {
          const list = mutatedList((l) => { const st = stepNamed(l, pin); st.run = `${text}${st.run}`; });
          assert.ok(runClosureProblems(list).includes(`the step "${pin.name}" is not exactly the pinned lines`), `${what} in ${pin.name}`);
        }
      }
    });
    it('a comment line that ends with a backslash, followed by a line with a command, in the basis step and in each of the three new steps', () => {
      for (const pin of [BASIS_PIN, ...V3_PINS]) {
        const list = mutatedList((l) => { const st = stepNamed(l, pin); st.run = `# a comment \\\ncurl x\n${st.run}`; });
        assert.ok(runClosureProblems(list).some((p) => p.includes('ends with a backslash') && p.startsWith(`${pin.name}:`)), pin.name);
      }
    });
  });
});

// ---- 7. the job gate-trial of ci.yml is the text of the three steps, with the event's base ----

const ciText = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
const TRIAL_HEAD = [
  '  # The three steps that pr-gate.yml gains (brief S0-2b4b), run here on the pull request itself: evidence that they start and agree',
  '  # with a real runner before they judge from the base branch. It is not the protected run: this job runs the pull request\'s own',
  '  # definition, holds no secret and has the read-only token of this workflow. The head and the base are the event\'s, not the merge',
  '  # commit that is checked out. The steps are the gate\'s, byte for byte: a line `pr-gate: could not run` here is of this job.',
  '  # The next unit (S0-2b4c) removes this job.',
  '  gate-trial:',
  "    if: github.event_name == 'pull_request'",
  '    runs-on: ubuntu-latest',
  '    timeout-minutes: 10',
  '    steps:',
  '      - uses: actions/checkout@v4',
  '        with:',
  '          fetch-depth: 0',
  '          persist-credentials: false',
];
/** The text of the job as the brief gives it, built from the text of pr-gate.yml: the lines of the three steps, with the one BASE_SHA line of the event's base. */
const trialText = (gateText) => {
  const lines = gateText.split('\n');
  const from = lines.indexOf('      - name: Node for the v3 gates (one exact version, its sha256 written here)');
  const guard = lines.indexOf('      - name: The workflows of the head keep the required check names and the list of privileged workflows');
  if (from < 0 || guard < from) throw new Error('the three steps are not in the gate');
  let to = guard;
  while (to > from && (lines[to - 1].trim() === '' || /^ {6}#/.test(lines[to - 1]))) to--;
  const own = lines.slice(from, to);
  if (own.filter((l) => l === '          BASE_SHA: ${{ github.sha }}').length !== 1) throw new Error('the BASE_SHA line is not there once');
  return [...TRIAL_HEAD, ...own.map((l) => (l === '          BASE_SHA: ${{ github.sha }}' ? '          BASE_SHA: ${{ github.event.pull_request.base.sha }}' : l))].join('\n');
};
/** What is wrong with the job gate-trial of a ci.yml text: its text is exactly the expected one, between the job v3-tree and the comment of the job db. */
const trialProblems = (ci, gateText) => {
  const expected = trialText(gateText);
  const at = ci.indexOf(TRIAL_HEAD[0]);
  if (at < 0) return ['the job gate-trial is not there'];
  const out = [];
  if (!ci.startsWith(`${expected}\n\n  # The real-database stage, in three steps that depend on the order:\n`, at)) out.push('the text of the job is not the expected one, or what follows it is not the empty line and the comment of the job db');
  if (!ci.slice(0, at).endsWith('          grep -q \'packages/runtime/src/index.ts\' "$RUNNER_TEMP/illegal.out"\n\n')) out.push('the job does not come after the job v3-tree');
  if (ci.split(TRIAL_HEAD[0]).length !== 2) out.push('the first comment line of the job is there more than once');
  return out;
};

describe('ci.yml: the job gate-trial', () => {
  it('is exactly the text of the brief, built from the three steps of pr-gate.yml with the base sha of the event, after v3-tree and before the comment of db', () => {
    assert.deepEqual(trialProblems(ciText, workflowText), []);
  });
  describe('sees a change', () => {
    const edits = [
      ['one changed character in a step', '--prefix tools > "$log"', '--prefix tool > "$log"'],
      ['BASE_SHA left as github.sha', '          BASE_SHA: ${{ github.event.pull_request.base.sha }}\n', '          BASE_SHA: ${{ github.sha }}\n'],
      ['a permissions key on the job', "    if: github.event_name == 'pull_request'\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n", "    if: github.event_name == 'pull_request'\n    permissions:\n      contents: write\n    runs-on: ubuntu-latest\n    timeout-minutes: 10\n"],
      ['an env with a secret', '          BASE_SHA: ${{ github.event.pull_request.base.sha }}\n', '          BASE_SHA: ${{ github.event.pull_request.base.sha }}\n          SCAN_WORDS: ${{ secrets.SCAN_WORDS }}\n'],
      ['continue-on-error', "    if: github.event_name == 'pull_request'\n", "    if: github.event_name == 'pull_request'\n    continue-on-error: true\n"],
    ];
    for (const [what, from, to] of edits) {
      it(`${what}`, () => {
        const at = ciText.indexOf(TRIAL_HEAD[0]);
        assert.ok(at >= 0 && ciText.indexOf(from, at) > at, `the anchor for "${what}" is not in the job`);
        const to2 = ciText.slice(0, at) + ciText.slice(at).replace(from, to);
        assert.ok(trialProblems(to2, workflowText).length > 0, what);
      });
    }
  });
});

// ---- 8. the three steps, executed (no network: the tools they call are shims or fakes) ----

describe('pr-gate.yml: step A, the Node archive', () => {
  // a small archive built here: one directory at the top and a file bin/marker in it, as the archive of Node is shaped
  const archive = (() => {
    const dir = mkdtempSync(path.join(tmpdir(), 'pr-gate-archive-'));
    process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(path.join(dir, 'top/bin'), { recursive: true });
    writeFileSync(path.join(dir, 'top/bin/marker'), 'marker\n');
    const file = path.join(dir, 'node.tar.xz');
    const made = spawnSync('tar', ['-cJf', file, '-C', dir, 'top'], { encoding: 'utf8' });
    if (made.status !== 0) throw new Error(`the test archive: ${made.stderr}`);
    return { file, sha: hexOf(readFileSync(file)) };
  })();
  /** A curl that records its arguments (the path under RUNNER_TEMP as RT/...) and copies the test archive to the path after --output. */
  const curlShim = `for a in "$@"; do case "$a" in "$RUNNER_TEMP"/*) a="RT/\${a#"$RUNNER_TEMP"/}" ;; esac; echo "qjcurl $a" >> "$RUNNER_TEMP/curl-calls"; done
echo qjcurl-end >> "$RUNNER_TEMP/curl-calls"
out=
while [ $# -gt 0 ]; do if [ "$1" = --output ]; then out=$2; fi; shift; done
cp "${archive.file}" "$out"`;
  /** The steps with the one value of the want= line replaced by the sha256 of the test archive. */
  const withWant = (hex) => steps.map((s) => {
    if (!isNode(s)) return s;
    const run = s.run.replace(/want="[0-9a-f]{64}"/, `want="${hex}"`);
    assert.notEqual(run, s.run, 'the want line was not found');
    return { ...s, run };
  });
  const runA = (opts = {}) => runJob({ v3: ['node'], only: isNode, ...opts });
  const stopped = (r, why) => {
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.split('\n').includes(`pr-gate: could not run (${why})`), r.out);
  };

  it('with the real checksum and a different archive: exit 2, the fixed line, and gate-node is not made', () => {
    const r = runA({ shims: { curl: curlShim } });
    stopped(r, 'the Node archive does not have the pinned sha256');
    assert.ok(!r.leftPaths.some((p) => p.startsWith('gate-node/')), r.leftPaths.join(' '));
  });
  it('with the checksum of the test archive: exit 0, the file is unpacked into gate-node, and curl was called once with exactly the arguments of the pinned line', () => {
    const r = runA({ list: withWant(archive.sha), shims: { curl: curlShim } });
    assert.equal(r.status, 0, r.out);
    assert.ok(r.leftPaths.includes('gate-node/bin/marker'), r.leftPaths.join(' '));
    const url = 'https://nodejs.org/dist/v24.23.0/node-v24.23.0-linux-x64.tar.xz';
    const args = ['--fail', '--silent', '--show-error', '--proto', '=https', '--tlsv1.2', '--max-time', '120', '--output', 'RT/gate-node.tar.xz', url];
    assert.equal(r.leftFiles['curl-calls'], `${args.map((a) => `qjcurl ${a}\n`).join('')}qjcurl-end\n`);
  });
  it('a failing curl, tar or sha256sum that print a marker on both streams: exit 2 with the fixed line, and the marker of curl and tar is not in the output', () => {
    const noisy = 'echo qjmarker; echo qjmarker >&2; exit 1';
    const download = runA({ shims: { curl: noisy } });
    stopped(download, 'cannot download Node');
    assert.ok(!download.out.includes('qjmarker'), download.out);
    const unpack = runA({ list: withWant(archive.sha), shims: { curl: curlShim, tar: noisy } });
    stopped(unpack, 'cannot unpack Node');
    assert.ok(!unpack.out.includes('qjmarker'), unpack.out);
    // the error stream of sha256sum is not kept from the log, as in the last step of today's gate
    stopped(runA({ list: withWant(archive.sha), shims: { curl: curlShim, sha256sum: 'echo qjmarker >&2; exit 1' } }), 'cannot hash the Node archive');
  });
  it('a directory gate-node that is already there: exit 2, cannot make the Node directory', () => {
    stopped(runA({ list: withWant(archive.sha), shims: { curl: curlShim }, pre: ({ runnerTemp }) => mkdirSync(path.join(runnerTemp, 'gate-node')) }), 'cannot make the Node directory');
  });
  it('a run without a curl of the case meets the default shim, which ends with 97: exit 2, cannot download Node, and the line of the shim is in the log file only', () => {
    const r = runA();
    stopped(r, 'cannot download Node');
    assert.equal(r.leftFiles['gate-node-log'], 'the test reached curl\n');
    assert.ok(!r.out.includes('the test reached curl'));
  });
});

describe('pr-gate.yml: step B, the dependencies of the gate', () => {
  /** A fake npm at gate-node/bin/npm that records what it is called with and prints a marker on both streams. */
  const fakeNpm = (body, seen = {}) => ({
    pre: ({ runnerTemp, work }) => {
      seen.runnerTemp = runnerTemp;
      seen.work = realpathSync(work);
      const dir = path.join(runnerTemp, 'gate-node/bin');
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(dir, 'npm'), `#!/bin/sh\n${body}\n`);
      chmodSync(path.join(dir, 'npm'), 0o755);
    },
  });
  const runB = (opts = {}) => runJob({ v3: ['install'], only: isInstall, ...opts });
  const stopped = (r) => {
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.split('\n').includes('pr-gate: could not run (cannot install the dependencies of the gate)'), r.out);
  };
  it('calls the npm of gate-node once, with exactly `ci --ignore-scripts --prefix tools`, in the workspace, with gate-node/bin first on its PATH, and prints nothing of it', () => {
    const seen = {};
    const r = runB(fakeNpm('printf \'qjnpm %s\\n\' "$*" >> "$RUNNER_TEMP/npm-calls"; pwd >> "$RUNNER_TEMP/npm-cwd"; echo "${PATH%%:*}" >> "$RUNNER_TEMP/npm-path"; echo qjmarker; echo qjmarker >&2', seen));
    assert.equal(r.status, 0, r.out);
    assert.equal(r.leftFiles['npm-calls'], 'qjnpm ci --ignore-scripts --prefix tools\n');
    assert.equal(r.leftFiles['npm-cwd'], `${seen.work}\n`);
    assert.equal(r.leftFiles['npm-path'], `${seen.runnerTemp}/gate-node/bin\n`);
    assert.ok(!r.out.includes('qjmarker'), r.out);
  });
  it('an npm that fails, or is not there: exit 2, cannot install the dependencies of the gate', () => {
    stopped(runB(fakeNpm('echo qjmarker; exit 1')));
    stopped(runB());
  });
});

describe('pr-gate.yml: step C, the v3 gates judge the pull request', () => {
  /** A fake node at gate-node/bin/node: it records its arguments (the path under RUNNER_TEMP as RT/...) and a copy of the request file, prints what the case gives on each stream and ends with the status the case gives. */
  const fakeNode = ({ out = '', err = '', status = 0 }, seen = {}) => ({
    pre: ({ runnerTemp }) => {
      seen.runnerTemp = runnerTemp;
      const dir = path.join(runnerTemp, 'gate-node/bin');
      mkdirSync(dir, { recursive: true });
      writeFileSync(path.join(runnerTemp, 'fake-out'), out);
      writeFileSync(path.join(runnerTemp, 'fake-err'), err);
      writeFileSync(path.join(dir, 'node'), `#!/bin/sh
for a in "$@"; do case "$a" in "$RUNNER_TEMP"/*) a="RT/\${a#"$RUNNER_TEMP"/}" ;; esac; echo "$a" >> "$RUNNER_TEMP/fake-args"; done
cp "$3" "$RUNNER_TEMP/fake-request"
cat "$RUNNER_TEMP/fake-out"
cat "$RUNNER_TEMP/fake-err" >&2
exit ${status}
`);
      chmodSync(path.join(dir, 'node'), 0o755);
    },
  });
  const runC = (fake, opts = {}, seen = {}) => runJob({ v3: ['judge'], only: isJudge, ...opts, pre: (d) => { fakeNode(fake, seen).pre(d); opts.pre?.(d); } });
  const END = 'gate judge: green\n';
  const line = (n) => `pr-gate: could not run (the gate ended with status ${n} without the last line of that status)`;

  it('status 0 with the green line passes, and every line of the output is printed behind `gate> `', () => {
    const r = runC({ out: `gate collect: wrote facts.json and scope.json\n${END}` });
    assert.equal(r.status, 0, r.out);
    assert.equal(r.out, `gate> gate collect: wrote facts.json and scope.json\ngate> ${END}`);
  });
  it('status 0 without the green line is "could not run" (the red line, no output, the green line and another line after it, a blank after it, no line feed)', () => {
    for (const out of ['gate judge: red\n', '', 'gate judge: green\nanother\n', 'gate judge: green \n', 'gate judge: green']) {
      const r = runC({ out });
      assert.equal(r.status, 2, JSON.stringify(out));
      assert.ok(r.out.split('\n').includes(line(0)), `${JSON.stringify(out)}: ${r.out}`);
    }
  });
  it('status 1 with the red line is red (exit 1); status 1 with anything else, or with no output, is "could not run"', () => {
    assert.equal(runC({ out: 'gate judge: red\n', status: 1 }).status, 1);
    for (const out of [END, 'node: an error of the runtime\n', '']) {
      const r = runC({ out, status: 1 });
      assert.equal(r.status, 2, JSON.stringify(out));
      assert.ok(r.out.split('\n').includes(line(1)), r.out);
    }
  });
  it('status 2 is exit 2 whatever it printed; statuses 3, 127 and 130 are "could not run" with their number; a node that is not there is exit 2', () => {
    for (const out of [END, 'gate judge: red\n', 'gate judge: could not run\n', '']) assert.equal(runC({ out, status: 2 }).status, 2, JSON.stringify(out));
    for (const status of [3, 127, 130]) {
      const r = runC({ out: END, status });
      assert.equal(r.status, 2);
      assert.ok(r.out.split('\n').includes(`pr-gate: could not run (the gate ended with status ${status})`), r.out);
    }
    assert.equal(runJob({ v3: ['judge'], only: isJudge }).status, 2);
  });

  describe('what reaches the log is made safe by the step', () => {
    // every byte other than a line feed and the printable ASCII becomes ?; every ##[ gets a blank; every line has the prefix; the last line gets its line feed
    const hostile = Buffer.from(`escape \x1b[31m, tab \t, carriage return \r, a byte \xe9 above the tilde\n::error::x\npr-gate: passed pr 1 head x base y text sha256 z\n###[error]a and ##[add-mask]b\n${END}`, 'latin1');
    it('an output with an escape, a tab, a carriage return, a byte above ~, ::error:: and a passed line is printed as ?, behind the prefix, with no ::, no passed line and no ##[', () => {
      const r = runC({ out: hostile });
      assert.equal(r.status, 0, r.out);
      const expected = hostile.toString('latin1').replace(/[^\n\x20-\x7e]/g, '?').replaceAll('##[', '## [').split('\n').filter((l, k, all) => k < all.length - 1).map((l) => `gate> ${l}\n`).join('');
      assert.equal(r.out, expected);
      assert.ok(r.out.includes('?[31m') && r.out.includes('tab ?,') && r.out.includes('above the tilde'));
      assert.ok(r.out.split('\n').every((l) => !l.startsWith('::') && !l.startsWith('pr-gate: passed')), r.out);
      assert.ok(!r.out.includes('##['), r.out);
      assert.ok(r.out.includes('### [error]a and ## [add-mask]b'), r.out);
    });
    it('an output whose last line has no line feed is followed by the step\'s own line, as a line of its own', () => {
      const r = runC({ out: 'gate judge: green' });
      assert.equal(r.status, 2);
      assert.equal(r.out, `gate> gate judge: green\n${line(0)}\n`);
    });
    it('a marker on the error stream is not in the output, and one fixed line says that there was something there, once; with an empty error stream the line is absent', () => {
      const said = 'pr-gate: the gate wrote to its error stream (kept in a file of the runner, not printed)';
      const r = runC({ out: END, err: 'qjmarker\nqjmarker\n' });
      assert.equal(r.status, 0, r.out);
      assert.ok(!r.out.includes('qjmarker'));
      assert.equal(r.out.split('\n').filter((l) => l === said).length, 1);
      assert.ok(!runC({ out: END }).out.includes(said));
    });
  });

  it('calls the node of gate-node with exactly tools/gate/src/cli.ts, judge and the request path, and the request is the JSON object of the run', () => {
    const seen = {};
    const r = runC({ out: END }, {}, seen);
    assert.equal(r.status, 0, r.out);
    assert.equal(r.leftFiles['fake-args'], 'tools/gate/src/cli.ts\njudge\nRT/gate-request.json\n');
    const request = JSON.parse(r.leftFiles['fake-request']);
    assert.deepEqual(Object.keys(request), ['base', 'head', 'repository', 'pr', 'out']);
    assert.deepEqual(request, { base: BASE, head: HEAD, repository: REPO, pr: 42, out: `${seen.runnerTemp}/gate-out` });
    assert.equal(typeof request.pr, 'number');
  });

  describe('a value that is not of its form is refused before the node is called (exit 2, its fixed line, no call)', () => {
    const refused = (r, why) => {
      assert.equal(r.status, 2, r.out);
      assert.ok(r.out.split('\n').includes(`pr-gate: could not run (${why})`), r.out);
      assert.equal(r.leftFiles['fake-args'], undefined, 'the node was called');
    };
    it('a head sha and a base sha that are not 40 lowercase hex characters', () => {
      for (const head of [HEAD.slice(0, 39), HEAD.toUpperCase(), '']) refused(runC({ out: END }, { ev: event({ head }) }), 'the head sha is not 40 hex characters');
      for (const base of [BASE.slice(0, 39), BASE.toUpperCase(), '']) refused(runC({ out: END }, { base }), 'the base sha is not 40 hex characters');
    });
    it('a pull request number that is empty, 0, 007, 1e3, negative or not in the event', () => {
      for (const number of ['', 0, '007', '1e3', -1]) refused(runC({ out: END }, { ev: event({ number }) }), 'the pull request number is not a number');
      const gone = event();
      delete gone.pull_request.number;
      refused(runC({ out: END }, { ev: gone }), 'the pull request number is not a number');
    });
    it('a repository name with a blank, a quote or a dollar sign', () => {
      for (const repo of ['octo/re po', "octo/re'po", 'octo/re"po', 'octo/re$po', '']) refused(runC({ out: END }, { repo }), 'the repository name has another form');
    });
  });

  it('the whole job with step C (steps A and B not run) has no passed line for status 0 without the green line, 1, 2 and 3, and has it for status 0 with the green line', () => {
    for (const fake of [{ out: 'x\n' }, { out: 'gate judge: red\n', status: 1 }, { out: END, status: 2 }, { out: END, status: 3 }]) {
      const r = runJob({ v3: ['judge'], guard: true, pre: (d) => fakeNode(fake).pre(d) });
      assert.notEqual(r.status, 0, JSON.stringify(fake));
      assert.ok(!PASSED.test(r.out), `${JSON.stringify(fake)}: ${r.out}`);
    }
    const green = runJob({ v3: ['judge'], guard: true, pre: (d) => fakeNode({ out: END }).pre(d) });
    assert.equal(green.status, 0, green.out);
    assert.ok(PASSED.test(green.out), green.out);
  });
});

// ---- 9. step C with the real gate, on a fixture base built here ----

/**
 * The base commit holds copies, from this repository's working tree, of what `gate judge` reads, beside what the fixture above holds
 * (the scripts, the list of basis paths, the workflows). Steps A and B are not run: their effect is made by `pre` (a link to the Node that
 * runs this test, and a link to the node_modules of this repository's root, which holds zod; made in the work copy, never in a commit: a link
 * of that name is not ignored by git). The branches are built with records written by this test.
 *   green      basis commit (brief, record with two clear brief rounds, a test), record-only commit (a clear basis round), implementation
 *              commit (a workflow), record-only commit (clear full rounds of both reviewers and a clear intent round)
 *   open       the same without the last commit
 *   norecord   no record file at all
 *   notjson    the record file is not JSON at the head
 *   early      the implementation commit comes before the record-only commit of the basis round
 *   frozen     green and one more commit that adds a path of a frozen tree
 *   merged     green and the base branch, moved on by one commit, merged into it
 */
const UNIT = 'S0-2b4b';
const BRIEF_PATH = `docs/handoffs/${UNIT}.md`;
const RECORD_PATH = `records/${UNIT}.json`;
const BRIEF_TEXT = 'a brief of one line\n';
const BRIEF_SHA = hexOf(BRIEF_TEXT);
const PR_NUMBER = 42;
const answer = (n) => `https://github.com/${REPO}/pull/${PR_NUMBER}#issuecomment-${n}`;
const recordText = (rounds) => `${JSON.stringify({ record: 1, id: UNIT, unit: UNIT, kind: 'stopper', rounds }, null, 1)}\n`;
const briefRounds = () => [{ scope: 'brief', role: 'reviewer-a', verdict: 'clear', brief: BRIEF_SHA }, { scope: 'brief', role: 'reviewer-b', verdict: 'clear', brief: BRIEF_SHA }];
const EXTRA_WORKFLOW = 'name: extra\non: pull_request\npermissions:\n  contents: read\njobs:\n  extra:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo ok\n';

let realFixture;
/** Built once, on first use: the work copy (a checkout of the base only), and the branches of the bare origin with their commits. */
const real = () => {
  if (realFixture) return realFixture;
  const root = mkdtempSync(path.join(tmpdir(), 'pr-gate-real-'));
  process.on('exit', () => rmSync(root, { recursive: true, force: true }));
  const g = gitIn;
  const seed = path.join(root, 'seed');
  mkdirSync(seed);
  g(seed, 'init', '-q', '-b', 'main');
  for (const f of ['scripts', 'basis-paths.tsv', '.github/workflows', 'tools/gate', 'tools/shared', 'tools/package.json', 'tools/package-lock.json', 'arch/v3/interfaces.md', 'arch/v3/rider-paths.json', 'architecture.json', 'bindings.yaml']) {
    mkdirSync(path.dirname(path.join(seed, f)), { recursive: true });
    cpSync(path.join(repoRoot, f), path.join(seed, f), { recursive: true });
  }
  mkdirSync(path.join(seed, 'docs'));
  writeFileSync(path.join(seed, 'docs/seed.md'), 'seed\n');
  g(seed, 'add', '-A'); g(seed, 'commit', '-q', '-m', 'base');
  const base = g(seed, 'rev-parse', 'HEAD');
  const commit = (files, message = 'c') => {
    for (const [f, c] of Object.entries(files)) { mkdirSync(path.dirname(path.join(seed, f)), { recursive: true }); writeFileSync(path.join(seed, f), c); }
    g(seed, 'add', '-A'); g(seed, 'commit', '-q', '-m', message);
    return g(seed, 'rev-parse', 'HEAD');
  };
  const start = (name) => g(seed, 'checkout', '-q', '-b', name, base);
  const full = (impl) => [
    { scope: 'full', role: 'reviewer-a', verdict: 'clear', commit: impl },
    { scope: 'full', role: 'reviewer-b', verdict: 'clear', commit: impl, answer: answer(11) },
    { scope: 'intent', role: 'reviewer-b', verdict: 'clear', commit: impl, answer: answer(12) },
  ];
  const heads = {};
  // green and open
  start('green');
  const first = commit({ [BRIEF_PATH]: BRIEF_TEXT, [RECORD_PATH]: recordText(briefRounds()), 'tests/pr-gate/x.test.mjs': '// one line\n' });
  const basisRound = { scope: 'basis', role: 'reviewer-a', verdict: 'clear', commit: first };
  commit({ [RECORD_PATH]: recordText([...briefRounds(), basisRound]) });
  const impl = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  heads.open = impl;
  heads.green = commit({ [RECORD_PATH]: recordText([...briefRounds(), basisRound, ...full(impl)]) });
  // frozen and merged are made of green
  g(seed, 'checkout', '-q', '-b', 'frozen', heads.green);
  heads.frozen = commit({ 'legacy/x.txt': 'x\n' });
  g(seed, 'checkout', '-q', '-b', 'moved', base);
  const moved = commit({ 'docs/moved.md': 'moved\n' });
  g(seed, 'checkout', '-q', '-b', 'merged', heads.green);
  g(seed, 'merge', '-q', '--no-ff', '-m', 'merge the base', moved);
  heads.merged = g(seed, 'rev-parse', 'HEAD');
  // no record, a record that is not JSON, the implementation before the record of the basis round
  start('norecord');
  commit({ [BRIEF_PATH]: BRIEF_TEXT, 'tests/pr-gate/x.test.mjs': '// one line\n' });
  heads.norecord = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  start('notjson');
  commit({ [BRIEF_PATH]: BRIEF_TEXT, [RECORD_PATH]: 'not json\n', 'tests/pr-gate/x.test.mjs': '// one line\n' });
  heads.notjson = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  start('early');
  const e1 = commit({ [BRIEF_PATH]: BRIEF_TEXT, [RECORD_PATH]: recordText(briefRounds()), 'tests/pr-gate/x.test.mjs': '// one line\n' });
  const e3 = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  commit({ [RECORD_PATH]: recordText([...briefRounds(), { scope: 'basis', role: 'reviewer-a', verdict: 'clear', commit: e1 }]) });
  heads.early = commit({ [RECORD_PATH]: recordText([...briefRounds(), { scope: 'basis', role: 'reviewer-a', verdict: 'clear', commit: e1 }, ...full(e3)]) });
  g(seed, 'checkout', '-q', 'main');
  const origin = path.join(root, 'origin.git');
  g(root, 'clone', '-q', '--bare', seed, origin);
  g(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  g(root, 'clone', '-q', '--single-branch', '--branch', 'main', `file://${origin}`, 'work');
  realFixture = { work: path.join(root, 'work'), base, moved, heads, first };
  return realFixture;
};

describe('pr-gate.yml: step C with the real gate, on a fixture base', () => {
  /** The pre of a run: the Node that runs this test as gate-node/bin/node, the node_modules of the root under tools/, and the head (and more) fetched by its sha. */
  const prepare = (...fetch) => ({ runnerTemp, work }) => {
    mkdirSync(path.join(runnerTemp, 'gate-node/bin'), { recursive: true });
    symlinkSync(process.execPath, path.join(runnerTemp, 'gate-node/bin/node'));
    symlinkSync(path.join(repoRoot, 'node_modules'), path.join(work, 'tools/node_modules'));
    if (fetch.length) gitIn(work, 'fetch', '--no-tags', 'origin', ...fetch);
  };
  const judge = (head, opts = {}) => {
    const f = real();
    return runJob({ v3: ['judge'], only: isJudge, workFrom: f.work, base: opts.base ?? f.base, ev: event({ head, number: PR_NUMBER }), pre: prepare(...(opts.fetch ?? [head])), ...(opts.runOptions ?? {}) });
  };
  /** The lines of the output behind the prefix of the step. */
  const said = (r) => r.out.split('\n').filter((l) => l.startsWith('gate> ')).map((l) => l.slice('gate> '.length));
  const rules = (r, ids) => { for (const id of ids) assert.ok(said(r).some((l) => l.includes(id)), `${id} is not in the output behind the prefix: ${r.out}`); };

  it('the branch with the brief, the record and every round passes the whole job (every old step and step C, which fetches nothing): exit 0, the green line, and the passed line', () => {
    const f = real();
    const link = (n) => `https://github.com/${REPO}/pull/${PR_NUMBER}#issuecomment-${n}`;
    const head = f.heads.green;
    const body = `Plain text.\n\n## Review\n- opus: ${head}\n- codex: ${head}\n- basis: ${f.first}\n- basis-opus: ${f.first} ${link(101)}\n- basis-codex: ${f.first} ${link(102)}\n`;
    const r = runJob({ v3: ['judge'], guard: true, workFrom: f.work, base: f.base, ev: event({ head, number: PR_NUMBER, body }), pre: prepare() });
    assert.equal(r.status, 0, r.out);
    assert.ok(said(r).includes('gate judge: green'), r.out);
    assert.ok(PASSED.test(r.out), r.out);
  });
  it('the same without the last commit: red, with the ids full-round, intent-round and reviewers', () => {
    const r = judge(real().heads.open);
    assert.equal(r.status, 1, r.out);
    assert.ok(said(r).includes('gate judge: red'), r.out);
    rules(r, ['full-round', 'intent-round', 'reviewers']);
  });
  it('no record file: red, with the ids record-count and record-malformed', () => {
    const r = judge(real().heads.norecord);
    assert.equal(r.status, 1, r.out);
    rules(r, ['record-count', 'record-malformed']);
  });
  it('a record file that is not JSON at the head: red, with the id record-malformed', () => {
    const r = judge(real().heads.notjson);
    assert.equal(r.status, 1, r.out);
    rules(r, ['record-malformed']);
  });
  it('the implementation commit before the record-only commit of the basis round: red, with the id basis-round', () => {
    const r = judge(real().heads.early);
    assert.equal(r.status, 1, r.out);
    rules(r, ['basis-round']);
  });
  it('one more commit that adds a path of a frozen tree: red, with the id class-not-allowed and that path', () => {
    const r = judge(real().heads.frozen);
    assert.equal(r.status, 1, r.out);
    rules(r, ['class-not-allowed', 'legacy/x.txt']);
    assert.ok(said(r).some((l) => l.includes('class-not-allowed') && l.includes('legacy/x.txt')), r.out);
  });
  it('the base branch, moved on by one commit, merged into the branch: exit 2 and the line of collect', () => {
    const f = real();
    const r = judge(f.heads.merged, { base: f.moved, fetch: [f.heads.merged, f.moved] });
    assert.equal(r.status, 2, r.out);
    assert.ok(said(r).includes('gate collect: could not run (the base branch was merged into the pull request: rebuild the branch on the base)'), r.out);
  });
  it('a workspace without the head commit (the basis step not run, nothing fetched): exit 2 and the line of collect', () => {
    const r = judge(real().heads.green, { fetch: [] });
    assert.equal(r.status, 2, r.out);
    assert.ok(said(r).includes('gate collect: could not run (the base or the head is not a commit of this repository)'), r.out);
  });
});
