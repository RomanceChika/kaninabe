import { describe, expect, it } from "vitest";
import { readBindings } from "../../../shared/src/bindings.ts";
import { parseBasisPaths } from "../../../shared/src/basis-paths.ts";
import { basisRules } from "../basis.ts";
import { chainOf } from "../chain.ts";
import { chainFactsSchema, factsSchema } from "../facts.ts";
import { addedReady, asked, readyFindings } from "../ready.ts";
import { basisItems, carryItems, notAsked, otherItems, readyRows, zeroWords } from "../ready.table.ts";
import { readRecord } from "../record.ts";
import type { RecordFile } from "../record.ts";
import { pushRoundRules } from "../push-rounds.ts";
import { pushRules, reviewRecord, waitingRules } from "../review-record.ts";
import { FINDING, H, ITEMS, MERGE_BASE, STANDARD_BINDINGS, architecture, basisA, brief, briefA, diffA, entry, facts, fullA, fullB, intentB, papers, planA, ready, rec } from "./support.ts";
import type { Raw, Step } from "./support.ts";

/** ST-260: a round is asked for after what its maker checked is in the record. The unit of these cases is ST-99, which the table asks. */
const TEST = "tools/gate/src/__tests__/a.test.ts";
const CODE = "tools/gate/src/a.ts";
const DOC = "docs/rules/x.md";
const RECORD = "records/ST-99.json";
const PAPER = ["plan/briefs/ST-99.yaml", "plan/plans/ST-99.yaml"];
const ALL = ITEMS;
const TESTED = ["inputs", "mutants"] as const;
const READ = ["same-words", "read"] as const;
const GONE = "f".repeat(40);

const parse = (record: Raw): RecordFile => {
  const read = readRecord(JSON.stringify(record));
  if (read === undefined) throw new Error("the record of a case is malformed");
  return read;
};

/** A pull request that grows by one commit at a time; every step of it is a value of its own, so a case can go on from one step in two ways. */
class Pr {
  readonly steps: readonly Step[];
  readonly rounds: readonly Raw[];
  readonly ready: readonly Raw[];
  readonly header: Raw;
  constructor(header: Raw = {}, steps: readonly Step[] = [], rounds: readonly Raw[] = papers(), entries: readonly Raw[] = []) {
    this.header = header;
    this.steps = steps;
    this.rounds = rounds;
    this.ready = entries;
  }
  /** The commit at the head. */
  get at(): string {
    return H(this.steps.length);
  }
  get record(): Raw {
    return rec(this.rounds, { ...this.header, ...(this.ready.length === 0 ? {} : { ready: this.ready }) });
  }
  get facts(): Raw {
    return facts(this.steps, { recordPath: RECORD });
  }
  private with(paths: readonly string[], rounds: readonly Raw[], entries: readonly Raw[]): Pr {
    const next = new Pr(this.header, this.steps, rounds, entries);
    return new Pr(this.header, [...this.steps, { paths, record: next.record }], rounds, entries);
  }
  /** A commit of other files; the first one adds the record too. */
  change(...paths: readonly string[]): Pr {
    return this.with(this.steps.length === 0 ? [...paths, RECORD] : paths, this.rounds, this.ready);
  }
  /** A record-only commit that adds entries of `ready`. */
  show(...entries: readonly Raw[]): Pr {
    return this.with([RECORD], this.rounds, [...this.ready, ...entries]);
  }
  /** A record-only commit that adds rounds. */
  ask(...rounds: readonly Raw[]): Pr {
    return this.with([RECORD], [...this.rounds, ...rounds], this.ready);
  }
  /** A record-only commit that adds both. */
  both(entries: readonly Raw[], ...rounds: readonly Raw[]): Pr {
    return this.with([RECORD], [...this.rounds, ...rounds], [...this.ready, ...entries]);
  }
}
const chainFacts = (pr: Pr) => {
  const { repository: _repository, pr: _pr, ...chain } = pr.facts;
  return chainFactsSchema.parse(chain);
};
const itemsAt = (found: readonly { readonly path: string; readonly message: string }[]): string[] => found.map(({ path, message }) => `${path} ${message.split(" ")[0]}`);
const judged = (pr: Pr): string[] => itemsAt(readyFindings(chainOf(chainFacts(pr)), parse(pr.record)));
const head = (pr: Pr): string[] => judged(pr).filter((line) => line.startsWith("(head)")).map((line) => line.replace("(head) ", ""));
const named = (pr: Pr): string[] => judged(pr).filter((line) => line.startsWith("rounds["));
/** What the check before a commit says when the rounds are added at the head of `pr`. */
const adding = (pr: Pr, ...rounds: readonly Raw[]): string[] => itemsAt(addedReady(chainOf(chainFacts(pr)), parse(pr.ask(...rounds).record))).map((line) => String(line.split(" ")[1]));
const both = (pr: Pr, round: Raw): string[][] => [adding(pr, round), named(pr.ask(round)).map((line) => String(line.split(" ")[1]))];
const some = (items: readonly string[], commit: string, over: Raw = {}): Raw[] => items.map((item) => entry(item, commit, over));
const without = (item: string): string[] => ALL.filter((one) => one !== item);

