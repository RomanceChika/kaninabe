/**
 * Tests of the step of .github/workflows/pr-gate.yml that gives the gate the comments of the pull request and of the parent issues, and of how the
 * judging step hands the file on. The two run blocks are executed the way Actions runs them (./harness.mjs), with a fake `gh` that
 * answers from files, so no test reaches the network. What is held here: the places that are read, the form of the file, that a comment is
 * only ever data (the body that gh gives arrives as it was and nothing of it is printed or run), and that whatever cannot be read in whole is
 * "could not run" and leaves no file for the gate. The text of the steps is pinned in wiring.test.mjs.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FRAMEWORK_READER, parseYaml, repoRoot, runJob } from './harness.mjs';

const steps = parseYaml(readFileSync(path.join(repoRoot, '.github/workflows/pr-gate.yml'), 'utf8'), FRAMEWORK_READER).jobs.gate.steps;
const isComments = (s) => (s.run ?? '').includes('gate-comments-raw');
const isJudge = (s) => (s.run ?? '').includes('cli.ts judge');

const REPO = 'octo/repo';
const SHA = 'a1'.repeat(20);
const TOKEN = 'qjtoken';
const PBIS = 'pbis:\n  - issue: 7\n    title: The first\n  - issue: 19\n    title: The second\n';

/** A comment of a conversation as the API gives it, with keys the gate does not get. */
const comment = (id, more = {}) => ({
  id, node_id: 'x', html_url: `https://github.com/${REPO}/issues/7#issuecomment-${id}`, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z',
  body: `body ${id}`, user: { login: 'octo', id: 5 }, performed_via_github_app: { id: 1, slug: 'an-app' }, ...more,
});
/** The same as the gate gets it. */
const given = (id, more = {}) => ({
  id, html_url: `https://github.com/${REPO}/issues/7#issuecomment-${id}`, created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-02T00:00:00Z', body: `body ${id}`, app: 'an-app', author: 5, ...more,
});
/** The answers of the API by place, each a list of pages; a case changes some. */
const PLACES = { 'issues/42/comments': [[]], 'pulls/42/comments': [[]], 'pulls/42/reviews': [[]], 'issues/7/comments': [[]], 'issues/19/comments': [[]] };

/**
 * A gh that records its arguments and answers with the file of the place; it ends with 1 when there is none. Everything is read twice: from the
 * second time on that a place is asked for, the answer is the file of the place in `later`, when there is one.
 */
const GH = `echo "$*" >> "$RUNNER_TEMP/gh-calls"
for a in "$@"; do last=$a; done
place=\${last#repos/${REPO}/}; place=\${place%%[?]*}
if [ -f "$RUNNER_TEMP/later/$place" ] && [ "$(grep -c -F "/$place?" "$RUNNER_TEMP/gh-calls")" -gt 1 ]; then cat "$RUNNER_TEMP/later/$place"; else cat "$RUNNER_TEMP/answers/$place"; fi`;

/**
 * Runs the step (or, with `list`, other steps). `answers` changes the pages of a place (a string is written as it is), `later` those of the second reading, `pbis` is the text of
 * plan/pbis.yaml (null: no file), `gh` another shim.
 */
const run = ({ answers = {}, later = {}, pbis = PBIS, gh = GH, number = 42, repo = REPO, list = steps.filter(isComments), pre = () => {}, shims = {} } = {}) => runJob({
  steps: list, ev: { pull_request: { number, head: { sha: SHA } } }, base: SHA, repo, shims: { gh, ...shims },
  ctx: { 'github.token': TOKEN, 'github.sha': SHA, 'github.event.pull_request.head.sha': SHA },
  makeWork: (dir) => {
    const work = path.join(dir, 'work');
    mkdirSync(path.join(work, 'plan'), { recursive: true });
    if (pbis !== null) writeFileSync(path.join(work, 'plan/pbis.yaml'), pbis);
    return work;
  },
  pre: (d) => {
    for (const [dir, place, pages] of [...Object.entries({ ...PLACES, ...answers }).map((e) => ['answers', ...e]), ...Object.entries(later).map((e) => ['later', ...e])]) {
      const file = path.join(d.runnerTemp, dir, place);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, typeof pages === 'string' ? pages : JSON.stringify(pages));
    }
    pre(d);
  },
});
const comments = (r) => {
  assert.equal(r.status, 0, r.out);
  const file = JSON.parse(r.leftFiles['gate-comments.json']);
  assert.deepEqual(Object.keys(file), ['comments']);
  return file.comments;
};
/** "Could not run": exit 2, exactly the fixed line and nothing else. */
const stopped = (r, why, what = why) => {
  assert.equal(r.status, 2, `${what}: ${r.out}`);
  assert.equal(r.out, `pr-gate: could not run (${why})\n`, what);
};

