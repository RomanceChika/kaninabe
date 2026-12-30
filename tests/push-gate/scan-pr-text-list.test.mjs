/**
 * scripts/scan-pr-text.sh with a word list that is named but holds no word for the text: the scan stops (exit 2) with a fixed reason
 * before it reads the text, instead of reading as clean. A list that holds a word is used as it is written.
 *
 * What holds no word: comments, blank lines and @ lines (they are for files, not for this text), also behind blank characters, and
 * lines of blank or invisible characters only. The characters are named here by code point, with both ends of every range and the
 * neighbour on each side, so that a range that is too narrow or too wide is red.
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/scan-pr-text.sh', import.meta.url));
const SYSTEM = '/usr/bin:/bin';
const WORD = 'zzlistwordzz';
const NOTE = 'zznotezz';
/** The reason names what is missing; the two wordings are the reader's and the scan's own. */
const NO_WORD = /^scan-pr-text: the word list has no (?:word for this text|pattern) \([^\n]*\)[^\n]*\nscan-pr-text: ERROR\n$/;
const FOUND = 'word list: pull request title or body\nscan-pr-text: FAILED\n';
const CLEAN = 'scan-pr-text: clean\n';

let dir;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'scan-pr-text-list-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs the scan on `text` with the list `list` (a string, written byte for byte), without a list when it is undefined, or with what is at the path of the list when it is null. */
const scan = (list, text, { searchPath = SYSTEM, locale = 'C.UTF-8', temporary = dir } = {}) => {
  const [listFile, textFile] = [path.join(dir, 'list'), path.join(dir, 'text')];
  writeFileSync(textFile, text);
  if (typeof list === 'string') writeFileSync(listFile, list);
  const r = spawnSync('/bin/sh', [script, textFile], { cwd: dir, encoding: 'utf8', env: { PATH: searchPath, TMPDIR: temporary, LC_ALL: locale, ...(list === undefined ? {} : { SCAN_WORDS_FILE: listFile }) } });
  return { status: r.status, out: r.stdout + r.stderr };
};
/** A text that the general rules find as well: a scan that read it before it stopped would say so. (Built here, so that this file does not hold a path, an address or a trailer.) */
const TEXT = [`a title with ${WORD}`, '', ['', 'home', 'someone', ''].join('/'), ['someone', 'mail.invalid'].join('@'), ['co', 'authored', 'by: someone'].join('-'), ''].join('\n');
/** The scan stopped before the text was read, and no part of a line of the list was printed. */
const isStopped = (r, name) => {
  assert.equal(r.status, 2, `${name}: ${r.out}`);
  assert.match(r.out, NO_WORD, name);
  assert.ok(!r.out.includes(WORD) && !r.out.includes('docs/') && !r.out.includes(NOTE), `${name}: ${r.out}`);
};
const found = { status: 1, out: FOUND };
const clean = { status: 0, out: CLEAN };

/** The characters that leave a line without a word, as [first, last]: Unicode White_Space and Default_Ignorable_Code_Point, the controls, and U+2800. A line break ends a line, a NUL and a CR are refused by the reader. */
const BLANK = [
  [0x01, 0x09], [0x0b, 0x0c], [0x0e, 0x20], [0x7f, 0x7f], [0x80, 0xa0], [0xad, 0xad], [0x34f, 0x34f], [0x61c, 0x61c], [0x115f, 0x1160], [0x1680, 0x1680],
  [0x17b4, 0x17b5], [0x180b, 0x180f], [0x2000, 0x200f], [0x2028, 0x202f], [0x205f, 0x206f], [0x2800, 0x2800], [0x3000, 0x3000], [0x3164, 0x3164],
  [0xfe00, 0xfe0f], [0xffa0, 0xffa0], [0xfff0, 0xfff8], [0x1bca0, 0x1bca3], [0x1d173, 0x1d17a], [0xe0000, 0xe0fff],
];
const VISIBLE_NEIGHBOURS = [
  0x21, 0x7e, 0xa1, 0xac, 0xae, 0x34e, 0x350, 0x61b, 0x61d, 0x115e, 0x1161, 0x167f, 0x1681, 0x17b3, 0x17b6, 0x180a, 0x1810, 0x1fff, 0x2010, 0x2027, 0x2030,
  0x205e, 0x2070, 0x27ff, 0x2801, 0x2fff, 0x3001, 0x3163, 0x3165, 0xfdff, 0xfe10, 0xfefe, 0xff00, 0xff9f, 0xffa1, 0xffef, 0xfff9, 0x1bc9f, 0x1bca4, 0x1d172, 0x1d17b, 0xdffff, 0xe1000,
];
const named = (code) => `U+${code.toString(16).toUpperCase().padStart(4, '0')}`;

