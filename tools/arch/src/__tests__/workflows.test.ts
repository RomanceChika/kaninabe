import { describe, expect, it } from "vitest";
import { main } from "../main.ts";
import type { Io } from "../main.ts";
import { judgeWorkflows } from "../workflows.ts";
import { parseYaml } from "../yaml-subset.ts";
import type { Node } from "../yaml-subset.ts";

const DIR = ".github/workflows/";
const KEY = "continue-on-error";
const jobs = (body: string): string => `on: push\njobs:\n${body}`;
/** A workflow whose one job gets the `job` lines and whose one step gets the `step` lines. */
const wf = (job: string, step: string): string => jobs(`  a:\n    runs-on: x\n${job}    steps:\n      - run: |\n          echo\n${step}`);
const CLEAN = wf("    timeout-minutes: 5\n", "        timeout-minutes: 5\n");

const judge = (files: Record<string, string>, gone: string[] = []): string[] =>
  judgeWorkflows([...Object.keys(files), ...gone], (p) => files[p]).findings.map((f) => `${f.rule} ${f.path}`).sort();
const rules = (text: string): string[] => judge({ [`${DIR}a.yml`]: text }).map((x) => x.split(" ")[0] as string);
const plain = (n: Node): unknown => (n instanceof Map ? Object.fromEntries([...n].map(([k, v]) => [k, plain(v)])) : Array.isArray(n) ? n.map(plain) : n);

describe("arch check-workflows: a job or a step with the key is named", () => {
  const named: Record<string, string> = {
    "job.yml": wf(`    ${KEY}: true\n`, ""),
    "step.yml": wf("", `        ${KEY}: false\n`),
    "first.yml": wf("", `      - ${KEY}: true\n        run: echo\n`),
    "ext.yaml": wf(`    ${KEY}: true\n`, ""),
    "sub/deep.yml": wf(`    ${KEY}: true\n`, ""),
    "middle-job.yml": jobs(["a", "b", "c"].map((j) => `  ${j}:\n    runs-on: x\n${j === "b" ? `    ${KEY}: true\n` : ""}`).join("")),
    "middle-step.yml": jobs(`  a:\n    steps:\n${["x", "y", "z"].map((s) => `      - run: ${s}\n${s === "y" ? `        ${KEY}: true\n` : ""}`).join("")}`),
  };
  it("names each file once, whatever the value, the extension or the folder", () => {
    const files = Object.fromEntries(Object.entries({ ...named, "ok.yml": CLEAN }).map(([k, v]) => [DIR + k, v]));
    expect(judge(files)).toEqual(Object.keys(named).map((k) => `workflow-continue-on-error ${DIR}${k}`).sort());
  });
  it("control: the same files without the key are not named, and other extensions are not read", () => {
    expect(judge({ [`${DIR}ok.yml`]: CLEAN, [`${DIR}ok.yaml`]: CLEAN })).toEqual([]);
    const paths = [`${DIR}a.txt`, `${DIR}a.yml.bak`, ".github/a.yml", `x/${DIR}a.yml`];
    expect(judgeWorkflows(paths, () => named["job.yml"])).toEqual({ files: 0, findings: [] });
  });
  it("control: the word in comments, a run body, another key or a value is not the key", () => {
    const text = `# ${KEY}: true\n` + wf(`    env:\n      ${KEY}: true\n`, `        name: ${KEY} # ${KEY}: true\n        with:\n          ${KEY}: true\n`);
    expect(rules(text.replace("echo", `${KEY}: true`))).toEqual([]);
  });
});

describe("arch check-workflows: other ways of writing the key", () => {
  const step = (line: string): string => wf("", line);
  const rows: Record<string, string> = {
    "a space before the colon": step(`        ${KEY} : true\n`),
    "extra spaces after the dash": step(`      -   ${KEY}: true\n          run: echo\n`),
    quoted: step(`        "${KEY}": true\n`),
    escape: step('        "continue-on\\u002derror": true\n'),
    "a job that calls a workflow": jobs(`  a:\n    uses: ./x.yml\n    ${KEY}: true\n`),
    "sequence at the indentation of its key": jobs(`  a:\n    steps:\n    - run: echo\n      ${KEY}: true\n`),
    "CRLF lines": step(`        ${KEY}: true\n`).replace(/\n/g, "\r\n"),
  };
  it.each(Object.entries(rows))("names %s", (_name, text) => {
    expect(rules(text)).toEqual(["workflow-continue-on-error"]);
  });
});

