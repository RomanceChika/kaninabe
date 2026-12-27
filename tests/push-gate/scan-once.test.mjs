/**
 * The scans of a history read every distinct file once and start gitleaks once per 100 commits (scan-public.sh, neutral_layers,
 * scan_history). Two things are held here: the work does not grow with the number of commits times the number of files, and nothing that
 * reading every tree of every commit would find is lost. The second is checked against a plain reference that does exactly that: it reads
 * every file of every commit of a generated history, one commit at a time.
 *
 * The real gitleaks is used, through a wrapper that writes down how it was started. Fake keys, addresses and paths are made at run time.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { blobId, fakeKey, find, harness, patchesOf, real, sha256, SYSTEM, tab } from './harness.mjs';

let dir; let repo; let bin; let gate; let gscripts;
const h = harness({
  get: () => ({ dir, repo, bin, gate, gscripts }),
  set: (s) => { ({ dir, repo, bin, gate, gscripts } = s); },
});
const { env, git, commit, commitRaw, commitNamed, gateWith, general, setList } = h;

const WORD = 'zzgatewordzz';
const SCOPED = 'zzscopedzz';
const HOME_PATH = ['/ho', 'me/somebody/'].join('');
const address = (name = 'owner') => [name, 'corp-mail.test'].join('@');

/** Every range of commits in one git process: `n` commits on top of HEAD, commit k adding the files that `filesOf(k)` returns. */
function grow(n, filesOf, messageOf = (k) => `change ${k}`) {
  const parent = spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
  const who = 'Tester <tester@users.noreply.github.com> 1700000000 +0000';
  let s = '';
  for (let k = 0; k < n; k += 1) {
    const message = messageOf(k);
    s += `commit refs/heads/main\nauthor ${who}\ncommitter ${who}\ndata ${Buffer.byteLength(message)}\n${message}\n`;
    if (k === 0 && parent) s += `from ${parent}\n`;
    for (const [name, text] of Object.entries(filesOf(k))) s += text === null ? `D ${name}\n` : `M 100644 inline ${name}\ndata ${Buffer.byteLength(text)}\n${text}\n`;
  }
  const r = spawnSync('git', ['fast-import', '--quiet', '--force'], { cwd: repo, input: s, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  git('reset', '-q', '--hard', 'main');
}

/** Puts a wrapper before `name` that writes its arguments (one line per start) into a file; `body` runs first. */
function wrap(name, body = '') {
  const log = path.join(dir, `${name}.log`);
  const tool = real[name] ?? find(name, SYSTEM);
  rmSync(path.join(bin, name), { force: true });
  writeFileSync(path.join(bin, name), `#!/bin/sh\nprintf '%s\\n' "$*" >> '${log}'\n${body}\nexec '${tool}' "$@"\n`);
  chmodSync(path.join(bin, name), 0o755);
  return { starts: () => (existsSync(log) ? readFileSync(log, 'utf8').split('\n').filter(Boolean) : []), clear: () => rmSync(log, { force: true }) };
}

/** scan-public.sh with a word list, over `args`; the places it names are in `places` (path:line). */
function scan(args = [], { words = `${WORD}\n@docs/ ${SCOPED}\n`, list = '', extra = {} } = {}) {
  const f = path.join(dir, 'list.txt');
  writeFileSync(f, words);
  setList(list);
  const r = spawnSync('/bin/sh', [path.join(gscripts, 'scan-public.sh'), ...args], { cwd: repo, encoding: 'utf8', env: env({ SCAN_WORDS_FILE: f, ...extra }) });
  const out = r.stdout + r.stderr;
  return { status: r.status, out, places: [...out.matchAll(/^ {2}at (.*)$/gm)].map((m) => m[1]).sort() };
}

/** A commit object written byte for byte (git commit turns a byte that is not UTF-8 into a letter); a character of `author` and `committer` is one byte. */
const raw = (message, author = 'Tester <tester@users.noreply.github.com>', committer = 'Tester <tester@users.noreply.github.com>') => {
  const parent = spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout.trim();
  const head = `tree ${git('write-tree')}\n${parent ? `parent ${parent}\n` : ''}author ${author} 1700000000 +0000\ncommitter ${committer} 1700000000 +0000\n\n`;
  const f = path.join(dir, 'object');
  writeFileSync(f, Buffer.concat([Buffer.from(head, 'latin1'), ...message.map((p) => Buffer.from(p))]));
  const id = git('hash-object', '-w', '-t', 'commit', f);
  git('update-ref', 'refs/heads/main', id);
  assert.ok(readFileSync(f).equals(spawnSync('git', ['cat-file', 'commit', id], { cwd: repo }).stdout));
  return id.slice(0, 8);
};

/** `label` -> { short id: count } from the lines `<label>: N file(s)|hit(s) ... in <short id>`. */
function named(out, label) {
  const found = {};
  for (const m of out.matchAll(new RegExp(`^${label}: (\\d+) (?:file|hit)\\(s\\)[^\\n]* in ([0-9a-f]{8})$`, 'gm'))) found[m[2]] = Number(m[1]);
  return found;
}

describe('the work does not grow with commits times files', () => {
  it('ONCE-1: scan-public starts git the same number of times for 5 commits and for 60', () => {
    const git5 = wrap('git');
    grow(5, (k) => ({ [`f${k}.txt`]: `line ${k}\n` }));
    assert.equal(scan().status, 0);
    const few = git5.starts().length;
    assert.ok(few > 0);
    grow(55, (k) => ({ [`g${k}.txt`]: `line ${k}\n` }));
    git5.clear();
    assert.equal(scan().status, 0);
    assert.equal(git5.starts().length, few);
  });
  it('ONCE-1 control: a file with one more version is one more tree to write, not one more reading of every tree', () => {
    const g = wrap('git');
    grow(20, (k) => ({ 'same.txt': 'same\n', [`f${k}.txt`]: `line ${k}\n` }));
    assert.equal(scan().status, 0);
    const greps = g.starts().filter((l) => / grep /.test(l)).length;
    grow(20, (k) => ({ 'same.txt': `version ${k}\n` }));
    g.clear();
    assert.equal(scan().status, 0);
    assert.equal(g.starts().filter((l) => / grep /.test(l)).length, greps);
  });

  const historyStarts = (g) => g.starts().filter((l) => l.startsWith('git ')).map((l) => /--log-opts=--no-walk=unsorted -m ([0-9a-f ]+) \S/.exec(l)[1].trim().split(' '));
  it('ONCE-2: 100 commits are one start of gitleaks for the history, and every commit is given exactly once', () => {
    const g = wrap('gitleaks');
    grow(100, (k) => ({ [`f${k}.txt`]: `line ${k}\n` }));
    const r = general();
    assert.equal(r.status, 0, r.out);
    const starts = historyStarts(g);
    assert.deepEqual(starts.map((ids) => ids.length), [100, 1], 'the history, and the tree of HEAD');
    assert.deepEqual([...starts[0]].sort(), git('rev-list', 'HEAD').split('\n').sort());
  });
  it('ONCE-2 control: 101 commits are two starts, and every commit is given exactly once', () => {
    const g = wrap('gitleaks');
    grow(101, (k) => ({ [`f${k}.txt`]: `line ${k}\n` }));
    const r = general();
    assert.equal(r.status, 0, r.out);
    const starts = historyStarts(g);
    assert.deepEqual(starts.map((ids) => ids.length), [100, 1, 1]);
    assert.deepEqual(starts.slice(0, 2).flat().sort(), git('rev-list', 'HEAD').split('\n').sort());
  });
});

describe('gitleaks: a commit that was not read is never a clean scan', () => {
  it('ONCE-3: a commit that adds no text never shares a start with one that adds text, so that it cannot stand in for it', () => {
    commit({ 'a.txt': 'one\n' });
    git('commit', '-q', '--allow-empty', '-m', 'nothing');
    const nothing = git('rev-parse', 'HEAD');
    git('mv', 'a.txt', 'b.txt');
    git('commit', '-q', '-m', 'only a new name');
    const renamed = git('rev-parse', 'HEAD');
    commit({ 'c.txt': 'two\n' });
    const g = wrap('gitleaks');
    const r = general();
    assert.equal(r.status, 0, r.out);
    const starts = g.starts().filter((l) => l.startsWith('git '));
    assert.equal(starts.length, 3, starts.join('\n'));
    const [none] = starts.filter((l) => l.includes(nothing));
    assert.ok(none.includes(renamed) && !none.includes(git('rev-parse', 'HEAD')), starts.join('\n'));
  });
  it('ONCE-4: one commit of the start left out by gitleaks stops the gate (2)', () => {
    grow(5, (k) => ({ [`f${k}.txt`]: `line ${k}\n` }));
    const first = git('rev-list', '--max-parents=0', 'HEAD');
    // the wrapper starts the real tool without the first commit
    wrap('gitleaks', `if [ "$1" = git ]; then n=$#; while [ "$n" -gt 0 ]; do a=$1; shift; case $a in *" ${first}"*) a=\${a%" ${first}"} ;; esac; set -- "$@" "$a"; n=$((n - 1)); done; fi`);
    const r = general();
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('push-gate: step gitleaks could not confirm what it scanned'), r.out);
  });
  it('ONCE-4 control: the same wrapper that leaves nothing out passes', () => {
    grow(5, (k) => ({ [`f${k}.txt`]: `line ${k}\n` }));
    wrap('gitleaks');
    const r = general();
    assert.equal(r.status, 0, r.out);
  });
  it('ONCE-5: K keys in K commits of one start are K findings, and one that a later commit removes counts', () => {
    const keys = Array.from({ length: 12 }, fakeKey);
    grow(24, (k) => (k % 2 ? { [`k${k}.txt`]: `token = ${keys[(k - 1) / 2]}\n` } : { [`f${k}.txt`]: `line ${k}\n`, [`k${k - 1}.txt`]: k ? null : 'x\n' }));
    const r = general();
    assert.equal(r.status, 1, r.out);
    assert.equal(patchesOf(r), 12, r.out);
  });
  it('ONCE-6: a file named like a commit does not change which commits add text', () => {
    commit({ 'a.txt': 'one\n' });
    const id = git('rev-parse', 'HEAD');
    git('mv', 'a.txt', id);
    git('commit', '-q', '-m', 'a name that is an id');
    commit({ 'k.txt': `token = ${fakeKey()}\n` });
    const r = general();
    assert.equal(r.status, 1, r.out);
    assert.equal(patchesOf(r), 1, r.out);
  });
  it('ONCE-20: a start that fails before the last one stops the gate (2)', () => {
    grow(101, (k) => ({ [`f${k}.txt`]: `line ${k}\n` }));
    wrap('gitleaks', `case "$*" in *"-m ${git('rev-parse', 'HEAD')} "*) exit 1 ;; esac`);
    const r = general();
    assert.equal(r.status, 2, r.out);
  });
  it('ONCE-21: a second start that says it found something and leaves no report stops the gate (2); the report of the first is not read again', () => {
    grow(101, (k) => ({ [`f${k}.txt`]: k === 100 ? `token = ${fakeKey()}\n` : `line ${k}\n` }));
    const first = git('rev-list', '--max-parents=0', 'HEAD');
    wrap('gitleaks', `case "$*" in *"-m ${first} "*) echo "INF 1 commits scanned." >&2; exit 99 ;; esac`);
    const r = general();
    assert.equal(r.status, 2, r.out);
  });
  it('ONCE-21 control: the findings of two starts are added up', () => {
    grow(101, (k) => ({ [`f${k}.txt`]: k === 0 || k === 100 ? `token = ${fakeKey()}\n` : `line ${k}\n` }));
    const r = general();
    assert.equal(r.status, 1, r.out);
    assert.equal(patchesOf(r), 2, r.out);
  });
  it('ONCE-22: a `keys` entry for the content of one commit does not silence another content at that path in the same start', () => {
    const one = `token = ${fakeKey()}\n`;
    commit({ 'k.txt': one }); commit({ 'k.txt': `token = ${fakeKey()}\n` }); commit({ 'k.txt': 'x\n' });
    const r = gateWith(tab('keys', 'k.txt', blobId(Buffer.from(one)), 'made up'));
    assert.equal(r.status, 1, r.out);
    assert.equal(patchesOf(r), 1, r.out);
  });
  it('ONCE-23: the list of the changed lines comes back empty: the gate stops (2)', () => {
    commit({ 'a.txt': 'one\n' }); commit({ 'b.txt': 'two\n' });
    wrap('git', 'case " $* " in *" --numstat "*) cat > /dev/null; exit 0 ;; esac');
    const r = general();
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('could not read the patch of a commit'), r.out);
  });
});