/** The stages of a pull request with tests and an implementation. */
const start = new Pr().change(...PAPER);
const basis = start.change(TEST);
const basisShown = basis.show(...some(TESTED, basis.at));
const basisAsked = basisShown.ask(basisA(basis.at));
const built = basisAsked.change(CODE);
const builtShown = built.show(...ready(built.at));
const ROUNDS = [
  ["diff", (commit: string) => diffA(commit, MERGE_BASE)],
  ["full of reviewer-a", (commit: string) => fullA(commit)],
  ["full of reviewer-b", (commit: string) => fullB(commit, 20)],
  ["intent", (commit: string) => intentB(commit, 20)],
] as const;

describe("a pull request that shows what its maker checked before each round (ST-260)", () => {
  it("goes through every stage without a finding about a round, and says at the head what is still to do", () => {
    expect([start, basis, basisShown, basisAsked, built, builtShown].map(judged)).toEqual([[], ALL.map((i) => `(head) ${i}`), READ.map((i) => `(head) ${i}`), READ.map((i) => `(head) ${i}`), ALL.map((i) => `(head) ${i}`), []]);
    const reviewed = builtShown.ask(diffA(built.at, MERGE_BASE), fullA(built.at)).ask(fullB(built.at, 20), intentB(built.at, 21));
    expect(reviewRecord(factsSchema.parse(reviewed.facts), readBindings(STANDARD_BINDINGS))).toEqual([]);
    expect(pushRoundRules(chainFacts(reviewed), new Set())).toEqual([]);
    const list = parseBasisPaths("basis\t*/__tests__/*\ttests\nimplementation\ttools/*/src/*\tcode\ngenerated\trecords/*\trecords\n");
    expect(basisRules(factsSchema.parse(reviewed.facts), list, architecture)).toEqual([]);
  });

  it("takes one more turn after a finding, of the tests and of the code", () => {
    const fixed = basisShown.ask(basisA(basis.at, FINDING)).change(TEST);
    expect(both(fixed, basisA(fixed.at))).toEqual([[...TESTED], [...TESTED]]);
    expect(both(fixed.show(...some(TESTED, fixed.at)), basisA(fixed.at))).toEqual([[], []]);
    const again = builtShown.ask(fullA(built.at, FINDING)).change(CODE);
    expect(both(again, fullA(again.at))).toEqual([[...ALL], [...ALL]]);
    expect(both(again.show(...ready(again.at)), fullA(again.at))).toEqual([[], []]);
  });

  it("keeps the evidence of the tests when only a document is fixed after them", () => {
    const fixed = basisShown.ask(basisA(basis.at, FINDING)).change(DOC);
    expect(both(fixed, basisA(fixed.at))).toEqual([[], []]);
  });
});