describe("arch check-workflows: a key written in a form the check may not read is not passed", () => {
  const step = (line: string): string => wf("", line);
  const rows: Record<string, string> = {
    "an anchor before the key": step(`        &k ${KEY}: true\n`),
    "a tag before the key": step(`        !!str ${KEY}: true\n`),
    "an explicit key": step(`        ? ${KEY}\n        : true\n`),
    "a flow step": step(`      - {run: echo, ${KEY}: true}\n`),
    "a flow step with a hash in a quoted value": step(`      - {name: 'a # b', ${KEY}: true, run: echo}\n`),
    "an explicit key in a flow step": step(`      - {run: echo, ? ${KEY} : true}\n`),
    "a tag before the key in a flow step": step(`      - {run: echo, !!str ${KEY}: true}\n`),
    "an anchor before the key in a flow step": step(`      - {run: echo, &k ${KEY}: true}\n`),
    "a flow job": jobs(`  a: {runs-on: x, ? ${KEY} : true}\n`),
    "a flow jobs": `on: push\njobs: {a: {runs-on: x, &k ${KEY}: true}}\n`,
    "a flow sequence of steps": jobs(`  a:\n    steps: [{run: echo, &k ${KEY}: true}]\n`),
    "a line break that YAML 1.1 reads": step(`        name: x # y\u0085        ${KEY}: true\n`),
    "a lone CR as the line break": step(`# c\r        ${KEY}: true\n`),
    "a second document with the key in a job": `${CLEAN}---\n${wf(`    ${KEY}: true\n`, "")}`,
    "a second document with the key in a step": `${CLEAN}---\n${wf("", `        ${KEY}: true\n`)}`,
  };
  it.each(Object.entries(rows))("names %s with one of the two rules", (_name, text) => {
    expect(rules(text)).toHaveLength(1);
  });
});

