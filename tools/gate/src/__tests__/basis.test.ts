import { describe, expect, it } from "vitest";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { parseBasisPaths } from "../../../shared/src/basis-paths.ts";
import type { Io } from "../main.ts";
import { basisRuleIds, basisRules } from "../basis.ts";
import { factsSchema } from "../facts.ts";
import { main } from "../main.ts";
import { H, MARKER, RECORD_PATH, FINDING, architecture, baseFiles, basisA, brief, briefA, facts, fake, fullA, rec } from "./support.ts";
import type { Raw } from "./support.ts";

const REAL = readRoot("basis-paths.tsv");
const list = parseBasisPaths(REAL);
const WITHOUT_RECORDS = parseBasisPaths(REAL.split("\n").filter((l) => !l.startsWith("generated\trecords/*\t")).join("\n"));
const withLine = (cls: string, pattern: string): ReturnType<typeof parseBasisPaths> => parseBasisPaths(`${cls}\t${pattern}\twhy\n${REAL}`);
const sha8 = (n: number): string => H(n).slice(0, 8);

// ---- paths of the three kinds, and the flow builder ----
const t = (n: number): string => `tools/gate/src/__tests__/t${n}.test.ts`;
const s = (n: number): string => `tools/gate/src/s${n}.ts`;
const R = RECORD_PATH;
const TC = "packages/contract/src/__tests__/a.test.ts";
const SP = "packages/contract/SPEC.md";
const BK = "arch/v3/interfaces.md";
const b = (n: number): Raw => basisA(H(n));
const CONTRACT = { kind: "contract", place: "contract" };

type Version = readonly Raw[] | "bad" | null;
interface C {
  readonly paths: readonly string[];
  readonly v: Version;
}
const c = (paths: readonly string[], v: Version): C => ({ paths, v });
const flow = (commits: readonly C[], header: Raw = {}, over: Raw = {}): Raw =>
  facts(commits.map((x) => ({ paths: x.paths, record: x.v === null ? null : x.v === "bad" ? "{" : rec(x.v, header) })), over);
/** The commit `index` (from 1) is a merge: it has a second parent. */
const merged = (given: Raw, index: number): Raw => {
  const commits = (given.commits as { parents: string[] }[]).map((x, i) => (i === index - 1 ? { ...x, parents: [...x.parents, H(500)] } : x));
  return { ...given, commits };
};

interface Case {
  readonly name: string;
  readonly given: Raw;
  readonly expected: readonly string[];
  readonly silent?: readonly string[];
  readonly list?: ReturnType<typeof parseBasisPaths>;
}

const TWO_RED = [`basis-round ${sha8(2)}`, `basis-round ${sha8(1)}`];
const ALL_THREE = ["contract-basis packages/contract", `contract-basis ${SP}`, `contract-basis ${BK}`];
const GENERATED = parseBasisPaths(`generated\tout/*\twhy\n${REAL}`);

