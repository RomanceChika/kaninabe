/**
 * The one reader of the word list (word_list_read in scripts/neutral-git.sh) refuses a list that holds no word, and the programs
 * that read the list with it stop on such a list: scan-public.sh, scan-pr-text.sh, push-gate.sh and .githooks/commit-msg.
 * A list that holds a word is used as it is written.
 *
 * The characters are named here by code point, with both ends of every range and the neighbour on each side, so that a range that is too
 * narrow or too wide is red.
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { harness, realScripts } from './harness.mjs';

const WORD = 'zzlistwordzz';
const NO_WORD = 'has no pattern (only comments and blank lines): nothing would be scanned';
const SYSTEM = '/usr/bin:/bin';

/** Reads every list of `lists` (name -> text) with the real reader, in one shell. Returns name -> { status, why, patterns, scoped }. */
const readLists = (lists, searchPath = SYSTEM) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'word-list-'));
  try {
    const names = Object.keys(lists);
    names.forEach((name, i) => writeFileSync(path.join(dir, `${i}.list`), lists[name]));
    const program = `set -u; . "$1/neutral-git.sh"; grep_failed() { exit 2; }
      i=0; while [ "$i" -lt "$3" ]; do
        wl_err=; rc=0; word_list_read "$2/$i.list" "$2/$i.pat" "$2/$i.scoped" || rc=$?
        [ "$rc" = 0 ] && wl_err=
        printf '%s %s\\n' "$rc" "$wl_err"; i=$((i + 1)); done`;
    const r = spawnSync('/bin/sh', ['-c', program, 'sh', realScripts, dir, String(names.length)], { encoding: 'utf8', env: { PATH: searchPath } });
    assert.equal(r.stderr, '');
    const lines = r.stdout.split('\n').slice(0, -1);
    assert.equal(lines.length, names.length);
    return Object.fromEntries(names.map((name, i) => {
      const at = lines[i].indexOf(' ');
      const status = Number(lines[i].slice(0, at));
      const text = (kind) => (status === 0 ? readFileSync(path.join(dir, `${i}.${kind}`), 'utf8') : null);
      return [name, { status, why: lines[i].slice(at + 1), patterns: text('pat'), scoped: text('scoped') }];
    }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
};
const refused = { status: 1, why: NO_WORD, patterns: null, scoped: null };
const accepted = (patterns, scoped = '') => ({ status: 0, why: '', patterns, scoped });
const mapped = (lists, value) => Object.fromEntries(Object.keys(lists).map((name) => [name, value(name)]));

/** The characters that leave a line without a word, as [first, last]. A line break ends a line; a NUL, a CR and a leading U+FEFF are refused for reasons of their own. */
const BLANK = [
  [0x01, 0x09], [0x0b, 0x0c], [0x0e, 0x20], [0x7f, 0xa0], [0xad, 0xad], [0x34f, 0x34f], [0x61c, 0x61c], [0x115f, 0x1160], [0x1680, 0x1680], [0x17b4, 0x17b5],
  [0x180b, 0x180f], [0x2000, 0x200f], [0x2028, 0x202f], [0x205f, 0x206f], [0x2800, 0x2800], [0x3000, 0x3000], [0x3164, 0x3164], [0xfe00, 0xfe0f],
  [0xffa0, 0xffa0], [0xfff0, 0xfff8], [0x1bca0, 0x1bca3], [0x1d173, 0x1d17a], [0xe0000, 0xe0fff],
];
/** The neighbours that count as a word. U+FFF9 is a format character, but not one of Default_Ignorable_Code_Point, which is where the line is drawn. */
const NEIGHBOURS = [
  0x21, 0x7e, 0xa1, 0xac, 0xae, 0x34e, 0x350, 0x61b, 0x61d, 0x115e, 0x1161, 0x167f, 0x1681, 0x17b3, 0x17b6, 0x180a, 0x1810, 0x1fff, 0x2010, 0x2027, 0x2030,
  0x205e, 0x2070, 0x27ff, 0x2801, 0x2fff, 0x3001, 0x3163, 0x3165, 0xfdff, 0xfe10, 0xfefe, 0xff00, 0xff9f, 0xffa1, 0xffef, 0xfff9, 0x1bc9f, 0x1bca4,
  0x1d172, 0x1d17b, 0xdffff, 0xe1000,
];
const named = (code) => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;

/** Lists that hold no word: none of them may be used for a scan. */
const WITHOUT = {
  'an empty line': '\n',
  'a comment': `# ${WORD}\n`,
  'spaces': '  \n',
  'spaces without a line break at the end': '   ',
  'a tab': '\t\n',
  'a no-break space': '\u00a0\n',
  'different blank characters in one line': ' \t\u00a0\u3000\u200b \n',
  'a zero width no-break space behind a space': ' \ufeff\n',
  'a comment behind spaces': `  # ${WORD}\n`,
  'a comment behind a no-break space': `\u00a0# ${WORD}\n`,
  'an @ line behind a tab': `\t@docs/ ${WORD}\n`,
  'an @ line with a path only': '@docs/\n',
  'an @ line with a path and a space': '@docs/ \n',
  'an @ line with a path and blank characters': '@docs/ \t\u00a0\u3000\n',
  'an @ line with a tab before the word': `@docs/\t${WORD}\n`,
  'every kind of line without a word': `# a\n\n   \n\t\n\u00a0\n  # b\n\t@docs/ ${WORD}\n@docs/\n@docs/  \n`,
};

describe('word_list_read: a list that holds no word is refused with a fixed reason', () => {
  const read = readLists(WITHOUT);
  for (const name of Object.keys(WITHOUT)) it(name, () => assert.deepEqual(read[name], refused));

  it('each end of each range of blank and invisible characters, as a pattern and as the expression of an @ line', () => {
    const lists = Object.fromEntries([...new Set(BLANK.flat())].flatMap((code) => {
      const c = String.fromCodePoint(code);
      return [[named(code), `${c}\n`], [`@ ${named(code)}`, `@docs/ ${c}\n`]];
    }));
    assert.deepEqual(readLists(lists), mapped(lists, () => refused));
  });

  it('every character of the ranges, all in one list', () => {
    const every = BLANK.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, i) => String.fromCodePoint(first + i)));
    const lists = { patterns: `${every.join('\n')}\n`, scoped: every.map((c) => `@docs/ ${c}\n`).join('') };
    assert.deepEqual(readLists(lists), mapped(lists, () => refused));
  });
});