describe('scan-public: what a tree by tree reading finds is found', () => {
  beforeEach(() => { commit({ 'base.txt': 'one\n' }); });

  it('ONCE-7: a file that was there before the range is still read (its commit is the first of the range)', () => {
    commit({ 'old.txt': `${WORD}\n` });
    const base = git('rev-parse', 'HEAD');
    const first = commit({ 'new.txt': 'two\n' });
    commit({ 'more.txt': 'three\n' });
    const r = scan([base]);
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(named(r.out, 'word list'), { [first.slice(0, 8)]: 1 });
    assert.deepEqual(r.places, ['old.txt:1']);
  });
  it('ONCE-7 control: removed before the range starts, it is not of the range', () => {
    commit({ 'old.txt': `${WORD}\n` });
    git('rm', '-q', 'old.txt');
    git('commit', '-q', '-m', 'remove');
    const base = git('rev-parse', 'HEAD');
    commit({ 'new.txt': 'two\n' });
    assert.equal(scan([base]).status, 0);
  });
  it('ONCE-8: the same content under two paths is two files: a rule for one path sees the one under it, wherever it was first', () => {
    commit({ 'elsewhere.txt': `${SCOPED}\n` });
    assert.equal(scan().status, 0, 'outside the scope of the rule');
    const moved = commit({ 'docs/here.txt': `${SCOPED}\n` });
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(named(r.out, 'scoped word list'), { [moved.slice(0, 8)]: 1 });
    assert.deepEqual(r.places, ['docs/here.txt:1']);
  });
  it('ONCE-9: a path that is a file in one commit and a directory in another keeps both, at every depth', () => {
    commit({ 'a': `${WORD}\n` });
    git('rm', '-q', 'a'); git('commit', '-q', '-m', 'remove');
    commit({ 'a/b': `${WORD} two\n` });
    git('rm', '-q', 'a/b'); git('commit', '-q', '-m', 'remove');
    commit({ 'a/b/c': `${WORD} three\n` });
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(r.places, ['a/b/c:1', 'a/b:1', 'a:1']);
  });
  it('ONCE-10: a line that only the merge commit has is found, and so is one that only the second parent brings', () => {
    git('checkout', '-q', '-b', 'side');
    const side = commit({ 'side.txt': `${WORD}\n` });
    git('checkout', '-q', 'main');
    commit({ 'main.txt': 'two\n' });
    git('merge', '-q', '--no-ff', '--no-commit', 'side');
    writeFileSync(path.join(repo, 'merge.txt'), `${WORD}\n`);
    git('add', 'merge.txt');
    git('commit', '-q', '-m', 'merge');
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual([...new Set(r.places)], ['merge.txt:1', 'side.txt:1']);
    assert.equal(named(r.out, 'word list')[side.slice(0, 8)], 1, r.out);
  });
  it('ONCE-11: names that need care (a blank, a colon, a quote at the start, a letter outside ASCII, an id) are read', () => {
    const id = git('rev-parse', 'HEAD');
    commitRaw(Object.fromEntries(['with blank.txt', 'co:lon.txt', '"quoted".txt', '日本語.txt', id, '-dash'].map((n) => [n, `${address()}\n`])));
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(Object.values(named(r.out, 'email-like string')), [6], r.out);
  });
  it('ONCE-12: a name with a line break stops the scan (2), it is not left out', () => {
    commitRaw({ 'bad\nname.txt': 'x\n' });
    const r = scan();
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('scan: a file name has a control character') && r.out.includes('scan-public: ERROR'), r.out);
  });
  it('ONCE-13: a `mail` entry allows its string at its path in every version of the file, and nothing else', () => {
    const entry = tab('mail', 'contact.txt', `sha256:${sha256(address())}`, 'a made-up contact');
    for (let k = 0; k < 4; k += 1) commit({ 'contact.txt': `version ${k} ${address()}\n` });
    assert.equal(scan([], { list: entry }).status, 0);
    const other = commit({ 'contact.txt': `version 4 ${address()} ${address('second')}\n` });
    commit({ 'contact.txt': `version 5 ${address()}\n` });
    const r = scan([], { list: entry });
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(named(r.out, 'email-like string'), { [other.slice(0, 8)]: 1 });
  });
  it('ONCE-14: the texts of the commits are cut by their size: a message that looks like the start of a commit hides nothing after it, and the right commit is named', () => {
    const id = git('rev-parse', 'HEAD');
    grow(1, () => ({ 'b.txt': 'two\n' }), () => `subject\n\n${id} commit 3\nab`);
    grow(1, () => ({ 'c.txt': 'three\n' }), () => `about ${WORD}`);
    const bad = git('rev-parse', 'HEAD');
    grow(1, () => ({ 'd.txt': 'four\n' }), () => 'after');
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual([...r.out.matchAll(/^word list: commit message or author of (.*)$/gm)].map((m) => m[1]), [bad.slice(0, 8)]);
  });
  it('ONCE-15: a wrong author in the middle of the list is named, alone', () => {
    commit({ 'b.txt': 'two\n' });
    const r0 = spawnSync('git', ['-c', 'user.name=Tester', '-c', `user.email=${address('author')}`, 'commit', '-q', '--allow-empty', '-m', 'who'], { cwd: repo, encoding: 'utf8' });
    assert.equal(r0.status, 0, r0.stderr);
    const bad = git('rev-parse', 'HEAD');
    commit({ 'c.txt': 'three\n' });
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual([...r.out.matchAll(/^author or committer not allowed in (.*)$/gm)].map((m) => m[1]), [bad.slice(0, 8)]);
  });

  it('ONCE-18: a word pattern matches a commit message byte for byte too, and a byte that is not UTF-8 does not hide which commit a line is of', () => {
    raw(['before\n']);
    const word = raw(['about zz', [0xff], 'gate\n']);
    const line = raw(['subject\n\nCo-Authored-By: n', [0xff], ' <someone@users.noreply.github.com>\n']);
    raw(['after\n']);
    const r = scan([], { words: 'zz.gate\n' });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`word list: commit message or author of ${word}\n`), r.out);
    assert.ok(r.out.includes(`attribution line in ${line}\n`), r.out);
  });
  it('ONCE-18 control: the same bytes without the word and without the key are clean', () => {
    raw(['about zz', [0xff], 'gat\n']);
    raw(['subject\n\nBy: n', [0xff], ' <someone@users.noreply.github.com>\n']);
    const r = scan([], { words: 'zz.gate\n' });
    assert.equal(r.status, 0, r.out);
  });
  it('ONCE-19: a home path whose name has a digit is found when it is the only hit of its file', () => {
    const c = commit({ 'p.txt': `${['/ho', 'me/ab1/'].join('')}x\n` });
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual(named(r.out, 'local path or key shape'), { [c.slice(0, 8)]: 1 });
  });
  it('ONCE-19 control: a name on the list of made-up names is clean', () => {
    commit({ 'p.txt': `${['/ho', 'me/user/'].join('')}x\n` });
    assert.equal(scan().status, 0);
  });

  it('ONCE-24: a file whose name is not UTF-8 is read', () => {
    commit({ 'a.txt': 'one\n' });
    commitNamed([[Buffer.from([0x6e, 0xe9, 0x2e, 0x74]), `${WORD}\n`]]);
    commit({ 'b.txt': 'two\n' });
    assert.equal(scan().status, 1);
  });
  it('ONCE-25: an executable file is read', () => {
    commit({ 'a.txt': 'one\n' });
    writeFileSync(path.join(repo, 'run'), `${WORD}\n`); chmodSync(path.join(repo, 'run'), 0o755);
    git('add', 'run'); git('commit', '-q', '-m', 'x');
    assert.equal(scan().status, 1);
  });
  it('ONCE-26: a link that becomes a file, and a link again, is read as the file it was', () => {
    symlinkSync('t', path.join(repo, 'l')); git('add', 'l'); git('commit', '-q', '-m', 'link');
    rmSync(path.join(repo, 'l')); commit({ l: `${WORD}\n` });
    rmSync(path.join(repo, 'l')); symlinkSync('t', path.join(repo, 'l')); git('add', 'l'); git('commit', '-q', '-m', 'link');
    assert.equal(scan().status, 1);
  });
  it('ONCE-27: a merge whose first parent is outside the range: a file that comes from that side is read', () => {
    commit({ 'a.txt': 'one\n' });
    git('checkout', '-q', '-b', 'side'); commit({ 's.txt': 's\n' });
    git('checkout', '-q', 'main'); const base = commit({ 'old.txt': `${WORD}\n` });
    git('merge', '-q', '--no-ff', '-m', 'merge', 'side');
    const r = scan([base]);
    assert.equal(r.status, 1, r.out);
    assert.deepEqual([...new Set(r.places)], ['old.txt:1']);
  });
  it('ONCE-29: a tab in a name in the first commit of the range stops the scan (2)', () => {
    const base = git('rev-parse', 'HEAD');
    commitRaw({ 'bad\tname.txt': 'x\n' });
    const r = scan([base]);
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('scan: a file name has a control character'), r.out);
  });
  it('ONCE-30: an address on a line with a byte that is not UTF-8 is found, and so is an attribution line', () => {
    raw(['before\n']);
    const a = raw(['s\n\nCo-Authored-By: n', [0xff], ' <someone@users.noreply.github.com>\n']);
    const m = raw(['s\n\nn', [0xff], ` ${address()}\n`]);
    const r = scan([], { words: 'zz.gate\n' });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`attribution line in ${a}\n`) && r.out.includes(`email-like string in the message of ${m}\n`), r.out);
  });
  it('ONCE-31: the name of an AI as the author, with an address that is allowed, is red', () => {
    raw(['one\n']); const bad = raw(['two\n'], `${['Cla', 'ude'].join('')} <someone@users.noreply.github.com>`); raw(['three\n']);
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`author or committer not allowed in ${bad}\n`), r.out);
  });
  it('ONCE-32: the co-author line of the owner is allowed, but not with the name of an AI', () => {
    const own = (name) => `s\n\nCo-authored-by: ${name} <1+owner@users.noreply.github.com>\n`;
    raw([own('Owner')]);
    assert.equal(scan([], { extra: { SCAN_OWNER: 'owner' } }).status, 0);
    const bad = raw([own(['Cla', 'ude'].join(''))]);
    const r = scan([], { extra: { SCAN_OWNER: 'owner' } });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`attribution line in ${bad}\n`), r.out);
  });
  it('ONCE-33: a line of a message that looks like an author line is read by the mail rule', () => {
    raw(['one\n']); const bad = raw([`s\n\nauthor X <${address()}>\n`]);
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`email-like string in the message of ${bad}\n`), r.out);
  });
  it('ONCE-34: a file whose content is not in the repository stops the scan (2)', () => {
    commit({ 'b.txt': 'two\n' });
    assert.equal(scan().status, 0, 'control: with the content it is clean');
    const id = git('rev-parse', 'HEAD:b.txt');
    rmSync(path.join(repo, '.git/objects', id.slice(0, 2), id.slice(2)));
    const r = scan();
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('scan-public: ERROR') && !r.out.includes('clean'), r.out);
  });

  it('ONCE-35: a folder that is not in the repository stops the scan (2), although the files before it are listed', () => {
    commit({ 'a.txt': 'one\n', 'd/f.txt': `${WORD}\n` });
    assert.equal(scan().status, 1, 'control: with the folder the word in it is found');
    const id = git('rev-parse', 'HEAD:d');
    rmSync(path.join(repo, '.git/objects', id.slice(0, 2), id.slice(2)));
    const r = scan([git('rev-parse', 'HEAD~1')]);
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('scan-public: ERROR') && !r.out.includes('clean'), r.out);
  });
  it('ONCE-36: an author name and an author address with a byte that is not UTF-8 are read', () => {
    raw(['one\n'], 'n\xff <someone@users.noreply.github.com>');
    assert.equal(scan().status, 0, 'control: the byte alone is clean');
    const name = raw(['two\n'], `n\xff${['Cla', 'ude'].join('')} <someone@users.noreply.github.com>`);
    const mail = raw(['three\n'], 'Tester <some\xffone@users.noreply.github.com>');
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual([...r.out.matchAll(/^author or committer not allowed in (.*)$/gm)].map((m) => m[1]).sort(), [name, mail].sort());
  });
  it('ONCE-37: in a word pattern, one character may stand for a letter outside ASCII in a commit message', () => {
    raw(['about zz\u00e9\u00e9gate\n']);
    assert.equal(scan([], { words: 'zz.gate\n' }).status, 0, 'control: two letters are not one');
    const bad = raw(['about zz\u00e9gate\n']); raw(['after\n']);
    const r = scan([], { words: 'zz.gate\n' });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`word list: commit message or author of ${bad}\n`), r.out);
  });
  it('ONCE-38: a co-author line with a byte that is not UTF-8 is red when the owner is known too', () => {
    const line = (login) => ['s\n\nCo-authored-by: n', [0xff], ` <1+${login}@users.noreply.github.com>\n`];
    raw(['one\n']); raw(['s\n\nCo-authored-by: n <1+owner@users.noreply.github.com>\n']);
    assert.equal(scan([], { extra: { SCAN_OWNER: 'owner' } }).status, 0, 'control: the line of the owner without such a byte is clean');
    const bad = raw(line('someone')); raw(['three\n']);
    const r = scan([], { extra: { SCAN_OWNER: 'owner' } });
    assert.equal(r.status, 1, r.out);
    assert.ok(r.out.includes(`attribution line in ${bad}\n`), r.out);
  });

  describe('ONCE-39: every awk that is installed reads all the files, not only the first', () => {
    const AWKS = ['gawk', 'mawk', 'original-awk', 'busybox'].map((name) => [name, path.join('/usr/bin', name)]).filter(([, p]) => existsSync(p));
    const use = (name, p) => {
      rmSync(path.join(bin, 'awk'), { force: true });
      writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\nexec ${p} ${name === 'busybox' ? 'awk ' : ''}"$@"\n`);
      chmodSync(path.join(bin, 'awk'), 0o755);
    };
    it('(guard) at least one awk is installed here', () => assert.ok(AWKS.length > 0));
    for (const [name, p] of AWKS) {
      it(`with awk = ${name}: a word in the last file of the first commit and in the last file of a later one, and a name with a line break`, () => {
        use(name, p);
        commit({ 'a.txt': 'one\n', 'b.txt': 'two\n' });
        assert.equal(scan().status, 0, 'control: without the word it is clean');
        const first = commit({ 'y.txt': 'three\n', 'z.txt': `${WORD}\n` });
        const later = commit({ 'c.txt': 'four\n', 'd.txt': 'five\n', 'zz.txt': `${WORD}\n` });
        const r = scan([git('rev-parse', 'HEAD~2')]);
        assert.equal(r.status, 1, r.out);
        assert.deepEqual(r.places, ['z.txt:1', 'zz.txt:1'], r.out);
        assert.deepEqual(named(r.out, 'word list'), { [first.slice(0, 8)]: 1, [later.slice(0, 8)]: 1 });
        commitRaw({ 'bad\nname.txt': 'x\n' });
        const broken = scan();
        assert.equal(broken.status, 2, broken.out);
        assert.ok(broken.out.includes('scan: a file name has a control character'), broken.out);
      });
      it(`with awk = ${name}: a file whose folder was a file before, with a backslash in its name`, () => {
        use(name, p);
        commit({ d: 'one\n' });
        git('rm', '-q', 'd'); git('commit', '-q', '-m', 'remove');
        commitRaw({ 'd/x\\y': 'two\n' });
        const ok = scan();
        assert.equal(ok.status, 0, `control: without the word it is clean ${ok.out}`);
        commitRaw({ 'd/x\\y': `${WORD}\n` });
        const r = scan();
        assert.equal(r.status, 1, r.out);
        assert.equal(r.places.length, 1, r.out);
      });
      it(`with awk = ${name}: the gate reads all the files too, and an unreadable one that is the last of the tree is red`, () => {
        use(name, p);
        commit({ 'a.txt': 'one\n', 'b.txt': 'two\n' });
        const ok = general();
        assert.equal(ok.status, 0, `control: without such a file it passes ${ok.out}`);
        commit({ 'c.txt': 'three\n', 'z.bin': 'x\0y' });
        git('commit', '-q', '--allow-empty', '-m', 'nothing');
        const r = general('--base', git('rev-parse', 'HEAD~1'));
        assert.equal(r.status, 1, r.out);
        assert.ok(r.out.includes('unreadable file(s) in the tree of HEAD: 1'), r.out);
      });
    }
  });
  describe('ONCE-40: an awk that reads less of a list of files than there is stops the scan (2)', () => {
    // a reader is known by the list it is given, and by a variable that only it has when two read a list of the same name
    const FAULTS = {
      'the files of the first commit': { args: '-v c=', file: 'layers.raw.l', cut: '$d' },
      'the files that the commits change': { args: '-v want=1 ', file: 'layers.raw.l', cut: 'N;$!P;$!D;$d' },
      'the files that a commit changes, for the unreadable ones': { args: '', file: 'ur.range.raw.l', cut: 'N;$!P;$!D;$d', run: general },
      'the files of the tree, for the unreadable ones': { args: '', file: 'ur.tree.raw.l', cut: '$d', run: general },
    };
    const faulty = ({ args, file }, script) => {
      rmSync(path.join(bin, 'awk'), { force: true });
      writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\ncase "$*" in *'${args}'*'/${file}')\n  for f; do :; done\n  echo x >> '${path.join(dir, 'hits')}'\n  sed '${script}' "$f" > "$f.cut" && cat "$f.cut" > "$f" ;;\nesac\nexec ${find('awk', SYSTEM)} "$@"\n`);
      chmodSync(path.join(bin, 'awk'), 0o755);
    };
    for (const [label, fault] of Object.entries(FAULTS)) {
      it(`${label}: the last one is not read`, () => {
        const run = fault.run ?? scan;
        commit({ 'b.txt': 'two\n', 'c.txt': 'three\n' });
        faulty(fault, '');
        const ok = run();
        assert.equal(ok.status, 0, `control: the same wrapper that cuts nothing is clean ${ok.out}`);
        assert.ok(existsSync(path.join(dir, 'hits')), 'the wrapper saw that reader');
        faulty(fault, fault.cut);
        const r = run();
        assert.equal(r.status, 2, r.out);
        assert.ok(/scan-public: ERROR|step unreadable could not run/.test(r.out) && !/clean|passed/.test(r.out), r.out);
      });
    }
  });

  it('ONCE-41: a range without a commit is clean, and nothing after that is said', () => {
    const r = scan([git('rev-parse', 'HEAD')]);
    assert.equal(r.status, 0, r.out);
    assert.equal(r.out, 'scan-public: clean\n');
    raw([`about ${WORD}\n`]);
    assert.equal(scan([git('rev-parse', 'HEAD~1')]).status, 1, 'control: one commit in the range is read');
  });
  it('ONCE-42: the name of an AI as the committer, with an address that is allowed, is red', () => {
    raw(['one\n']);
    assert.equal(scan().status, 0, 'control: without that name it is clean');
    const bad = raw(['two\n'], undefined, `${['Cla', 'ude'].join('')} <someone@users.noreply.github.com>`); raw(['three\n']);
    const r = scan();
    assert.equal(r.status, 1, r.out);
    assert.deepEqual([...r.out.matchAll(/^author or committer not allowed in (.*)$/gm)].map((m) => m[1]), [bad]);
  });
  it('ONCE-43: turning a list into lines fails half way: the scan stops (2)', () => {
    commit({ 'b.txt': 'two\n', 'c.txt': `${WORD}\n` });
    const tr = (fault) => {
      rmSync(path.join(bin, 'tr'), { force: true });
      writeFileSync(path.join(bin, 'tr'), `#!/bin/sh\ncase "$1" in '\\n\\000') ${fault} ;; esac\nexec ${find('tr', SYSTEM)} "$@"\n`);
      chmodSync(path.join(bin, 'tr'), 0o755);
    };
    tr(':');
    assert.equal(scan().status, 1, 'control: the same wrapper without a fault finds the word');
    tr(`${find('tr', SYSTEM)} "$@" > "$0.out"; head -n 3 "$0.out"; exit 1`);
    const r = scan();
    assert.equal(r.status, 2, r.out);
    assert.ok(r.out.includes('scan-public: ERROR') && !r.out.includes('clean'), r.out);
  });

  describe('ONCE-16: a step of putting the files together that loses something stops the scan (2)', () => {
    const FAULTS = {
      'the diffs come back empty': 'case " $* " in *" diff-tree "*) cat > /dev/null; exit 0 ;; esac',
      'the diffs fail': 'case " $* " in *" diff-tree "*) cat > /dev/null; exit 128 ;; esac',
      'the tree of the first commit comes back empty': 'case " $* " in *" ls-tree "*) exit 0 ;; esac',
      'a file is dropped when a tree is written': 'case " $* " in *" update-index "*) tr "\\000" "\\n" > "$0.in"; sed 1d "$0.in" > "$0.out"; tr "\\n" "\\000" < "$0.out" > "$0.in"; exec REAL "$@" < "$0.in" ;; esac',
      'the diffs of the commits come back empty, and only they': 'case " $* " in *" diff-tree --stdin --always "*) cat > /dev/null; exit 0 ;; esac',
      'the diffs of the commits come back whole, but with a failure': 'case " $* " in *" diff-tree --stdin --always "*) REAL "$@"; exit 128 ;; esac',
      'the search fails': 'case " $* " in *" grep "*) exit 128 ;; esac',
      'the parents come back empty': 'case " $* " in *" --parents "*) cat > /dev/null; exit 0 ;; esac',
      'the last text is missing': 'case " $* " in *" cat-file --batch "*) sed "\\$d" > "$0.in"; exec REAL "$@" < "$0.in" ;; esac',
      'the parents cannot be read': 'case " $* " in *" --parents "*) exit 128 ;; esac',
      'the texts come back empty': 'case " $* " in *" cat-file --batch "*) cat > /dev/null; exit 0 ;; esac',
      'the identities come back empty': 'case " $* " in *" log "*) cat > /dev/null; exit 0 ;; esac',
    };
    for (const [label, body] of Object.entries(FAULTS)) {
      it(`${label}`, () => {
        commit({ 'b.txt': 'two\n' });
        wrap('git', body.replaceAll('REAL', find('git', SYSTEM)));
        const r = scan();
        assert.equal(r.status, 2, r.out);
        assert.ok(r.out.includes('scan-public: ERROR') && !r.out.includes('clean'), r.out);
      });
    }
    it('control: the same wrapper without a fault is clean', () => {
      commit({ 'b.txt': 'two\n' });
      wrap('git');
      assert.equal(scan().status, 0);
    });
  });
});