describe("which items a round needs", () => {
  it.each(ROUNDS)("a %s round needs all that the paths need", (_name, round) => {
    expect(both(built, round(built.at))).toEqual([[...ALL], [...ALL]]);
    expect(both(builtShown, round(built.at))).toEqual([[], []]);
  });

  it("a basis round needs what is about the tests, and a round of the brief or the plan nothing", () => {
    expect(both(basis, basisA(basis.at))).toEqual([[...TESTED], [...TESTED]]);
    expect(both(built, briefA())).toEqual([[], []]);
    expect(both(built, planA())).toEqual([[], []]);
  });

  it("only the commits up to the point of the round count", () => {
    const pr = start.change(DOC);
    const later = pr.change(CODE);
    expect(both(later, fullA(pr.at))).toEqual([[...READ], [...READ]]);
    expect(both(later, basisA(pr.at))).toEqual([[], []]);
    expect(both(later, fullA(later.at))).toEqual([[...ALL], [...ALL]]);
  });

  const needOf = (path: string, header: Raw = {}): string[] => {
    const pr = new Pr(header).change(path);
    return adding(pr, fullA(pr.at));
  };
  it.each([TEST, "tests/pr-gate/a.test.mjs", "tests/a/b/c.txt", "tools/gate/fixtures/README.md", "tools/x/fixtures/a/b.json", "docs/specs/a.md", "docs/specs/b/c.yaml", "tests/gate/README.md", "tools/gate/src/__tests__/notes.md", "compiler/a/src/__tests__/deep/x.sql"])("a test, a fixture or a spec: %s", (path) => {
    expect(needOf(path)).toEqual(ALL);
  });
  it.each(["AGENTS.md", DOC, "docs/known-gaps/a.md", "tools/README.md", "plan/pbis.yaml", "arch/v3/design-files.sha256"])("a document: %s", (path) => {
    expect(needOf(path)).toEqual(READ);
  });
  it.each([
    CODE, ".github/workflows/ci.yml", "architecture.json", "arch/v3/rider-paths.json", "scripts/a.tsv", "bin/x", "unknown.bin", "docs/a.mdx", "docs/a.MD", "docs/specs", "tests", "plan/dates.json",
    "records/ST-1.json", "plan/briefs/ST-1.yaml", "plan/plans/ST-1.yaml", "tools/gate/src/fixtures.ts", "tools/gate/src/a.md.ts", "bindings.yaml",
  ])("a path without a row needs everything: %s", (path) => {
    expect(needOf(path)).toEqual(ALL);
  });
  it.each([...PAPER, RECORD])("the unit's own %s needs nothing", (path) => {
    expect(needOf(path)).toEqual([]);
  });
  it("the record of the pull request needs nothing, also when it names no unit", () => {
    const pr = new Pr({ unit: undefined }).change(DOC);
    expect(adding(pr, fullA(pr.at))).toEqual(READ);
  });
  it.each([[CODE], [TEST], [DOC]])("a carry needs a reading only: %s", (path) => {
    const pr = new Pr({ kind: "carry" }).change(path);
    expect(both(pr, fullA(pr.at))).toEqual([["read"], ["read"]]);
    expect(both(pr, basisA(pr.at))).toEqual([[], []]);
    expect(both(pr.show(entry("read", pr.at)), fullA(pr.at))).toEqual([[], []]);
  });
  it("a carry whose only change is its own papers needs nothing", () => {
    const pr = new Pr({ kind: "carry" }).change(...PAPER);
    expect(both(pr, fullA(pr.at))).toEqual([[], []]);
  });
});