describe('word_list_read: a list that holds a word is accepted, and its lines are handed on as they are written', () => {
  const cases = {
    'the word alone': [`${WORD}\n`, `${WORD}\n`, ''],
    'the word without a line break at the end': [WORD, `${WORD}\n`, ''],
    'an ideographic space inside a word': ['\u56f3\u3000\u66f8\n', '\u56f3\u3000\u66f8\n', ''],
    'an ideographic space inside the expression of an @ line': ['@docs/ \u56f3\u3000\u66f8\n', '', '@docs/ \u56f3\u3000\u66f8\n'],
    'a word with blanks around it': [`  ${WORD}\t\n`, `  ${WORD}\t\n`, ''],
    'a blank line beside a word stays a pattern': [`   \n${WORD}\n`, `   \n${WORD}\n`, ''],
    'an indented comment beside a word stays a pattern': [`${WORD}\n  # b\n`, `${WORD}\n  # b\n`, ''],
    'a word that holds # and @ inside': ['a#b@c\n', 'a#b@c\n', ''],
    'an @ line alone': [`@docs/ ${WORD}\n`, '', `@docs/ ${WORD}\n`],
    'an @ line whose expression begins with #': ['@docs/ #x\n', '', '@docs/ #x\n'],
    'an @ line whose expression begins with @': ['@docs/ @x\n', '', '@docs/ @x\n'],
    'an @ line with a word behind two spaces': [`@docs/  ${WORD}\n`, '', `@docs/  ${WORD}\n`],
    'an @ line without a word beside a word': [`@docs/\n${WORD}\n`, `${WORD}\n`, '@docs/\n'],
    'a blank line beside an @ line with a word': [` \n@docs/ ${WORD}\n`, ' \n', `@docs/ ${WORD}\n`],
  };
  const read = readLists(Object.fromEntries(Object.entries(cases).map(([name, [list]]) => [name, list])));
  for (const [name, [, patterns, scoped]] of Object.entries(cases)) it(name, () => assert.deepEqual(read[name], accepted(patterns, scoped)));

  it('one visible character is a word: the neighbours of every range', () => {
    const lists = Object.fromEntries(NEIGHBOURS.map((code) => [named(code), `${String.fromCodePoint(code)}\n`]));
    assert.deepEqual(readLists(lists), mapped(lists, (name) => accepted(lists[name])));
  });
});