describe("arch check-workflows: a file that is not read to the end is named as unreadable", () => {
  /** The passing workflow with one more line in its job, so a row is red for the line it names and for nothing else. */
  const inJob = (x: string): string => wf(`    timeout-minutes: 5\n${x}`, "        timeout-minutes: 5\n");
  const rows: Record<string, string> = {
    "unterminated quote": inJob('    name: "x\n'),
    "colon in a plain value": inJob("    name: a: b\n"),
    "tab in the indentation": inJob("\tname: x\n"),
    "flow mapping": inJob("    env: {k: v}\n"),
    "flow mapping with an explicit key": inJob("    env: {? k : v}\n"),
    "flow job": jobs("  a: {runs-on: x}\n"),
    "flow sequence of mappings": inJob("    needs: [{a: b}]\n"),
    "flow sequence in a flow sequence": inJob("    needs: [[x]]\n"),
    "flow sequence with a pair": inJob("    needs: [a: b]\n"),
    "flow sequence with a colon": inJob("    needs: [http://x]\n"),
    "flow sequence with a hash": inJob("    needs: [a#b]\n"),
    "flow sequence with two commas": inJob("    needs: [x,,y]\n"),
    "block scalar body shallower than its first line": inJob("    name: |\n        x\n      y\n"),
    "block scalar whose first blank line is deeper than the body": inJob("    name: |\n          \n      x\n"),
    "block scalar header with a digit": inJob("    name: |1\n      x\n"),
    "block scalar whose body is shallower than its digit": inJob("    name: |9\n      x\n"),
    "an anchor and an alias": inJob("    env: &a\n      A: x\n    with: *a\n"),
    "an anchor defined twice, the inner one holds the key": `${jobs("  a:\n    steps:\n      - *a\n")}defs:\n  x: &a\n    run: echo\n    env: &a\n      ${KEY}: true\n`,
    "an alias to its own ancestor": inJob("    env: &a\n      A: *a\n"),
    "an anchor name with a bracket": inJob("    name: &a]b x\n"),
    "an anchor name with a comma": inJob("    name: &a,b x\n"),
    "a quoted merge key beside a real one": inJob('    "<<": *x\n    <<: *y\n'),
    "a merge key": inJob("    <<: x\n"),
    "a quoted merge key": inJob('    "<<": x\n'),
    "a merge key written with an escape": inJob('    "\\x3c<": x\n'),
    "a single-quoted merge key twice": inJob("    '<<': a\n    '<<': b\n"),
    "a document start that is indented": `  ---\n${CLEAN}`,
    "block scalar header with two signs": inJob("    name: |++\n      x\n"),
    "BOM at the start": `\uFEFF${CLEAN}`,
    "document end marker": `${CLEAN}...\n`,
    "complex key": inJob("    ? a\n    : b\n"),
    "duplicate key": inJob("    timeout-minutes: 6\n"),
    "unknown escape": inJob('    name: "\\q"\n'),
    "flow over two lines": inJob("    needs: [x,\n      y]\n"),
    "text after a flow": inJob("    needs: [x] y\n"),
    "plain scalar over two lines": inJob("    name: x\n      y\n"),
    "quoted line that is no key": inJob('    "x" y\n'),
    "line that is no entry": inJob("    - y\n"),
    "sequence indented too far": inJob("    needs:\n      - x\n        - y\n"),
    "a directive": `%YAML 1.2\n${CLEAN}`,
    "job that is no mapping": jobs("  a: x\n"),
    "step that is no mapping": jobs("  a:\n    steps:\n      - x\n"),
    "steps a mapping": jobs("  a:\n    steps:\n      run: x\n"),
    "no jobs": "on: push\n",
    "empty file": "",
    "text after a scalar document": "x\ny\n",
  };
  it.each(Object.entries(rows))("names %s", (_name, text) => {
    expect(rules(text)).toEqual(["workflow-unreadable"]);
  });
  const WORD = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_";
  const ASCII = Array.from({ length: 94 }, (_, i) => String.fromCharCode(33 + i)).filter((c) => c !== "#");
  /** For each printable ASCII character: the line that starts a value, a key or a flow item with it, and the characters that may. */
  const families: [string, (c: string) => string, string][] = [
    ["a plain value", (c) => `    name: ${c}x ${c}\n`, `${WORD}./$"'`],
    ["a key", (c) => `    ${c}x${c}: 1\n`, `${WORD}"'`],
    ["a flow item", (c) => `    needs: [${c}x${c}]\n`, `${WORD}./$"'`],
  ];
  const cases = families.flatMap(([what, line, ok]) => ASCII.map((c): [string, string, string, boolean] => [what, c, line(c), ok.includes(c)]));
  it.each(cases)("%s that starts with %s is read only when the character is on the list", (_what, _c, line, ok) => {
    expect(rules(inJob(line))).toEqual(ok ? [] : ["workflow-unreadable"]);
  });
  it.each(["\u0085", "\u2028", "\u2029", "\uFEFF", "\u3000", "\u00A0", "\0", "\f", "\v", "\t", "あ"])("a character that is not printable ASCII (%j) is not read, in a value, after a colon or in a comment", (ch) => {
    for (const line of [`    name: x${ch}y\n`, `    name:${ch}x\n`, `    # ${ch}\n`, `    name: "${ch}"\n`]) expect(rules(inJob(line))).toEqual(["workflow-unreadable"]);
  });
  it("control: the passing workflow, a job with only `uses:`, and the valid forms of the lines above are passed", () => {
    const valid = ['name: "x"', 'name: "a: b"', "name: x y", "needs: [x, 'y z',]", "needs: [dev]", "needs: []", "env: {}", "needs:\n      - x", "name: |\n      x\n        y\n"];
    expect([CLEAN, jobs("  a:\n    uses: ./x.yml\n"), ...valid.map((v) => inJob(`    ${v}\n`))].flatMap(rules)).toEqual([]);
  });
  it("says why, and does not hide a failure or print a line break", () => {
    const why = (text: string): string => judgeWorkflows([`${DIR}a.yml`], () => text).findings[0]?.message ?? "";
    expect(why(inJob("    name: x\u2028y\n"))).toMatch(/character/);
    expect(why(inJob('    "a\\nb": 1\n    "a\\nb": 2\n'))).toMatch(/duplicate key "a\\nb"\)$/);
  });
  it("names a tracked file that is not on disk, and still reads the others", () => {
    expect(judge({ [`${DIR}ok.yml`]: CLEAN }, [`${DIR}gone.yml`])).toEqual([`workflow-unreadable ${DIR}gone.yml`]);
  });
});