describe("which evidence holds", () => {
  describe.each(ROUNDS)("for a %s round", (_name, round) => {
    it.each(ALL)("the item %s has to be there, finished, about the version, and in an earlier commit", (item) => {
      const others = built.show(...some(without(item), built.at));
      const unfinished = item === "read" ? [{ findings: 1 }] : [{ left: 1 }, { judged: 2 }, { judged: 4 }, { found: 0, judged: 1, none: "only-removes" }];
      expect(both(others, round(built.at))).toEqual([[item], [item]]);
      for (const over of unfinished) expect(both(others.show(entry(item, built.at, over)), round(built.at))).toEqual([[item], [item]]);
      const later = builtShown.change(CODE).show(...some(without(item), H(builtShown.steps.length + 1)));
      expect(both(later, round(H(builtShown.steps.length + 1)))).toEqual([[item], [item]]);
      expect(named(others.both([entry(item, built.at)], round(built.at))).map((line) => line.split(" ")[1])).toEqual([item]);
      expect(both(others.show(entry(item, built.at)), round(built.at))).toEqual([[], []]);
    });
  });

  it.each(TESTED)("the item %s has to be there for a basis round too", (item) => {
    const others = basis.show(...some(TESTED.filter((one) => one !== item), basis.at));
    expect(both(others, basisA(basis.at))).toEqual([[item], [item]]);
    expect(both(others.show(entry(item, basis.at, { left: 1 })), basisA(basis.at))).toEqual([[item], [item]]);
    expect(named(others.both([entry(item, basis.at)], basisA(basis.at)))).toEqual([`rounds[4] ${item}`]);
  });

  it("nothing found counts with its reason, and extra judgements of a reading are kept", () => {
    for (const none of zeroWords) expect(both(built.show(...some(["same-words", ...TESTED], built.at, { found: 0, judged: 0, none }), entry("read", built.at, { kept: 9 })), fullA(built.at))).toEqual([[], []]);
  });

  it("the last entry of an item decides, whatever the one before it says", () => {
    const worse = builtShown.show(entry("read", built.at, { findings: 2 }));
    expect(both(worse, fullA(built.at))).toEqual([["read"], ["read"]]);
    expect(both(worse.show(entry("read", built.at)), fullA(built.at))).toEqual([[], []]);
    const asked1 = builtShown.ask(fullA(built.at));
    expect(judged(asked1.show(entry("mutants", built.at, { left: 1 })))).toEqual(["(head) mutants"]);
  });

  it("a later change makes an entry old for the items its path needs, and a reading for every path but the record", () => {
    expect(head(builtShown.change(DOC))).toEqual(READ);
    expect(head(builtShown.change(CODE))).toEqual(ALL);
    expect(head(builtShown.change(String(PAPER[0])))).toEqual(["read"]);
    expect(head(builtShown.show(entry("read", built.at)))).toEqual([]);
    expect(head(built.change(DOC).show(...ready(built.at)))).toEqual(READ);
    expect(head(built.change(CODE).show(...ready(built.at)))).toEqual(ALL);
    expect(both(builtShown.change(CODE), fullA(built.at))).toEqual([[], []]);
  });

  it("evidence of a later version does not serve the round of an earlier one, nor does it take the place of the evidence there", () => {
    const next = built.change(CODE);
    const shown = next.show(...ready(next.at));
    expect(both(shown, fullA(built.at))).toEqual([[...ALL], [...ALL]]);
    expect(both(shown, fullA(next.at))).toEqual([[], []]);
    const two = builtShown.change(CODE);
    expect(both(two.show(...some(ALL, two.at, {}).map((one) => (one["item"] === "read" ? { ...one, findings: 1 } : { ...one, left: 1 }))), fullA(built.at))).toEqual([[], []]);
  });

  it("evidence that names a record-only commit is about the version that commit stands on", () => {
    const still = built.show(entry("read", built.at, { findings: 1 }));
    expect(both(still.show(...ready(still.at)), fullA(built.at))).toEqual([[], []]);
  });

  it("the commit that adds the record alone does not make a reading of the commit before it old", () => {
    const first = { paths: [CODE], record: null };
    const shown = new Pr({}, [first], papers(), []).show(...ready(H(1)));
    expect(judged(shown)).toEqual([]);
    expect(both(shown, fullA(H(1)))).toEqual([[], []]);
    expect(both(shown, fullA(shown.at))).toEqual([[], []]);
  });

  it.each([["finished", {}], ["not finished", { findings: 2 }]])("an entry (%s) that names no commit of the pull request counts as none, and does not bring back the one before it", (_name, over) => {
    const wrong = builtShown.show(entry("read", GONE, over));
    expect(both(wrong, fullA(built.at))).toEqual([["read"], ["read"]]);
    expect(head(wrong)).toEqual(["read"]);
    expect(both(wrong.show(entry("read", built.at)), fullA(built.at))).toEqual([[], []]);
  });
});