describe('the comments step: what is read', () => {
  it('reads the conversation, the lines and the reviews of the pull request and the conversation of every issue of plan/pbis.yaml: GET, every page, a hundred at a time, and all of it twice', () => {
    const r = run();
    assert.deepEqual(comments(r), []);
    const once = ['issues/42/comments', 'pulls/42/comments', 'pulls/42/reviews', 'issues/7/comments', 'issues/19/comments']
      .map((place) => `api --method GET --paginate --slurp repos/${REPO}/${place}?per_page=100`);
    assert.deepEqual(r.leftFiles['gh-calls'].split('\n').slice(0, -1), [...once, ...once]);
  });

  it('reads every place when gh reads its standard input: the list of the places is not there', () => {
    const r = run({ gh: `cat > /dev/null\n${GH}` });
    comments(r);
    assert.equal(r.leftFiles['gh-calls'].split('\n').length - 1, 10);
  });

  it('gives gh the token of the run, and no other step that runs a command has it', () => {
    const r = run({ gh: `echo "$GH_TOKEN" > "$RUNNER_TEMP/token"; ${GH}` });
    assert.equal(r.leftFiles.token, `${TOKEN}\n`);
    assert.deepEqual(steps.filter((s) => JSON.stringify(s).includes('github.token')).map(isComments), [true]);
  });

  it('reads the real plan/pbis.yaml of this repository', () => {
    const real = readFileSync(path.join(repoRoot, 'plan/pbis.yaml'), 'utf8');
    const issues = [...real.matchAll(/issue: ([0-9]+)/g)].map((m) => m[1]);
    assert.ok(issues.length > 0);
    comments(run({ pbis: real, answers: Object.fromEntries(issues.map((n) => [`issues/${n}/comments`, [[]]])) }));
  });

  it('takes the comments of every place when there are more than nine', () => {
    const issues = [11, 12, 13, 14, 15, 16, 17, 18];
    const r = run({ pbis: `pbis:\n${issues.map((n) => `  - issue: ${n}\n    title: a\n`).join('')}`, answers: Object.fromEntries(issues.map((n) => [`issues/${n}/comments`, [[comment(n)]]])) });
    assert.deepEqual(comments(r).map((c) => c.id).sort(), issues);
  });

  it('a title that speaks of an issue is no issue', () => {
    const r = run({ pbis: 'pbis:\n  - issue: 7\n    title: The issue of issue 8\n' });
    comments(r);
    assert.equal(r.leftFiles['gh-calls'].split('\n').length - 1, 8);
  });
});

describe('the comments step: the form of the file', () => {
  it('has every comment of every page and every place, with seven keys', () => {
    const r = run({ answers: { 'issues/42/comments': [[comment(1), comment(2)], [comment(3)]], 'issues/7/comments': [[comment(4)]], 'issues/19/comments': [[comment(5)], []] } });
    const got = comments(r);
    assert.deepEqual(got.sort((a, b) => a.id - b.id), [1, 2, 3, 4, 5].map((id) => given(id)));
    assert.deepEqual(Object.keys(got[0]), ['id', 'html_url', 'created_at', 'updated_at', 'body', 'app', 'author']);
  });

  it('has the comments on lines, and the reviews with the time they were submitted, no time of a change, and an empty body kept', () => {
    const line = `https://github.com/${REPO}/pull/42#discussion_r8`;
    const review = `https://github.com/${REPO}/pull/42#pullrequestreview-9`;
    const r = run({ answers: {
      'pulls/42/comments': [[{ ...comment(8), html_url: line, performed_via_github_app: undefined }]],
      'pulls/42/reviews': [[{ id: 9, html_url: review, body: '', state: 'APPROVED', user: { id: 6 }, submitted_at: '2026-01-03T00:00:00Z' }]],
    } });
    assert.deepEqual(comments(r), [
      given(8, { html_url: line, app: null }),
      { id: 9, html_url: review, created_at: '2026-01-03T00:00:00Z', updated_at: null, body: '', app: null, author: 6 },
    ]);
  });

  it('has null for the app when the answer names none, and for the author of an account that is gone', () => {
    assert.deepEqual(comments(run({ answers: { 'issues/42/comments': [[comment(1, { performed_via_github_app: null, user: null })]] } })), [given(1, { app: null, author: null })]);
  });

  it('keeps the body as gh gives it, runs nothing of it and prints nothing of it', () => {
    const body = '日本語 — "q" \'s\' \\n $(touch qjran) `touch qjran`\r\n::error::x\n##[error]\u200b^@\n\n';
    const r = run({ answers: { 'issues/42/comments': [[comment(1, { body })]] } });
    assert.equal(comments(r)[0].body, body);
    assert.equal(r.out, '');
    assert.ok(!r.leftPaths.some((p) => p.includes('qjran')));
  });
});