const cases: readonly Case[] = [
  {
    name: "baseline: a basis commit, its round, the implementation; a fix of the tests, its round, the implementation",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)]), c([R], [b(1), b(4)]), c([s(6)], [b(1), b(4)])]),
    expected: [],
    silent: ["merge-commit", "mixed-commit", "implementation-before-basis", "basis-round"],
  },
  // commit classes
  { name: "a commit that changes only the record path is neither a basis nor an implementation commit", given: flow([c([R], []), c([s(2)], [])]), expected: [], silent: ["implementation-before-basis"] },
  { name: "a commit that changes only a generated path is neither", given: flow([c(["out/x.json"], []), c([s(2)], [])]), list: GENERATED, expected: [] },
  { name: "a generated path beside a test path leaves a basis commit", given: flow([c([t(1), "out/x.json", R], []), c([s(2)], [])]), list: GENERATED, expected: TWO_RED },
  { name: "a generated path beside a source path leaves an implementation commit", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3), "out/x.json"], [b(1)])]), list: GENERATED, expected: [] },
  { name: "a commit with no path is neither", given: flow([c([], []), c([s(2)], [])]), expected: [] },
  { name: "the record path beside a source path is an implementation commit", given: flow([c([t(1)], null), c([s(2), R], [])]), expected: TWO_RED },
  { name: "the record path beside a test path is a basis commit", given: flow([c([t(1), R], []), c([s(2)], [])]), expected: TWO_RED },
  { name: "a mixed commit is not the basis of a later implementation commit, and does not count as a basis commit of the PR", given: flow([c([t(1), s(1), R], []), c([s(2)], [])]), expected: [`mixed-commit ${sha8(1)}`] },
  {
    name: "a mixed commit between a basis commit and an implementation commit leaves the basis commit as the basis",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([t(3), s(3)], [b(1)]), c([s(4)], [b(1)])]),
    expected: [`mixed-commit ${sha8(3)}`],
  },
  // 1 merge-commit
  { name: "a merge commit that is also mixed gives both findings, in rule order", given: merged(flow([c([t(1), s(1), R], [])]), 1), expected: [`merge-commit ${sha8(1)}`, `mixed-commit ${sha8(1)}`] },
  { name: "a merge commit alone", given: merged(flow([c([t(1), R], [])]), 1), expected: [`merge-commit ${sha8(1)}`] },
  // 3 implementation-before-basis
  { name: "implementation commits only: no rule of 3 to 5", given: flow([c([s(1)], null), c([s(2)], null)]), expected: [], silent: ["implementation-before-basis", "basis-round"] },
  {
    name: "every implementation commit before the first basis commit is a finding",
    given: flow([c([s(1)], null), c([s(2)], null), c([t(3), R], [b(3)])]),
    expected: [`implementation-before-basis ${sha8(1)}`, `implementation-before-basis ${sha8(2)}`],
  },
  {
    name: "an implementation commit after the first basis commit is not a finding of rule 3",
    given: flow([c([s(1)], null), c([t(2), R], []), c([R], [b(2)]), c([s(4)], [b(2)])]),
    expected: [`implementation-before-basis ${sha8(1)}`],
  },
  // 4 basis-round
  { name: "two basis commits in a row, a clear round on the second only", given: flow([c([t(1), R], []), c([t(2)], []), c([R], [b(2)]), c([s(4)], [b(2)])]), expected: [] },
  { name: "two basis commits in a row, a clear round on the first only", given: flow([c([t(1), R], []), c([t(2)], []), c([R], [b(1)]), c([s(4)], [b(1)])]), expected: [`basis-round ${sha8(4)}`, `basis-round ${sha8(2)}`] },
  { name: "the version of the parent is absent", given: flow([c([t(1)], null), c([s(2)], null)]), expected: TWO_RED },
  { name: "the version of the parent is well-formed and holds no basis round", given: flow([c([t(1), R], [briefA()]), c([s(2)], [briefA()])]), expected: TWO_RED },
  { name: "the version holds a round on a commit that is not in the chain only", given: flow([c([t(1), R], [basisA(H(77))]), c([s(2)], [basisA(H(77))])]), expected: TWO_RED },
  { name: "the last round on the basis is findings after a clear one", given: flow([c([t(1), R], [b(1), basisA(H(1), FINDING)]), c([s(2)], [b(1), basisA(H(1), FINDING)])]), expected: TWO_RED },
  { name: "the last round on the basis is clear after findings", given: flow([c([t(1), R], [basisA(H(1), FINDING), b(1)]), c([s(2)], [basisA(H(1), FINDING), b(1)])]), expected: [] },
  { name: "a clear round of another scope on the basis does not clear it", given: flow([c([t(1), R], [fullA(H(1))]), c([s(2)], [fullA(H(1))])]), expected: TWO_RED },
  { name: "a later round of another scope with findings does not undo a clear basis round", given: flow([c([t(1), R], [b(1), fullA(H(1), FINDING)]), c([s(2)], [b(1), fullA(H(1), FINDING)])]), expected: [] },
  { name: "the round entered two commits before the implementation commit", given: flow([c([t(1), R], []), c([R], [b(1)]), c([R], [b(1)]), c([s(4)], [b(1)])]), expected: [] },
  { name: "two implementation commits in a row, the round in the parent of both", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([s(4)], [b(1)])]), expected: [] },
  {
    name: "two implementation commits in a row, the round entered in the first one: red for the first only",
    given: flow([c([t(1), R], []), c([s(2), R], [b(1)]), c([s(3)], [b(1)])]),
    expected: [`basis-round ${sha8(2)}`],
  },
  {
    name: "the version of the parent is malformed: record-malformed with the sha of the parent, and no basis-round for the implementation commit",
    given: flow([c([t(1), R], []), c([R], "bad"), c([s(3)], "bad")]),
    expected: [`record-malformed ${sha8(2)}`],
    silent: ["basis-round"],
  },
  { name: "a malformed version that no rule reads", given: flow([c([t(1), R], "bad"), c([R], [b(1)]), c([s(3)], [b(1)])]), expected: [], silent: ["record-malformed"] },
  {
    name: "a new basis commit between two implementation commits moves the basis of the second",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)]), c([s(5)], [b(1)])]),
    expected: [`basis-round ${sha8(5)}`, `basis-round ${sha8(4)}`],
  },
  {
    name: "two implementation commits in a row: the second is judged against the version of the first",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3), R], [b(1), basisA(H(1), FINDING)]), c([s(4)], [b(1), basisA(H(1), FINDING)])]),
    expected: [`basis-round ${sha8(4)}`, `basis-round ${sha8(1)}`],
  },
  // 5 basis-round on the last basis commit of the PR
  {
    name: "the PR ends with two basis commits after an implementation commit: the head clears the last",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)]), c([t(5)], [b(1)]), c([R], [b(1), b(5)])]),
    expected: [],
  },
  {
    name: "the same chain: the head clears only the one before the last",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)]), c([t(5)], [b(1)]), c([R], [b(1), b(4)])]),
    expected: [`basis-round ${sha8(5)}`],
  },
  {
    name: "the same chain: the head clears neither (one finding)",
    given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)]), c([t(5)], [b(1)]), c([R], [b(1)])]),
    expected: [`basis-round ${sha8(5)}`],
  },
  { name: "a fix that changes only tests, with no record after it", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)])]), expected: [`basis-round ${sha8(4)}`] },
  { name: "a fix that changes only tests, with the record commit after it", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)]), c([t(4)], [b(1)]), c([R], [b(1), b(4)])]), expected: [] },
  { name: "the version of the head is absent", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], null)]), expected: [`basis-round ${sha8(1)}`] },
  { name: "the version of the head is malformed", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], "bad")]), expected: [], silent: ["basis-round"] },
  { name: "basis commits only", given: flow([c([t(1), R], []), c([t(2)], [])]), expected: [] },
  // 6 contract-basis
  { name: "contract: a test of the module, its SPEC.md and the book in basis commits", given: flow([c([TC, SP, BK, R], [])], CONTRACT), expected: [], silent: ["contract-basis"] },
  { name: "contract: no test of the module", given: flow([c([SP, BK, R], [])], CONTRACT), expected: ["contract-basis packages/contract"] },
  { name: "contract: no SPEC.md", given: flow([c([TC, BK, R], [])], CONTRACT), expected: [`contract-basis ${SP}`] },
  { name: "contract: no book", given: flow([c([TC, SP, R], [])], CONTRACT), expected: [`contract-basis ${BK}`] },
  { name: "contract: a test of another module does not count", given: flow([c(["compiler/base/src/__tests__/a.test.ts", SP, BK, R], [])], CONTRACT), expected: ["contract-basis packages/contract"] },
  { name: "contract: a PR without any basis commit has all three", given: flow([c([s(1), R], [])], CONTRACT), expected: ALL_THREE },
  { name: "contract: no place is one finding of the PR and nothing else of rule 6", given: flow([c([s(1), R], [])], { kind: "contract", place: undefined }), expected: ["contract-basis (pr)"] },
  { name: "contract: a place that is not in the table is one finding of the PR", given: flow([c([s(1), R], [])], { kind: "contract", place: "nowhere" }), expected: ["contract-basis (pr)"] },
  { name: "contract: a unit that the module does not have is one finding of the PR", given: flow([c([TC, SP, BK, R], [])], { kind: "contract", place: "contract/unit" }), expected: ["contract-basis (pr)"] },
  {
    name: "contract: a place module/unit asks the test, SPEC.md and directory of the module; the unit plays no part",
    given: flow([c(["compiler/spec/src/product/__tests__/a.test.ts", "compiler/spec/SPEC.md", BK, R], [])], { kind: "contract", place: "spec/syntax" }),
    expected: [],
  },
  { name: "contract: a place module/unit names the directory of the module", given: flow([c([BK, R], [])], { kind: "contract", place: "spec/syntax" }), expected: ["contract-basis compiler/spec", "contract-basis compiler/spec/SPEC.md"] },
  { name: "contract: the SPEC.md changed only in a mixed commit does not count", given: flow([c([TC, BK, R], []), c([SP, s(2)], [])], CONTRACT), expected: [`mixed-commit ${sha8(2)}`, `contract-basis ${SP}`] },
  { name: "contract: the test changed only in a mixed commit does not count", given: flow([c([SP, BK, R], []), c([TC, s(2)], [])], CONTRACT), expected: [`mixed-commit ${sha8(2)}`, "contract-basis packages/contract"] },
  { name: "contract: the book changed only in a mixed commit does not count", given: flow([c([TC, SP, R], []), c([BK, s(2)], [])], CONTRACT), expected: [`mixed-commit ${sha8(2)}`, `contract-basis ${BK}`] },
  {
    name: "contract: the SPEC.md changed only in an implementation commit does not count",
    given: flow([c([TC, BK, R], []), c([R], [b(1)]), c([SP], [b(1)])], CONTRACT),
    list: withLine("implementation", SP),
    expected: [`contract-basis ${SP}`],
  },
  {
    name: "contract: the test changed only in an implementation commit does not count",
    given: flow([c([SP, BK, R], []), c([R], [b(1)]), c([TC], [b(1)])], CONTRACT),
    list: withLine("implementation", TC),
    expected: ["contract-basis packages/contract"],
  },
  {
    name: "contract: the book changed only in an implementation commit does not count",
    given: flow([c([TC, SP, R], []), c([R], [b(1)]), c([BK], [b(1)])], CONTRACT),
    list: withLine("implementation", BK),
    expected: [`contract-basis ${BK}`],
  },
  { name: "contract: a malformed version at the head is not read", given: flow([c([s(1), R], "bad")], CONTRACT), expected: [], silent: ["contract-basis"] },
  { name: "contract: an absent version at the head is not read", given: flow([c([s(1), R], null)], CONTRACT), expected: [] },
  { name: "another kind: nothing of rule 6, also without a place", given: flow([c([s(1), R], [])], { kind: "module" }), expected: [] },
  { name: "another kind with a place that is not in the table", given: flow([c([s(1), R], [])], { kind: "stopper", place: "nowhere" }), expected: [] },
  { name: "with a list that has no line for records/: only the record path of the facts is neutral, another file of records/ beside a source path is a mixed commit", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3), "records/other.json"], [b(1)])]), expected: [`mixed-commit ${sha8(3)}`], list: WITHOUT_RECORDS },
  { name: "with the real list: another file of records/ is generated and no longer makes a commit mixed (rule record-count of gate review-record refuses it)", given: flow([c([t(1), R], []), c([R], [b(1)]), c([s(3), "records/other.json"], [b(1)])]), expected: [] },
  // order
  {
    name: "the findings go commit by commit, and rule 5 comes after all of them",
    given: flow([c([t(1), R], []), c([s(2)], []), c([t(3), s(3)], [])]),
    expected: [`basis-round ${sha8(2)}`, `mixed-commit ${sha8(3)}`, `basis-round ${sha8(1)}`],
  },
  {
    name: "a chain that trips rules 1 to 6: commit by commit, then rule 5, then rule 6",
    given: merged(flow([c([t(1), s(1), R], []), c([s(2)], []), c([t(3)], []), c([s(4)], [])], CONTRACT), 1),
    expected: [
      `merge-commit ${sha8(1)}`, `mixed-commit ${sha8(1)}`, `implementation-before-basis ${sha8(2)}`, `basis-round ${sha8(4)}`, `basis-round ${sha8(3)}`, ...ALL_THREE,
    ],
  },
];