describe("the rounds that are judged", () => {
  it("a round that names no commit of the pull request is history", () => {
    expect(both(built, fullA(GONE))).toEqual([[], []]);
  });

  it("a record that another chain left holds rounds and entries of before, and the new commits need their own", () => {
    const old = new Pr({}, [], [...papers(), basisA(GONE), fullA(GONE)], ready(GONE)).change(...PAPER).change(TEST);
    expect(named(old)).toEqual([]);
    expect(both(old, basisA(old.at))).toEqual([[...TESTED], [...TESTED]]);
    expect(both(old.show(...some(TESTED, old.at)), basisA(old.at))).toEqual([[], []]);
  });

  it("the first version of the record cannot hold a round and its evidence at once", () => {
    const pr = new Pr({}, [], [...papers(), fullA(H(1))], ready(H(1))).change(DOC);
    expect(named(pr)).toEqual(READ.map((item) => `rounds[4] ${item}`));
  });

  it("a malformed version and a version without the record add no round, and hold no evidence", () => {
    const broken = new Pr({}, [...builtShown.steps, { paths: [RECORD], record: "{" }, { paths: [RECORD], record: null }], builtShown.rounds, builtShown.ready);
    expect(named(broken.ask(fullA(built.at)))).toEqual([]);
    expect(adding(broken, fullA(built.at))).toEqual([...TESTED, ...ALL]);
  });

  it("the kind of the record at the head decides for every round before it, also for one that was added under another kind", () => {
    const one = [entry("read", H(1))];
    const round = [...papers(), fullA(H(1))];
    const all = [...one, ...ready(H(3))];
    const step = (rounds: Raw[], entries: Raw[], kind: string): Step => ({ paths: [RECORD], record: rec(rounds, { kind, ready: entries }) });
    const steps = [{ paths: [CODE, RECORD], record: rec(papers(), { kind: "carry" }) }, step(papers(), one, "carry"), step(round, one, "carry"), step(round, all, "stopper")];
    expect(judged(new Pr({}, steps, round, all))).toEqual(["rounds[4] same-words", "rounds[4] inputs", "rounds[4] mutants"]);
  });

  it("a round and its evidence that come together after a version that cannot be read are together", () => {
    const bad = new Pr({}, [...built.steps, { paths: [RECORD], record: "{" }], built.rounds, built.ready);
    expect(named(bad.both(ready(built.at), fullA(built.at)))).toEqual(ALL.map((item) => `rounds[5] ${item}`));
  });

  it("a record at `HEAD` that cannot be read holds no evidence for the rounds that are added", () => {
    const bad = new Pr({}, [...builtShown.steps, { paths: [RECORD], record: "{" }], builtShown.rounds, builtShown.ready);
    expect(adding(bad, fullA(built.at))).toEqual([...TESTED, ...ALL]);
  });
  it("the finding names the place of the round, and the check before a commit judges the rounds that are added alone", () => {
    const early = built.ask(fullA(built.at));
    expect(named(early)).toEqual(ALL.map((item) => `rounds[5] ${item}`));
    expect(adding(early.show(...ready(built.at)), fullA(built.at))).toEqual([]);
    expect(itemsAt(addedReady(chainOf(chainFacts(early)), parse(early.show(entry("read", built.at, { findings: 3 })).record)))).toEqual([]);
  });

  it("answers that were refused are kept: the evidence comes first, then the round with findings, then the one asked again", () => {
    const done = builtShown.ask(fullA(built.at, FINDING)).ask(fullA(built.at));
    expect(judged(done)).toEqual([]);
  });

  it.each([
    ["basis", basis, (at: string, over?: Raw) => basisA(at, over), TESTED],
    ["full", built, (at: string, over?: Raw) => fullA(at, over), ALL],
  ] as const)("a %s round with findings stands on evidence with something left, a clear one does not, and none does without evidence", (_scope, from, round, items) => {
    const left = items.map((item) => entry(item, from.at, item === "read" ? { findings: 1 } : { left: 1 }));
    const told = [[...items], [...items]];
    expect(both(from.show(...left), round(from.at, FINDING))).toEqual([[], []]);
    expect(both(from.show(...left), round(from.at))).toEqual(told);
    expect(both(from, round(from.at, FINDING))).toEqual(told);
    expect(named(from.both(left, round(from.at, FINDING)))).toEqual(items.map((item) => `rounds[${from.rounds.length}] ${item}`));
    expect(both(from.show(...left).change(TEST).change(CODE), round(H(from.steps.length + 3), FINDING))[0]).toEqual(from === basis ? [...TESTED] : [...ALL]);
  });

  it("a refused answer goes into the record with what the maker had left, after the fix too, and the round on the fix needs that nothing is left", () => {
    const old = basis.at;
    const late = basis.show(entry("inputs", old), entry("mutants", old, { left: 1 })).change(TEST);
    const fixed = late.show(...some(TESTED, late.at));
    expect(judged(fixed.ask(basisA(old, FINDING), basisA(late.at))).filter((line) => line.startsWith("rounds"))).toEqual([]);
    expect(adding(fixed, basisA(old, FINDING), basisA(late.at))).toEqual([]);
    expect(adding(fixed, basisA(old), basisA(late.at))).toEqual(["mutants"]);
  });

  it("stops the push, and does not wait for reviewer-b in a draft", () => {
    const early = built.ask(fullA(built.at));
    expect(brief(pushRules(chainFacts(early)))).toEqual([...ALL.map(() => "ready rounds[5]"), ...ALL.map(() => "ready (head)")]);
    expect(waitingRules(factsSchema.parse(early.facts))).toEqual(["full-round", "intent-round"]);
  });

  it("says what to do, and names no value of the record", () => {
    const messages = readyFindings(chainOf(chainFacts(built.ask(fullA(built.at)))), parse(built.ask(fullA(built.at)).record)).map(({ message }) => message);
    expect([messages[0], messages[4]]).toEqual([
      "same-words is not ready before the round: the record of an earlier commit needs an entry of `ready` on what the round reads, with nothing left if the round is clear",
      "same-words is not ready: the record needs a finished entry of `ready` that no later change made old",
    ]);
  });
});

