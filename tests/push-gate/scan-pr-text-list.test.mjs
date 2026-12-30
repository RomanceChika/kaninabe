/**
 * scripts/scan-pr-text.sh with a word list whose only words are in @ lines: those lines are for files and never apply to the title and
 * body of a pull request, so the scan stops (exit 2) with a fixed reason before it reads the text, instead of reading as clean. A list that
 * holds a word for the text is used as it is written. (A list without any word is refused by the reader: word-list.test.mjs.)
 */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/scan-pr-text.sh', import.meta.url));
const SYSTEM = '/usr/bin:/bin';
const WORD = 'zzlistwordzz';
const NOTE = 'zznotezz';
const NO_WORD = 'scan-pr-text: the word list has no word for this text (only @ lines hold one)\nscan-pr-text: ERROR\n';
const FOUND = 'word list: pull request title or body\nscan-pr-text: FAILED\n';
const CLEAN = 'scan-pr-text: clean\n';

let dir;
beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), 'scan-pr-text-list-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** Runs the scan on `text` with the list `list` (a string, written byte for byte), without a list when it is undefined, or with what is at the path of the list when it is null. */
const scan = (list, text, { searchPath = SYSTEM, locale = 'C.UTF-8' } = {}) => {
  const [listFile, textFile] = [path.join(dir, 'list'), path.join(dir, 'text')];
  writeFileSync(textFile, text);
  if (typeof list === 'string') writeFileSync(listFile, list);
  const r = spawnSync('/bin/sh', [script, textFile], { cwd: dir, encoding: 'utf8', env: { PATH: searchPath, TMPDIR: dir, LC_ALL: locale, ...(list === undefined ? {} : { SCAN_WORDS_FILE: listFile }) } });
  return { status: r.status, out: r.stdout + r.stderr };
};
/** A text that the general rules find as well: a scan that read it before it stopped would say so. (Built here, so that this file does not hold a path, an address or a trailer.) */
const TEXT = [`a title with ${WORD}`, '', ['', 'home', 'someone', ''].join('/'), ['someone', 'mail.invalid'].join('@'), ['co', 'authored', 'by: someone'].join('-'), ''].join('\n');
/** The scan stopped before the text was read, no part of a line of the list was printed, and no temporary file was left. */
const isStopped = (r, name) => {
  assert.deepEqual({ name, ...r }, { name, status: 2, out: NO_WORD });
  assert.deepEqual(readdirSync(dir).filter((file) => file !== 'bin').sort(), ['list', 'text'], `${name}: no copy of the list stays behind`);
};
const found = { status: 1, out: FOUND };
const clean = { status: 0, out: CLEAN };

describe('a list whose only words are in @ lines stops the scan', () => {
  const lists = {
    'an @ line': `@docs/ ${WORD}\n`,
    'an @ line without a line break at the end': `@docs/ ${WORD}`,
    'two @ lines': `@docs/ ${WORD}\n@src/ otherword\n`,
    'a comment, an empty line and an @ line': `# ${NOTE}\n\n@docs/ ${WORD}\n`,
    'spaces beside an @ line': `  \n@docs/ ${WORD}\n`,
    'one space, which is in the text, beside an @ line': `@docs/ ${WORD}\n \n`,
    'a tab beside an @ line': `@docs/ ${WORD}\n\t\n`,
    'different blank characters beside an @ line': ` \t\u00a0\u3000\u200b \n@docs/ ${WORD}\n`,
    'an indented comment beside an @ line': `  # ${WORD}\n@docs/ ${WORD}\n`,
    'an indented @ line beside an @ line': `\t@docs/ ${WORD}\n@docs/ ${WORD}\n`,
    'an indented comment that is not a valid expression beside an @ line': `  # (\n@docs/ ${WORD}\n`,
    'every kind of line without a word beside an @ line': `# a\n\n   \n\t\n\u00a0\n  # b\n\t@docs/ x\n@docs/ ${WORD}\n`,
  };
  for (const [name, list] of Object.entries(lists)) {
    it(name, () => isStopped(scan(list, TEXT), name));
  }

  it('in the C locale too', () => {
    for (const list of [`@docs/ ${WORD}\n`, `\u3000\n@docs/ ${WORD}\n`]) isStopped(scan(list, TEXT, { locale: 'C' }), list);
  });

  /** Puts an awk before the real one that runs `body` at the second count of the words: the reader makes the first one, for both kinds of lines, and the scan the second one, for its text. */
  const atSecondCount = (body) => {
    const bin = path.join(dir, 'bin');
    rmSync(bin, { recursive: true, force: true });
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'awk'), `#!/bin/sh\ncase "$*" in *WORDLIST-EFFECTIVE*) if [ -f '${bin}/once' ]; then ${body}; else : > '${bin}/once'; fi ;; esac\nPATH='${SYSTEM}' exec awk "$@"\n`);
    chmodSync(path.join(bin, 'awk'), 0o755);
    return { searchPath: `${bin}:${SYSTEM}` };
  };

  it('a count that cannot be made is a stop too, and not a list without a word', () => {
    for (const [name, body] of [['fails', 'exit 1'], ['fails after a number', 'echo 1; exit 1'], ['says nothing', 'exit 0'], ['says no number', 'echo x; exit 0']]) {
      assert.deepEqual({ name, ...scan(`${WORD}\n`, 'a title\n', atSecondCount(body)) }, { name, status: 2, out: 'scan-pr-text: the word list could not be read\nscan-pr-text: ERROR\n' });
      assert.deepEqual(readdirSync(dir).sort(), ['bin', 'list', 'text'], name);
    }
  });

  it('the count is of the lines that were read, not of the list again: a word that comes into the list after the reading is not searched for', () => {
    isStopped(scan(`@docs/ ${WORD}\n`, TEXT, atSecondCount(`echo otherword >> '${path.join(dir, 'list')}'`)), 'a later word');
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

  it('a dot of a pattern is one character of the text', () => {
    assert.deepEqual(scan('あ.う\n', 'あいう\n'), found);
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

  it('a pattern that is not a valid expression still stops the scan', () => {
    const r = scan('(\n', 'a title\n');
    assert.equal(r.status, 2);
    assert.match(r.out, /scan: grep failed \(exit 2\)/);
  });
});

it('a list of no byte, a list that is not there and a list that is a folder stop the scan', () => {
  const listFile = path.join(dir, 'list');
  const missing = { status: 2, out: 'scan-pr-text: the word list is missing or empty\nscan-pr-text: ERROR\n' };
  assert.deepEqual(scan('', TEXT), missing);
  rmSync(listFile);
  assert.deepEqual(scan(null, TEXT), missing);
  mkdirSync(path.join(listFile, 'a'), { recursive: true });
  assert.deepEqual(scan(null, TEXT), { status: 2, out: 'scan-pr-text: the word list could not be read\nscan-pr-text: ERROR\n' });
});

it('without a list the scan runs with the general rules only', () => {
  assert.deepEqual(scan(undefined, `a title with ${WORD}\n`), clean);
});
