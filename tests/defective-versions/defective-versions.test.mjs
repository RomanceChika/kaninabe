/**
 * Document test of the ledger of defective versions (development-flow.md, "欠陥のある版の台帳").
 *
 * `defective-versions.tsv` at the repository root lists the versions a product must not pin: a header line
 * `version<TAB>fixed_in<TAB>reason`, then one line per version with exactly three fields. `version` and `fixed_in` have the form of
 * a version the tag workflow accepts (a pre-release part included), `fixed_in` is newer than `version` in semantic version order, `reason` is one non-empty line, and no version appears
 * twice. The check is a pure function over the text, so the same function runs on this repository's file and on small texts that
 * must fail.
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../../defective-versions.tsv', import.meta.url));
const HEADER = 'version\tfixed_in\treason';
// The form the tag workflow (.github/workflows/tag.yml) accepts for package.json's version.
const VERSION = /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.]+)?$/;

/**
 * Orders two versions as semantic versioning does: the numeric core first; then a version with a pre-release part is older than
 * the same core without one; then the pre-release identifiers one by one, a numeric identifier by its number and before any
 * alphanumeric one, an alphanumeric one by ASCII order, and a shorter list before a longer one that it begins.
 */
function compareVersions(a, b) {
  const [coreA, preA] = splitVersion(a);
  const [coreB, preB] = splitVersion(b);
  for (let i = 0; i < 3; i += 1) if (coreA[i] !== coreB[i]) return coreA[i] - coreB[i];
  if (preA === null || preB === null) return preA === preB ? 0 : preA === null ? 1 : -1;
  for (let i = 0; i < Math.min(preA.length, preB.length); i += 1) {
    const order = compareIdentifiers(preA[i], preB[i]);
    if (order !== 0) return order;
  }
  return preA.length - preB.length;
}

/** The numeric core and the pre-release identifiers (null without a pre-release part) of a version. */
function splitVersion(v) {
  const dash = v.indexOf('-');
  const core = (dash < 0 ? v : v.slice(0, dash)).split('.').map(Number);
  return [core, dash < 0 ? null : v.slice(dash + 1).split('.')];
}

/** Orders two pre-release identifiers. */
function compareIdentifiers(x, y) {
  const nx = /^[0-9]+$/.test(x);
  const ny = /^[0-9]+$/.test(y);
  if (nx && ny) return Number(x) - Number(y);
  if (nx !== ny) return nx ? -1 : 1;
  return x < y ? -1 : x > y ? 1 : 0;
}

/** Returns the problems of a ledger text (empty when it holds). */
function checkDefectiveVersions(text) {
  const problems = [];
  if (!text.endsWith('\n')) problems.push('the file must end with a line feed');
  if (text.includes('\r')) problems.push('no carriage return');
  const lines = text.replace(/\n$/, '').split('\n');
  if (lines[0] !== HEADER) problems.push(`the first line must be the header "${HEADER.replaceAll('\t', '<TAB>')}"`);
  const seen = new Set();
  lines.slice(1).forEach((line, i) => {
    const at = `line ${i + 2}`;
    const fields = line.split('\t');
    if (fields.length !== 3) {
      problems.push(`${at}: must have 3 tab-separated fields, has ${fields.length}`);
      return;
    }
    const [version, fixedIn, reason] = fields;
    if (!VERSION.test(version)) problems.push(`${at}: version "${version}" is not a version`);
    if (!VERSION.test(fixedIn)) problems.push(`${at}: fixed_in "${fixedIn}" is not a version`);
    if (VERSION.test(version) && VERSION.test(fixedIn) && compareVersions(fixedIn, version) <= 0) problems.push(`${at}: fixed_in ${fixedIn} is not newer than ${version}`);
    if (reason.trim() === '') problems.push(`${at}: reason is empty`);
    if (seen.has(version)) problems.push(`${at}: duplicate version ${version}`);
    seen.add(version);
  });
  return problems;
}

describe("this repository's ledger of defective versions", () => {
  it('holds its form', () => {
    assert.deepEqual(checkDefectiveVersions(readFileSync(FILE, 'utf8')), []);
  });
});

describe('the check refuses a broken ledger', () => {
  const good = `${HEADER}\n0.1.15\t0.1.16\tr\n`;
  const fails = (text, pattern) => assert.match(checkDefectiveVersions(text).join('\n'), pattern);

  it('passes a ledger that holds, and one with only the header', () => {
    assert.deepEqual(checkDefectiveVersions(good), []);
    assert.deepEqual(checkDefectiveVersions(`${HEADER}\n`), []);
    assert.deepEqual(checkDefectiveVersions(`${HEADER}\n1.0.0-rc.1\t1.0.0\tr\n`), []);
    assert.deepEqual(checkDefectiveVersions(`${HEADER}\n1.0.0-rc.1\t1.0.0-rc.2\tr\n`), []);
    assert.deepEqual(checkDefectiveVersions(`${HEADER}\n1.0.0-rc.9\t1.0.0-rc.10\tr\n`), []);
    assert.deepEqual(checkDefectiveVersions(`${HEADER}\n1.0.0-1\t1.0.0-rc\tr\n`), []);
    assert.deepEqual(checkDefectiveVersions(`${HEADER}\n1.0.0-rc\t1.0.0-rc.1\tr\n`), []);
  });
  it('refuses a missing or different header', () => {
    fails('0.1.15\t0.1.16\tr\n', /first line must be the header/);
    fails('version\tfixed\treason\n0.1.15\t0.1.16\tr\n', /first line must be the header/);
  });
  it('refuses a line without exactly three fields', () => {
    fails(`${HEADER}\n0.1.15\t0.1.16\n`, /must have 3 tab-separated fields, has 2/);
    fails(`${HEADER}\n0.1.15\t0.1.16\tr\tx\n`, /must have 3 tab-separated fields, has 4/);
  });
  it('refuses a version or fixed_in that is not a version', () => {
    fails(`${HEADER}\nv0.1.15\t0.1.16\tr\n`, /version "v0\.1\.15" is not a version/);
    fails(`${HEADER}\n0.1.15\t0.1\tr\n`, /fixed_in "0\.1" is not a version/);
  });
  it('refuses a fixed_in that is not newer than the version', () => {
    fails(`${HEADER}\n0.1.15\t0.1.15\tr\n`, /is not newer than/);
    fails(`${HEADER}\n0.1.15\t0.1.9\tr\n`, /is not newer than/);
    fails(`${HEADER}\n1.0.0\t1.0.0-rc.1\tr\n`, /is not newer than/);
    fails(`${HEADER}\n1.0.0-rc.2\t1.0.0-rc.1\tr\n`, /is not newer than/);
    fails(`${HEADER}\n1.0.0-rc.1\t1.0.0-rc.1\tr\n`, /is not newer than/);
    fails(`${HEADER}\n1.0.0-rc.10\t1.0.0-rc.9\tr\n`, /is not newer than/);
    fails(`${HEADER}\n1.0.0-rc\t1.0.0-1\tr\n`, /is not newer than/);
  });
  it('refuses an empty reason, a duplicate version, a missing last line feed and a carriage return', () => {
    fails(`${HEADER}\n0.1.15\t0.1.16\t \n`, /reason is empty/);
    fails(`${good}0.1.15\t0.1.18\tr\n`, /duplicate version 0\.1\.15/);
    fails(good.slice(0, -1), /must end with a line feed/);
    fails(good.replace('\n', '\r\n'), /no carriage return/);
  });
});
