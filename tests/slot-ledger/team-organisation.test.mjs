/**
 * Document test of the standard of the team organisation (docs/rules/process/common/standards/team-organisation.md).
 * Two rules, both read from text:
 *   roles   the roles that the table of the section 「役」 names are the slots of kind `role` of the slot ledger, no more, no fewer;
 *   neutral the standard names no model, no service, no app, no guard-read model and no actor block name that `bindings.yaml` binds (who takes a role is the business of the bindings).
 * The checks are pure functions over text, so the same functions run on the real files and on small inputs that must fail.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => readFileSync(`${root}${file}`, 'utf8');
const STANDARD = 'docs/rules/process/common/standards/team-organisation.md';

/** The slots of kind `role` of the ledger: the rows of the table whose second cell is `role`. */
const ledgerRoles = (ledger) => ledger.split('\n')
  .map((line) => line.split('|').map((cell) => cell.trim()))
  .filter((cells) => cells.length > 3 && cells[0] === '' && cells[2] === 'role')
  .map((cells) => cells[1]);

/** The roles that the tables under the heading `### 役` (up to the next heading) name in their first column (`a・b` names two). */
const standardRoles = (standard) => {
  const lines = standard.split('\n');
  const start = lines.findIndex((line) => line === '### 役');
  if (start < 0) return [];
  const rows = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('#')) break;
    if (line.startsWith('|')) rows.push(line.split('|')[1].trim());
  }
  return rows.slice(2).flatMap((cell) => cell.split('・'));
};

const KEY = /^\s+(?:model|service|app|guard_read_model):/;
const VALUE = /^\s+(?:model|service|app|guard_read_model):\s*(?:"([^"]+)"|'([^']+)'|([^\s#"'>|&*!][^\s#]*))/;
/** The lines that name a model, a service, an app or a guard-read model and give no value that the word list can read (a word in double quotes, in single quotes or bare). */
const unreadValues = (bindings) => bindings.split('\n').filter((line) => KEY.test(line) && !VALUE.test(line));

/** The words that `bindings.yaml` binds: the values of `model:`, `service:`, `app:` and `guard_read_model:`, the names of the actor blocks, and their pieces of four letters or more. */
const boundWords = (bindings) => {
  const words = new Set();
  for (const line of bindings.split('\n')) {
    const value = VALUE.exec(line);
    const block = /^actor-([a-z0-9-]+):/.exec(line);
    for (const word of [value?.[1] ?? value?.[2] ?? value?.[3], block?.[1]]) {
      if (word === undefined) continue;
      words.add(word.toLowerCase());
      for (const piece of word.toLowerCase().split(/[-.]/)) if (/^[a-z]{4,}$/.test(piece)) words.add(piece);
    }
  }
  return [...words].sort();
};

/** The bound words that the text names (as whole words, any case). */
const namedWords = (text, words) => words.filter((word) => new RegExp(`(^|[^a-z0-9])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`, 'i').test(text));

const sameSet = (a, b) => JSON.stringify([...new Set(a)].sort()) === JSON.stringify([...new Set(b)].sort()) && new Set(a).size === a.length;

describe('team-organisation', () => {
  it('roles: the real standard names the roles of the ledger', () => {
    assert.ok(ledgerRoles(read('docs/rules/process/common/slot-ledger.md')).length >= 6);
    assert.ok(sameSet(standardRoles(read(STANDARD)), ledgerRoles(read('docs/rules/process/common/slot-ledger.md'))));
  });
  it('neutral: the real standard names no bound model, service, app, guard-read model or actor block name', () => {
    const words = boundWords(read('bindings.yaml'));
    assert.ok(words.length > 0);
    assert.deepEqual(unreadValues(read('bindings.yaml')), []);
    assert.deepEqual(namedWords(read(STANDARD), words), []);
  });

  const ledger = '| slot | kind |\n|---|---|\n| planner | role | agent |\n| casts | table | gate |\n| owner | role | agent |\n';
  const standard = (rows) => `### 役\n\n| 役 | x |\n|---|---|\n${rows}\n### 次\n`;
  it('roles: a role missing, an extra role, a role named twice, no heading', () => {
    assert.deepEqual(ledgerRoles(ledger), ['planner', 'owner']);
    assert.ok(sameSet(standardRoles(standard('| planner | a |\n| owner | b |\n')), ledgerRoles(ledger)));
    assert.ok(!sameSet(standardRoles(standard('| planner | a |\n')), ledgerRoles(ledger)));
    assert.ok(!sameSet(standardRoles(standard('| planner | a |\n| owner | b |\n| coordinator | c |\n')), ledgerRoles(ledger)));
    assert.ok(!sameSet(standardRoles(standard('| planner | a |\n| planner | a |\n| owner | b |\n')), ledgerRoles(ledger)));
    assert.deepEqual(standardRoles('| planner | a |\n'), []);
  });
  it('roles: a cell of two roles names both', () => {
    assert.deepEqual(standardRoles(standard('| reviewer-a・reviewer-b | a |\n')), ['reviewer-a', 'reviewer-b']);
  });
  it('neutral: a guard_read_model value is read; a bare value is read; a key with no readable value is reported; a word with a regular-expression character is matched as text', () => {
    assert.deepEqual(boundWords('actor-x:\n  model: opus\n  service: "anthropic"\n'), ['anthropic', 'opus', 'x']);
    assert.deepEqual(unreadValues('actor-x:\n  model: opus\n  service:\n  app: ""\n'), ['  service:', '  app: ""']);
    assert.deepEqual(boundWords("actor-x:\n  model: 'opus'\n"), ['opus', 'x']);
    assert.deepEqual(boundWords('service-y:\n  guard_read_model: "zeta"\n'), ['zeta']);
    assert.deepEqual(unreadValues("actor-x:\n  model: >\n  service: |\n  app: &a\n"), ['  model: >', '  service: |', '  app: &a']);
    assert.deepEqual(namedWords('a+b and aXb', ['a+b']), ['a+b']);
  });
  it('neutral: a bound word in any case and in the middle of a sentence; not a word that only contains one', () => {
    const bindings = 'actor-astra-cli:\n  service: "openai-cli"\n  model: "gpt-6.3-astra"\n  app: "x"\n';
    const words = boundWords(bindings);
    assert.deepEqual(words, ['astra', 'astra-cli', 'gpt-6.3-astra', 'openai', 'openai-cli', 'x']);
    assert.deepEqual(namedWords('use ASTRA here', words), ['astra']);
    assert.deepEqual(namedWords('the gpt-6.3-astra model', words), ['astra', 'gpt-6.3-astra']);
    assert.deepEqual(namedWords('astrate and openaix', words), []);
  });
});