describe("the entries of before are kept as they were", () => {
  const rewritten = (pr: Pr, entries: readonly Raw[], rounds: readonly Raw[] = pr.rounds): string[] =>
    pushRules(chainFacts(new Pr({}, [...pr.steps, { paths: [RECORD], record: rec(rounds, { ready: entries }) }], rounds, entries))).filter(({ rule }) => rule === "record-rewritten").map(({ path, message }) => `${path} ${message}`);
  const place = "00000007";
  const said = `${place} the entries of \`ready\` before are not kept as they were`;
  it.each([
    ["one is added", [...builtShown.ready, entry("read", built.at)], []],
    ["a number is changed", builtShown.ready.map((one, i) => (i === 0 ? { ...one, minutes: 9 } : one)), [said]],
    ["the last one is taken away", builtShown.ready.slice(0, -1), [said]],
    ["the first one is taken away", builtShown.ready.slice(1), [said]],
    ["two change places", [builtShown.ready[1] ?? {}, builtShown.ready[0] ?? {}, ...builtShown.ready.slice(2)], [said]],
    ["all are taken away", [], [said]],
  ])("%s", (_name, entries, expected) => {
    expect(rewritten(builtShown, entries)).toEqual(expected);
  });
  it("the whole key is taken away", () => {
    const last = { paths: [RECORD], record: rec(builtShown.rounds) };
    expect(pushRules(chainFacts(new Pr({}, [...builtShown.steps, last], builtShown.rounds))).filter(({ rule }) => rule === "record-rewritten").map(({ path }) => path)).toEqual([place]);
  });
  it("a round that is changed too is a finding of its own", () => {
    expect(rewritten(builtShown, [], [])).toEqual([`${place} the rounds before are not kept as they were`, said]);
  });
});

