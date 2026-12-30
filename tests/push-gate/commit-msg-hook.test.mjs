/**
 * Tests of .githooks/commit-msg (brief ST-41, 4.1): the word list, then the object that is about to be made (the staged tree, HEAD, the
 * message up to the scissors line, the author and the committer that git would use), then the scan and `gate commit-identity` on it.
 * The reader of the word list (scripts/neutral-git.sh) is the real one, copied beside the hook.
 * Each case makes a repository in a throwaway directory with real git, copies the hook into it and starts it with `sh` and a PATH that
 * holds two directories of the case only: stub programs (`node`, and a stub `scripts/scan-public.sh` inside the repository) and links to
 * the core tools the hook itself needs. The PATH of the machine is not handed on, so that a real node is never found. A stub records its
 * arguments and exits with the status that the case chooses.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const hookFile = fileURLToPath(new URL('../../.githooks/commit-msg', import.meta.url));
const readerFile = fileURLToPath(new URL('../../scripts/neutral-git.sh', import.meta.url));
const CORE = ['sh', 'git', 'sed', 'grep', 'mktemp', 'rm', 'dirname', 'awk', 'tr', 'wc'];
const SYSTEM = '/usr/bin:/bin:/usr/local/bin';
const find = (name) => {
  const r = spawnSync('/bin/sh', ['-c', `command -v ${name}`], { encoding: 'utf8', env: { PATH: SYSTEM } });
  return r.stdout.trim();
};

const ME = { name: 'Maker One', email: 'maker.one@example.com' };
const YOU = { name: 'Maker Two', email: 'maker.two@example.com' };
const DATE = '2020-01-01T00:00:00Z';

let dir; // the directory of the case
let repo; // the repository (the top directory of its work tree)
let bin; // stubs
let tools; // links to the core tools
let tmp; // TMPDIR of the case
let list; // a word list with one pattern line
let hook; // the path of the hook inside the repository

const environment = (extra = {}) => ({
  PATH: `${bin}:${tools}`,
  TMPDIR: tmp,
  HOME: path.join(dir, 'home'),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_CONFIG_NOSYSTEM: '1',
  GIT_AUTHOR_NAME: ME.name,
  GIT_AUTHOR_EMAIL: ME.email,
  GIT_COMMITTER_NAME: YOU.name,
  GIT_COMMITTER_EMAIL: YOU.email,
  GIT_AUTHOR_DATE: DATE,
  GIT_COMMITTER_DATE: DATE,
  SCAN_WORDS_FILE: list,
  ...extra,
});
/** The environment without the keys named (an unset variable is not an empty one). */
const without = (env, ...keys) => Object.fromEntries(Object.entries(env).filter(([k]) => !keys.includes(k)));

const git = (...args) => {
  const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8', env: without(environment(), 'SCAN_WORDS_FILE') });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.replace(/\n$/, '');
};
const write = (name, text) => {
  mkdirSync(path.dirname(path.join(repo, name)), { recursive: true });
  writeFileSync(path.join(repo, name), text);
};
const stage = (name, text) => {
  write(name, text);
  git('add', name);
};
const stub = (file, body) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
};
/** The scan stub: records its arguments and the two variables it reads, and exits with `status`. */
const scanStub = (status) => {
  const log = path.join(dir, 'scan.log');
  stub(path.join(repo, 'scripts/scan-public.sh'),
    `{ printf '%s\\n' "$@"; printf 'SCAN_WORDS_FILE=%s\\n' "\${SCAN_WORDS_FILE-unset}"; printf 'SCAN_OWNER=%s\\n' "\${SCAN_OWNER-unset}"; echo '@@end@@'; } >> '${log}'\nexit ${status}`);
  return log;
};
/** The node stub: records its arguments and exits with `status`. */
const nodeStub = (status) => {
  const log = path.join(dir, 'node.log');
  stub(path.join(bin, 'node'), `{ printf '%s\\n' "$@"; echo '@@end@@'; } >> '${log}'\nexit ${status}`);
  return log;
};
/** The starts of a stub, each as the list of lines it recorded. */
const starts = (log) => {
  try { return readFileSync(log, 'utf8').split('@@end@@\n').filter(Boolean).map((one) => one.split('\n').slice(0, -1)); } catch { return []; }
};
const messageFile = (text, name = 'MSG') => {
  const file = path.join(dir, name);
  writeFileSync(file, text);
  return file;
};