const run = (given: Raw, table = list): string[] => brief(basisRules(factsSchema.parse(given), table, architecture));

describe("gate basis, the rules (brief S0-2b2, 4.1)", () => {
  it.each(cases.map((x) => [x.name, x] as const))("%s", (_name, x) => {
    expect(run(x.given, x.list)).toEqual(x.expected);
  });

  it("has a red case and a silent case for every rule id", () => {
    const red = new Set(cases.flatMap((x) => x.expected.map((line) => line.split(" ")[0])));
    const silent = new Set(cases.flatMap((x) => x.silent ?? []));
    expect([...basisRuleIds].filter((id) => !red.has(id))).toEqual([]);
    expect([...basisRuleIds].filter((id) => !silent.has(id))).toEqual([]);
    expect([...red, ...silent].filter((id) => !(basisRuleIds as readonly (string | undefined)[]).includes(id))).toEqual([]);
  });

  it("has the rule ids of the brief, in the order of the table", () => {
    expect(basisRuleIds).toEqual(["merge-commit", "mixed-commit", "implementation-before-basis", "basis-round", "record-malformed", "contract-basis"]);
  });
});

// ---- the command line ----

const inFiles = (value: unknown, extra: Record<string, string> = {}): Record<string, string> => ({
  ...baseFiles(),
  "in.json": typeof value === "string" ? value : JSON.stringify(value),
  ...extra,
});
const go = (files: Record<string, string>, file = "in.json"): { code: number; out: string[] } => {
  const f = fake(files);
  return { code: main(["basis", file], f.io), out: f.out };
};
/** An `Io` over the files that records what is read, in order. */
const recording = (files: Record<string, string>): { io: Io; reads: string[]; out: string[] } => {
  const reads: string[] = [];
  const inner = fake(files);
  return { reads, out: inner.out, io: { read: (p) => (reads.push(p), inner.io.read(p)), out: inner.io.out } };
};
const GOOD = flow([c([t(1), R], []), c([R], [b(1)]), c([s(3)], [b(1)])]);
const BAD = flow([c([t(1), R], []), c([s(2)], [])]);

