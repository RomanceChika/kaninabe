/**
 * Tests of .github/workflows/pr-gate.yml, the workflow whose shell decides whether a merge is allowed. It comes under the
 * same class rule as the scripts it calls (a step that fails must never read as "passed"):
 *   1. wiring: the triggers, the permissions, the checkout, what is read from the event, where the secret goes;
 *   2. the class rule applied mechanically to every `run:` block (the detector of no-pipes.test.mjs, plus a `$(...)` that sits
 *      directly in an argument of echo / printf, where its status is lost);
 *   3. behaviour: the `run:` blocks are executed the way Actions runs them (`bash -e`), in order, in a temp dir, against a fake
 *      event file and a private PATH, and each tool that can fail is made to fail. The job runs in a copy of a fixture base checkout
 *      (the scripts and basis-paths.tsv of this repository, committed; origin is a bare repository that serves any sha), so that the
 *      fetch step really fetches the head commit.
 * Division of roles. The syntax of the real file is checked by actionlint (with its shellcheck and pyflakes integrations off): CI
 * installs it pinned and runs scripts/push-gate.sh, whose first step runs actionlint over every workflow file of HEAD
 * (ci.yml, job with `push-gate.sh --mode general --all`); the pre-push hook runs the same script. This test does not check the
 * syntax with a standard YAML library: the repository has no YAML dependency at its root, so the workflow is read by a small
 * purpose-built reader that is the only guard of what it reads here, and it is strict on purpose: block maps and sequences,
 * `|` literal blocks, flow sequences of plain words, and plain scalars of a closed form (a small character set, no indicator
 * at the start, no `:` or ` #`, no tab); a word or number that YAML would type (true, no, null, 5 ...) is accepted only where
 * this workflow has exactly that (`persist-credentials: false`, `cancel-in-progress: true`, `timeout-minutes: 10`, the key `on`);
 * an expression is accepted only if it is one of the known five; a quoted scalar, an anchor, a tag, a folded block or a flow map
 * is refused. Anything else throws, so a new shape stops the test instead of being skipped. What this test checks: the key sets
 * of the file, its wiring, the class rule on its shell, and the behaviour of the extracted shell.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { COULD_NOT, FRAMEWORK_READER, PASSED, REAL, codeLines, continuationProblems, gitIn, hexOf, inspect, logicalLines, parseYaml, repoRoot, runJob as runJobWith, runnerFileProblems, withIdentity } from './harness.mjs';

// The detector, the YAML reader, the executor of run blocks and the git helpers are shared with the test of the product template: ./harness.mjs.
const workflowText = readFileSync(path.join(repoRoot, '.github/workflows/pr-gate.yml'), 'utf8');

// The reader of the framework's own gate: its job has 10 minutes, and only 10 is accepted.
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
const TEXT_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'text="$RUNNER_TEMP/pr-text-checked"',
  '[ -f "$text" ] || stop "the checked text is missing"',
  'rc=0',
  String.raw`LC_ALL=C awk '/\342\200[\213-\217\252-\256]/ || /\342\201[\240-\244\246-\251]/ || /\357\273\277/ || /\r./ { bad = 1 } END { exit bad }' "$text" || rc=$?`,
  'case $rc in',
  '0) ;;',
  '1) echo "pr-gate: the title or body has an invisible character, or a carriage return inside a line"; exit 1 ;;',
  '*) stop "cannot read the checked text" ;;',
  'esac',
];
const TEXT_PIN = pinned('The title and body have no invisible character', undefined, TEXT_STEP_LINES);
const FETCH_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'is_hex() { case $1 in \'\'|*[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = "$2" ]; }',
  'is_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"',
  'fetchlog="$RUNNER_TEMP/fetch-log"',
  'git fetch --no-tags --no-recurse-submodules origin "$HEAD_SHA" > "$fetchlog" 2>&1 || stop "cannot fetch the head commit"',
];
const FETCH_PIN = pinned('Fetch the head commit, as data', { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }, FETCH_STEP_LINES);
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
const NODE_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'umask 077',
  'want="e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17"',
  'dir="$RUNNER_TEMP/gate-node"; archive="$RUNNER_TEMP/gate-node.tar.xz"; log="$RUNNER_TEMP/gate-node-log"',
  'curl --fail --silent --show-error --proto \'=https\' --tlsv1.2 --max-time 120 --output "$archive" "https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz" > "$log" 2>&1 || stop "cannot download Node"',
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
const COMMENTS_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'umask 077',
  'n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") || stop "cannot read the pull request number"',
  'case $n in \'\'|0*|*[!0-9]*) stop "the pull request number is not a number" ;; esac',
  'case $GITHUB_REPOSITORY in \'\'|*[!A-Za-z0-9._/-]*) stop "the repository name has another form" ;; esac',
  'raw="$RUNNER_TEMP/gate-comments-raw"; places="$RUNNER_TEMP/gate-comments-places"; log="$RUNNER_TEMP/gate-comments-log"',
  'mkdir "$raw" || stop "cannot make the directory of the comments"',
  'printf \'%s\\n\' "issues/$n/comments" "pulls/$n/comments" "pulls/$n/reviews" > "$places" || stop "cannot write the places of the comments"',
  'awk \'/^  - issue: [1-9][0-9]*$/ { print "issues/" $3 "/comments"; n++; next } !/^(pbis:|    title: .*)$/ { bad = 1 } END { exit (bad || !n) }\' plan/pbis.yaml >> "$places" || stop "cannot read the parent issues"',
  'for reading in 1 2; do',
  'mkdir "$raw/$reading" || stop "cannot make the directory of the comments"',
  'k=0',
  'while IFS= read -r place; do',
  'k=$((k + 1))',
  'gh api --method GET --paginate --slurp "repos/$GITHUB_REPOSITORY/$place?per_page=100" < /dev/null > "$raw/$reading/$k.json" 2>> "$log" || stop "cannot get the comments"',
  '[ -s "$raw/$reading/$k.json" ] || stop "an answer about the comments is empty"',
  'done < "$places"',
  'jq -s --argjson k "$k" \'def is(t): select(type == t) // error("form"); if length != $k then error("form") else . end | {comments: [.[] | is("array") | if . == [] then error("form") else .[] end | is("array")[] | is("object") | {id: (.id | is("number")), html_url: (.html_url | is("string")), created_at: (.created_at // .submitted_at | is("string")), updated_at: (if has("submitted_at") then null else .updated_at | is("string") end), body: (.body | is("string")), app: (.performed_via_github_app | if . == null then null else is("object") | .slug | is("string") end), author: (.user | if . == null then null else is("object") | .id | is("number") end)}]}\' "$raw/$reading"/*.json > "$raw/$reading.json" 2>> "$log" || stop "the comments have another form"',
  'done',
  'jq -e -s \'map(.comments | map(.html_url)) | (.[0] | length == (unique | length)) and (.[0] - .[1] == [])\' "$raw/1.json" "$raw/2.json" > "$raw/same" 2>> "$log" || stop "the comments moved while they were read"',
  'mv "$raw/1.json" "$RUNNER_TEMP/gate-comments.json" || stop "cannot give the comments to the gate"',
];
/** The one line that calls gh: it reads (GET) a place of this repository, every page, and its output goes to files. */
const GH_LINE = COMMENTS_STEP_LINES.find((l) => l.startsWith('gh '));
const JUDGE_STEP_LINES = [
  'stop() { echo "pr-gate: could not run ($1)"; exit 2; }',
  'is_hex() { case $1 in \'\'|*[!0-9a-f]*) return 1 ;; esac; [ "${#1}" = "$2" ]; }',
  'umask 077',
  'is_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"',
  'is_hex "$BASE_SHA" 40 || stop "the base sha is not 40 hex characters"',
  'n=$(jq -r \'.pull_request.number\' "$GITHUB_EVENT_PATH") || stop "cannot read the pull request number"',
  'case $n in \'\'|0*|*[!0-9]*) stop "the pull request number is not a number" ;; esac',
  'case $GITHUB_REPOSITORY in \'\'|*[!A-Za-z0-9._/-]*) stop "the repository name has another form" ;; esac',
  'node="$RUNNER_TEMP/gate-node/bin/node"; request="$RUNNER_TEMP/gate-request.json"; out="$RUNNER_TEMP/gate-out"; text="$RUNNER_TEMP/gate-judge-out"; comments="$RUNNER_TEMP/gate-comments.json"',
  '[ -s "$comments" ] || stop "the comments are missing"',
  'jq -n --arg base "$BASE_SHA" --arg head "$HEAD_SHA" --arg repository "$GITHUB_REPOSITORY" --argjson pr "$n" --arg out "$out" \'{base: $base, head: $head, repository: $repository, pr: $pr, out: $out}\' > "$request" || stop "cannot write the request"',
  'rc=0',
  'GATE_COMMENTS="$comments" "$node" tools/gate/src/cli.ts judge "$request" > "$text" 2> "$text.err" || rc=$?',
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
const COMMENTS_PIN = pinned('The comments of the pull request and of the parent issues, as data', { GH_TOKEN: '${{ github.token }}' }, COMMENTS_STEP_LINES);
const JUDGE_PIN = pinned('The v3 gates judge the pull request', { BASE_SHA: '${{ github.sha }}', HEAD_SHA: '${{ github.event.pull_request.head.sha }}' }, JUDGE_STEP_LINES);

/** The twelve pinned run steps, in the order of the workflow. */
const PINS = [NAME_PIN, FORK_PIN, ASIDE_PIN, SCAN_PIN, TEXT_PIN, FETCH_PIN, NODE_PIN, INSTALL_PIN, COMMENTS_PIN, JUDGE_PIN, GUARD_PIN, TIE_PIN];
const V3_PINS = [NODE_PIN, INSTALL_PIN, COMMENTS_PIN, JUDGE_PIN];
/** What marks each of the four v3 steps: a piece of text that is in the step of that pin and in no other step. */
const MARKS = [['gate-node.tar.xz', NODE_PIN], ['/npm" ci', INSTALL_PIN], ['gh api', COMMENTS_PIN], ['cli.ts judge', JUDGE_PIN]];
const isNode = (s) => (s.run ?? '').includes(MARKS[0][0]);
const isInstall = (s) => (s.run ?? '').includes(MARKS[1][0]);
const isComments = (s) => (s.run ?? '').includes(MARKS[2][0]);
const isJudge = (s) => (s.run ?? '').includes(MARKS[3][0]);
const isV3 = (s) => isNode(s) || isInstall(s) || isComments(s) || isJudge(s);
/** A pin as a step (the run text is its lines, each followed by a line feed, as the fetch step is built). */
const stepOf = (pin) => ({ name: pin.name, ...(pin.env === undefined ? {} : { env: { ...pin.env } }), run: `${pin.lines.join('\n')}\n` });
const sameStep = (s, pin) => s.name === pin.name && JSON.stringify(s.env ?? null) === JSON.stringify(pin.env ?? null) && JSON.stringify(codeLines(s.run)) === JSON.stringify(pin.lines);
const CHECKOUT = steps.find((s) => 'uses' in s);
/**
 * The reference list: the twelve pinned run steps (name, env, run text) in the order of the workflow, with a copy of the real workflow's one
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
const fetchOf = (list) => list.find((s) => (s.run ?? '').includes('git fetch'));

/** The kinds of step, in the order of the workflow. */
const KINDS = [
  ['name the pull request', (s) => s.run?.includes('pr-gate: pr ')],
  ['checkout', (s) => (s.uses ?? '').startsWith('actions/checkout@')],
  ['fork', (s) => s.run?.includes('head.repo.full_name')],
  ['set aside', (s) => s.run?.includes('scripts/strip-pr-signature.sh')],
  ['scan', (s) => s.run?.includes('scripts/scan-pr-text.sh')],
  ['text', (s) => s.run?.includes('the checked text is missing')],
  ['fetch', (s) => s.run?.includes('git fetch')],
  ['Node', isNode],
  ['install', isInstall],
  ['comments', isComments],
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
/** The words that no line of a run block of the gate may hold, unless the step is exactly one of the four pins of the v3 steps (or it is the guard call). */
const FORBIDDEN_WORDS = /\b(tar|unzip|bash|source|eval|exec|curl|wget|gh|node|python3?|perl|ruby|xargs|nohup)\b|\/(sh|dash|zsh|ksh|busybox)(?![\w.-])/;

/** What is wrong with the run blocks of a list of steps (empty when the shape is the closed one). */
function runClosureProblems(list) {
  const out = [];
  const rs = list.filter((s) => s.run !== undefined);
  // every run step is one of the twelve pinned ones, once, with its pinned env and code lines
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
      if (l.includes('check-basis-record') || l.includes('check-review-record')) out.push(`a call of an old record check: ${l}`);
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
      ['a character outside the set', 'a: b;c\n'], ['a pipe inside', 'a: b|c\n'], ['a backslash inside', 'a: b\\c\n'], ['an unknown expression', 'a: ${{ github.actor }}\n'], ['an unbalanced expression', 'a: ${{ github.sha\n'], ['a bare dollar brace', 'a: x}\n'],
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
    it('takes a list of exact texts for a pinned key: each text of the list and no other (a reader of a gate that admits two values)', () => {
      const own = { pinned: { 'timeout-minutes': ['10', '5'] } };
      assert.deepEqual(parseYaml('timeout-minutes: 10\n', own), { 'timeout-minutes': '10' });
      assert.deepEqual(parseYaml('timeout-minutes: 5\n', own), { 'timeout-minutes': '5' });
      for (const bad of ['6', '1', '100', '10 ', 'ten']) assert.throws(() => parseYaml(`timeout-minutes: ${bad}\n`, own), /yaml:/, bad);
      assert.throws(() => parseYaml('timeout-minutes: 10\n'), /yaml:/, 'the default reader still has 5 alone');
      assert.deepEqual(FRAMEWORK_READER, { pinned: { 'timeout-minutes': '10' } });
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
  // the reader takes 10 alone; the rule stays for a reader that admits more
  if (j['timeout-minutes'] !== '10') out.push('job gate: timeout-minutes is exactly 10');
  (j.steps ?? []).forEach((st, n) => {
    const where = `step ${n + 1}`;
    if ('uses' in st) {
      sameKeys(st, ['uses', 'with'], where, out);
      sameKeys(st.with ?? {}, ['ref', 'persist-credentials', 'fetch-depth'], `${where} with`, out);
    } else {
      sameKeys(st, ['name', 'run', 'env'], where, out);
      required(st, ['name', 'run'], where);
      sameKeys(st.env ?? {}, ['SCAN_WORDS', 'HEAD_SHA', 'BASE_SHA', 'GH_TOKEN'], `${where} env`, out);
      // the token of the run is only in the step that reads the comments
      if (st.env && 'GH_TOKEN' in st.env && !(isComments(st) && st.env.GH_TOKEN === '${{ github.token }}')) out.push(`${where} env: GH_TOKEN is only ever \`github.token\`, and only in the step that reads the comments`);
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
    ['shell on a step', '      - name: Fetch the head commit, as data\n', '      - name: Fetch the head commit, as data\n        shell: sh\n'],
    ['working-directory on a step', '      - name: Fetch the head commit, as data\n', '      - name: Fetch the head commit, as data\n        working-directory: tmp\n'],
    ['defaults at the top', 'permissions:\n  contents: read\n', 'permissions:\n  contents: read\ndefaults:\n  run:\n    shell: sh\n'],
    ['env at the top', 'permissions:\n  contents: read\n', 'permissions:\n  contents: read\nenv:\n  X: val\n'],
    ['a key nobody listed on the job', '    timeout-minutes: 10\n', '    timeout-minutes: 10\n    outputs:\n      x: val\n'],
    ['BASE_SHA of the judging step given the head sha', '          BASE_SHA: ${{ github.sha }}\n', '          BASE_SHA: ${{ github.event.pull_request.head.sha }}\n'],
    ['a BASE_SHA added to the fetch step', '      - name: Fetch the head commit, as data\n        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n', '      - name: Fetch the head commit, as data\n        env:\n          HEAD_SHA: ${{ github.event.pull_request.head.sha }}\n          BASE_SHA: ${{ github.sha }}\n'],
    ['the token given to the judging step', '          BASE_SHA: ${{ github.sha }}\n', '          BASE_SHA: ${{ github.sha }}\n          GH_TOKEN: ${{ github.token }}\n'],
    ['another value as the token', '          GH_TOKEN: ${{ github.token }}\n', '          GH_TOKEN: ${{ secrets.SCAN_WORDS }}\n'],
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
  it('the job\'s timeout-minutes changed to 5: the reader of the framework gate throws on it', () => {
    const from = '    timeout-minutes: 10\n';
    assert.ok(workflowText.includes(from));
    assert.throws(() => read(workflowText.replace(from, '    timeout-minutes: 5\n')), /yaml:/);
  });
  it('the job\'s timeout-minutes changed to 5 and read with a reader of the test\'s own that admits both: only the rule of the job stops it', () => {
    const from = '    timeout-minutes: 10\n';
    const own = parseYaml(workflowText.replace(from, '    timeout-minutes: 5\n'), { pinned: { 'timeout-minutes': ['10', '5'] } });
    assert.ok(shapeProblems(own).includes('job gate: timeout-minutes is exactly 10'));
  });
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

  it('has top-level permissions of exactly three scopes at read (contents, issues, pull-requests), and no job widens them', () => {
    assert.deepEqual(wf.permissions, { contents: 'read', issues: 'read', 'pull-requests': 'read' });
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

  it('runs the scan script on the text', () => {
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

  it('has no expression inside any run block, and the expressions it has are exactly the known five (the head sha is read three times: by the fetch, judge and workflow guard steps; github.sha twice: the checkout and the judge; the token once: the step that reads the comments)', () => {
    // An expression is substituted into the script text before the shell runs, so one that holds text from the pull request
    // (a branch name, a label) is script injection in a job that runs with the base repository's rights.
    for (const s of runs) assert.ok(!s.run.includes('${{'), `the run block of "${s.name}" holds an expression`);
    const code = workflowText.split('\n').filter((l) => !l.trim().startsWith('#')).join('\n');
    const found = [...code.matchAll(/\$\{\{\s*(.*?)\s*\}\}/g)].map((m) => m[1]).sort();
    assert.deepEqual(found, ['github.event.pull_request.head.sha', 'github.event.pull_request.head.sha', 'github.event.pull_request.head.sha', 'github.event.pull_request.number', 'github.sha', 'github.sha', 'github.token', 'secrets.SCAN_WORDS']);
    assert.equal(code.split('${{').length - 1, found.length, 'an expression that the pattern did not read');
  });

  it('the reader refuses a flow item that YAML would type (true, no, on, null ...), not only a typed scalar', () => {
    for (const w of ['true', 'false', 'yes', 'no', 'on', 'off', 'y', 'n', 'null']) {
      assert.throws(() => parseYaml(`name: x\njobs:\n  gate:\n    steps: [opened, ${w}]\n`), /types differently/, w);
    }
    assert.deepEqual(parseYaml('name: x\njobs:\n  gate:\n    steps: [opened, edited]\n').jobs.gate.steps, ['opened', 'edited']);
  });

  it('has the steps in this order: name, checkout, fork, set aside the signature block, scan, text, fetch, Node, install, comments, judge, workflow guard, tie (thirteen kinds; the passed line is printed last)', () => {
    assert.deepEqual(orderProblems(steps), []);
  });

  it('has one git call in the whole workflow: the fetch of the head by sha as data, its output in a file that is never printed, its status checked', () => {
    const code = runs.flatMap((s) => logicalLines(s.run).map((l) => l.trim())).filter((l) => !l.startsWith('#'));
    const gits = code.filter((l) => /(^|[\s;&|(`$])git(\s|$)/.test(l));
    assert.equal(gits.length, 1, `${gits.length} lines with git: ${gits.join(' // ')}`);
    const m = /^git fetch --no-tags --no-recurse-submodules origin "\$HEAD_SHA" > "\$([a-z_]+)" 2>&1 \|\| stop "[^"$`]+"$/.exec(gits[0]);
    assert.ok(m, `the fetch line has another form: ${gits[0]}`);
    assert.equal(steps.find((s) => s.name === FETCH_PIN.name).run.split(`$${m[1]}`).length - 1, 1, 'the file of git\'s output is used only as the target of the redirect (never read, never printed)');
    for (const sub of ['show', 'checkout', 'switch', 'worktree', 'reset', 'merge', 'apply', 'restore', 'read-tree', 'submodule', 'clone', 'pull', 'cat-file', 'diff', 'log', 'rev-parse']) {
      assert.ok(!code.some((l) => new RegExp(`\\bgit\\s+(-\\S+\\s+)*${sub}\\b`).test(l)), `git ${sub}`);
    }
    // on the raw text of the run blocks, comment lines included: no wget, gh on one line, the pinned read of the comments, and curl on one line, the pinned download of the Node archive
    const raw = runs.flatMap((s) => s.run.split('\n'));
    assert.deepEqual(raw.filter((l) => /\bgh\b|\bwget\b/.test(l)).map((l) => l.trim()), [GH_LINE], 'no other way to reach the head');
    assert.deepEqual(raw.filter((l) => /\bcurl\b/.test(l)).map((l) => l.trim()), [NODE_STEP_LINES[4]]);
  });

  it('prints the passed line only in the last step, with its format unchanged', () => {
    assert.deepEqual(steps.filter((s) => s.run?.includes('pr-gate: passed')), [steps.at(-1)]);
    assert.ok(steps.at(-1).run.includes('printf \'pr-gate: passed pr %s head %s base %s text sha256 %s\\n\' "$n" "$head" "$GITHUB_SHA" "$hash"'));
  });

  it('has run blocks of the closed shape: every step is one of the twelve pinned ones, git is on one line, and nothing unpacks or runs other code', () => {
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

  describe('the closed shape sees a fetch step that runs code of the head', () => {
    const four = (git) => `h=$(mktemp -d) || stop "x"\n${git} archive -o "$h.tar" "$HEAD_SHA" 2> "$h.err" || stop "x"\ntar -x -f "$h.tar" -C "$h" || stop "x"\nif [ -f "$h/run-me.sh" ]; then bash "$h/run-me.sh" > "$h.out" 2>&1 || stop "x"; fi\n`;
    const named = (list) => runClosureProblems(list).some((p) => p === `the step "${FETCH_PIN.name}" is not exactly the pinned lines`);
    const before = (extra) => (list) => { const f = fetchOf(list); f.run = f.run.replace('fetchlog=', `${extra}fetchlog=`); };
    const after = (extra) => (list) => { const f = fetchOf(list); f.run = `${f.run}${extra}`; };
    for (const git of ['git', '"git"', '$(command -v git)', '/usr/bin/git']) {
      it(`archive, extract and run before the pinned fetch line, git written as ${git}`, () => {
        assert.ok(named(referenceList(before(four(git)))), runClosureProblems(referenceList(before(four(git)))).join(' // '));
      });
      it(`archive, extract and run after the pinned fetch line, git written as ${git}`, () => {
        assert.ok(named(referenceList(after(four(git)))), runClosureProblems(referenceList(after(four(git)))).join(' // '));
      });
    }
    it('a second git line, a credential helper, and the fetch line with another output or another message', () => {
      const line = 'git fetch --no-tags --no-recurse-submodules origin "$HEAD_SHA" > "$fetchlog" 2>&1 || stop "cannot fetch the head commit"';
      const edits = [
        ['a second git line', (r) => `${r}git fetch origin\n`],
        ['a credential helper', (r) => r.replace('git fetch', 'git -c credential.helper=x fetch')],
        ['the output to the log of the job', (r) => r.replace('> "$fetchlog" 2>&1', '2>&1')],
        ['the output kept on one stream only', (r) => r.replace(' 2>&1', '')],
        ['another message', (r) => r.replace('cannot fetch the head commit', 'cannot fetch')],
      ];
      for (const [what, edit] of edits) {
        const list = mutatedList((l) => { const f = fetchOf(l); assert.ok(f.run.includes(line)); f.run = edit(f.run); });
        assert.ok(named(list), `${what}: ${runClosureProblems(list).join(' // ')}`);
      }
    });
    it('a changed message, an added line, a removed line and a reordered pair in the fetch step', () => {
      const edits = [(r) => r.replace('the head sha is not 40 hex characters', 'bad head'), (r) => `${r}true\n`, (r) => r.replace('fetchlog="$RUNNER_TEMP/fetch-log"\n', ''),
        (r) => r.replace('is_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"\nfetchlog="$RUNNER_TEMP/fetch-log"\n', 'fetchlog="$RUNNER_TEMP/fetch-log"\nis_hex "$HEAD_SHA" 40 || stop "the head sha is not 40 hex characters"\n')];
      for (const edit of edits) assert.ok(named(mutatedList((l) => { const f = fetchOf(l); const b = f.run; f.run = edit(f.run); assert.notEqual(f.run, b); })));
    });
    it('the same lines in any other step are seen as well: a second git, a fetch, tar, bash, a dot command, source, another sh', () => {
      const scan = (list) => stepNamed(list, SCAN_PIN);
      const seen = [
        ['a second line with git', '/usr/bin/git archive -o "$h.tar" "$HEAD_SHA"', /word git is on 2 lines/],
        ['git inside a quote', 'x="git" y', /word git is on 2 lines/],
        ['a second fetch', 'git fetch origin "$HEAD_SHA"', /word git is on 2 lines/],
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
        const problems = runClosureProblems(referenceList((list) => { const r = scan(list); r.run = `${line}\n${r.run}`; }));
        assert.ok(problems.some((p) => re.test(p)), `${what}: ${problems.join(' // ')}`);
      }
    });
    it('the old review call put back as one more line of the scan step is seen, with its line', () => {
      const scan = (list) => stepNamed(list, SCAN_PIN);
      const line = 'sh scripts/check-review-record.sh "$body" "$HEAD_SHA"';
      const problems = runClosureProblems(mutatedList((list) => { const r = scan(list); r.run = `${r.run}${line}\n`; }));
      assert.ok(problems.includes(`a call of an old record check: ${line}`), problems.join(' // '));
    });
    it('the old basis call put back as one more line of the scan step is seen, with its line', () => {
      const scan = (list) => stepNamed(list, SCAN_PIN);
      const line = 'sh scripts/check-basis-record.sh --body "$body" --head "$HEAD_SHA" --base "$GITHUB_SHA" --repo "$GITHUB_REPOSITORY" --pr "$n" --list basis-paths.tsv || rc=$?';
      const problems = runClosureProblems(mutatedList((list) => { const r = scan(list); r.run = `${r.run}${line}\n`; }));
      assert.ok(problems.includes(`a call of an old record check: ${line}`), problems.join(' // '));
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
 * The fixture of the fetch step: a base checkout (one commit: this repository's scripts/ and basis-paths.tsv, and a seed file) whose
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
  for (const dir of ['plan', 'arch/v3']) mkdirSync(path.join(seed, dir), { recursive: true });
  writeFileSync(path.join(seed, 'plan/pbis.yaml'), 'pbis:\n  - issue: 1\n    title: The gate\n');
  writeFileSync(path.join(seed, 'arch/v3/work-units.json'), '{}');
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
 * The workflow guard step runs only when asked for (`guard`). The four v3 steps run only when named in `v3`, a list out of 'node',
 * 'install', 'comments' and 'judge' (the default is the empty list); `only` applies beside it. When 'judge' is named without 'comments', the file
 * of the comments is made here, with none in it (the step that makes it has its own test file, comments.test.mjs). No test reaches the network: in every run a shim named
 * curl is first on the path, and unless a case gives its own it prints a line and ends with 97.
 */
const V3_BY_NAME = { node: isNode, install: isInstall, comments: isComments, judge: isJudge };
function runJob({ ev = event(), words = LIST, base = BASE, shims = {}, only = () => true, pre = () => {}, rawEvent, runnerName = 'runner-temp', all = false, guard = false, v3 = [], repo = REPO, list = steps, workFrom } = {}) {
  // the workflow guard step runs only when asked for (`guard`): the head commit is in the workspace only after the fetch step has run
  return runJobWith({
    steps: list, ev, base, repo, shims: { curl: 'echo "the test reached curl"; exit 97', node: `exec "${process.execPath}" "$@"`, ...shims },
    only: (s) => (guard || !isGuard(s)) && (!isV3(s) || v3.some((k) => V3_BY_NAME[k](s))) && only(s), rawEvent, runnerName,
    pre: (d) => { if (v3.includes('judge') && !v3.includes('comments')) writeFileSync(path.join(d.runnerTemp, 'gate-comments.json'), '{"comments":[]}\n'); pre(d); },
    ctx: { 'secrets.SCAN_WORDS': words, 'github.event.pull_request.head.sha': ev.pull_request?.head?.sha ?? '', 'github.sha': base },
    makeWork: (dir) => { const work = path.join(dir, 'work'); cpSync(workFrom ?? (all ? FIX.workAll : FIX.work), work, { recursive: true, verbatimSymlinks: true }); return work; },
  });
}

const isScan = (s) => s.run.includes('scripts/scan-pr-text.sh');
const isText = (s) => s.run.includes('the checked text is missing');
const isFetch = (s) => s.run.includes('git fetch');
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
      const r = runJob({ ev: event({ title, body: body === '' ? null : body, head: HEAD }) });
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

  describe('the fetch step (the head is fetched as data)', () => {
    // a git that records its arguments (one line per call, in RUNNER_TEMP) and then does what the real one does
    const GIT_LOG = `echo "qjgitcall $*" >> "$RUNNER_TEMP/git-calls"`;
    const recordingGit = `${GIT_LOG}; exec ${REAL.git} "$@"`;
    const calls = (r) => r.leftContents.flatMap((c) => c.split('\n')).filter((l) => l.startsWith('qjgitcall ')).map((l) => l.slice('qjgitcall '.length));
    const lastIs = (r, pred) => assert.ok(pred(r.results.at(-1).step), `the run ended in "${r.results.at(-1).name}"`);
    const fetchOnly = (s) => isFetch(s);
    const FIXED = 'pr-gate: could not run (cannot fetch the head commit)';

    it('a good head: exit 0, and git was called once with exactly these arguments', () => {
      const r = runJob({ only: fetchOnly, shims: { git: recordingGit }, ev: event({ head: HEAD }) });
      assert.equal(r.status, 0, r.out);
      assert.deepEqual(calls(r), [`fetch --no-tags --no-recurse-submodules origin ${HEAD}`]);
    });

    it('the head commit is in the work copy after the fetch step (the next step finds it)', () => {
      const probe = { name: 'probe', run: 'git cat-file -e "$HEAD_SHA^{commit}"\n', env: { HEAD_SHA: '${{ github.event.pull_request.head.sha }}' } };
      const list = [...steps.filter((s) => s.run !== undefined && isFetch(s)), probe];
      const r = runJob({ list, ev: event({ head: FIX.heads.mixed }) });
      assert.equal(r.status, 0, r.out);
      assert.equal(r.results.length, 2);
    });

    it('a workspace that already holds every branch (a plain clone) gives the same: one fetch of the same form', () => {
      for (const head of [HEAD, FIX.heads.mixed, FIX.heads.record, FIX.heads.evil]) {
        const r = runJob({ ev: event({ head }), all: true, only: fetchOnly, shims: { git: recordingGit } });
        assert.equal(r.status, 0, r.out);
        assert.deepEqual(calls(r), [`fetch --no-tags --no-recurse-submodules origin ${head}`]);
      }
    });

    it('a head that is not 40 lowercase hex characters never reaches git: exit 2 and its fixed line', () => {
      for (const head of [HEAD.slice(0, 39), HEAD.toUpperCase(), '', 'xyz']) {
        const r = runJob({ ev: event({ head }), only: fetchOnly, shims: { git: recordingGit } });
        assert.equal(r.status, 2, r.out);
        assert.ok(r.out.split('\n').includes('pr-gate: could not run (the head sha is not 40 hex characters)'), r.out);
        assert.deepEqual(calls(r), [], 'git was called');
      }
    });

    describe('what cannot be done is exit 2 with the fixed line, git\'s output is not printed, and there is no passed line', () => {
      const cases = {
        'git is not there': { shims: { git: 'exit 127' } },
        'the fetch fails': { shims: { git: 'exit 1' } },
        'the fetch fails and prints a marker on both streams': { shims: { git: 'echo qjgitout; echo qjgiterr >&2; exit 128' } },
        'the head is not in the origin': { ev: event({ head: 'd4'.repeat(20) }) },
      };
      for (const [what, opts] of Object.entries(cases)) {
        it(`${what}: exit 2, ${FIXED}`, () => {
          const r = runJob({ only: fetchOnly, ...opts });
          assert.equal(r.status, 2, `${what}: ${r.out}`);
          assert.ok(r.out.split('\n').includes(FIXED), `${what}: ${r.out}`);
          assert.ok(!r.out.includes('qjgit'), `${what}: git's output was printed: ${r.out}`);
          assert.ok(!PASSED.test(r.out), r.out);
        });
      }
      it('in the whole job, a failing fetch has no passed line, and the step that stops is the fetch step', () => {
        for (const opts of [{ shims: { git: 'echo qjgitout; exit 1' } }, { ev: event({ head: 'd4'.repeat(20) }) }]) {
          const r = runJob(opts);
          assert.equal(r.status, 2, r.out);
          assert.ok(!PASSED.test(r.out), r.out);
          lastIs(r, isFetch);
        }
      });
    });
  });

  describe('the text step (the title and body have no invisible character)', () => {
    const FIXED = 'pr-gate: the title or body has an invisible character, or a carriage return inside a line';
    const textOnly = (s) => isStrip(s) || isText(s);
    const ZW = '\u200b';
    const clean = [['a plain title and body', event()], ['a body with Japanese text, a dash and CRLF line ends', event({ body: '日本語のテキスト — ダッシュ\r\n二行目\r\n' })]];
    for (const [what, ev] of clean) {
      it(`${what}: exit 0`, () => {
        const r = runJob({ ev, only: textOnly });
        assert.equal(r.status, 0, r.out);
      });
    }
    const bad = [
      ['U+200B inside a word of the body', event({ body: `a qjmarker${ZW}word here\n` })],
      ['U+202E in the body', event({ body: 'a qjmarker\u202eword here\n' })],
      ['U+2060 in the body', event({ body: 'a qjmarker\u2060word here\n' })],
      ['U+FEFF at the start of the body', event({ body: '\ufeffqjmarker word\n' })],
      ['U+200B in the title', event({ title: `qjmarker${ZW}title` })],
      ['a carriage return inside a line of the body', event({ body: 'a qjmarker\rb\nc\n' })],
    ];
    for (const [what, ev] of bad) {
      it(`${what}: exit 1, exactly the fixed line, no byte of the text; in the whole job no passed line, and the step that stops is the text step`, () => {
        const r = runJob({ ev, only: textOnly });
        assert.equal(r.status, 1, r.out);
        assert.equal(r.results.at(-1).out, `${FIXED}\n`);
        assert.ok(!r.out.includes('qjmarker'), r.out);
        const whole = runJob({ ev });
        assert.equal(whole.status, 1, whole.out);
        assert.ok(!PASSED.test(whole.out), whole.out);
        assert.ok(isText(whole.results.at(-1).step), `the run ended in "${whole.results.at(-1).name}"`);
        assert.ok(!whole.out.includes('qjmarker'), whole.out);
      });
    }
    it('a trailing signature block with U+200B inside it is not the exact block, so it is not set aside: exit 1', () => {
      const r = runJob({ ev: event({ body: `Plain text.\n${SIG.replace('Generated', `Gener${ZW}ated`)}` }), only: textOnly });
      assert.equal(r.status, 1, r.out);
      assert.equal(r.results.at(-1).out, `${FIXED}\n`);
    });
    it('the checked text missing (the text step alone): exit 2 with the fixed line', () => {
      const r = runJob({ only: isText });
      assert.equal(r.status, 2, r.out);
      assert.equal(r.out, 'pr-gate: could not run (the checked text is missing)\n');
    });
    it('an awk that ends with status 3, and an awk that is not there: exit 2 with the fixed line', () => {
      for (const awk of ['exit 3', 'exit 127']) {
        const r = runJob({ only: textOnly, shims: { awk } });
        assert.equal(r.status, 2, r.out);
        assert.ok(r.out.split('\n').includes('pr-gate: could not run (cannot read the checked text)'), r.out);
      }
    });
    it('a word of the list split by U+200B: without the text step the job passes the scan; with it, the job stops at the text step', () => {
      const ev = event({ body: `has hit${ZW}word inside\n` });
      const without = runJob({ ev, only: (s) => !isText(s) });
      assert.equal(without.status, 0, without.out);
      assert.ok(PASSED.test(without.out), without.out);
      const withIt = runJob({ ev });
      assert.equal(withIt.status, 1, withIt.out);
      assert.ok(isText(withIt.results.at(-1).step));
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
        stopsAs2Fixed(runJob({ shims: { cmp: body } }), what);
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
        // the run blocks that were run: the local executor leaves the workflow guard and the four v3 steps out unless asked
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
        const r = runJob({ ev: event({ number }) });
        stopsAs2(r, `number ${JSON.stringify(number)}`);
      }
    });

    it('is given an event file that is not JSON: exit 2, no passed line', () => {
      stopsAs2(runJob({ rawEvent: 'not json' }), 'not json');
    });
  });

  describe('values that are not what the passed line promises', () => {
    it('a head sha that is not 40 hex characters: exit 2, no passed line (the fetch step is skipped so that the last step has to decide)', () => {
      for (const head of ['xyz', HEAD.slice(0, 39), HEAD.toUpperCase(), `${HEAD}0`, null, '']) {
        stopsAs2Fixed(runJob({ ev: event({ head }), only: (s) => !isFetch(s) }), `head ${JSON.stringify(head)}`);
      }
    });
    it('a head sha that is not 40 hex characters stops the full job as well', () => {
      // the fetch step stops it, so the status and the missing passed line are asserted
      const r = runJob({ ev: event({ head: 'xyz' }) });
      assert.equal(r.status, 2, r.out);
      assert.ok(!PASSED.test(r.out), r.out);
    });
    it('a base sha (GITHUB_SHA) that is not 40 hex characters: exit 2, no passed line', () => {
      for (const base of ['xyz', BASE.slice(0, 39), BASE.toUpperCase(), '']) {
        stopsAs2Fixed(runJob({ base }), `base ${JSON.stringify(base)}`);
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
  it('has no write permission and no way to edit the description: every scope is read, one gh line (a GET of the comments), and one curl line (the download of Node)', () => {
    assert.deepEqual([...new Set(Object.values(wf.permissions))], ['read']);
    assert.equal(job.permissions, undefined);
    const raw = runs.map((s) => s.run).join('\n');
    assert.ok(!/\bwget\b|api\.github\.com|PATCH|POST|PUT|DELETE/.test(raw));
    assert.deepEqual(raw.split('\n').filter((l) => /\bgh\b/.test(l)).map((l) => l.trim()), [GH_LINE]);
    assert.ok(GH_LINE.startsWith('gh api --method GET '));
    assert.deepEqual(raw.split('\n').filter((l) => /\bcurl\b/.test(l)).map((l) => l.trim()), [NODE_STEP_LINES[4]], 'curl is on one line: the pinned download of Node');
    assert.deepEqual(workflowText.split('\n').filter((l) => !l.trim().startsWith('#') && /TOKEN|github\.token/i.test(l)).map((l) => l.trim()), ['GH_TOKEN: ${{ github.token }}']);
  });

  it('has exactly one step that calls the script, after the fork step and before the scan, whose only input is the event file', () => {
    const strip = runs.filter((s) => s.run.includes('scripts/strip-pr-signature.sh'));
    assert.equal(strip.length, 1);
    assert.ok(steps.indexOf(strip[0]) === 3 && steps.indexOf(runs.find(isScan)) === 4);
    assert.equal(strip[0].env, undefined);
    assert.ok(codeLines(strip[0].run).includes('sh scripts/strip-pr-signature.sh "$raw" "$body" || rc=$?'));
  });

  it('hashes the title and body as stored (pr-text) and scans and checks the text without the block (pr-text-checked); no step reads pr-body', () => {
    const tie = steps.at(-1).run;
    assert.ok(tie.includes('text="$RUNNER_TEMP/pr-text"') && !tie.includes('pr-text-checked'));
    assert.ok(runs.find(isScan).run.includes('text="$RUNNER_TEMP/pr-text-checked"'));
    assert.ok(runs.find(isText).run.includes('text="$RUNNER_TEMP/pr-text-checked"'));
    assert.deepEqual(runs.filter((s) => !isStrip(s) && s.run.includes('pr-body')).map((s) => s.name), [], 'a step other than the one that sets the block aside names pr-body');
    assert.ok(!runs.find(isScan).run.includes('.pull_request.') && !runs.find(isText).run.includes('.pull_request.'));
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

  it('without the step the block would fail: the text is not made and the scan sees the block (so the step is what lets it pass)', () => {
    const r = runJob({ ev: event({ body: withSig }), only: (s) => !isStrip(s) && !isScan(s) });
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
    const r = runJob({ ev: event({ title: 'qjtitlemarker', body: `qjbodymarker${SIG}` }), only: (s) => isStrip(s) || isScan(s) || isText(s) });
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
    assert.ok(!g.run.includes('git '), 'the step makes no git call itself (the one fetch is the fetch step\'s)');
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
    const forged = runJob({ guard: true, all: true, ev: event({ head: FIX.heads.forged }) });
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

// ---- 6. the four steps of the v3 gates (brief S0-2b4b): held as text ----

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

describe('pr-gate.yml: the four steps of the v3 gates, held as text', () => {
  it('has each pinned list of the four steps free of every finding of the class rule (the detector, `$(...)` in an echo, the runner files)', () => {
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

  describe('the closed shape sees a change of each of the four steps, of each old step, and of what hides a line from the pins (made on the reference list)', () => {
    it('finds nothing on the reference list, and the order function finds nothing on it', () => {
      assert.deepEqual(runClosureProblems(referenceList()), []);
      assert.deepEqual(orderProblems(referenceList()), []);
    });
    const edits = [
      ['another version in the URL', NODE_PIN, (r) => r.replaceAll('24.24.0', '24.23.0')],
      ['another host', NODE_PIN, (r) => r.replace('https://nodejs.org/', 'https://example.org/')],
      ['http:// in place of https://', NODE_PIN, (r) => r.replace('"https://nodejs.org', '"http://nodejs.org')],
      ['a removed --proto', NODE_PIN, (r) => r.replace(" --proto '=https'", '')],
      ['another checksum value', NODE_PIN, (r) => r.replace('e18f625c', 'f18f625c')],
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
      ['another method of the API', COMMENTS_PIN, (r) => r.replace('--method GET', '--method POST')],
      ['only the first page', COMMENTS_PIN, (r) => r.replace(' --paginate', '')],
      ['another repository', COMMENTS_PIN, (r) => r.replace('repos/$GITHUB_REPOSITORY/', 'repos/octo/other/')],
      ['the errors of gh in the log', COMMENTS_PIN, (r) => r.replace('"$raw/$reading/$k.json" 2>> "$log"', '"$raw/$reading/$k.json"')],
      ['a failure of gh that is passed over', COMMENTS_PIN, (r) => r.replace(' || stop "cannot get the comments"', ' || rc=$?')],
      ['one reading in place of two', COMMENTS_PIN, (r) => r.replace('for reading in 1 2;', 'for reading in 1;')],
      ['the comments printed', COMMENTS_PIN, (r) => `${r}cat "$RUNNER_TEMP/gate-comments.json"\n`],
      ['the gate not told where the comments are', JUDGE_PIN, (r) => r.replace('GATE_COMMENTS="$comments" ', '')],
      ['the gate run without the file of the comments', JUDGE_PIN, (r) => r.replace(/\[ -s "\$comments" \].*\n/, '')],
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
    it('the same four steps moved before the fork step are seen by the order function', () => {
      const list = mutatedList((l) => { const four = l.splice(7, 4); l.splice(2, 0, ...four); });
      assert.equal(list.length, 13);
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
        const list = mutatedList((l) => { const r = stepNamed(l, SCAN_PIN); r.run = `# ${mark}\n${r.run}`; });
        assert.ok(runClosureProblems(list).some((p) => p.includes(`the mark "${mark}"`)), pin.name);
      }
    });
    it('a two-line double-quoted string and a here-document that hold a `#` line with a command, put into the scan step and into the tie step', () => {
      const forms = [['a double-quoted string over two lines', 'x="a\n#$(node -e 1)"\n'], ['a here-document', 'cat <<EOF\n#$(node -e 1)\nEOF\n']];
      for (const pin of [SCAN_PIN, TIE_PIN]) {
        for (const [what, text] of forms) {
          const list = mutatedList((l) => { const st = stepNamed(l, pin); st.run = `${text}${st.run}`; });
          assert.ok(runClosureProblems(list).includes(`the step "${pin.name}" is not exactly the pinned lines`), `${what} in ${pin.name}`);
        }
      }
    });
    it('a comment line that ends with a backslash, followed by a line with a command, in the fetch step and in each of the four v3 steps', () => {
      for (const pin of [FETCH_PIN, ...V3_PINS]) {
        const list = mutatedList((l) => { const st = stepNamed(l, pin); st.run = `# a comment \\\ncurl x\n${st.run}`; });
        assert.ok(runClosureProblems(list).some((p) => p.includes('ends with a backslash') && p.startsWith(`${pin.name}:`)), pin.name);
      }
    });
  });
});

// ---- 7. ci.yml no longer has the trial job ----

const ciText = readFileSync(path.join(repoRoot, '.github/workflows/ci.yml'), 'utf8');

describe('ci.yml: the trial job is gone', () => {
  it('has no job named gate-trial, and no line of it holds gate-node or cli.ts judge', () => {
    assert.ok(!/^ {2}gate-trial:/m.test(ciText), 'a job named gate-trial');
    assert.deepEqual(ciText.split('\n').filter((l) => l.includes('gate-node') || l.includes('cli.ts judge')), []);
  });
});

// ---- 8. three of the four steps, executed (the comments step has its own test file) (no network: the tools they call are shims or fakes) ----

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
    const url = 'https://nodejs.org/dist/v24.24.0/node-v24.24.0-linux-x64.tar.xz';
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
 *   green      basis commit (brief, record with a clear round of each, a test), record-only commits (what the maker checked, then a clear basis
 *              round), implementation commit (a workflow), record-only commits (what the maker checked, then clear full rounds of both reviewers
 *              and a clear intent round)
 *   open       the same without the last commit
 *   unready    green without what the maker checked on the implementation commit
 *   norecord   no record file at all
 *   notjson    the record file is not JSON at the head
 *   early      the implementation commit comes before the record-only commit of the basis round
 *   frozen     green and one more commit that adds a path of a frozen tree
 *   merged     green and the base branch, moved on by one commit, merged into it
 */
const UNIT = 'S0-2b4b';
const BRIEF_PATH = `plan/briefs/${UNIT}.yaml`;
const PLAN_PATH = `plan/plans/${UNIT}.yaml`;
const RECORD_PATH = `records/${UNIT}.json`;
const BRIEF_TEXT = `brief: 1
id: ${UNIT}
parent: 1
kind: stopper
goal:
  - Check the pull request
scope:
  touches:
    - tests/pr-gate/x.test.mjs
    - .github/workflows/
  not_ours: []
stops: []
`;
const PLAN_TEXT = `plan: 1
brief: ${UNIT}
design_changes: []
content_at:
  - tests/pr-gate/x.test.mjs
  - .github/workflows/extra.yml
done_when:
  - check: test:bin
questions: []
`;
const PAPERS = { [BRIEF_PATH]: BRIEF_TEXT, [PLAN_PATH]: PLAN_TEXT };
const BRIEF_SHA = hexOf(BRIEF_TEXT);
const PR_NUMBER = 42;
const answer = (n) => `https://github.com/${REPO}/pull/${PR_NUMBER}#issuecomment-${n}`;
const recordText = (rounds, ready) => `${JSON.stringify({ record: 1, id: UNIT, unit: UNIT, kind: 'stopper', rounds, ready }, null, 1)}\n`;
/** What the maker checked on a commit, as entries of `ready`. */
const checkedOn = (commit) => [
  ...['same-words', 'inputs', 'mutants'].map((item) => ({ item, commit, found: 1, judged: 1, left: 0, evidence: 'a'.repeat(64), minutes: 1 })),
  { item: 'read', commit, findings: 0, kept: 0, minutes: 1 },
];
const briefRounds = () => [{ scope: 'brief', brief: BRIEF_SHA }, { scope: 'plan', brief: BRIEF_SHA, plan: hexOf(PLAN_TEXT) }]
  .flatMap((round, i) => ['reviewer-a', 'reviewer-b'].map((role) => ({ ...round, role, verdict: 'clear', ...(role === 'reviewer-b' ? { answer: answer(i + 1) } : {}) })));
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
  // the real gate judges the commits the fixtures make: the seed's block `identity` equals the identity of the harness
  writeFileSync(path.join(seed, 'bindings.yaml'), withIdentity(readFileSync(path.join(seed, 'bindings.yaml'), 'utf8')));
  mkdirSync(path.join(seed, 'docs'));
  writeFileSync(path.join(seed, 'docs/seed.md'), 'seed\n');
  for (const dir of ['plan', 'arch/v3', 'tests/pr-gate']) mkdirSync(path.join(seed, dir), { recursive: true });
  writeFileSync(path.join(seed, 'tests/pr-gate/seed.md'), 'seed\n');
  writeFileSync(path.join(seed, 'plan/pbis.yaml'), 'pbis:\n  - issue: 1\n    title: The gate\n');
  writeFileSync(path.join(seed, 'arch/v3/work-units.json'), '{}');
  g(seed, 'add', '-A'); g(seed, 'commit', '-q', '-m', 'base');
  const base = g(seed, 'rev-parse', 'HEAD');
  const commit = (files, message = 'c') => {
    for (const [f, c] of Object.entries(files)) { mkdirSync(path.dirname(path.join(seed, f)), { recursive: true }); writeFileSync(path.join(seed, f), c); }
    g(seed, 'add', '-A'); g(seed, 'commit', '-q', '-m', message);
    return g(seed, 'rev-parse', 'HEAD');
  };
  const start = (name) => g(seed, 'checkout', '-q', '-b', name, base);
  const config = ['.github/workflows/extra.yml'];
  const full = (impl) => [
    { scope: 'full', role: 'reviewer-a', verdict: 'clear', commit: impl, config },
    { scope: 'full', role: 'reviewer-b', verdict: 'clear', commit: impl, config, answer: answer(11) },
    { scope: 'intent', role: 'reviewer-b', verdict: 'clear', commit: impl, answer: answer(12) },
  ];
  const heads = {};
  // green and open
  start('green');
  const first = commit({ ...PAPERS, [RECORD_PATH]: recordText(briefRounds()), 'tests/pr-gate/x.test.mjs': '// one line\n' });
  const basisRound = { scope: 'basis', role: 'reviewer-a', verdict: 'clear', commit: first };
  const before = checkedOn(first);
  commit({ [RECORD_PATH]: recordText(briefRounds(), before) });
  commit({ [RECORD_PATH]: recordText([...briefRounds(), basisRound], before) });
  const impl = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  heads.open = impl;
  heads.unready = commit({ [RECORD_PATH]: recordText([...briefRounds(), basisRound, ...full(impl)], before) });
  g(seed, 'checkout', '-q', '-B', 'green', heads.open);
  const all = [...before, ...checkedOn(impl)];
  commit({ [RECORD_PATH]: recordText([...briefRounds(), basisRound], all) });
  heads.green = commit({ [RECORD_PATH]: recordText([...briefRounds(), basisRound, ...full(impl)], all) });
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
  commit({ ...PAPERS, 'tests/pr-gate/x.test.mjs': '// one line\n' });
  heads.norecord = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  start('notjson');
  commit({ ...PAPERS, [RECORD_PATH]: 'not json\n', 'tests/pr-gate/x.test.mjs': '// one line\n' });
  heads.notjson = commit({ '.github/workflows/extra.yml': EXTRA_WORKFLOW });
  start('early');
  const e1 = commit({ ...PAPERS, [RECORD_PATH]: recordText(briefRounds()), 'tests/pr-gate/x.test.mjs': '// one line\n' });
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
  /** The pre of a run: the Node that runs this test as gate-node/bin/node, and the node_modules of the root under tools/. The head reaches the work copy by the fetch step. */
  const prepare = () => ({ runnerTemp, work }) => {
    mkdirSync(path.join(runnerTemp, 'gate-node/bin'), { recursive: true });
    symlinkSync(process.execPath, path.join(runnerTemp, 'gate-node/bin/node'));
    symlinkSync(path.join(repoRoot, 'node_modules'), path.join(work, 'tools/node_modules'));
  };
  const judge = (head, opts = {}) => {
    const f = real();
    return runJob({ v3: ['judge'], only: (s) => (opts.nothingFetched ? isJudge(s) : isFetch(s) || isJudge(s)), workFrom: f.work, base: opts.base ?? f.base, ev: event({ head, number: PR_NUMBER }), pre: prepare(), ...(opts.runOptions ?? {}) });
  };
  /** The lines of the output behind the prefix of the step. */
  const said = (r) => r.out.split('\n').filter((l) => l.startsWith('gate> ')).map((l) => l.slice('gate> '.length));
  const rules = (r, ids) => { for (const id of ids) assert.ok(said(r).some((l) => l.includes(id)), `${id} is not in the output behind the prefix: ${r.out}`); };

  it('the branch with the brief, the record and every round passes the whole job (every step of the gate but A and B, with a PR text that has no review section): exit 0, the green line, and the passed line', () => {
    const f = real();
    const head = f.heads.green;
    const body = 'Plain text, and no review section.\n';
    const r = runJob({ v3: ['judge'], guard: true, workFrom: f.work, base: f.base, ev: event({ head, number: PR_NUMBER, body }), pre: prepare() });
    assert.equal(r.status, 0, r.out);
    assert.ok(said(r).includes('gate judge: green'), r.out);
    assert.ok(PASSED.test(r.out), r.out);
  });
  it('the same branch with the fetch step and step C alone: exit 0 and the green line', () => {
    const r = judge(real().heads.green);
    assert.equal(r.status, 0, r.out);
    assert.ok(said(r).includes('gate judge: green'), r.out);
  });
  it('the same without the last commit: red, with the ids full-round, intent-round and reviewers', () => {
    const r = judge(real().heads.open);
    assert.equal(r.status, 1, r.out);
    assert.ok(said(r).includes('gate judge: red'), r.out);
    rules(r, ['full-round', 'intent-round', 'reviewers']);
  });
  it('the same without what the maker checked on the implementation commit: red, with the id ready and no other finding', () => {
    const r = judge(real().heads.unready);
    assert.equal(r.status, 1, r.out);
    rules(r, ['ready']);
    assert.deepEqual(said(r).filter((l) => /^gate [a-z-]+: (?!green$)/.test(l)), ['gate collect: wrote facts.json and scope.json', 'gate review-record: 16 finding(s)', 'gate judge: red'], r.out);
    assert.equal(said(r).filter((l) => l.startsWith('ready ')).length, 16, r.out);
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
    const r = judge(f.heads.merged, { base: f.moved });
    assert.equal(r.status, 2, r.out);
    assert.ok(said(r).includes('gate collect: could not run (the base branch was merged into the pull request: rebuild the branch on the base)'), r.out);
  });
  it('a workspace without the head commit (the fetch step not run, nothing fetched): exit 2 and the line of collect', () => {
    const r = judge(real().heads.green, { nothingFetched: true });
    assert.equal(r.status, 2, r.out);
    assert.ok(said(r).includes('gate collect: could not run (the base or the head is not a commit of this repository)'), r.out);
  });
  it('the whole job on the first fixture branch with a stale and wrong review section in the PR text still prints the passed line: the record lines of the text decide nothing', () => {
    const f = real();
    const head = f.heads.green;
    const stale = 'd4'.repeat(20);
    const body = `Plain text.\n\n## Review\n- opus: ${stale}\n- codex: ${stale}\n- basis: ${stale}\n`;
    const r = runJob({ v3: ['judge'], guard: true, workFrom: f.work, base: f.base, ev: event({ head, number: PR_NUMBER, body }), pre: prepare() });
    assert.equal(r.status, 0, r.out);
    assert.ok(PASSED.test(r.out), r.out);
  });
  it('the whole job on a branch without a record file has no passed line, whatever review section the PR text carries', () => {
    const f = real();
    const head = f.heads.norecord;
    for (const body of ['Plain text.\n', `Plain text.\n\n## Review\n- opus: ${head}\n- codex: ${head}\n`]) {
      const r = runJob({ v3: ['judge'], guard: true, workFrom: f.work, base: f.base, ev: event({ head, number: PR_NUMBER, body }), pre: prepare() });
      assert.equal(r.status, 1, r.out);
      assert.ok(!PASSED.test(r.out), r.out);
    }
  });
});