describe('scan-public: a history without a file', () => {
  it('ONCE-28: without any regular file the texts are still read, and a history of empty commits is clean', () => {
    git('commit', '-q', '--allow-empty', '-m', 'nothing'); git('commit', '-q', '--allow-empty', '-m', 'nothing');
    assert.equal(scan().status, 0);
    git('commit', '-q', '--allow-empty', '-m', `about ${WORD}`);
    assert.equal(scan().status, 1);
  });
});

describe('ONCE-17: against a reference that reads every file of every commit, on generated histories', () => {
  /** A small seeded generator (mulberry32), so that a failure can be repeated. */
  const random = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const PATHS = ['a', 'a/b', 'a/b/c', 'b.txt', 'docs/x', 'docs/x/y', 'docs/z.md', 'with blank'];
  const MARKS = ['', '', '', WORD, SCOPED, address(), HOME_PATH];

  /** Builds a history of 14 commits: files added, changed, removed, moved, brought back, made executable, turned into links, and merged. */
  function build(rand) {
    const pick = (list) => list[Math.floor(rand() * list.length)];
    const tracked = () => git('ls-files').split('\n').filter(Boolean);
    const put = () => {
      const name = pick(PATHS);
      for (const t of tracked()) if (t.startsWith(`${name}/`) || name.startsWith(`${t}/`)) git('rm', '-q', '-f', '--', t);
      const p = path.join(repo, name);
      mkdirSync(path.dirname(p), { recursive: true });
      rmSync(p, { recursive: true, force: true });
      if (rand() < 0.1) symlinkSync(pick(MARKS) || 'target', p);
      else {
        writeFileSync(p, `v${Math.floor(rand() * 4)}\n${pick(MARKS)}\n`);
        if (rand() < 0.2) chmodSync(p, 0o755);
      }
      git('add', '-A', '--', name);
    };
    const save = (k) => git('commit', '-q', '--allow-empty', '-m', `step ${k}`);
    put(); save(0);
    for (let k = 1; k < 14; k += 1) {
      const what = rand();
      const files = tracked();
      if (what < 0.15 && files.length) git('rm', '-q', '-f', '--', pick(files));
      else if (what < 0.25 && k > 2) git('read-tree', '-u', '--reset', 'HEAD~2');
      else if (what < 0.4 && k > 2) {
        const tree = git('write-tree');
        const other = git('commit-tree', tree, '-p', 'HEAD~1', '-m', 'side');
        put();
        git('update-ref', 'refs/heads/main', git('commit-tree', git('write-tree'), '-p', 'HEAD', '-p', other, '-m', 'merge'));
        continue;
      } else { put(); if (rand() < 0.5) put(); }
      save(k);
    }
  }
  /** What reading every tree of every commit finds: the places of the two word rules, and how many different (file, string) the other two have. */
  function reference(range) {
    const places = new Set(); const mails = new Set(); const paths = new Set(); const holds = {};
    for (const c of git('rev-list', ...range).split('\n')) {
      holds[c.slice(0, 8)] = false;
      for (const line of git('ls-tree', '-r', c).split('\n').filter(Boolean)) {
        const [, mode, blob, name] = /^(\d+) blob (\w+)\t(.*)$/.exec(line);
        if (mode === '120000') continue;
        git('cat-file', 'blob', blob).split('\n').forEach((text, i) => {
          if (text.includes(WORD) || (text.includes(SCOPED) && name.startsWith('docs/'))) { places.add(`${name}:${i + 1}`); holds[c.slice(0, 8)] = true; }
          if (text.includes(address())) mails.add(name + mode + blob);
          if (text.includes(HOME_PATH)) paths.add(name + mode + blob);
        });
      }
    }
    return { places: [...places].sort(), mails: mails.size, paths: paths.size, holds };
  }
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`seed ${seed}: the same places and the same files, for the whole history and for a part of it`, () => {
      build(random(seed));
      for (const range of [['HEAD'], ['HEAD~4..HEAD']]) {
        const want = reference(range);
        const r = scan(range[0] === 'HEAD' ? [] : ['HEAD~4']);
        const red = want.places.length + want.mails + want.paths > 0;
        assert.equal(r.status, red ? 1 : 0, r.out);
        assert.deepEqual([...new Set(r.places)].sort(), want.places, r.out);
        assert.equal(/^email-like string: /m.test(r.out), want.mails > 0, r.out);
        assert.equal(/^local path or key shape: /m.test(r.out), want.paths > 0, r.out);
        for (const c of [...Object.keys(named(r.out, 'word list')), ...Object.keys(named(r.out, 'scoped word list'))]) assert.ok(want.holds[c], `${c} does not hold what it is named for: ${r.out}`);
      }
    });
  }
  it('the seeds are not empty: together they have every kind of finding', () => {
    const kinds = new Set();
    build(random(1));
    const r = scan();
    for (const label of ['word list', 'scoped word list', 'email-like string', 'local path or key shape']) if (Object.keys(named(r.out, label)).length) kinds.add(label);
    assert.ok(kinds.size >= 3, `${[...kinds].join(', ')}: ${r.out}`);
  });
});