const run = (args, extra = {}, drop = []) => {
  const r = spawnSync('/bin/sh', [hook, ...args], { cwd: repo, encoding: 'utf8', env: without(environment(extra), ...drop) });
  return { status: r.status, err: r.stderr, out: r.stdout };
};
const objectOf = (id) => {
  const text = spawnSync('git', ['cat-file', 'commit', id], { cwd: repo, encoding: 'utf8', env: environment() }).stdout;
  const split = text.indexOf('\n\n');
  const header = text.slice(0, split).split('\n');
  return {
    tree: header.find((l) => l.startsWith('tree '))?.slice(5),
    parents: header.filter((l) => l.startsWith('parent ')).map((l) => l.slice(7)),
    author: header.find((l) => l.startsWith('author ')),
    committer: header.find((l) => l.startsWith('committer ')),
    message: text.slice(split + 2),
  };
};
const shape = (person, who) => `${person} ${who.name} <${who.email}> 1577836800 +0000`;
const state = () => ({ head: git('rev-parse', 'HEAD'), refs: git('for-each-ref'), status: git('status', '--porcelain') });
const listing = (d) => readdirSync(d);

beforeEach(() => {
  dir = realpathSync(mkdtempSync(path.join(tmpdir(), 'commit-msg-hook-')));
  repo = path.join(dir, 'repo');
  bin = path.join(dir, 'stubs');
  tools = path.join(dir, 'core');
  tmp = path.join(dir, 'tmp');
  list = path.join(dir, 'words.txt');
  for (const d of [repo, bin, tools, tmp, path.join(dir, 'home')]) mkdirSync(d, { recursive: true });
  for (const name of CORE) symlinkSync(find(name), path.join(tools, name));
  writeFileSync(list, 'zzqx-pattern\n');
  hook = path.join(repo, '.githooks/commit-msg');
  mkdirSync(path.dirname(hook), { recursive: true });
  copyFileSync(hookFile, hook);
  mkdirSync(path.join(repo, 'scripts'), { recursive: true });
  copyFileSync(readerFile, path.join(repo, 'scripts/neutral-git.sh'));
  git('init', '-q', '-b', 'main');
  stage('one.txt', 'one\n');
  git('commit', '-q', '-m', 'first');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('.githooks/commit-msg', () => {
  it('1. no list: exit 1, the line about the word list, neither stub started, no file left', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    stage('two.txt', 'two\n');
    const r = run([messageFile('m\n')], {}, ['SCAN_WORDS_FILE']);
    assert.equal(r.status, 1);
    assert.match(r.err, /commit-msg: the word list is not set, or is missing, empty or unreadable/);
    assert.deepEqual(starts(scan), []);
    assert.deepEqual(starts(node), []);
    assert.deepEqual(listing(tmp), []);
  });

  describe('2. the named list is unusable', () => {
    const cases = [
      ['missing', () => path.join(dir, 'nowhere.txt')],
      ['a directory', () => dir],
      ['empty', () => { const f = path.join(dir, 'empty.txt'); writeFileSync(f, ''); return f; }],
    ];
    for (const [name, make] of cases) {
      it(`${name}: exit 1, the line about the word list, neither stub started`, () => {
        const scan = scanStub(0);
        const node = nodeStub(0);
        stage('two.txt', 'two\n');
        const r = run([messageFile('m\n')], { SCAN_WORDS_FILE: make() });
        assert.equal(r.status, 1);
        assert.match(r.err, /commit-msg: the word list is not set, or is missing, empty or unreadable/);
        assert.deepEqual(starts(scan), []);
        assert.deepEqual(starts(node), []);
        assert.deepEqual(listing(tmp), []);
      });
    }
  });

  it('3. a list of comments and empty lines only: exit 1, the line about "no pattern", neither stub started', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    const comments = path.join(dir, 'comments.txt');
    writeFileSync(comments, '# a comment\n\n# another\n');
    stage('two.txt', 'two\n');
    const r = run([messageFile('m\n')], { SCAN_WORDS_FILE: comments });
    assert.equal(r.status, 1);
    assert.match(r.err, /commit-msg: the word list has no pattern/);
    assert.deepEqual(starts(scan), []);
    assert.deepEqual(starts(node), []);
  });

  describe('3a. a list that holds no word, and a list that the reader refuses: exit 1, the reason, neither stub started, no file left', () => {
    const noWord = /^commit-msg: the word list has no pattern /m;
    const cases = {
      'spaces': ['   \n', noWord],
      'a tab': ['\t\n', noWord],
      'a no-break space': ['\u00a0\n', noWord],
      'a comment behind spaces': ['  # a comment\n', noWord],
      'an @ line with a path only': ['@docs/\n', noWord],
      'an @ line with a path and a space': ['@docs/ \n', noWord],
      'a carriage return': ['zzqx-pattern\r\n', /^commit-msg: the word list contains a carriage return/m],
      'a NUL byte': ['zzqx\0pattern\n', /^commit-msg: the word list contains a NUL byte/m],
      'a line that is not UTF-8': [Buffer.from([0x63, 0xe9, 0x0a]), /^commit-msg: the word list is not valid UTF-8/m],
    };
    for (const [name, [text, reason]] of Object.entries(cases)) {
      it(name, () => {
        const scan = scanStub(0);
        const node = nodeStub(0);
        const file = path.join(dir, 'other.txt');
        writeFileSync(file, text);
        stage('two.txt', 'two\n');
        const r = run([messageFile('m\n')], { SCAN_WORDS_FILE: file });
        assert.equal(r.status, 1);
        assert.match(r.err, reason);
        assert.deepEqual(starts(scan), []);
        assert.deepEqual(starts(node), []);
        assert.deepEqual(listing(tmp), []);
      });
    }
  });

  it('3b. a list whose only word is in an @ line is a list: both stubs start', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    writeFileSync(list, '@docs/ zzqx-pattern\n');
    stage('two.txt', 'two\n');
    assert.equal(run([messageFile('m\n')]).status, 0);
    assert.equal(starts(scan).length, 1);
    assert.equal(starts(node).length, 1);
    assert.deepEqual(listing(tmp), []);
  });

  it('3c. a search of the list that fails is not "found nothing": exit 1, neither stub started', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    stub(path.join(bin, 'grep'), 'exit 2');
    stage('two.txt', 'two\n');
    const r = run([messageFile('m\n')]);
    assert.equal(r.status, 1);
    assert.match(r.err, /^commit-msg: the word list /m);
    assert.deepEqual(starts(scan), []);
    assert.deepEqual(starts(node), []);
  });

  it('4. no node on PATH: exit 1, the line about Node.js, the scan stub not started', () => {
    const scan = scanStub(0);
    stage('two.txt', 'two\n');
    const r = run([messageFile('m\n')]);
    assert.equal(r.status, 1);
    assert.match(r.err, /commit-msg: Node\.js is not on PATH/);
    assert.deepEqual(starts(scan), []);
  });

  it('5. no argument, and an argument that names no file: exit 1, the line about the message file', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    stage('two.txt', 'two\n');
    for (const args of [[], [path.join(dir, 'no-such-message')]]) {
      const r = run(args);
      assert.equal(r.status, 1);
      assert.match(r.err, /^commit-msg: git did not name the file of the message$/m);
    }
    assert.deepEqual(starts(scan), []);
    assert.deepEqual(starts(node), []);
  });

  /** Case 6 and case 16: both stubs green; what the stubs were given is the object of the staged tree on HEAD, and nothing else changes. */
  const expectGreen = ({ messageName = 'MSG', wordList = list } = {}) => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    stage('two.txt', 'two\n');
    const before = state();
    const message = 'a subject\n\nA body.\n';
    const r = run([messageFile(message, messageName)], { SCAN_WORDS_FILE: wordList });
    assert.equal(r.status, 0);
    assert.equal(starts(scan).length, 1);
    const [first, second, third, ...environmentLines] = starts(scan)[0];
    assert.equal(first, '--revs');
    assert.equal(third, `^${before.head}`);
    assert.match(second, /^[0-9a-f]{40}$/);
    assert.deepEqual(environmentLines, [`SCAN_WORDS_FILE=${wordList}`, 'SCAN_OWNER=unset']);
    const made = objectOf(second);
    assert.equal(made.tree, git('write-tree'));
    assert.deepEqual(made.parents, [before.head]);
    assert.equal(made.message, message);
    assert.equal(made.author, shape('author', ME));
    assert.equal(made.committer, shape('committer', YOU));
    assert.deepEqual(starts(node), [[`${repo}/.githooks/../tools/gate/src/cli.ts`, 'commit-identity', second]]);
    assert.deepEqual(state(), before);
    assert.deepEqual(listing(tmp), []);
  };

  it('6. green: the object is the staged tree on HEAD with the message, the author and the committer; nothing else changes', () => {
    expectGreen();
  });

  it('7. the message stops at the scissors line: the comment line stays, the scissors line and what follows do not', () => {
    const scan = scanStub(0);
    nodeStub(0);
    stage('two.txt', 'two\n');
    const text = 'subject\n# a comment line\n# ------------------------ >8 ------------------------\ndiff --git a/x b/x\n';
    const r = run([messageFile(text)]);
    assert.equal(r.status, 0);
    assert.equal(objectOf(starts(scan)[0][1]).message, 'subject\n# a comment line\n');
  });

  it('8. the values of git config are used when the variables are unset, and the variables win when both are set', () => {
    const scan = scanStub(0);
    nodeStub(0);
    stage('two.txt', 'two\n');
    git('config', 'kaninabe.scanWords', list);
    git('config', 'kaninabe.scanOwner', 'configured-owner');
    assert.equal(run([messageFile('m\n')], {}, ['SCAN_WORDS_FILE']).status, 0);
    const other = path.join(dir, 'other-words.txt');
    writeFileSync(other, 'zzqx-other\n');
    assert.equal(run([messageFile('m\n')], { SCAN_WORDS_FILE: other, SCAN_OWNER: 'variable-owner' }).status, 0);
    const [fromConfig, fromVariables] = starts(scan).map((one) => one.slice(3));
    assert.deepEqual(fromConfig, [`SCAN_WORDS_FILE=${list}`, 'SCAN_OWNER=configured-owner']);
    assert.deepEqual(fromVariables, [`SCAN_WORDS_FILE=${other}`, 'SCAN_OWNER=variable-owner']);
  });

  it('9. no owner anywhere: the scan stub runs and sees no SCAN_OWNER', () => {
    const scan = scanStub(0);
    nodeStub(0);
    stage('two.txt', 'two\n');
    assert.equal(run([messageFile('m\n')]).status, 0);
    assert.equal(starts(scan)[0].at(-1), 'SCAN_OWNER=unset');
  });

  describe('10. a red scan or a red command refuses the commit, and both always run', () => {
    const cases = [['the scan', 1, 0], ['the command', 0, 1], ['both', 1, 1], ['a scan that ends with 2', 2, 0]];
    for (const [name, scanStatus, nodeStatus] of cases) {
      it(`${name}: exit 1, both stubs started, the last line says the commit is refused`, () => {
        const scan = scanStub(scanStatus);
        const node = nodeStub(nodeStatus);
        stage('two.txt', 'two\n');
        const r = run([messageFile('m\n')]);
        assert.equal(r.status, 1);
        assert.equal(starts(scan).length, 1);
        assert.equal(starts(node).length, 1);
        assert.match(r.err.trimEnd().split('\n').at(-1), /^commit-msg: the commit is refused/);
        assert.deepEqual(listing(tmp), []);
      });
    }
  });

  describe('11. HEAD', () => {
    it('a repository without a commit: the scan stub gets --revs and one id, the object has no parent', () => {
      rmSync(path.join(repo, '.git'), { recursive: true, force: true });
      git('init', '-q', '-b', 'main');
      const scan = scanStub(0);
      nodeStub(0);
      stage('two.txt', 'two\n');
      const r = run([messageFile('m\n')]);
      assert.equal(r.status, 0);
      const [args] = starts(scan);
      assert.equal(args[0], '--revs');
      assert.match(args[1], /^[0-9a-f]{40}$/);
      assert.equal(args[2], 'SCAN_WORDS_FILE=' + list);
      assert.deepEqual(objectOf(args[1]).parents, []);
    });

    it('a HEAD that names a missing object: exit 1, "could not read HEAD", neither stub started', () => {
      const scan = scanStub(0);
      const node = nodeStub(0);
      stage('two.txt', 'two\n');
      writeFileSync(path.join(repo, '.git/HEAD'), `${'0123456789abcdef'.repeat(3).slice(0, 40)}\n`);
      const r = run([messageFile('m\n')]);
      assert.equal(r.status, 1);
      assert.match(r.err, /^commit-msg: could not read HEAD$/m);
      assert.deepEqual(starts(scan), []);
      assert.deepEqual(starts(node), []);
      assert.deepEqual(listing(tmp), []);
    });
  });

  it('12. GIT_INDEX_FILE names a second index: the tree of the object is the tree of that index', () => {
    const scan = scanStub(0);
    nodeStub(0);
    const second = path.join(dir, 'second-index');
    const withIndex = { ...environment(), GIT_INDEX_FILE: second };
    const g = (...args) => spawnSync('git', args, { cwd: repo, encoding: 'utf8', env: withIndex });
    g('read-tree', 'HEAD');
    write('other.txt', 'other\n');
    g('add', 'other.txt');
    const expected = g('write-tree').stdout.trim();
    const r = run([messageFile('m\n')], { GIT_INDEX_FILE: second });
    assert.equal(r.status, 0);
    assert.equal(objectOf(starts(scan)[0][1]).tree, expected);
    assert.notEqual(expected, git('write-tree'));
  });

  it('13. through git: `git commit -a` makes the commit that the scan stub was given', () => {
    const scan = scanStub(0);
    nodeStub(0);
    git('config', 'core.hooksPath', '.githooks');
    const parent = git('rev-parse', 'HEAD');
    write('one.txt', 'changed\n');
    const r = spawnSync('git', ['commit', '-a', '-q', '-m', 'through git'], { cwd: repo, encoding: 'utf8', env: environment() });
    assert.equal(r.status, 0, r.stderr);
    const given = starts(scan)[0][1];
    const made = objectOf('HEAD');
    const object = objectOf(given);
    assert.equal(made.tree, object.tree);
    assert.deepEqual(made.parents, [parent]);
    assert.deepEqual(object.parents, [parent]);
    assert.equal(made.author, object.author);
    assert.equal(made.committer, object.committer);
    assert.equal(made.message, object.message);
  });

  it('14. git config cannot be read: exit 1, the line about the git config, neither stub started', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    stage('two.txt', 'two\n');
    writeFileSync(path.join(repo, '.git/config'), '[core\n this is not configuration\n');
    const r = run([messageFile('m\n')], {}, ['SCAN_WORDS_FILE']);
    assert.equal(r.status, 1);
    assert.match(r.err, /^commit-msg: could not read git config kaninabe\.scanWords$/m);
    assert.deepEqual(starts(scan), []);
    assert.deepEqual(starts(node), []);
  });

  it('15. an unmerged path in the index: exit 1, "could not write the staged tree", neither stub started', () => {
    const scan = scanStub(0);
    const node = nodeStub(0);
    git('checkout', '-q', '-b', 'side');
    stage('one.txt', 'side\n');
    git('commit', '-q', '-m', 'side');
    git('checkout', '-q', 'main');
    stage('one.txt', 'main\n');
    git('commit', '-q', '-m', 'main');
    const merged = spawnSync('git', ['merge', '-q', 'side'], { cwd: repo, encoding: 'utf8', env: environment() });
    assert.notEqual(merged.status, 0);
    const r = run([messageFile('m\n')]);
    assert.equal(r.status, 1);
    assert.match(r.err, /^commit-msg: could not write the staged tree$/m);
    assert.deepEqual(starts(scan), []);
    assert.deepEqual(starts(node), []);
    assert.deepEqual(listing(tmp), []);
  });

  it('16. a space in the path of the message file and in the path of the word list: as case 6', () => {
    const spaced = path.join(dir, 'a list with spaces.txt');
    writeFileSync(spaced, 'zzqx-pattern\n');
    expectGreen({ messageName: 'a message with spaces', wordList: spaced });
  });

  it('17. through git: `git commit --amend` is given the tree of HEAD, HEAD as its one parent and the new message', () => {
    const scan = scanStub(0);
    nodeStub(0);
    git('config', 'core.hooksPath', '.githooks');
    const old = git('rev-parse', 'HEAD');
    const tree = objectOf(old).tree;
    const r = spawnSync('git', ['commit', '--amend', '-q', '-m', 'the new message'], { cwd: repo, encoding: 'utf8', env: environment() });
    assert.equal(r.status, 0, r.stderr);
    const object = objectOf(starts(scan)[0][1]);
    assert.equal(object.tree, tree);
    assert.deepEqual(object.parents, [old]);
    assert.equal(object.message, 'the new message\n');
  });

  it('18. the text of the hook: no pipe outside `||`, and no `--no-verify`, in a line of code', () => {
    const code = readFileSync(hookFile, 'utf8').split('\n').filter((line) => !/^\s*#/.test(line));
    for (const line of code) {
      assert.equal(/(^|[^|])\|([^|]|$)/.test(line), false, `a pipe: ${line}`);
      assert.equal(line.includes('--no-verify'), false, `--no-verify: ${line}`);
    }
  });
});