describe("gate basis on the command line (brief S0-2b2, 4.3)", () => {
  it("prints green and exits 0", () => {
    expect(go(inFiles(GOOD))).toEqual({ code: 0, out: ["gate basis: green"] });
  });

  it("prints one line per finding naming the rule and the path, then the count, and exits 1", () => {
    const result = go(inFiles(BAD));
    expect(result.code).toBe(1);
    expect(result.out).toHaveLength(3);
    expect(result.out[0]).toMatch(new RegExp(`^basis-round ${sha8(2)}: \\S`));
    expect(result.out[1]).toMatch(new RegExp(`^basis-round ${sha8(1)}: \\S`));
    expect(result.out[2]).toBe("gate basis: 2 finding(s)");
  });

  it("reports the malformed version of a parent as a finding, exit 1", () => {
    const result = go(inFiles(flow([c([t(1), R], []), c([R], "bad"), c([s(3)], "bad")])));
    expect(result.code).toBe(1);
    expect(result.out).toHaveLength(2);
    expect(result.out[0]).toMatch(new RegExp(`^record-malformed ${sha8(2)}: \\S`));
  });

  it("skips a malformed version that no rule reads, exit 0", () => {
    expect(go(inFiles(flow([c([t(1), R], "bad"), c([R], [b(1)]), c([s(3)], [b(1)])])))).toEqual({ code: 0, out: ["gate basis: green"] });
  });

  it("gives a finding, exit 1, for a missing place of a contract PR", () => {
    const result = go(inFiles(flow([c([s(1), R], [])], { kind: "contract", place: undefined })));
    expect(result.code).toBe(1);
    expect(result.out[0]).toMatch(/^contract-basis \(pr\): \S/);
  });

  it("prints the three paths of rule 6 from the tables of the base, with a message that holds no name beyond the path", () => {
    const result = go(inFiles(flow([c([s(1), R], [])], { kind: "contract", place: "lower/schema" })));
    expect(result.code).toBe(1);
    const lines = result.out.slice(0, -1);
    expect(lines.map((l) => l.slice(0, l.indexOf(":")))).toEqual(["contract-basis compiler/lower", "contract-basis compiler/lower/SPEC.md", `contract-basis ${BK}`]);
    for (const l of lines) {
      const message = l.slice(l.indexOf(": ") + 2);
      expect(message).not.toMatch(/lower|schema|compiler/);
    }
  });

  it("prints nothing that the PR chose: a marker in a record value, a place, a path, a record path or a round", () => {
    const place = go(inFiles(flow([c([s(1), R], [])], { kind: "contract", place: MARKER })));
    const value = go(inFiles(flow([c([t(1), R], []), c([s(2)], [])], { unit: undefined, [MARKER]: 1 })));
    const inPath = go(inFiles(flow([c([`${MARKER}/a.test.ts`, t(1), R], []), c([s(2)], [])])));
    const recordPath = `records/${MARKER}.json`;
    const inRecordPath = go(inFiles(flow([c([t(1), recordPath], []), c([s(2)], [])], {}, { recordPath, records: [{ path: recordPath, status: "added" }] })));
    const inRound = go(inFiles(flow([c([t(1), R], []), c([R], [{ ...b(1), [MARKER]: 1 }]), c([s(3)], [{ ...b(1), [MARKER]: 1 }])])));
    const inId = go(inFiles(flow([c([t(1), R], []), c([s(2)], [])], { id: MARKER, unit: MARKER })));
    const markerTest = `tools/gate/src/__tests__/${MARKER}.test.ts`;
    const markerSource = `tools/gate/src/${MARKER}.ts`;
    const inMixed = go(inFiles(flow([c([markerTest, markerSource, R], [])])));
    const inRule3 = go(inFiles(flow([c([markerSource], null), c([t(2), R], [b(2)])])));
    const inContract = go(inFiles(flow([c([markerTest, R], [])], CONTRACT)));
    const results = [place, value, inPath, inRecordPath, inRound, inId, inMixed, inRule3, inContract];
    expect(results.map((r) => r.code)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1]);
    expect(results.flatMap((r) => r.out.filter((l) => l.includes(MARKER)))).toEqual([]);
  });

  it.each([
    ["not JSON", `{${MARKER}`, "gate: could not run (the facts file is not JSON)"],
    ["an unknown key whose name is the marker", { ...(GOOD as object), [MARKER]: 1 }, "gate: could not run (the facts do not fit the schema (1 issue(s)))"],
    ["a head that is the marker", { ...(GOOD as object), head: MARKER }, "gate: could not run (the facts do not fit the schema (1 issue(s)))"],
  ])("exits 2 with the whole line and no marker for an input that is %s", (_name, value, line) => {
    expect(go(inFiles(value))).toEqual({ code: 2, out: [line] });
  });

  it("exits 2 with the whole line and no marker for an input file whose name is the marker and is not there", () => {
    expect(go(baseFiles(), `${MARKER}.json`)).toEqual({ code: 2, out: ["gate: could not run (the facts file is not there)"] });
  });

  const files = (over: Record<string, string | undefined>, value: unknown = GOOD): Record<string, string> =>
    Object.fromEntries(Object.entries({ ...inFiles(value), ...over }).filter((e): e is [string, string] => e[1] !== undefined));
  const refusedList = "basis\ta\tb";
  const ARCH = "gate: could not run (tree: Invalid input: expected object, received undefined; gate: Invalid input: expected object, received undefined)";

  it.each([
    ["the input file is not there", files({ "in.json": undefined }), "gate: could not run (the facts file is not there)"],
    ["the input is not JSON", files({ "in.json": "{" }), "gate: could not run (the facts file is not JSON)"],
    ["the input does not fit the schema", files({ "in.json": JSON.stringify({ ...(GOOD as object), extra: 1 }) }), "gate: could not run (the facts do not fit the schema (1 issue(s)))"],
    ["the commits are not a chain", files({ "in.json": JSON.stringify({ ...(GOOD as object), head: H(500) }) }), "gate: could not run (the commits are not a chain from the merge base to the head)"],
    ["architecture.json is not there", files({ "architecture.json": undefined }), "gate: could not run (architecture.json is not there)"],
    ["architecture.json is not JSON", files({ "architecture.json": "{" }), "gate: could not run (architecture.json is not JSON)"],
    ["architecture.json is not of its schema", files({ "architecture.json": "{}" }), ARCH],
    ["basis-paths.tsv is not there", files({ "basis-paths.tsv": undefined }), "gate: could not run (basis-paths.tsv is not there)"],
    ["basis-paths.tsv has no final line feed", files({ "basis-paths.tsv": refusedList }), "gate: could not run (basis-paths.tsv: no line feed at the end)"],
    ["basis-paths.tsv has a line that the reader refuses", files({ "basis-paths.tsv": "basis\ta\tb\nother\ta\tb\n" }), "gate: could not run (basis-paths.tsv: line 2: unknown class)"],
    ["basis-paths.tsv is not UTF-8", files({ "basis-paths.tsv": "basis\ta\u{fffd}\tb\n" }), "gate: could not run (basis-paths.tsv: not UTF-8)"],
    ["the input and architecture.json are both broken: the input is reported", files({ "in.json": "{", "architecture.json": "{" }), "gate: could not run (the facts file is not JSON)"],
    ["architecture.json and the list are both broken: architecture.json is reported", files({ "architecture.json": "{", "basis-paths.tsv": refusedList }), "gate: could not run (architecture.json is not JSON)"],
  ])("exits 2 with the whole line when %s", (_name, given, line) => {
    const result = go(given);
    expect(result.code).toBe(2);
    expect(result.out).toEqual([line]);
  });

  it("reads the input, architecture.json and basis-paths.tsv, in this order, and nothing else", () => {
    const r = recording(inFiles(GOOD));
    expect(main(["basis", "in.json"], r.io)).toBe(0);
    expect(r.reads).toEqual(["in.json", "architecture.json", "basis-paths.tsv"]);
  });

  it.each([
    ["a broken input", inFiles("{"), ["in.json"], "gate: could not run (the facts file is not JSON)"],
    ["a broken architecture.json", { ...inFiles(GOOD), "architecture.json": "{" }, ["in.json", "architecture.json"], "gate: could not run (architecture.json is not JSON)"],
  ] as const)("stops at the first failure: %s", (_name, given, expected, line) => {
    const r = recording({ ...given });
    expect(main(["basis", "in.json"], r.io)).toBe(2);
    expect(r.reads).toEqual(expected);
    expect(r.out).toEqual([line]);
  });

  it("gives the usage line of the commands for a command outside them", () => {
    const f = fake(inFiles(GOOD));
    expect(main(["merge", "in.json"], f.io)).toBe(2);
    expect(f.out).toEqual(["usage: gate <freeze|pr-scope|review-record|collect|basis|judge> <input.json>", "       gate local-pass <run <base>|check <head> <git dir> <work tree>>"]);
  });

  it("does not need the facts of the PR to hold a bindings.yaml: the command reads none", () => {
    expect(go({ ...inFiles(GOOD), "bindings.yaml": "{" }).code).toBe(0);
  });
});