describe('the comments step: what cannot be read in whole is "could not run", and there is no file with a part', () => {
  for (const place of Object.keys(PLACES)) {
    it(`gh fails for ${place} after it wrote something: exit 2, and nothing of its output is printed`, () => {
      const r = run({ gh: `case "$*" in *"/${place}?"*) echo '[[]]'; echo qjmarker; echo qjmarker >&2; exit 1 ;; esac; ${GH}` });
      stopped(r, 'cannot get the comments');
      assert.equal(r.leftFiles['gate-comments.json'], undefined);
    });
  }

  it('gh is not there', () => stopped(run({ gh: 'exit 127' }), 'cannot get the comments'));
  it('gh ends well and writes nothing', () => stopped(run({ answers: { 'pulls/42/reviews': '' } }), 'an answer about the comments is empty'));

  describe('a comment that goes away or comes while the step reads', () => {
    it('one deleted between two pages of the first reading, which moved a later one out of both: exit 2, and no file', () => {
      for (const place of Object.keys(PLACES)) {
        const r = run({ answers: { [place]: [[comment(1), comment(2)], [comment(4)]] }, later: { [place]: [[comment(2), comment(3)], [comment(4)]] } });
        stopped(r, 'the comments moved while they were read', place);
        assert.equal(r.leftFiles['gate-comments.json'], undefined);
      }
    });

    it('one that appeared in the middle of the first reading, which moved another into two pages, and went away again: exit 2', () => {
      // 9 appears before 2 after the first page is read, and is deleted after the second one: 2 is read twice, and 4 never
      const r = run({ answers: { 'issues/7/comments': [[comment(1), comment(2)], [comment(2), comment(3)], [comment(5)]] }, later: { 'issues/7/comments': [[comment(1), comment(2)], [comment(3), comment(4)], [comment(5)]] } });
      stopped(r, 'the comments moved while they were read');
      assert.equal(r.leftFiles['gate-comments.json'], undefined);
    });

    it('one that is edited between the two readings stops nothing, and the file has the first text', () => {
      assert.deepEqual(comments(run({ answers: { 'issues/7/comments': [[comment(1)]] }, later: { 'issues/7/comments': [[comment(1, { body: 'other', updated_at: '2026-01-05T00:00:00Z' })]] } })), [given(1)]);
    });

    it('one that came after the first reading is not in the file, and stops nothing', () => {
      assert.deepEqual(comments(run({ answers: { 'issues/7/comments': [[comment(1)]] }, later: { 'issues/7/comments': [[comment(1)], [comment(2)]] } })), [given(1)]);
    });

    it('a second reading that fails or has another form is no second reading', () => {
      stopped(run({ gh: `[ "$(grep -c . "$RUNNER_TEMP/gh-calls" 2> /dev/null)" != 9 ] || exit 1; ${GH}` }), 'cannot get the comments');
      stopped(run({ later: { 'issues/7/comments': [{ message: 'qjmarker' }] } }), 'the comments have another form');
    });
  });

  it('an answer that holds only white space, and one that holds two values', () => {
    for (const pages of ['\n', ' \n', '[[]]\n[[]]\n']) stopped(run({ answers: { 'pulls/42/reviews': pages } }), 'the comments have another form', JSON.stringify(pages));
  });

  it('a review without a time', () => {
    for (const more of [{}, { submitted_at: null }]) stopped(run({ answers: { 'pulls/42/reviews': [[{ id: 9, html_url: 'x', body: '', user: { id: 6 }, ...more }]] } }), 'the comments have another form');
  });

  describe('an answer of another form', () => {
    const forms = {
      'not JSON': 'qjmarker',
      'cut in the middle': '[[{"id": 1,',
      'no page at all': [],
      'a page that is an object': [{ message: 'qjmarker' }],
      'an object in place of the pages': { message: 'qjmarker' },
      'comments that are not in a page': [comment(1)],
      'a comment that is a string': [['qjmarker']],
      'a comment that is null': [[null]],
      'an id that is a string': [[comment('1')]],
      'no id': [[comment(undefined)]],
      'no html_url': [[comment(1, { html_url: undefined })]],
      'no time': [[comment(1, { created_at: undefined })]],
      'no time of the last change': [[comment(1, { updated_at: undefined })]],
      'a body that is null': [[comment(1, { body: null })]],
      'an app that is a string': [[comment(1, { performed_via_github_app: 'an-app' })]],
      'a slug that is a number': [[comment(1, { performed_via_github_app: { slug: 1 } })]],
      'an app without a slug': [[comment(1, { performed_via_github_app: { id: 9 } })]],
      'an author without an id': [[comment(1, { user: { login: 'octo' } })]],
      'an author whose id is a string': [[comment(1, { user: { id: '5' } })]],
      'one bad comment after a good one': [[comment(1)], [comment(2, { body: 3 })]],
    };
    for (const [what, pages] of Object.entries(forms)) {
      it(`${what}`, () => {
        const r = run({ answers: { 'issues/42/comments': pages } });
        stopped(r, 'the comments have another form');
        assert.equal(r.leftFiles['gate-comments.json'], undefined);
      });
    }
  });

  it('plan/pbis.yaml is not there, has no issue, or has an issue in another form', () => {
    const texts = [null, '', 'pbis: []\n', 'pbis:\n  - issue: 07\n', 'pbis:\n  - issue: 7 # x\n', 'pbis:\n  - issue: 7\r\n', 'pbis:\n  - issue: 7/../../x\n', 'pbis:\n  - issue: 7\n    title: a\n  - issue: x\n', 'pbis:\n  - issue: 7\n  - title: a\n    issue: 8\n',
      'pbis:\n  - issue: 7\n  - "issue": 8\n', 'pbis:\n  - issue: 7\n  - {issue: 8, title: b}\n', 'pbis:\n  - issue: 7\n    title: a\n    "issue": 8\n', 'pbis:\n  - issue: 7\n\n'];
    for (const pbis of texts) {
      const r = run({ pbis });
      assert.equal(r.status, 2, JSON.stringify(pbis));
      assert.ok(r.out.split('\n').includes('pr-gate: could not run (cannot read the parent issues)'), `${JSON.stringify(pbis)}: ${r.out}`);
      assert.equal(r.leftFiles['gh-calls'], undefined, JSON.stringify(pbis));
    }
  });

  it('a number or a repository name of another form never reaches gh', () => {
    for (const number of ['', 0, '007', '1/../2', -1, null]) {
      const r = run({ number });
      stopped(r, 'the pull request number is not a number', String(number));
      assert.equal(r.leftFiles['gh-calls'], undefined);
    }
    for (const repo of ['', 'octo/re po', 'octo/re?x', 'octo/$x']) {
      const r = run({ repo });
      stopped(r, 'the repository name has another form', repo);
      assert.equal(r.leftFiles['gh-calls'], undefined);
    }
  });

  it('the directory of the answers is there already, or jq fails', () => {
    const r = run({ pre: ({ runnerTemp }) => mkdirSync(path.join(runnerTemp, 'gate-comments-raw')) });
    assert.equal(r.status, 2);
    assert.ok(r.out.includes('pr-gate: could not run (cannot make the directory of the comments)'), r.out);
    stopped(run({ shims: { jq: 'case "$1" in -s) exit 5 ;; esac; exec /usr/bin/jq "$@"' } }), 'the comments have another form');
  });
});