describe("the units that are not asked", () => {
  const closed = ["ST-69", "ST-133", "ST-216", "ST-223", "ST-229", "ST-246", "ST-252", "ST-260"];
  it("are these, each with a reason: a row is added by changing this list", () => {
    expect(notAsked.map(({ unit }) => unit)).toEqual(closed);
    expect(notAsked.every(({ why }) => why.length > 0)).toBe(true);
  });
  it.each(closed)("%s", (unit) => {
    const record = parse(rec(built.ask(fullA(built.at)).rounds, { id: unit, unit }));
    expect(asked(record)).toBe(false);
    expect(readyFindings(chainOf(chainFacts(built.ask(fullA(built.at)))), record)).toEqual([]);
  });
  it.each(["ST-99", "ST-6", "ST-690", "ST-247", "ST-248", "ST-250", "ST-254", "ST-264", "ST-265"])("every other unit is asked: %s", (unit) => {
    expect(asked(parse(rec([], { id: unit, unit })))).toBe(true);
  });
  it("a record without a unit is asked", () => {
    expect(asked(parse(rec([], { id: "ST-69", unit: undefined })))).toBe(true);
  });
});

describe("the form of an entry", () => {
  const fits = (one: Raw): boolean => readRecord(JSON.stringify(rec(papers(), { ready: [one] }))) !== undefined;
  const none = { found: 0, judged: 0 };
  it.each([
    ["a record without the key", undefined, true],
    ["a reading", entry("read", GONE), true],
    ["an item that is counted", entry("inputs", GONE), true],
    ["nothing found, with a reason", entry("mutants", GONE, { ...none, none: "no-behavior" }), true],
    ["nothing found, without one", entry("mutants", GONE, none), false],
    ["something found, with one", entry("mutants", GONE, { none: "no-behavior" }), false],
    ["a reason of no row", entry("mutants", GONE, { ...none, none: "not needed" }), false],
    ["an item of no row", entry("speed", GONE), false],
    ["a reading with a count", { ...entry("read", GONE), found: 1 }, false],
    ["a reading without its findings", { item: "read", commit: GONE, kept: 1, minutes: 1 }, false],
    ["an item with findings", { ...entry("inputs", GONE), findings: 0 }, false],
    ["a short commit", entry("read", "f".repeat(39)), false],
    ["evidence that is no sha256", entry("inputs", GONE, { evidence: "a".repeat(63) }), false],
    ["no evidence", (({ evidence: _evidence, ...rest }) => rest)(entry("inputs", GONE)), false],
    ["a negative number", entry("inputs", GONE, { left: -1 }), false],
    ["a part of a minute", entry("read", GONE, { minutes: 0.5 }), false],
    ["a number as text", entry("read", GONE, { kept: "1" }), false],
    ["a key of no field", entry("read", GONE, { note: "x" }), false],
  ])("%s", (_name, one, expected) => {
    expect(one === undefined ? readRecord(JSON.stringify(rec(papers()))) !== undefined : fits(one)).toBe(expected);
  });
  it("the table holds the four items, and no list names another", () => {
    expect(otherItems).toEqual(ALL);
    expect(basisItems).toEqual(TESTED);
    expect(carryItems).toEqual(["read"]);
    expect(readyRows.map(({ items }) => items)).toEqual([ALL, READ]);
    expect(zeroWords).toEqual(["only-removes", "only-values", "no-behavior"]);
  });
});
