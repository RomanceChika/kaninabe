/** Document test for ARCH-0004 and the standard and playbook that apply it. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (file) => readFileSync(path.join(root, file), 'utf8');
const isDir = (file) => statSync(path.join(root, file), { throwIfNoEntry: false })?.isDirectory();
const isFile = (file) => statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile();
const architecture = 'docs/rules/architecture/tooling/common/ARCH-0004-tools-structure.md';
const standard = 'docs/rules/process/common/tooling/standards/check-and-tool-structure.md';
const playbook = 'docs/rules/process/common/tooling/playbooks/add-check.md';
const documents = [architecture, standard, playbook];
// files that the documents name as the target form and that no generator writes yet (known-gaps)
const targetFiles = new Set(['CHECKS.md']);
const targetDirs = new Set(['shared/src/domain', 'shared/src/lib']);

describe('ARCH-0004 and the rules that apply it', () => {
  it('lists every program and shared, and only directories of tools that exist', () => {
    const dirs = readdirSync(path.join(root, 'tools'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    const text = read(architecture);
    const listed = /^- `tools\/gate\/`.*$/m.exec(text)?.[0] ?? '';
    const names = new Set(Array.from(listed.matchAll(/tools\/([\w.-]+)\//g), (m) => m[1]));
    const expected = ['shared', ...dirs.filter((d) => isFile(`tools/${d}/src/cli.ts`))].sort();
    assert.deepEqual([...names].sort(), expected);
    const segment = '[^\\s`\'"()\\[\\]{}|,;:<>*/、。「」（）]+';
    const pathPattern = new RegExp(`(?:(?<=^|[^\\w/])|(?<=(?:^|[^\\w.])\\.{1,2}/))tools/(${segment}(?:/${segment})*)(/)?`, 'g');
    for (const file of documents) {
      for (const m of read(file).matchAll(pathPattern)) {
        const name = m[2] ? m[1] : m[1].replace(/\.+$/, '');
        const full = `tools/${name}`;
        const exists = m[2] ? isDir(full) || targetDirs.has(name) : isDir(full) || isFile(full) || targetFiles.has(name) || targetDirs.has(name);
        assert.ok(exists, `${file}: unknown ${full}`);
      }
    }
  });

  it('resolves each cited check to a check row or an existing test file', () => {
    const ids = new Set(Array.from(read('tools/checks.table.ts').matchAll(/^\s*\{\s*id:\s*"([^"]+)"/gm), (m) => m[1]));
    for (const file of documents) {
      const checks = Array.from(read(file).matchAll(/\[検査:\s*([^\]]*)\]/g), (m) => m[1].trim());
      assert.ok(checks.length, file);
      assert.equal(read(file).split('[検査:').length - 1, checks.length, `${file}: a check mark is not closed`);
      for (const check of checks) {
        const test = /^(?:tools|tests)\/[\w./-]+\.test\.[cm]?[jt]s$/.test(check) && !check.includes('..') && isFile(check);
        assert.ok(ids.has(check) || test, `${file}: unknown check "${check}"`);
      }
    }
  });

  it('uses only the second-level headings of the template of its layer', () => {
    const h2 = (file) => Array.from(read(file).matchAll(/^ {0,3}##[ \t]+(.+?)[ \t]*$/gm), (m) => m[1].replace(/（任意）$/, '').trim());
    const template = new Map([
      [architecture, 'docs/rules/architecture/template.md'],
      [standard, 'docs/rules/process/common/tooling/standards/template.md'],
      [playbook, 'docs/rules/process/common/playbooks/template.md'],
    ]);
    for (const [file, tpl] of template) {
      const body = read(file).replace(/^---\n[\s\S]*?\n---\n/, '').split('\n');
      body.forEach((line, i) => {
        if (i > 0 && /^-{2,}[ \t]*$/.test(line) && body[i - 1].trim() && !body[i - 1].startsWith('|') && !/^[-*+]\s/.test(body[i - 1])) assert.fail(`${file}: a heading written with an underline is not read: line ${i + 1}`);
      });
      const allowed = new Set(h2(tpl));
      for (const heading of h2(file)) assert.ok(allowed.has(heading), `${file}: heading "${heading}" is not in ${tpl}`);
      const required = Array.from(read(tpl).matchAll(/^ {0,3}##[ \t]+(.+?)[ \t]*$/gm), (m) => m[1]).filter((h) => !h.endsWith('（任意）'));
      const present = new Set(h2(file));
      for (const heading of required) assert.ok(present.has(heading), `${file}: required heading "${heading}" of ${tpl} is missing`);
    }
  });

  for (const file of documents) {
    it(`has the front matter of its layer: ${file}`, () => {
      const front = /^---\n([\s\S]*?)\n---\n/.exec(read(file))?.[1];
      assert.ok(front);
      assert.match(front, file === architecture ? /^doc_type: architecture$/m : /^doc_type: process$/m);
      assert.match(front, /^scope: common$/m);
      assert.match(front, /^norms: \[[^\]\n]+\]$/m);
      assert.match(front, /^decisions: \[[^\]\n]+\]$/m);
      if (file === architecture) assert.match(front, /^id: ARCH-0004$/m);
      if (file === playbook) {
        for (const key of ['purpose', 'applies_when', 'read_first', 'steps', 'stop_conditions', 'record_in_pr']) {
          assert.ok(front.split('\n').some((line) => line.startsWith(key + ':')), key);
        }
      }
    });
  }
});