describe('a list that holds no word for the text stops the scan', () => {
  const lists = {
    'an empty line': '\n',
    'a comment': `# ${NOTE}\n`,
    'an @ line': `@docs/ ${WORD}\n`,
    'a comment, an empty line and an @ line': `# ${NOTE}\n\n@docs/ ${WORD}\n`,
    'two spaces': '  \n',
    'one space, which is in the text': ' \n',
    'spaces without a line break at the end': '   ',
    'a tab': '\t\n',
    'different blank characters in one line': ' \t\u00a0\u3000\u200b \n',
    'a comment behind spaces': `  # ${WORD}\n`,
    'a comment behind a no-break space': `\u00a0# ${WORD}\n`,
    'a comment behind an ideographic space': `\u3000# ${WORD}\n`,
    'an @ line behind a zero width space': `\u200b@docs/ ${WORD}\n`,
    'an @ line behind a tab': `\t@docs/ ${WORD}\n`,
    'every kind of line without a word': `# a\n\n   \n\t\n\u00a0\n  # b\n@docs/ ${WORD}\n`,
    'a zero width no-break space behind a space': ' \ufeff\n',
  };
  for (const [name, list] of Object.entries(lists)) {
    it(name, () => isStopped(scan(list, TEXT), name));
  }

  it('in the C locale too', () => {
    for (const list of ['  \n', '\u00a0\n', `\u3000# ${WORD}\n`]) isStopped(scan(list, TEXT, { locale: 'C' }), list);
    assert.deepEqual(scan(`\u3000\n${WORD}\n`, `a ${WORD}\n`, { locale: 'C' }), found);
  });

  it('the words are counted byte by byte, whatever the locale of the caller is', () => {
    const bin = path.join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\ncase "$*" in *WORDLIST-EFFECTIVE*) [ "\${LC_ALL:-}" = C ] || exit 1 ;; esac\nPATH='${SYSTEM}' exec awk "$@"\n`);
    chmodSync(path.join(bin, 'awk'), 0o755);
    assert.deepEqual(scan(`${WORD}\n`, `a ${WORD}\n`, { searchPath: `${bin}:${SYSTEM}` }), found);
  });

  it('each end of each range of blank and invisible characters', () => {
    for (const code of new Set(BLANK.flat())) isStopped(scan(`${String.fromCodePoint(code)}\n`, TEXT), named(code));
  });

  it('every character of the ranges, all in one list', () => {
    const every = BLANK.flatMap(([first, last]) => Array.from({ length: last - first + 1 }, (_, i) => String.fromCodePoint(first + i)));
    isStopped(scan(`${every.join('\n')}\n`, TEXT), 'every character');
  });

  it('a list of no byte, a list that is not there and a list that is a folder', () => {
    const listFile = path.join(dir, 'list');
    const missing = { status: 2, out: 'scan-pr-text: the word list is missing or empty\nscan-pr-text: ERROR\n' };
    assert.deepEqual(scan('', TEXT), missing);
    rmSync(listFile);
    assert.deepEqual(scan(null, TEXT), missing);
    mkdirSync(listFile);
    const folder = scan(null, TEXT);
    assert.equal(folder.status, 2, folder.out);
    assert.match(folder.out, /^scan-pr-text: the word list [^\n]*\nscan-pr-text: ERROR\n$/);
  });

  it('the count of the words that cannot be made is a stop too', () => {
    const bin = path.join(dir, 'bin');
    mkdirSync(bin);
    for (const [name, body] of [['fails', 'exit 1'], ['fails after a number', 'echo 1; exit 1'], ['says nothing', 'exit 0'], ['says no number', 'echo x; exit 0']]) {
      writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\ncase "$*" in *WORDLIST-EFFECTIVE*) ${body} ;; esac\nPATH='${SYSTEM}' exec awk "$@"\n`);
      chmodSync(path.join(bin, 'awk'), 0o755);
      assert.deepEqual({ name, ...scan(`${WORD}\n`, 'a title\n', { searchPath: `${bin}:${SYSTEM}` }) }, { name, status: 2, out: 'scan-pr-text: the word list could not be read\nscan-pr-text: ERROR\n' });
    }
  });
});

