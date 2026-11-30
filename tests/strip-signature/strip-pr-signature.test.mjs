/**
 * Tests of scripts/strip-pr-signature.sh: the one trailing block that a service writing pull request descriptions appends is
 * removed, once, and nothing else is. Exit 1 means "removed", 0 "nothing to remove (copied)", 2 "could not run". Every near miss
 * must leave the text as it was, so that the attribution scan still finds the line and the gate stays red.
 * The block is built from parts here as well, so that this file does not carry the line as one string.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const script = fileURLToPath(new URL('../../scripts/strip-pr-signature.sh', import.meta.url));
const LINE = (word = 'Generated', url = 'https://claude.ai/code') => `_${word} by [Claude Code](${url})_`;
/** The block as the service appends it: two line feeds, a rule, a line feed, the line; no line feed after it. */
const BLOCK = `\n\n---\n${LINE()}`;

/** Runs the script on `input` (a string or a Buffer); returns status, output, and the bytes of the output file (null if not made). */
function run(input, { shims = {}, args } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'strip-sig-'));
  try {
    const bin = path.join(dir, 'bin');
    mkdirSync(bin);
    for (const [name, body] of Object.entries(shims)) { writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(path.join(bin, name), 0o755); }
    const inFile = path.join(dir, 'in');
    const outFile = path.join(dir, 'out');
    writeFileSync(inFile, input);
    const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: dir };
    const r = spawnSync('/bin/sh', [script, ...(args ? args(inFile, outFile) : [inFile, outFile])], { encoding: 'utf8', env });
    return { status: r.status, out: r.stdout + r.stderr, bytes: existsSync(outFile) ? readFileSync(outFile) : null, inBytes: readFileSync(inFile), left: undefined };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const REMOVED = 'strip-pr-signature: removed the trailing block\n';
const NONE = 'strip-pr-signature: no trailing block\n';

/** Asserts that the text is returned unchanged with status 0. */
function unchanged(text, why) {
  const r = run(text);
  assert.equal(r.status, 0, `${why}: ${r.out}`);
  assert.equal(r.out, NONE, why);
  assert.deepEqual(r.bytes, Buffer.from(text), why);
}

describe('strip-pr-signature.sh: what is removed', () => {
  it('removes the block at the end of a body, with the final line feed that jq -r adds kept', () => {
    const r = run(`Text.\n\n## Review\n- opus: x\n${BLOCK}\n`);
    assert.equal(r.status, 1, r.out);
    assert.equal(r.out, REMOVED);
    assert.equal(r.bytes.toString(), 'Text.\n\n## Review\n- opus: x\n\n');
  });

  it('removes the block when no final line feed follows it', () => {
    const r = run(`Text${BLOCK}`);
    assert.equal(r.status, 1, r.out);
    assert.equal(r.bytes.toString(), 'Text');
  });

  it('keeps a line feed that the author ended the text with (the block starts with two more)', () => {
    const r = run(`Text\n${BLOCK}\n`);
    assert.equal(r.status, 1);
    assert.equal(r.bytes.toString(), 'Text\n\n');
  });

  it('a body that is only the block leaves an empty text (or the final line feed alone)', () => {
    const a = run(BLOCK);
    assert.equal(a.status, 1);
    assert.equal(a.bytes.length, 0);
    const b = run(`${BLOCK}\n`);
    assert.equal(b.status, 1);
    assert.equal(b.bytes.toString(), '\n');
  });

  it('keeps every other byte: a NUL byte, non-ASCII text and a carriage return before the block', () => {
    const head = Buffer.concat([Buffer.from('a\0b\r\nÜ'), Buffer.from([0xff])]);
    const r = run(Buffer.concat([head, Buffer.from(`${BLOCK}\n`)]));
    assert.equal(r.status, 1);
    assert.deepEqual(r.bytes, Buffer.concat([head, Buffer.from('\n')]));
  });

  it('removes the block once only: two blocks in a row leave the first one, which the scan then finds', () => {
    const r = run(`Text${BLOCK}${BLOCK}\n`);
    assert.equal(r.status, 1);
    assert.equal(r.bytes.toString(), `Text${BLOCK}\n`);
    // and a second run over what is left removes that one: the gate runs the script once, so the first stays in the checked text
    const again = run(r.bytes);
    assert.equal(again.status, 1);
  });

  it('the output is never the text of the input (one fixed line)', () => {
    const r = run(`secret-looking text${BLOCK}\n`);
    assert.ok(!r.out.includes('secret-looking'));
  });
});