describe('word_list_read: words that cannot be counted are not "no word" and not "a word"', () => {
  for (const [name, body] of [['fails', 'exit 1'], ['says nothing', 'exit 0'], ['says no number', 'echo x; exit 0'], ['counts and then fails', 'echo 1; exit 2'], ['counts none and then fails', 'echo 0; exit 2']]) {
    it(`the counting program ${name}`, () => {
      const bin = mkdtempSync(path.join(tmpdir(), 'word-list-bin-'));
      try {
        writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\ncase "$*" in *WORDLIST-EFFECTIVE*) ${body} ;; esac\nPATH='${SYSTEM}' exec awk "$@"\n`);
        chmodSync(path.join(bin, 'awk'), 0o755);
        assert.deepEqual(readLists({ one: `${WORD}\n` }, `${bin}:${SYSTEM}`).one, { ...refused, why: 'could not be read' });
      } finally { rmSync(bin, { recursive: true, force: true }); }
    });
  }
});

describe('word_list_read: how the counting program is run', () => {
  /** Reads `lists` with an awk that runs `body` first when it is the one that counts the words, and is the real awk after that. */
  const readWith = (body, lists) => {
    const bin = mkdtempSync(path.join(tmpdir(), 'word-list-bin-'));
    try {
      writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\ncase "$*" in *WORDLIST-EFFECTIVE*) ${body} ;; esac\nPATH='${SYSTEM}' exec awk "$@"\n`);
      chmodSync(path.join(bin, 'awk'), 0o755);
      return readLists(lists, `${bin}:${SYSTEM}`);
    } finally { rmSync(bin, { recursive: true, force: true }); }
  };
  it('counts what was read, not the list again: a word that comes into the list after the reading does not make it a list', () => {
    const lateWord = `for a in "$@"; do :; done; echo ${WORD} > "\${a%.scoped}.list"`;
    assert.deepEqual(readWith(lateWord, { one: '  \n' }).one, refused);
  });
  it('shows nothing of what the counting program says when it fails', () => {
    // (readLists asserts that nothing is written to stderr)
    assert.deepEqual(readWith(`echo ${WORD} >&2; exit 2`, { one: `${WORD}\n` }).one, { ...refused, why: 'could not be read' });
  });
  it('runs it in the C locale, whatever the caller has: its byte ranges are not read as characters', () => {
    assert.deepEqual(readWith('[ "${LC_ALL-}" = C ] || exit 2', { one: `${WORD}\n` }).one, accepted(`${WORD}\n`));
  });
  it('reads the files of a temporary directory whose relative path awk would take for an assignment, not the standard input', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'word-list-'));
    try {
      mkdirSync(path.join(dir, 'a=b'));
      writeFileSync(path.join(dir, 'text'), `a ${WORD}\n`);
      const scan = (list, input) => {
        writeFileSync(path.join(dir, 'list'), list);
        const r = spawnSync('/bin/sh', [path.join(realScripts, 'scan-pr-text.sh'), 'text'], { cwd: dir, input, encoding: 'utf8', env: { PATH: SYSTEM, TMPDIR: 'a=b', SCAN_WORDS_FILE: path.join(dir, 'list') } });
        return { status: r.status, out: r.stdout + r.stderr };
      };
      const found = { status: 1, out: 'word list: pull request title or body\nscan-pr-text: FAILED\n' };
      const stopped = { status: 2, out: `scan-pr-text: the word list ${NO_WORD}\nscan-pr-text: ERROR\n` };
      for (const input of ['', `${WORD}\n`, `@docs/ ${WORD}\n`]) {
        assert.deepEqual(scan('  \n', input), stopped);
        assert.deepEqual(scan('  \n@docs/\n', input), stopped);
        assert.deepEqual(scan(`${WORD}\n`, input), found);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('reads both files it wrote when their relative paths would be assignments to awk: a word in either of them is a word', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'word-list-'));
    try {
      mkdirSync(path.join(dir, 'a=b'));
      const statusOf = (list, input) => {
        writeFileSync(path.join(dir, 'list'), list);
        const program = '. "$1/neutral-git.sh"; grep_failed() { exit 2; }; word_list_read "$2/list" a=b/patterns a=b/scoped';
        return spawnSync('/bin/sh', ['-c', program, 'sh', realScripts, dir], { cwd: dir, input, env: { PATH: SYSTEM } }).status;
      };
      for (const input of ['', `${WORD}\n`, `@docs/ ${WORD}\n`]) {
        assert.deepEqual([' \n', ' \n@docs/\n', `${WORD}\n`, `@docs/ ${WORD}\n`].map((list) => statusOf(list, input)), [1, 1, 0, 0]);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  // The path of the list itself: `a=b/list` and `a=b` would be assignments to awk, `-` is the standard input to awk and grep,
  // and grep takes a path that begins with `-` for its options.
  for (const name of ['a=b/list', 'a=b', '-', '-v', '-d/list']) {
    it(`reads the list at the relative path ${name}, not the standard input`, () => {
      const dir = mkdtempSync(path.join(tmpdir(), 'word-list-'));
      try {
        mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
        const read = (list, input) => {
          writeFileSync(path.join(dir, name), list);
          const program = '. "$1/neutral-git.sh"; grep_failed() { exit 2; }; word_list_read "$2" "$3/patterns" "$3/scoped" || { echo "$wl_err"; exit 1; }; cat "$3/patterns" "$3/scoped"';
          const r = spawnSync('/bin/sh', ['-c', program, 'sh', realScripts, name, dir], { cwd: dir, input, encoding: 'utf8', env: { PATH: SYSTEM } });
          return { status: r.status, out: r.stdout + r.stderr };
        };
        for (const input of ['other\n', '@docs/ other\n', '']) {
          assert.deepEqual(read('  \n@docs/\n', input), { status: 1, out: `${NO_WORD}\n` });
          assert.deepEqual(read(`\ufeff${WORD}\n`, input), { status: 1, out: 'begins a line with a byte order mark\n' });
          assert.deepEqual(read(Buffer.from([0xe9, 0x7a, 0x0a]), input), { status: 1, out: 'is not valid UTF-8\n' });
          assert.deepEqual(read(`# c\n@docs/ x\n${WORD}\n`, input), { status: 0, out: `${WORD}\n@docs/ x\n` });
        }
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  }
  it('a list at a relative path that awk would take for an assignment gives scan-pr-text.sh its verdict, whatever the standard input holds', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'word-list-'));
    try {
      mkdirSync(path.join(dir, 'a=b'));
      writeFileSync(path.join(dir, 'text'), `a ${WORD}\n`);
      const scan = (list) => {
        writeFileSync(path.join(dir, 'a=b/list'), list);
        const r = spawnSync('/bin/sh', [path.join(realScripts, 'scan-pr-text.sh'), 'text'], { cwd: dir, input: 'other\n', encoding: 'utf8', env: { PATH: SYSTEM, TMPDIR: dir, SCAN_WORDS_FILE: 'a=b/list' } });
        return { status: r.status, out: r.stdout + r.stderr };
      };
      assert.deepEqual(scan('  \n'), { status: 2, out: `scan-pr-text: the word list ${NO_WORD}\nscan-pr-text: ERROR\n` });
      assert.deepEqual(scan(`${WORD}\n`), { status: 1, out: 'word list: pull request title or body\nscan-pr-text: FAILED\n' });
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('word_list_effective without the second file counts the first one', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'word-list-'));
    try {
      const statusOf = (text) => {
        writeFileSync(path.join(dir, 'pat'), text);
        return spawnSync('/bin/sh', ['-c', 'set -u; . "$1/neutral-git.sh"; word_list_effective "$2"', 'sh', realScripts, path.join(dir, 'pat')], { env: { PATH: SYSTEM } }).status;
      };
      assert.deepEqual([statusOf(`${WORD}\n`), statusOf(' \n')], [0, 1]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});

// A script that scans a text by itself may hold its own copy of the count; two copies that differ would judge one list in two ways.
it('every script that defines word_list_effective defines it with the same bytes', () => {
  const bodies = readdirSync(realScripts).filter((f) => f.endsWith('.sh'))
    .flatMap((f) => readFileSync(path.join(realScripts, f), 'utf8').match(/^word_list_effective\(\) \{\n[^]*?^\}$/gm) ?? []);
  assert.ok(bodies.length >= 1);
  assert.equal(new Set(bodies).size, 1);
});

describe('the programs that read the list before a push', () => {
  let paths = {};
  const { commit, gateRun, scanPublic, scanPrText, env } = harness({ get: () => paths, set: (p) => { paths = p; } });
  const listOf = (text) => { const f = path.join(paths.dir, 'list'); writeFileSync(f, text); return { SCAN_WORDS_FILE: f }; };
  const scanWith = (text, ...args) => {
    const r = spawnSync('/bin/sh', [path.join(paths.gscripts, 'scan-public.sh'), ...args], { cwd: paths.repo, encoding: 'utf8', env: env(listOf(text)) });
    return { status: r.status, out: r.stdout + r.stderr };
  };
  const samples = ['an empty line', 'spaces', 'a no-break space', 'a comment behind spaces', 'an @ line with a path only', 'every kind of line without a word'];
  beforeEach(() => { mkdirSync(path.join(paths.repo, 'docs')); commit({ 'a.txt': `a ${WORD}\n`, 'docs/b.txt': 'plain\n' }); });

  for (const name of samples) {
    it(`scan-public.sh and push-gate.sh stop on a list that holds ${name}, and on an empty range too`, () => {
      const stopped = { status: 2, out: `scan: the word list ${NO_WORD}\nscan-public: ERROR\n` };
      assert.deepEqual(scanWith(WITHOUT[name]), stopped);
      assert.deepEqual(scanWith(WITHOUT[name], 'HEAD'), stopped);
      for (const range of [['--all'], ['--base', 'HEAD']]) {
        assert.deepEqual(gateRun(['--mode', 'words', ...range], listOf(WITHOUT[name])), { status: 2, out: `push-gate: the word list ${NO_WORD}\n` });
      }
    });
  }

  it('a word beside lines without a word is searched for as before, by both', () => {
    const found = scanWith(`# a\n\n@docs/\n${WORD}\n`);
    assert.equal(found.status, 1);
    assert.match(found.out, /^word list: 1 file\(s\) in /m);
    assert.equal(scanWith(`# a\n\n@docs/\nzznotherezz\n`).status, 0);
    assert.equal(gateRun(['--mode', 'words', '--all'], listOf(`# a\n${WORD}\n`)).status, 1);
    assert.equal(gateRun(['--mode', 'words', '--all'], listOf('# a\nzznotherezz\n')).status, 0);
  });

  it('a list with a word in an @ line only is a list, by both', () => {
    assert.equal(scanWith('@docs/ zznotherezz\n').status, 0);
    const found = scanWith('@docs/ plain\n');
    assert.equal(found.status, 1);
    assert.match(found.out, /^scoped word list: 1 file\(s\) under docs\/ in /m);
    assert.equal(gateRun(['--mode', 'words', '--all'], listOf('@docs/ plain\n')).status, 1);
  });

  for (const name of samples) {
    it(`scan-pr-text.sh stops on a list that holds ${name}`, () => {
      assert.deepEqual(scanPrText('a title\n', listOf(WITHOUT[name])), { status: 2, out: `scan-pr-text: the word list ${NO_WORD}\nscan-pr-text: ERROR\n` });
    });
  }
  it('scan-pr-text.sh searches for a word beside lines without a word as before', () => {
    const list = `# a\n  # b\n@docs/\n${WORD}\n`;
    assert.deepEqual(scanPrText(`a ${WORD}\n`, listOf(list)), { status: 1, out: 'word list: pull request title or body\nscan-pr-text: FAILED\n' });
    assert.deepEqual(scanPrText('a title\n', listOf(list)), { status: 0, out: 'scan-pr-text: clean\n' });
  });
  it('a list that loses its word after push-gate.sh has read it stops the scan of the gate', () => {
    const list = listOf('zznotherezz\n');
    const real = readlinkSync(path.join(paths.bin, 'gitleaks'));
    rmSync(path.join(paths.bin, 'gitleaks'));
    writeFileSync(path.join(paths.bin, 'gitleaks'), `#!/bin/sh\nprintf '  \\n' > '${list.SCAN_WORDS_FILE}'\nexec '${real}' "$@"\n`);
    chmodSync(path.join(paths.bin, 'gitleaks'), 0o755);
    const r = gateRun(['--mode', 'words', '--all'], list);
    assert.equal(r.status, 2, r.out);
    assert.match(r.out, /^push-gate: step scan-public could not run \(exit 2\)$/m);
  });

  describe('.githooks/commit-msg, with the real scan and a stand-in for the check of the identity', () => {
    /** Runs the hook on the staged tree with the list `text`; the message holds no word. */
    const hookWith = (text) => {
      mkdirSync(path.join(paths.dir, '.githooks'));
      const hook = path.join(paths.dir, '.githooks/commit-msg');
      copyFileSync(path.join(realScripts, '../.githooks/commit-msg'), hook);
      symlinkSync(paths.gscripts, path.join(paths.dir, 'scripts'));
      writeFileSync(path.join(paths.bin, 'node'), '#!/bin/sh\nexit 0\n');
      chmodSync(path.join(paths.bin, 'node'), 0o755);
      const message = path.join(paths.dir, 'message');
      writeFileSync(message, 'a message\n');
      const tmp = path.join(paths.dir, 'tmp');
      mkdirSync(tmp);
      const who = Object.fromEntries(['AUTHOR', 'COMMITTER'].flatMap((r) => [[`GIT_${r}_NAME`, 'Tester'], [`GIT_${r}_EMAIL`, 'tester@users.noreply.github.com']]));
      const r = spawnSync('/bin/sh', [hook, message], { cwd: paths.repo, encoding: 'utf8', env: env({ ...listOf(text), ...who, TMPDIR: tmp }) });
      return { status: r.status, out: r.stdout + r.stderr, left: readdirSync(tmp) };
    };
    for (const name of samples) {
      it(`refuses the commit with a list that holds ${name}, and leaves no file`, () => {
        const r = hookWith(WITHOUT[name]);
        assert.equal(r.status, 1);
        assert.match(r.out, /the word list has no pattern/);
        assert.deepEqual(r.left, []);
      });
    }
    it('lets a commit through with a list whose word is not in it', () => {
      const r = hookWith('# a\n \u00a0\nzznotherezz\n');
      assert.deepEqual({ status: r.status, left: r.left }, { status: 0, left: [] }, r.out);
    });
    it('refuses a commit that holds the word', () => {
      const r = hookWith(`${WORD}\n`);
      assert.equal(r.status, 1);
      assert.match(r.out, /^word list: 1 file\(s\) in /m);
    });
  });

  it('without a list scan-public.sh runs the general rules, and general mode does not read a list that holds no word', () => {
    assert.equal(scanPublic().status, 0);
    assert.equal(gateRun(['--mode', 'general', '--all'], listOf(WITHOUT.spaces)).status, 0);
  });
});