describe('a list that holds a word is used as it is written', () => {
  for (const [name, list] of Object.entries({
    'the word alone': `${WORD}\n`,
    'without a line break at the end': WORD,
    'after lines without a word': `# a\n\n\t\n\u00a0\n  # b\n@docs/ x\n${WORD}\n`,
    'before lines without a word': `${WORD}\n# a\n\n\t\n\u00a0\n  # b\n@docs/ x\n`,
  })) {
    it(name, () => {
      assert.deepEqual(scan(list, `a title\n\na text with ${WORD}\n`), found);
      assert.deepEqual(scan(list, 'a title\n\na text\n'), clean);
    });
  }

  it('a word is found in any case, and a line is an extended expression', () => {
    assert.deepEqual(scan(`${WORD}\n`, `a ${WORD.toUpperCase()}\n`), found);
    assert.deepEqual(scan('zz(list|x)word\n', 'a zzlistword\n'), found);
    assert.deepEqual(scan('zz(list|x)word\n', 'a zz(list|x)word\n'), clean);
  });

  it('a comment and an @ line beside a word are not patterns', () => {
    for (const list of [`${WORD}\n# a\n@docs/ x\n`, `# a\n@docs/ x\n${WORD}\n`]) {
      for (const text of ['a title\n\n# a b\n', 'a title\n\nsee @docs/ x\n', 'a title\n\nx\n']) assert.deepEqual(scan(list, text), clean);
      assert.deepEqual(scan(list, `a ${WORD}\n`), found);
    }
  });

  it('the text is read in the locale of the caller: one character of it is one character of a pattern', () => {
    assert.deepEqual(scan('あ.う\n', 'あいう\n'), found);
    assert.deepEqual(scan('あ.う\n', 'あいう\n', { locale: 'C' }), clean);
  });

  it('a temporary directory whose name reads as an assignment', () => {
    mkdirSync(path.join(dir, 'a=b'));
    assert.deepEqual(scan(`${WORD}\n`, `a ${WORD}\n`, { temporary: 'a=b' }), found);
    assert.deepEqual(scan(`${WORD}\n`, 'a title\n', { temporary: 'a=b' }), clean);
    isStopped(scan('  \n', TEXT, { temporary: 'a=b' }), 'a blank line');
  });

  it('any word of the list, in any line of the text, and the general rules beside it', () => {
    for (const word of ['firstword', 'lastword']) for (const text of [`${word}\n\na text\n`, `a title\n\na text\n${word}`]) assert.deepEqual(scan('firstword\nmiddle\nlastword\n', text), found);
    const general = ['attribution line', 'local path or key shape', 'email-like string'].map((rule) => `${rule}: pull request title or body\n`).join('');
    assert.deepEqual(scan(`${WORD}\n`, TEXT), { status: 1, out: FOUND.replace('\n', `\n${general}`) });
    assert.deepEqual(scan('otherword\n', TEXT), { status: 1, out: `${general}scan-pr-text: FAILED\n` });
  });

  it('a word with a blank before, in or after it keeps the blank', () => {
    for (const [list, hit, miss] of [[` ${WORD}\n`, `a ${WORD}\n`, `a-${WORD}\n`], ['zz zz\n', 'zz zz\n', 'zzzz\n'], ['zz\u3000zz\n', 'zz\u3000zz\n', 'zzzz\n'], [`${WORD} \n`, `${WORD} a\n`, `${WORD}a\n`]]) {
      assert.deepEqual(scan(list, hit), found);
      assert.deepEqual(scan(list, miss), clean);
    }
  });

  it('a line without a word beside a word is still a pattern of its own', () => {
    for (const line of ['   ', '\t', '\u00a0', '\u3000', '\u200b', '\u2800', '  # b', '\u00a0# b', '  @docs/ x', '\t@docs/ x']) {
      assert.deepEqual({ line, ...scan(`${line}\n${WORD}\n`, `a${line}title\n`) }, { line, ...found });
      assert.deepEqual({ line, ...scan(`${line}\n${WORD}\n`, 'a title\n') }, { line, ...clean });
    }
  });

  it('a word that begins with # or @ inside the line is a word', () => {
    for (const word of ['a#b', 'a@b']) assert.deepEqual(scan(`${word}\n`, `x ${word}\n`), found);
  });

  it('one visible character is a word: the neighbours of every range', () => {
    for (const code of VISIBLE_NEIGHBOURS) {
      const char = String.fromCodePoint(code);
      assert.deepEqual({ code: named(code), ...scan(`${char}\n`, `x${char}x\n`) }, { code: named(code), ...found });
      assert.deepEqual({ code: named(code), ...scan(`${char}\n`, 'a title\n') }, { code: named(code), ...clean });
    }
  });

  it('a pattern that is not a valid expression still stops the scan', () => {
    const r = scan('(\n', 'a title\n');
    assert.equal(r.status, 2);
    assert.match(r.out, /scan: grep failed \(exit 2\)/);
  });
});

/** The count itself, run as it stands in the script: the scan gives it no second file, so only a call can show what it does with one. */
it('the count takes the lines of a second file by what follows the first space', () => {
  const definition = /^word_list_effective\(\) \{\n[^]*?^\}$/m.exec(readFileSync(script, 'utf8'))?.[0];
  assert.ok(definition, 'the script defines word_list_effective');
  const count = (list, second) => {
    writeFileSync(path.join(dir, 'a=list'), list);
    writeFileSync(path.join(dir, 'b=second'), second);
    return spawnSync('/bin/sh', ['-c', `${definition}\nword_list_effective "$1" "$2"`, 'sh', 'a=list', 'b=second'], { cwd: dir, encoding: 'utf8', input: '', env: { PATH: SYSTEM } }).status;
  };
  for (const second of [`@docs/ ${WORD}\n`, `@docs/ # ${WORD}\n`, `@docs/ @${WORD}\n`]) assert.equal(count('# a\n', second), 0, second);
  for (const second of ['', '@docs/\n', '@docs/ \n', '@docs/ \u3000\n']) {
    assert.equal(count('# a\n', second), 1, second);
    assert.equal(count(`${WORD}\n`, second), 0, second);
  }
});

it('without a list the scan runs with the general rules only', () => {
  assert.deepEqual(scan(undefined, `a title with ${WORD}\n`), clean);
});