describe("the subset of YAML that the check reads", () => {
  it.each<[string, string, unknown]>([
    ["blocks and scalars", "---\n# c\na: 1 # d\nb:\n  - x\n  - y: z\n    w: v\n\nc:\n  d\n", { a: "1", b: ["x", { y: "z", w: "v" }], c: "d" }],
    ["block scalars (only where they end)", "a: |\n  x\n\n  # y\nb: >-\n  z\nc: d\n", { a: expect.any(String), b: expect.any(String), c: "d" }],
    ["a sequence at the key's indentation", "a:\n- x\n- - y\n  - z\nb:\n  -\n  - # n\n", { a: ["x", ["y", "z"]], b: ["", ""] }],
    ["quoted scalars", "a: 'it''s # no'\nb: \"t\\n\\\"q\\\" \\u0041\\x41\\U00000041\"\n\"c\":\n  d: e\n", { a: "it's # no", b: 't\n"q" AAA', c: { d: "e" } }],
    ["flow collections", "a: [x, 'y z', b c]\nb: {}\nc: [ x , ] # c\nd: []\n", { a: ["x", "y z", "b c"], b: {}, c: ["x"], d: [] }],
  ])("reads %s", (_name, text, want) => {
    expect(plain(parseYaml(text))).toEqual(want);
  });
});

describe("arch check-workflows: the command", () => {
  const run = (files: Record<string, string>): [number, string[]] => {
    const out: string[] = [];
    const io: Io = { tracked: () => Object.keys(files), read: (p) => files[p], write: () => undefined, out: (l) => void out.push(l) };
    return [main(["check-workflows"], io), out];
  };
  it("is green (exit 0) with a summary line", () => {
    expect(run({ [`${DIR}ok.yml`]: CLEAN })).toEqual([0, ["arch check-workflows: 0 finding(s) in 1 file(s)"]]);
  });
  it("prints a line per named file, then the summary, and exits 1", () => {
    const [code, out] = run({ [`${DIR}a.yml`]: wf(`    ${KEY}: true\n`, ""), [`${DIR}b.yml`]: "x: [\n" });
    expect([code, out.map((l) => l.split(":")[0])]).toEqual([1, [`workflow-continue-on-error ${DIR}a.yml`, `workflow-unreadable ${DIR}b.yml`, "arch check-workflows"]]);
    expect(out.at(-1)).toBe("arch check-workflows: 2 finding(s) in 2 file(s)");
  });
  it("names a file whose path holds a line break on one line, and counts it", () => {
    const [code, out] = run({ [`${DIR}a\nb.yml`]: wf(`    ${KEY}: true\n`, ""), [`${DIR}c\u2028d.yml`]: "x: [\n" });
    expect([code, out.map((l) => l.split(":")[0])]).toEqual([1, [`workflow-continue-on-error ${DIR}a\\u000ab.yml`, `workflow-unreadable ${DIR}c\\u2028d.yml`, "arch check-workflows"]]);
    expect(out.at(-1)).toBe("arch check-workflows: 2 finding(s) in 2 file(s)");
  });
  it("exits 2 and names no file when no workflow file is tracked", () => {
    expect(run({ "README.md": "x\n" })).toEqual([2, ["arch check-workflows: 0 finding(s) in 0 file(s)"]]);
  });
});
