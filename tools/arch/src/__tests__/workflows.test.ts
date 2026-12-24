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
    "a tab after the colon": step(`        ${KEY}:\ttrue\n`),
    "extra spaces after the dash": step(`      -   ${KEY}: true\n          run: echo\n`),
    quoted: step(`        "${KEY}": true\n`),
    flow: step(`      - {run: echo, ${KEY}: true}\n`),
    "flow with a hash in a quoted value": step(`      - {name: 'a # b', ${KEY}: true, run: echo}\n`),
    escape: step('        "continue-on\\u002derror": true\n'),
    alias: `on: push\ndefs:\n  x:\n    - &s\n      run: echo\n      ${KEY}: true\njobs:\n  a:\n    steps:\n      - *s\n`,
    "a job that calls a workflow": jobs(`  a:\n    uses: ./x.yml\n    ${KEY}: true\n`),
    merge: `on: push\ndefs: &c\n  ${KEY}: true\njobs:\n  a:\n    <<: *c\n    steps:\n      - run: echo\n`,
    "sequence at the indentation of its key": jobs(`  a:\n    steps:\n    - run: echo\n      ${KEY}: true\n`),
    "CRLF lines": step(`        ${KEY}: true\n`).replace(/\n/g, "\r\n"),
  };
  it.each(Object.entries(rows))("names %s", (_name, text) => {
    expect(rules(text)).toEqual(["workflow-continue-on-error"]);
  });
});

describe("arch check-workflows: a file that is not read to the end is named as unreadable", () => {
  const rows: Record<string, string> = {
    "unterminated quote": jobs('  a:\n    name: "x\n'),
    "colon in a plain value": jobs("  a:\n    name: a: b\n"),
    "tab in the indentation": jobs("  a:\n\truns-on: x\n"),
    tag: jobs("  a: !!map\n    runs-on: x\n"),
    "complex key": jobs("  ? a\n  : b\n"),
    "anchor with a key": jobs("  &a b: c\n"),
    "duplicate key": jobs("  a:\n    runs-on: x\n    runs-on: y\n"),
    "unknown alias": jobs("  a: *nope\n"),
    "bad alias in a flow": jobs("  a: [*]\n"),
    "unknown escape": jobs('  a:\n    name: "\\q"\n'),
    "flow over two lines": jobs("  a:\n    runs-on: [x,\n      y]\n"),
    "flow key that is a sequence": jobs("  a: {[x]: y}\n"),
    "text after a flow": jobs("  a: [x] y\n"),
    "plain scalar over two lines": jobs("  a:\n    name: x\n      y\n"),
    "quoted scalar followed by text": jobs('  a:\n    "x" y\n'),
    "line that is no entry": jobs("  a:\n    runs-on: x\n    - y\n"),
    "sequence indented too far": jobs("  a:\n    steps:\n      - x\n        - y\n"),
    "merge of a scalar": jobs("  a:\n    <<: x\n"),
    "no jobs": "on: push\n",
    "empty file": "",
    "steps a mapping": jobs("  a:\n    steps:\n      run: x\n"),
    "text after a scalar document": "x\ny\n",
  };
  it.each(Object.entries(rows))("names %s", (_name, text) => {
    expect(rules(text)).toEqual(["workflow-unreadable"]);
  });
  it("names a tracked file that is not on disk, and still reads the others", () => {
    expect(judge({ [`${DIR}ok.yml`]: CLEAN }, [`${DIR}gone.yml`])).toEqual([`workflow-unreadable ${DIR}gone.yml`]);
  });
});

describe("the subset of YAML that the check reads", () => {
  it.each<[string, string, unknown]>([
    ["blocks and scalars", "---\n# c\na: 1 # d\nb:\n  - x\n  - y: z\n    w: v\n\nc:\n  d\n", { a: "1", b: ["x", { y: "z", w: "v" }], c: "d" }],
    ["block scalars", "a: |\n  x\n\n  # y\nb: >-\n  z\nc: d\n", { a: "x\n\n# y", b: "z", c: "d" }],
    ["a sequence at the key's indentation", "a:\n- x\n- - y\n  - z\nb:\n  -\n  - # n\n", { a: ["x", ["y", "z"]], b: ["", ""] }],
    ["quoted scalars", "a: 'it''s # no'\nb: \"t\\n\\\"q\\\" \\u0041\\x41\\U00000041\"\n\"c\":\n  d: e\n", { a: "it's # no", b: 't\n"q" AAA', c: { d: "e" } }],
    ["flow collections", "a: [x, 'y z', {k: v, w}, []]\nb: {}\nc: [ x , ] # c\n", { a: ["x", "y z", { k: "v", w: "" }, []], b: {}, c: ["x"] }],
    ["anchors, aliases and merge keys", "d: &d {a: 1, b: 2}\ne:\n  <<: *d\n  b: 3\nf:\n  <<: [*d]\ng: &g x\nh: *g\n", { d: { a: "1", b: "2" }, e: { b: "3", a: "1" }, f: { a: "1", b: "2" }, g: "x", h: "x" }],
    ["a scalar document", "x y\n", "x y"],
  ])("reads %s", (_name, text, want) => {
    expect(plain(parseYaml(text))).toEqual(want);
  });
});

describe("arch check-workflows: the command", () => {
  const fake = (files: Record<string, string>): { io: Io; out: string[] } => {
    const out: string[] = [];
    return { io: { tracked: () => Object.keys(files), read: (p) => files[p], write: () => undefined, out: (l) => void out.push(l) }, out };
  };
  it("is green (exit 0) with a summary line", () => {
    const f = fake({ [`${DIR}ok.yml`]: CLEAN });
    expect(main(["check-workflows"], f.io)).toBe(0);
    expect(f.out).toEqual(["arch check-workflows: 0 finding(s) in 1 file(s)"]);
  });
  it("prints a line per named file, then the summary, and exits 1", () => {
    const f = fake({ [`${DIR}a.yml`]: wf(`    ${KEY}: true\n`, ""), [`${DIR}b.yml`]: "x: [\n" });
    expect(main(["check-workflows"], f.io)).toBe(1);
    expect(f.out.map((l) => l.split(":")[0])).toEqual([`workflow-continue-on-error ${DIR}a.yml`, `workflow-unreadable ${DIR}b.yml`, "arch check-workflows"]);
    expect(f.out.at(-1)).toBe("arch check-workflows: 2 finding(s) in 2 file(s)");
  });
  it("exits 2 and names no file when no workflow file is tracked", () => {
    const f = fake({ "README.md": "x\n" });
    expect(main(["check-workflows"], f.io)).toBe(2);
    expect(f.out).toEqual(["arch check-workflows: 0 finding(s) in 0 file(s)"]);
  });
});