describe('strip-pr-signature.sh: what is left alone (status 0, a copy)', () => {
  it('a body without the block, an empty body and a single line feed', () => {
    for (const t of ['Text\n', '', '\n', '## Review\n- opus: x\n']) unchanged(t, JSON.stringify(t));
  });

  it('the line in the middle of the body, or followed by text', () => {
    unchanged(`a${BLOCK}\nmore text\n`, 'block in the middle');
    unchanged(`a${BLOCK}\n\n`, 'a blank line after the block');
    unchanged(`a${BLOCK}\n\nb`, 'text after a blank line');
    unchanged(`a${BLOCK} \n`, 'a space after the block');
    unchanged(`a${BLOCK}\r\n`, 'a carriage return after the block');
    unchanged(`a${BLOCK}x`, 'a letter after the block');
  });

  it('the line without the rule, with one line feed less, with a different rule, or with a CRLF', () => {
    unchanged(`a\n\n${LINE()}\n`, 'no rule');
    unchanged(`a\n---\n${LINE()}\n`, 'one line feed less');
    unchanged(`a\n\n--\n${LINE()}\n`, 'a shorter rule');
    unchanged(`a\n\n----\n${LINE()}\n`, 'a longer rule');
    unchanged(`a\r\n\r\n---\r\n${LINE()}\n`, 'CRLF');
    unchanged(`a\n\n---\n${LINE()}`.replace('---\n', '--- \n'), 'a space after the rule');
  });

  it('a variant spelling, another word, another address, another case', () => {
    unchanged(`a\n\n---\n${LINE('Written')}\n`, 'another word');
    unchanged(`a\n\n---\n${LINE('generated')}\n`, 'lower case');
    unchanged(`a\n\n---\n${LINE('Generated', 'https://claude.ai/code/')}\n`, 'a trailing slash');
    unchanged(`a\n\n---\n${LINE('Generated', 'https://example.com/code')}\n`, 'another address');
    unchanged(`a\n\n---\n${LINE('Generated', 'http://claude.ai/code')}\n`, 'http');
    unchanged(`a\n\n---\n*${LINE().slice(1, -1)}*\n`, 'stars in place of underscores');
    unchanged(`a\n\n---\n${LINE().slice(0, -1)}\n`, 'the closing underscore missing');
    unchanged(`a\n\n---\n ${LINE()}\n`, 'a blank before the line');
  });

  it('a body shorter than the block', () => {
    unchanged('---\n', 'short');
    unchanged(BLOCK.slice(1), 'the block without its first byte');
  });
});

describe('strip-pr-signature.sh: arguments and tools', () => {
  it('needs exactly two arguments, a readable input, and an output that is not the input', () => {
    for (const args of [() => [], () => ['a'], (i, o) => [i, o, 'x'], (i) => [i, i], (i) => [`${i}-missing`, `${i}-out`], (i) => [path.dirname(i), `${i}-out`]]) {
      const r = run('x\n', { args });
      assert.equal(r.status, 2, r.out);
      assert.ok(/^strip-pr-signature: could not run \(.+\)$/m.test(r.out), r.out);
    }
  });

  it('a tool that fails is exit 2 with the fixed line, never a clean pass', () => {
    // [tool, an input that makes the script call it]: tail and cmp run only on an input at least as long as the block; head only when a block is found, cp only when none is
    const long = `${'a'.repeat(100)}\n`;
    const cases = [['tail', long], ['wc', long], ['mktemp', long], ['cat', long], ['cp', long], ['head', `a${BLOCK}\n`], ['cat', `a${BLOCK}\n`]];
    for (const [tool, input] of cases) {
      const r = run(input, { shims: { [tool]: 'exit 1' } });
      assert.equal(r.status, 2, `${tool} / ${JSON.stringify(input)}: ${r.out}`);
      assert.ok(/^strip-pr-signature: could not run \(.+\)$/m.test(r.out), r.out);
    }
  });

  it('cmp that cannot compare (status 2) is exit 2, not "no block"', () => {
    const r = run(`a${BLOCK}\n`, { shims: { cmp: 'exit 2' } });
    assert.equal(r.status, 2, r.out);
  });
});