describe('the judging step: the gate finds the file through GATE_COMMENTS', () => {
  /** A fake node of the gate that keeps what it got: the value of GATE_COMMENTS, the file there, and whether it has the token. */
  const fakeGate = ({ runnerTemp }) => {
    const dir = path.join(runnerTemp, 'gate-node/bin');
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, 'node'), '#!/bin/sh\necho called > "$RUNNER_TEMP/gate-called"\ncat "$GATE_COMMENTS" > "$RUNNER_TEMP/gate-got"\necho "${GH_TOKEN-none}" > "$RUNNER_TEMP/gate-token"\necho "${GATE_COMMENTS-none}" > "$RUNNER_TEMP/gate-path"\necho "gate judge: green"\n');
    chmodSync(path.join(dir, 'node'), 0o755);
  };

  it('gets the file that the comments step made, and not the token; nothing of the comments is printed', () => {
    const r = run({ list: steps.filter((s) => isComments(s) || isJudge(s)), pre: fakeGate, answers: { 'issues/42/comments': [[comment(1, { body: 'qjmarker' })]] } });
    assert.equal(r.status, 0, r.out);
    assert.match(r.leftFiles['gate-path'], /^\/.*\/gate-comments\.json\n$/);
    assert.deepEqual(JSON.parse(r.leftFiles['gate-got']), { comments: [given(1, { body: 'qjmarker' })] });
    assert.equal(r.leftFiles['gate-token'], 'none\n');
    assert.equal(r.out, 'gate> gate judge: green\n');
  });

  it('is not called when the file is missing or empty: exit 2', () => {
    for (const pre of [() => {}, ({ runnerTemp }) => writeFileSync(path.join(runnerTemp, 'gate-comments.json'), '')]) {
      const r = run({ list: steps.filter(isJudge), pre: (d) => { fakeGate(d); pre(d); } });
      stopped(r, 'the comments are missing');
      assert.equal(r.leftFiles['gate-called'], undefined);
    }
  });
});
