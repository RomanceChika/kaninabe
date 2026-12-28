import { describe, expect, it } from "vitest";
import { GATE_USAGE } from "./usage.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import { isBlock, readBindings } from "../../../shared/src/bindings.ts";
import type { Bindings } from "../../../shared/src/bindings.ts";
import { factsSchema } from "../facts.ts";
import { main } from "../main.ts";
import { reviewRecord, reviewRuleIds } from "../review-record.ts";
import {
  BRIEF, FINDING, H, IDENTITY, MARKER, MERGE_BASE, OLD_BRIEF, RECORD_PATH, REPO, STANDARD_BINDINGS, answerLink, basisA, brief, briefA, briefB, castsText, clearSteps, serviceBlock,
  diffA, facts, fake, fullA, fullB, green, identityBlock, intentB, linkA, linkB, plain, rd, rec,
} from "./support.ts";
import type { CastSpec, Raw } from "./support.ts";
import { listOf, rawOf } from "./present.ts";

const ROLES = {
  planner: { service: "service-one", model: "model-four" },
  implementer: { service: "service-one", model: "model-one" },
  "reviewer-a": { service: "service-one", model: "model-two" },
  "reviewer-b": { service: "service-two", model: "model-three" },
};
const SECOND: CastSpec["roles"] = {
  planner: { service: "service-one", model: "model-four" },
  implementer: { service: "service-one", model: "model-one" },
  "reviewer-a": { service: "service-one", model: "model-two" },
  "reviewer-b": { service: "service-two", model: "model-three" },
};
/** The bindings of a case: the default cast on `roles`, and the given further casts. */
const bindingsOf = (roles: typeof ROLES, ...more: readonly CastSpec[]): Bindings =>
  readBindings(castsText([{ name: "default", state: "active", roles }, ...more]));
const named = (name: string, state: "active" | "candidate", roles: CastSpec["roles"] = SECOND): CastSpec => ({ name, state, roles });
const oneActor = () => ({
  ...readBindings(identityBlock().join("\n")),
  "cast-default": { state: "active", planner: "i", implementer: "i", reviewer_a: "i", reviewer_b: "i" },
  "actor-i": { name: "I", model: "m-i", service: "svc-i", request: "session" },
  "service-svc-i": {
    guard_scan: "before", guard_words: "before", guard_refuse: "before", guard_read: "confirmed", guard_read_model: "m-r",
    guard_texts: "sender", git_identity: "clone", setup: "script", network: "policy", inputs: "any", start: "session", app: "app-i",
  },
});
const SHARED = { ...ROLES, "reviewer-a": { service: "service-one", model: "model-one" } };
const ONE = { planner: { service: "service-one", model: "model-one" }, implementer: { service: "service-one", model: "model-one" }, "reviewer-a": { service: "service-one", model: "model-one" }, "reviewer-b": { service: "service-one", model: "model-one" } };
/** A per-role naming of four actors (ST-107): the spelling of the record's `cast` and of the brief's line `Cast:`. */
const naming = (planner: string, implementer: string, a: string, b: string): string => `planner=${planner},implementer=${implementer},reviewer-a=${a},reviewer-b=${b}`;
const OF_DEFAULT = naming("default-planner", "default-implementer", "default-reviewer-a", "default-reviewer-b");
const SWAPPED = naming("default-implementer", "default-planner", "default-reviewer-b", "default-reviewer-a");
const FOUR_TIMES = naming("default-implementer", "default-implementer", "default-implementer", "default-implementer");
/** The default bindings with one more actor `weak` on a service block that is changed by `edit` (a service block that the cast C6 or W3 refuses). */
const withWeak = (edit: (block: string) => string, own = "svc-weak"): Bindings =>
  readBindings(`${bindingsText()}actor-weak:\n  name: "weak"\n  service: "${own}"\n  model: "m-weak"\n  request: "session"\n${edit(serviceBlock(own, "app-weak").join("\n"))}\n`);
const WEAK = naming("default-planner", "weak", "default-reviewer-a", "default-reviewer-b");
/** The facts of one record over as many commits as given casts (`undefined` is no key, "{" a malformed version); the rounds never change. */
const casted = (casts: readonly (string | undefined)[], path = RECORD_PATH): Raw =>
  facts(casts.map((cast, i) => ({ paths: [...src(i + 1), path], record: cast === "{" ? "{" : rec(green(casts.length), { cast }) })), { recordPath: path, records: [{ path, status: "added" }] });
const bindingsText = (...more: readonly CastSpec[]): string => castsText([{ name: "default", state: "active", roles: ROLES }, ...more]);
/** The bindings text with the block of one actor of a cast taken out, so that the cast is not well formed. */
const withoutActor = (text: string, actor: string): Bindings => readBindings(text.replace(`actor-${actor}:`, "actor-spare:"));
const sha8 = (n: number): string => H(n).slice(0, 8);
const without = (rounds: readonly Raw[], index: number): Raw[] => rounds.filter((_r, i) => i !== index);
const bA = briefA();
const bB = briefB();
const basis = basisA(H(1));
const fA = fullA(H(2));
const fB = fullB(H(2), 10);
const iB = intentB(H(2), 11);
const g = green;
const V0 = "c".repeat(64);
const V1 = OLD_BRIEF;
/** The rounds after the brief rounds; the cases that are red for the second reviewer hold no clear intent round (brief ST-50, item 9). */
const REST = g().slice(2);
const REST_NO_INTENT = REST.slice(0, 3);
const NO_INTENT = "intent-round reviewer-b";
const fullBwith = (answer: string): Raw => rd("full", "reviewer-b", { commit: H(2), answer });
const intentBwith = (answer: string): Raw => rd("intent", "reviewer-b", { commit: H(2), answer });
const src = (n: number): string[] => [`tools/gate/src/c${n}.ts`];
const sub = "records/sub/ST-99.json";
const noRecord = (): Raw => facts([{ paths: src(1), record: null }, { paths: src(2), record: null }], { recordPath: undefined, records: [], brief: null });

/** The facts with some commits changed: `patches` maps the index of a commit in the chain to the keys that replace its own. */
const edit = (given: Raw, patches: Readonly<Record<number, Raw>>): Raw => ({
  ...given,
  commits: listOf(given["commits"]).map((commit, i) => ({ ...rawOf(commit), ...(patches[i] ?? {}) })),
});
const who = (name: string = IDENTITY.name, email: string = IDENTITY.email): Raw => ({ name, email });
/** The strings of the identity block of the real bindings. */
const realIdentity = (): Record<string, string> => {
  const block = readBindings(readRoot("bindings.yaml"))["identity"];
  if (block === undefined || !isBlock(block)) throw new Error("bindings.yaml has no identity block");
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(block)) if (typeof value === "string") out[key] = value;
  return out;
};
const REAL_IDENTITY = realIdentity();
const OF_REAL: Raw = { author: who(REAL_IDENTITY["author_name"], REAL_IDENTITY["author_email"]), committer: who(REAL_IDENTITY["committer_name"], REAL_IDENTITY["committer_email"]) };
const OTHER = "commit-identity";
const THREE = (): Raw => facts([{ paths: WITH_SRC(1), record: rec(green(3)) }, { paths: WITH_SRC(2), record: rec(green(3)) }, { paths: WITH_SRC(3), record: rec(green(3)) }]);

interface Case {
  readonly name: string;
  readonly given: Raw;
  readonly expected: readonly string[];
  /** Rules this case lets pass although it comes near them (the red rules are the ones expected). */
  readonly silent?: readonly string[];
  readonly roles?: typeof ROLES;
  /** Further casts of the bindings; the default cast is on `roles`. */
  readonly casts?: readonly CastSpec[];
  /** Parsed bindings that replace the ones made from `roles` and `casts`. */
  readonly bindings?: Bindings;
}

/** Three commits: the first adds the record, the others are the given steps (versions as given). */
const three = (versions: readonly unknown[], paths: readonly (readonly string[])[]): Raw =>
  facts(versions.map((record, i) => ({ paths: paths[i] ?? [], record })));
const X = rec(green(3));
const Y = rec;
const WITH_SRC = (n: number): string[] => [...src(n), RECORD_PATH];

const cases: readonly Case[] = [
  { name: "baseline: a record that is complete", given: plain(g()), expected: [], silent: ["record-count", "record-name", "record-removed", "record-malformed", "record-rewritten", "full-round", "diff-open", "diff-range", "intent-round", "unit-missing", "brief-round", "answer", "binding-cast", "commit-identity"] },
  { name: "the clear chain of the fixture", given: facts(clearSteps()), expected: [], silent: ["record-count", "record-rewritten", "full-round", "intent-round"] },
  // 1 record-count
  { name: "no record entry", given: plain(g(), { over: { records: [] } }), expected: ["record-count (pr)"] },
  { name: "a record entry that is only modified", given: plain(g(), { over: { records: [{ path: RECORD_PATH, status: "modified" }] } }), expected: ["record-count (pr)"] },
  { name: "a record entry that is deleted", given: plain(g(), { over: { records: [{ path: RECORD_PATH, status: "deleted" }] } }), expected: ["record-count (pr)"] },
  { name: "two entries, both added", given: plain(g(), { over: { records: [{ path: RECORD_PATH, status: "added" }, { path: "records/OTHER.json", status: "added" }] } }), expected: ["record-count (pr)"] },
  { name: "the one entry is another path than the record path", given: plain(g(), { over: { records: [{ path: "records/OTHER.json", status: "added" }] } }), expected: ["record-count (pr)"] },
  {
    name: "no record path at all: the count and the missing record",
    given: noRecord(),
    expected: ["record-count (pr)", "record-malformed (pr)"],
  },
  {
    name: "a commit that changes another file of records/: once for each such commit, by its sha",
    given: facts([{ paths: [...src(1), RECORD_PATH, "records/OTHER.json"], record: rec(g()) }, { paths: ["records/B.json", "records/C.json"], record: rec(g()) }]),
    expected: [`record-count ${sha8(1)}`, `record-count ${sha8(2)}`],
  },
  // 2 record-name
  { name: "a record path in a subfolder", given: plain(g(), { path: sub }), expected: ["record-name (pr)"] },
  { name: "a record path of a wrong extension", given: plain(g(), { path: "records/ST-99.txt" }), expected: ["record-name (pr)"] },
  { name: "a record path whose id starts with a dash", given: plain(g(), { path: "records/-A.json" }), expected: ["record-name (pr)"] },
  { name: "a record path with no id", given: plain(g(), { path: "records/.json" }), expected: ["record-name (pr)"] },
  {
    name: "(a) only when the path fails, also when the id of the file is not the one of the path",
    given: plain(g(), { path: "records/sub/ST-98.json" }),
    expected: ["record-name (pr)"],
  },
  { name: "an id that is not the id of the file", given: plain(g(), { header: { id: "ST-98", unit: "ST-98" } }), expected: ["record-name (record)"] },
  { name: "a unit that differs from the id", given: plain(g(), { header: { unit: "ST-98" } }), expected: ["record-name (record)"], silent: ["unit-missing"] },
  {
    name: "kind docs with no unit: nothing about the unit, the intent round and the brief rounds",
    given: plain([fA, fB], { header: { kind: "docs", unit: undefined }, over: { brief: null } }),
    expected: [],
    silent: ["record-name", "unit-missing", "intent-round", "brief-round"],
  },
  // 3 record-removed
  {
    name: "a commit that removes the record file, and the record returns as it was",
    given: three([X, null, X], [WITH_SRC(1), [RECORD_PATH], WITH_SRC(3)]),
    expected: [`record-removed ${sha8(2)}`],
  },
  {
    name: "the record returns with fewer rounds",
    given: three([Y([...green(3), rd("question", "implementer", { brief: BRIEF })]), null, X], [WITH_SRC(1), [RECORD_PATH], WITH_SRC(3)]),
    expected: [`record-removed ${sha8(2)}`, `record-rewritten ${sha8(3)}`],
  },
  {
    name: "two commits in a row without the file",
    given: facts([{ paths: WITH_SRC(1), record: X }, { paths: [RECORD_PATH], record: null }, { paths: [RECORD_PATH], record: null }, { paths: WITH_SRC(4), record: rec(green(4)) }]),
    expected: [`record-removed ${sha8(2)}`, `record-removed ${sha8(3)}`, `record-rewritten ${sha8(4)}`],
  },
  {
    name: "a commit without the file before the first version is nothing",
    given: facts([{ paths: src(1), record: null }, { paths: WITH_SRC(2), record: rec(g()) }]),
    expected: [],
    silent: ["record-removed"],
  },
  // 4 record-malformed
  { name: "a head whose record is not JSON", given: plain("{"), expected: ["record-malformed (record)"] },
  { name: "a head whose record has an unknown key", given: plain(JSON.stringify({ ...rec(g()), extra: 1 })), expected: ["record-malformed (record)"] },
  {
    name: "a head with no version after one that had it",
    given: facts([{ paths: WITH_SRC(1), record: rec(g()) }, { paths: [RECORD_PATH], record: null }]),
    expected: [`record-removed ${sha8(2)}`, "record-malformed (record)"],
  },
  { name: "a malformed head and a record path that fails the name", given: plain("{", { path: sub }), expected: ["record-name (pr)", "record-malformed (pr)"] },
  {
    name: "a malformed head: rules 6 to 12 are skipped",
    given: plain("{"),
    roles: { ...ROLES, "reviewer-a": { service: "service-one", model: "model-one" } },
    expected: ["record-malformed (record)"],
  },
  {
    name: "a malformed middle version is skipped",
    given: facts([{ paths: WITH_SRC(1), record: X }, { paths: [RECORD_PATH], record: "{" }, { paths: WITH_SRC(3), record: Y([...green(3), rd("question", "implementer", { brief: BRIEF })]) }]),
    expected: [],
    silent: ["record-malformed", "record-rewritten"],
  },
  // 5 record-rewritten
  {
    name: "two rounds in another order",
    given: three([X, Y([bB, bA, ...green(3).slice(2)]), Y([bB, bA, ...green(3).slice(2)])], [WITH_SRC(1), [RECORD_PATH], src(3)]),
    expected: [`record-rewritten ${sha8(2)}`],
  },
  {
    name: "a round edited",
    given: three([X, Y([bA, bB, basisA(H(1), FINDING), ...green(3).slice(3)]), Y([bA, bB, basisA(H(1), FINDING), ...green(3).slice(3)])], [WITH_SRC(1), [RECORD_PATH], src(3)]),
    expected: [`record-rewritten ${sha8(2)}`],
  },
  {
    name: "the last round dropped",
    given: three([X, Y(green(3).slice(0, 5)), Y(green(3).slice(0, 5))], [WITH_SRC(1), [RECORD_PATH], src(3)]),
    expected: [`record-rewritten ${sha8(2)}`, "intent-round reviewer-b"],
  },
  {
    name: "a malformed version between is skipped and the versions around it are still compared",
    given: three([X, "{", Y(green(3).slice(0, 5))], [WITH_SRC(1), [RECORD_PATH], WITH_SRC(3)]),
    expected: [`record-rewritten ${sha8(3)}`, "intent-round reviewer-b"],
  },
  // 6 full-round
  { name: "no full round of the first reviewer", given: plain(without(g(), 3)), expected: ["full-round reviewer-a"] },
  { name: "no full round of the second reviewer", given: plain(without(g(), 4)), expected: ["full-round reviewer-b"], silent: ["intent-round"] },
  { name: "a findings full round after a clear one", given: plain([...g(), fullA(H(2), FINDING)]), expected: ["full-round reviewer-a"] },
  { name: "a findings full round of the second reviewer after a clear one", given: plain([...g(), fullB(H(2), 12, FINDING)]), expected: ["full-round reviewer-b"] },
  { name: "a findings full round that is history", given: plain([...g(), fullA(H(777), FINDING), fullB(H(777), 12, FINDING)]), expected: [], silent: ["full-round"] },
  { name: "a clear full round on the reviewed point, then a valid clear one that names an older commit", given: plain([...g(), fullA(H(1))]), expected: ["full-round reviewer-a"] },
  { name: "the same for the second reviewer", given: plain([...g(), fullB(H(1), 12)]), expected: ["full-round reviewer-b"] },
  { name: "the same for the intent round", given: plain([...g(), intentB(H(1), 12)]), expected: ["intent-round reviewer-b"] },
  { name: "a full round that names a commit outside the PR is no round", given: plain([bA, bB, basis, fullA(H(777)), fB, iB]), expected: ["full-round reviewer-a"] },
  { name: "full rounds that name the record-only head stand on the reviewed point", given: facts(clearSteps(5)), expected: [], silent: ["full-round", "intent-round"] },
  // 7 diff-open, 8 diff-range
  { name: "a diff round with findings after the full round", given: plain([...g(), diffA(H(2), H(1), FINDING)]), expected: ["diff-open reviewer-a"] },
  { name: "two diff rounds with findings after the full round are one finding", given: plain([...g(), diffA(H(2), H(1), FINDING), diffA(H(2), MERGE_BASE, FINDING)]), expected: ["diff-open reviewer-a"] },
  { name: "a diff round with findings before the full round", given: plain([bA, bB, basis, diffA(H(2), H(1), FINDING), fA, fB, iB]), expected: [], silent: ["diff-open"] },
  { name: "a diff round with findings and no full round at all", given: plain([bA, bB, basis, diffA(H(2), H(1), FINDING), fB, iB]), expected: ["full-round reviewer-a", "diff-open reviewer-a"] },
  { name: "a clear diff round after the full round", given: plain([...g(), diffA(H(2), H(1))]), expected: [], silent: ["diff-open", "diff-range"] },
  { name: "a clear diff round since the merge base, and since a commit before", given: plain([...g(), diffA(H(2), MERGE_BASE), diffA(H(2), H(1))]), expected: [], silent: ["diff-range"] },
  { name: "a diff round with findings and a wrong range reads red for both rules", given: plain([...g(), diffA(H(2), H(2), FINDING)]), expected: ["diff-open reviewer-a", "diff-range reviewer-a"] },
  { name: "a diff round whose commit is outside the PR is history", given: plain([...g(), diffA(H(777), H(1), FINDING), diffA(H(777), H(777))]), expected: [], silent: ["diff-open", "diff-range"] },
  { name: "a clear diff round since the commit itself", given: plain([...g(), diffA(H(2), H(2))]), expected: ["diff-range reviewer-a"] },
  { name: "a clear diff round since a later commit", given: plain([...g(), diffA(H(1), H(2))]), expected: ["diff-range reviewer-a"] },
  { name: "a clear diff round since a sha outside the chain", given: plain([...g(), diffA(H(2), H(777))]), expected: ["diff-range reviewer-a"] },
  { name: "a diff round with no full round before it and a wrong range", given: plain([bA, bB, basis, diffA(H(2), H(2)), fB, iB]), expected: ["full-round reviewer-a", "diff-range reviewer-a"] },
  { name: "a further clear diff round with a legal range does not silence the wrong one", given: plain([...g(), diffA(H(2), H(2)), diffA(H(2), H(1))]), expected: ["diff-range reviewer-a"] },
  { name: "two wrong ranges are two findings", given: plain([...g(), diffA(H(2), H(2)), diffA(H(1), H(2))]), expected: ["diff-range reviewer-a", "diff-range reviewer-a"] },
  { name: "a full round after the wrong range supersedes it", given: plain([...g(), diffA(H(2), H(2)), diffA(H(2), H(1)), fullA(H(2))]), expected: [], silent: ["diff-range", "diff-open"] },
  { name: "a findings full round after the wrong range supersedes it and is itself red", given: plain([...g(), diffA(H(2), H(2), FINDING), fullA(H(2), FINDING)]), expected: ["full-round reviewer-a"], silent: ["diff-range", "diff-open"] },
  { name: "a full round that names an older commit supersedes it and is itself red", given: plain([...g(), diffA(H(2), H(2), FINDING), fullA(H(1))]), expected: ["full-round reviewer-a"], silent: ["diff-open", "diff-range"] },
  { name: "a wrong range after the full round is red again", given: plain([...g(), diffA(H(2), H(2)), fullA(H(2)), diffA(H(2), H(777))]), expected: ["diff-range reviewer-a"] },
  // 9 intent-round
  { name: "no intent round of a stopper PR", given: plain(without(g(), 5)), expected: ["intent-round reviewer-b"] },
  { name: "an intent round with findings", given: plain([...without(g(), 5), intentB(H(2), 12, FINDING)]), expected: ["intent-round reviewer-b"] },
  { name: "an intent round that is history", given: plain([...without(g(), 5), intentB(H(777), 12)]), expected: ["intent-round reviewer-b"] },
  ...(["module", "contract"] as const).map((kind) => ({ name: `no intent round of kind ${kind}`, given: plain(without(g(), 5), { header: { kind } }), expected: ["intent-round reviewer-b"] })),
  ...(["gate-hotfix", "sample", "docs", "wiring"] as const).map((kind) => ({ name: `no intent round of kind ${kind} is nothing`, given: plain(without(g(), 5), { header: { kind } }), expected: [], silent: ["intent-round"] })),
  // 10 unit-missing
  { name: "a stopper record without a unit", given: plain(g(), { header: { unit: undefined }, over: { brief: null } }), expected: ["unit-missing (record)"] },
  { name: "a record without a unit and a path that fails the name", given: plain(g(), { path: sub, header: { unit: undefined }, over: { brief: null } }), expected: ["record-name (pr)", "unit-missing (pr)"] },
  // 11 brief-round
  { name: "(a) no brief although the record has a unit", given: plain(g(), { over: { brief: null } }), expected: ["brief-round (pr)"] },
  { name: "no brief round of the first reviewer", given: plain(without(g(), 0)), expected: ["brief-round reviewer-a"] },
  { name: "brief rounds of the first reviewer on another text only", given: plain([briefA(OLD_BRIEF), ...g().slice(1)]), expected: ["brief-round reviewer-a"] },
  { name: "a brief round with findings after a clear one", given: plain([...g(), briefA(BRIEF, FINDING)]), expected: ["brief-round reviewer-a"] },
  { name: "a brief round with findings after a clear one, of the second reviewer", given: plain([...g(), briefB(BRIEF, FINDING)]), expected: ["brief-round reviewer-b"] },
  { name: "a clear brief round after findings is the last", given: plain([briefA(BRIEF, FINDING), ...g()]), expected: [], silent: ["brief-round"] },
  { name: "the second reviewer read an earlier text and the stopper PR has a clear intent round", given: plain([bA, briefB(OLD_BRIEF), ...g().slice(2)]), expected: [], silent: ["brief-round"] },
  { name: "kind docs with a unit: the second reviewer's brief round on the final text", given: plain(g(), { header: { kind: "docs" } }), expected: [], silent: ["brief-round"] },
  { name: "kind docs with a unit: the second reviewer's brief round on an earlier text", given: plain([bA, briefB(OLD_BRIEF), ...g().slice(2)], { header: { kind: "docs" } }), expected: ["brief-round reviewer-b"] },
  { name: "an earlier text and no intent round", given: plain([bA, briefB(OLD_BRIEF), basis, fA, fB]), expected: ["intent-round reviewer-b", "brief-round reviewer-b"] },
  { name: "no brief round of the second reviewer at all", given: plain(without(g(), 1)), expected: ["brief-round reviewer-b"] },
  { name: "a last earlier brief round with findings", given: plain([bA, briefB(OLD_BRIEF), briefB(OLD_BRIEF, FINDING), ...g().slice(2)]), expected: ["brief-round reviewer-b"] },
  { name: "a clear earlier brief round followed by one with findings", given: plain([bA, briefB(OLD_BRIEF), briefB("c".repeat(64), FINDING), ...g().slice(2)]), expected: ["brief-round reviewer-b"] },
  { name: "an earlier brief round with findings followed by a clear one", given: plain([bA, briefB(OLD_BRIEF, FINDING), briefB(OLD_BRIEF), ...g().slice(2)]), expected: [], silent: ["brief-round"] },
  // 11b brief-round: the chain of a revision that only rewords (brief ST-50)
  { name: "chain: first reviewer findings then clear on the next version with from, second reviewer clear on the first", given: plain([briefA(V1, FINDING), briefB(V1), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT], silent: ["brief-round", "record-malformed"] },
  { name: "chain: the same with the two roles swapped", given: plain([briefB(V1, FINDING), briefA(V1), linkB(BRIEF, V1), ...REST]), expected: [], silent: ["brief-round", "record-malformed"] },
  { name: "chain: two links of the first reviewer", given: plain([briefA(V0, FINDING), briefB(V0), linkA(V1, V0), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT], silent: ["brief-round", "record-malformed"] },
  { name: "chain: two links of the second reviewer", given: plain([briefB(V0, FINDING), briefA(V0), linkB(V1, V0), linkB(BRIEF, V1), ...REST]), expected: [], silent: ["brief-round", "record-malformed"] },
  { name: "chain: a link of the first reviewer and then a link of the second", given: plain([briefA(V0, FINDING), briefB(V0), linkA(V1, V0), linkB(BRIEF, V1), ...REST]), expected: [], silent: ["brief-round", "record-malformed"] },
  { name: "chain: a link of the second reviewer and then a link of the first", given: plain([briefB(V0, FINDING), briefA(V0), linkB(V1, V0), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT], silent: ["brief-round", "record-malformed"] },
  { name: "chain: the from version is covered for neither reviewer (both findings)", given: plain([briefA(V1, FINDING), briefB(V1, FINDING), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: the same with the two roles swapped", given: plain([briefA(V1, FINDING), briefB(V1, FINDING), linkB(BRIEF, V1), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: the from version has no round of either reviewer", given: plain([linkA(BRIEF, V0), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: the from version has no round of either reviewer, roles swapped", given: plain([linkB(BRIEF, V0), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: a chain that returns to a version already taken (first reviewer links)", given: plain([linkA(V1, BRIEF), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: a chain that returns to a version already taken (second reviewer links)", given: plain([linkB(V1, BRIEF), linkB(BRIEF, V1), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: from equal to the version of the same round (first reviewer)", given: plain([linkA(BRIEF, BRIEF), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: from equal to the version of the same round (second reviewer)", given: plain([linkB(BRIEF, BRIEF), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: the last round of the second reviewer on the from version is findings after a clear one", given: plain([briefA(V1), briefB(V1), briefB(V1, FINDING), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: the last round of the first reviewer on the from version is findings after a clear one", given: plain([briefB(V1), briefA(V1), briefA(V1, FINDING), linkB(BRIEF, V1), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: the second reviewer's last round on the committed version is findings and the first reviewer's link names a version clear for the second", given: plain([briefB(V1), briefA(V1), briefB(BRIEF, FINDING), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: the first reviewer's last round on the committed version is findings and the second reviewer's link names a version clear for the first", given: plain([briefA(V1), briefB(V1), briefA(BRIEF, FINDING), linkB(BRIEF, V1), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: a link followed by a round of the same reviewer without from", given: plain([briefA(V1, FINDING), briefB(V1), linkA(BRIEF, V1), briefA(BRIEF), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: a link followed by a round of the same reviewer without from, roles swapped", given: plain([briefB(V1, FINDING), briefA(V1), linkB(BRIEF, V1), briefB(BRIEF), ...REST]), expected: ["brief-round reviewer-a"] },
  { name: "chain: a link followed by a round of the same reviewer with findings", given: plain([briefA(V1, FINDING), briefB(V1), linkA(BRIEF, V1), briefA(BRIEF, FINDING), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-a", "brief-round reviewer-b"] },
  { name: "chain: a link followed by a round of the same reviewer with findings, roles swapped", given: plain([briefB(V1, FINDING), briefA(V1), linkB(BRIEF, V1), briefB(BRIEF, FINDING), ...REST]), expected: ["brief-round reviewer-a", "brief-round reviewer-b"] },
  { name: "chain: a link followed by a round of the same reviewer with findings, roles swapped, no intent round", given: plain([briefB(V1, FINDING), briefA(V1), linkB(BRIEF, V1), briefB(BRIEF, FINDING), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-a", "brief-round reviewer-b"] },
  { name: "chain: a middle version on which the second reviewer's last round is findings", given: plain([briefB(V0), briefA(V0), linkA(V1, V0), briefB(V1, FINDING), linkA(BRIEF, V1), ...REST_NO_INTENT]), expected: [NO_INTENT, "brief-round reviewer-b"] },
  { name: "chain: a middle version on which the first reviewer's last round is findings", given: plain([briefA(V0), briefB(V0), linkB(V1, V0), briefA(V1, FINDING), linkB(BRIEF, V1), ...REST]), expected: ["brief-round reviewer-a"] },
  // 12 answer
  { name: "a full round answer in another repository", given: plain([bA, bB, basis, fA, fullBwith(answerLink(10, "pull", "other/name")), iB]), expected: ["answer (pr)"] },
  { name: "a full round answer on another number", given: plain([bA, bB, basis, fA, fullBwith(answerLink(10, "pull", REPO, 81)), iB]), expected: ["answer (pr)"] },
  { name: "an intent round answer on another number", given: plain([bA, bB, basis, fA, fB, intentBwith(answerLink(11, "pull", REPO, 81))]), expected: ["answer (pr)"] },
  { name: "a brief round answer in another repository", given: plain([bA, rd("brief", "reviewer-b", { brief: BRIEF, answer: answerLink(3, "issues", "other/name") }), ...g().slice(2)]), expected: ["answer (pr)"] },
  { name: "a brief round answer on an issue of this repository with another number", given: plain([bA, rd("brief", "reviewer-b", { brief: BRIEF, answer: answerLink(3, "issues", REPO, 7) }), ...g().slice(2)]), expected: [], silent: ["answer"] },
  { name: "a plan round answer on an issue, in no order with those of the pull request", given: plain([rd("plan", "reviewer-b", { brief: BRIEF, plan: BRIEF, answer: answerLink(99, "issues", REPO, 7) }), ...g()]), expected: [], silent: ["answer"] },
  { name: "comment ids that are equal", given: plain([...without(g(), 5), intentB(H(2), 10)]), expected: ["answer (pr)"] },
  { name: "comment ids that decrease", given: plain([...without(g(), 5), intentB(H(2), 9)]), expected: ["answer (pr)"] },
  { name: "comment ids in the array order, the intent round first", given: plain([bA, bB, basis, fA, intentB(H(2), 10), fullB(H(2), 11)]), expected: [], silent: ["answer"] },
  { name: "the repository in another letter case", given: plain([bA, bB, basis, fA, fullBwith(answerLink(10, "pull", "OWNER/Name")), iB]), expected: [], silent: ["answer"] },
  { name: "an answer of a round that is history is read too", given: plain([...g(), rd("full", "reviewer-b", { commit: H(777), answer: answerLink(12, "pull", "other/name") })]), expected: ["answer (pr)"] },
  { name: "several answers wrong are one finding", given: plain([bA, bB, basis, fA, fB, intentBwith(answerLink(5, "pull", "other/name", 1))]), expected: ["answer (pr)"] },
  { name: "one actor declared separately for all four roles", given: plain(g()), bindings: oneActor(), expected: [] },
  // Separate actors may share a name, a model, a service or both model and service.
  { name: "the second reviewer shares only the name of the implementer", given: plain(g()), bindings: readBindings(bindingsText().replace('name: "default-reviewer-b"', 'name: "default-implementer"')), expected: [] },
  { name: "the first reviewer on the model of the implementer", given: plain(g()), roles: { ...ROLES, "reviewer-a": { service: "service-one", model: "model-one" } }, expected: [] },
  { name: "the second reviewer on the model of the implementer", given: plain(g()), roles: { ...ROLES, "reviewer-b": { service: "service-two", model: "model-one" } }, expected: [] },
  { name: "the two reviewers on one model", given: plain(g()), roles: { ...ROLES, "reviewer-b": { service: "service-two", model: "model-two" } }, expected: [] },
  { name: "the second reviewer on the service of the implementer", given: plain(g()), roles: { ...ROLES, planner: { service: "service-two", model: "model-four" }, "reviewer-b": { service: "service-one", model: "model-three" } }, expected: [] },
  { name: "the second reviewer shares both model and service with the implementer", given: plain(g()), roles: { ...ROLES, planner: { service: "service-two", model: "model-four" }, "reviewer-b": { service: "service-one", model: "model-one" } }, expected: [] },
  { name: "the planner on the model of the first reviewer", given: plain(g()), roles: { ...ROLES, planner: { service: "service-one", model: "model-two" } }, expected: [] },
  { name: "the planner on the model of the second reviewer", given: plain(g()), roles: { ...ROLES, planner: { service: "service-one", model: "model-three" } }, expected: [] },
  { name: "the planner on the service of both reviewers", given: plain(g()), roles: { ...ROLES, "reviewer-a": { service: "service-two", model: "model-two" }, planner: { service: "service-two", model: "model-four" } }, expected: [] },
  { name: "both reviewers on one service and the planner on another: no finding", given: plain(g()), roles: { ...ROLES, "reviewer-a": { service: "service-two", model: "model-two" }, "reviewer-b": { service: "service-two", model: "model-three" } }, expected: [] },
  { name: "the planner on the service of the first reviewer alone is allowed", given: plain(g()), expected: [] },
  { name: "the planner on the service of the second reviewer alone is allowed", given: plain(g()), roles: { ...ROLES, planner: { service: "service-two", model: "model-four" } }, expected: [] },
  { name: "the planner is the actor of the implementer: no finding", given: plain(g()), bindings: readBindings(bindingsText().replace('planner: "default-planner"', 'planner: "default-implementer"')), expected: [], silent: ["binding-cast"] },
  { name: "the first reviewer on the service of the implementer is allowed", given: plain(g()), expected: [] },
  // 15 binding-cast (ST-32, 4.3)
  { name: "no cast key: the default cast is judged", given: plain(g()), expected: [], silent: ["binding-cast"] },
  { name: "cast default written out", given: plain(g(), { header: { cast: "default" } }), expected: [], silent: ["binding-cast"] },
  { name: "a named cast that is well formed and active", given: plain(g(), { header: { cast: "second" } }), casts: [named("second", "active")], expected: [], silent: ["binding-cast"] },
  { name: "an earlier version with default and a head without the key", given: casted(["default", undefined]), expected: [], silent: ["binding-cast"] },
  { name: "an earlier version without the key and a head with default", given: casted([undefined, "default"]), expected: [], silent: ["binding-cast"] },
  { name: "the judged cast is the named one: its actors share a model", given: plain(g(), { header: { cast: "second" } }), casts: [named("second", "active", SHARED)], expected: [] },
  { name: "the judged cast is the named one: the default cast's actors share a model and the named cast's do not", given: plain(g(), { header: { cast: "second" } }), roles: SHARED, casts: [named("second", "active")], expected: [] },
  { name: "a cast that the base does not have, also when the default cast's actors share a model", given: plain(g(), { header: { cast: "third" } }), roles: SHARED, expected: ["binding-cast (record)"] },
  { name: "a named cast that is a candidate whose actors share a model and a service", given: plain(g(), { header: { cast: "second" } }), casts: [named("second", "candidate", ONE)], expected: ["binding-cast (record)"] },
  { name: "the cast changed within the PR: earlier version without the key, head second", given: casted([undefined, "second"]), casts: [named("second", "active")], expected: ["binding-cast (record)"] },
  { name: "the cast changed within the PR: earlier second, head third", given: casted(["second", "third"]), casts: [named("second", "active"), named("third", "active")], expected: ["binding-cast (record)"] },
  { name: "every earlier version counts, not only the last one: earlier without the key, second, head second", given: casted([undefined, "second", "second"]), casts: [named("second", "active")], expected: ["binding-cast (record)"] },
  { name: "every earlier version counts: earlier second, third, head third", given: casted(["second", "third", "third"]), casts: [named("second", "active"), named("third", "active")], expected: ["binding-cast (record)"] },
  { name: "every earlier version counts: the only differing version is in the middle (second, third, second, head second)", given: casted(["second", "third", "second", "second"]), casts: [named("second", "active"), named("third", "active")], expected: ["binding-cast (record)"] },
  { name: "three versions second, third, second are one finding", given: casted(["second", "third", "second"]), casts: [named("second", "active"), named("third", "active")], expected: ["binding-cast (record)"] },
  { name: "a malformed version between is passed over: earlier second, malformed, head second", given: casted(["second", "{", "second"]), casts: [named("second", "active")], expected: [], silent: ["binding-cast"] },
  { name: "earlier second and head third that the bindings lack: the finding of step 3 and no other", given: casted(["second", "third"]), casts: [named("second", "active")], expected: ["binding-cast (record)"] },
  { name: "earlier second and head third whose block is malformed: the finding of step 3 and no stop", given: casted(["second", "third"]), casts: [named("second", "active")], bindings: withoutActor(bindingsText(named("second", "active"), named("third", "active")), "third-implementer"), expected: ["binding-cast (record)"] },
  { name: "a head without a well-formed record after an earlier version that names an absent cast: the default cast is judged", given: casted(["zzz", "{"]), roles: SHARED, expected: ["record-malformed (record)"], silent: ["binding-cast"] },
  { name: "a finding of the chain rules stands before the finding of binding-cast", given: plain(without(g(), 3), { header: { cast: "third" } }), expected: ["full-round reviewer-a", "binding-cast (record)"] },
  { name: "the path of binding-cast is (pr) for a record path that is not records/<id>.json: a cast that is not active", given: plain(g(), { path: sub, header: { cast: "second" } }), casts: [named("second", "candidate")], expected: ["record-name (pr)", "binding-cast (pr)"] },
  { name: "the path of binding-cast is (pr) for a record path that is not records/<id>.json: the cast changed", given: casted([undefined, "second"], sub), casts: [named("second", "active")], expected: ["record-name (pr)", "binding-cast (pr)"] },
  { name: "the path of binding-cast is (pr) for a record path that is not records/<id>.json", given: plain(g(), { path: sub, header: { cast: "third" } }), expected: ["record-name (pr)", "binding-cast (pr)"] },
  // 15b binding-cast with a per-role naming (ST-107)
  { name: "a naming of the actors of the default cast: no cast block needed", given: plain(g(), { header: { cast: OF_DEFAULT } }), expected: [], silent: ["binding-cast", "record-malformed"] },
  { name: "a naming in another assignment than every cast block", given: plain(g(), { header: { cast: SWAPPED } }), expected: [], silent: ["binding-cast"] },
  { name: "a naming of one actor for all four roles", given: plain(g(), { header: { cast: FOUR_TIMES } }), expected: [], silent: ["binding-cast"] },
  { name: "a naming that is the same value in every version", given: casted([OF_DEFAULT, OF_DEFAULT]), expected: [], silent: ["binding-cast"] },
  { name: "a naming of an actor that the base does not have", given: plain(g(), { header: { cast: naming("default-planner", "default-implementer", "default-reviewer-a", "nobody") } }), expected: ["binding-cast (record)"] },
  { name: "a naming of an actor that the base does not have, for each of the four roles", given: plain(g(), { header: { cast: naming("nobody", "default-implementer", "default-reviewer-a", "default-reviewer-b") } }), expected: ["binding-cast (record)"] },
  { name: "a naming whose implementer is on a service with guard_read unconfirmed", given: plain(g(), { header: { cast: WEAK } }), bindings: withWeak((b) => b.replace('guard_read: "confirmed"', 'guard_read: "unconfirmed"').replace('  guard_read_model: "model-four"\n', "")), expected: ["binding-cast (record)"] },
  { name: "a naming whose implementer is on a service with git_identity unconfirmed", given: plain(g(), { header: { cast: WEAK } }), bindings: withWeak((b) => b.replace('git_identity: "clone"', 'git_identity: "unconfirmed"')), expected: ["binding-cast (record)"] },
  { name: "a naming whose implementer is on a service that is the same as C6 allows", given: plain(g(), { header: { cast: WEAK } }), bindings: withWeak((b) => b.replace('guard_read: "confirmed"', 'guard_read: "declared"')), expected: [], silent: ["binding-cast"] },
  { name: "a naming of a reviewer on a service with guard_read unconfirmed: C6 asks only the implementer", given: plain(g(), { header: { cast: naming("default-planner", "default-implementer", "weak", "default-reviewer-b") } }), bindings: withWeak((b) => b.replace('guard_read: "confirmed"', 'guard_read: "unconfirmed"').replace('  guard_read_model: "model-four"\n', "")), expected: [], silent: ["binding-cast"] },
  { name: "a naming of an actor whose service has no block: a finding and no stop", given: plain(g(), { header: { cast: WEAK } }), bindings: readBindings(`${bindingsText()}actor-weak:\n  name: "weak"\n  service: "svc-none"\n  model: "m-weak"\n  request: "session"\n`), expected: ["binding-cast (record)"] },
  { name: "a naming of an actor whose service block is not well formed: a finding and no stop", given: plain(g(), { header: { cast: WEAK } }), bindings: withWeak((b) => b.replace('  guard_scan: "before"\n', "")), expected: ["binding-cast (record)"] },
  { name: "a naming of an actor whose block lacks its model: a finding and no stop", given: plain(g(), { header: { cast: WEAK } }), bindings: readBindings(`${bindingsText()}actor-weak:\n  name: "weak"\n  service: "service-one"\n  request: "session"\n`), expected: ["binding-cast (record)"] },
  { name: "the value changed within the PR: a name, then a naming of the same four actors", given: casted(["default", OF_DEFAULT]), expected: ["binding-cast (record)"] },
  { name: "the value changed within the PR: no key, then a naming of the same four actors", given: casted([undefined, OF_DEFAULT]), expected: ["binding-cast (record)"] },
  { name: "the value changed within the PR: a naming, then default", given: casted([OF_DEFAULT, "default"]), expected: ["binding-cast (record)"] },
  { name: "the value changed within the PR: a naming, then a naming of other actors", given: casted([OF_DEFAULT, SWAPPED]), expected: ["binding-cast (record)"] },
  { name: "the value changed within the PR: a naming, then a name that the base has", given: casted([OF_DEFAULT, "second"]), casts: [named("second", "active")], expected: ["binding-cast (record)"] },
  { name: "a naming that leaves a role out is malformed: the default cast is judged", given: plain(g(), { header: { cast: "planner=default-planner,implementer=default-implementer,reviewer-a=default-reviewer-a" } }), expected: ["record-malformed (record)"], silent: ["binding-cast"] },
  { name: "a naming with the roles in another order is malformed", given: plain(g(), { header: { cast: "implementer=default-implementer,planner=default-planner,reviewer-a=default-reviewer-a,reviewer-b=default-reviewer-b" } }), expected: ["record-malformed (record)"], silent: ["binding-cast"] },
  { name: "a naming that names a role twice is malformed", given: plain(g(), { header: { cast: `${OF_DEFAULT},planner=default-planner` } }), expected: ["record-malformed (record)"], silent: ["binding-cast"] },
  { name: "a finding of the chain rules stands before the finding of binding-cast of a naming", given: plain(without(g(), 3), { header: { cast: naming("a", "b", "c", "d") } }), expected: ["full-round reviewer-a", "binding-cast (record)"] },
  // 16 commit-identity (ST-33, 4.5)
  { name: "every commit plain, both identities equal, other keys present: nothing", given: edit(plain(g()), { 0: { keys: ["feat", "other-key"] }, 1: { keys: ["fix"] } }), expected: [], silent: [OTHER] },
  { name: "a commit not in the plain form", given: edit(plain(g()), { 1: { form: "other", author: who("", ""), committer: who("", ""), keys: [] } }), expected: [`${OTHER} ${sha8(2)}`] },
  { name: "an author name that differs", given: edit(plain(g()), { 0: { author: who("u") } }), expected: [`${OTHER} ${sha8(1)}`] },
  { name: "an author address that differs", given: edit(plain(g()), { 0: { author: who(IDENTITY.name, "u@example.com") } }), expected: [`${OTHER} ${sha8(1)}`] },
  { name: "a committer name that differs", given: edit(plain(g()), { 1: { committer: who("u") } }), expected: [`${OTHER} ${sha8(2)}`] },
  { name: "a committer address that differs", given: edit(plain(g()), { 1: { committer: who(IDENTITY.name, "u@example.com") } }), expected: [`${OTHER} ${sha8(2)}`] },
  { name: "a refused key", given: edit(plain(g()), { 1: { keys: ["co-authored-by"] } }), expected: [`${OTHER} ${sha8(2)}`] },
  { name: "the other refused key of the block", given: edit(plain(g()), { 0: { keys: ["feat", "refused-key"] } }), expected: [`${OTHER} ${sha8(1)}`] },
  { name: "a name that differs only in the case of a letter", given: edit(plain(g()), { 0: { author: who("T") } }), expected: [`${OTHER} ${sha8(1)}`] },
  { name: "an address with a trailing space", given: edit(plain(g()), { 0: { committer: who(IDENTITY.name, `${IDENTITY.email} `) } }), expected: [`${OTHER} ${sha8(1)}`] },
  { name: "author and committer both differ: one finding", given: edit(plain(g()), { 0: { author: who("u"), committer: who("v") } }), expected: [`${OTHER} ${sha8(1)}`] },
  { name: "three commits of which the first and the third are at fault: two findings in the order of the chain", given: edit(THREE(), { 0: { author: who("u") }, 2: { keys: ["co-authored-by"] } }), expected: [`${OTHER} ${sha8(1)}`, `${OTHER} ${sha8(3)}`] },
  { name: "the order: a finding of the chain rules then commit-identity", given: edit(plain(without(g(), 3)), { 0: { author: who("u") } }), roles: SHARED, expected: ["full-round reviewer-a", `${OTHER} ${sha8(1)}`] },
  { name: "the order: binding-cast and commit-identity", given: edit(plain(g(), { header: { cast: "third" } }), { 0: { author: who("u") } }), expected: ["binding-cast (record)", `${OTHER} ${sha8(1)}`] },
  { name: "the order: a head with a malformed record, then commit-identity", given: edit(plain("{"), { 0: { author: who("u") } }), expected: ["record-malformed (record)", `${OTHER} ${sha8(1)}`] },
  { name: "a finding of the chain rules does not hide commit-identity", given: edit(plain(without(g(), 3)), { 1: { keys: ["co-authored-by"] } }), expected: ["full-round reviewer-a", `${OTHER} ${sha8(2)}`] },
];

const NOT_WELL_FORMED = "bindings.yaml: the default cast is not well formed";
const IDENTITY_STOP = "bindings.yaml: the identity block is not well formed";

const run = (given: Raw, roles = ROLES, casts: readonly CastSpec[] = []): string[] => brief(reviewRecord(factsSchema.parse(given), bindingsOf(roles, ...casts)));

const inFile = (value: unknown, name = "in.json", extra: Record<string, string> = {}): Record<string, string> => ({
  [name]: typeof value === "string" ? value : JSON.stringify(value),
  "bindings.yaml": STANDARD_BINDINGS,
  ...extra,
});
const go = (fileMap: Record<string, string>, file = "in.json"): { code: number; out: string[] } => {
  const f = fake({ "tools/gate/ai-tool-config.tsv": readRoot("tools/gate/ai-tool-config.tsv"), ...fileMap });
  return { code: main(["review-record", file], f.io), out: f.out };
};

describe("gate review-record, the rules (brief S0-2b1, 4.4)", () => {
  it.each(cases.map((c) => [c.name, c] as const))("%s", (_name, c) => {
    expect(c.bindings === undefined ? run(c.given, c.roles, c.casts) : brief(reviewRecord(factsSchema.parse(c.given), c.bindings))).toEqual(c.expected);
  });

  it.each([
    ["cast-default", "reviewer_b", "a well-formed head", plain(g())],
    ["actor-i", "model", "a well-formed head", plain(g())],
    ["cast-default", "reviewer_b", "a malformed head", plain("{")],
  ] as const)(
    "stops when the shared actor cast lacks %s.%s with %s", (block, key, _head, given) => {
      const bindings = oneActor();
      Reflect.deleteProperty(bindings[block], key);
      expect(() => reviewRecord(factsSchema.parse(given), bindings)).toThrow(NOT_WELL_FORMED);
    },
  );

  it("has a red case and a silent case for every rule it knows (the rule list is data)", () => {
    const red = new Set(cases.flatMap((c) => c.expected.map((line) => line.split(" ")[0])));
    const silent = new Set(cases.flatMap((c) => c.silent ?? []));
    expect([...reviewRuleIds].filter((id) => !red.has(id))).toEqual([]);
    expect([...reviewRuleIds].filter((id) => !silent.has(id))).toEqual([]);
    expect([...red, ...silent].filter((id) => !reviewRuleIds.some((rule) => rule === id))).toEqual([]);
  });

  it("has the 14 rules in order, with commit-identity last", () => {
    expect(reviewRuleIds).toEqual([
      "record-count", "record-name", "record-removed", "record-malformed", "record-rewritten", "full-round", "diff-open", "diff-range",
      "intent-round", "unit-missing", "brief-round", "answer", "binding-cast", "commit-identity",
    ]);
  });
});

describe("gate review-record on the command line (brief S0-2b1, 4.8)", () => {

  it("prints green and exits 0, reading the input, bindings.yaml and the base list", () => {
    expect(go(inFile(plain(g())))).toEqual({ code: 0, out: ["gate review-record: green"] });
  });

  it("prints one line per finding, then the count, and exits 1", () => {
    expect(go(inFile(plain(without(g(), 3))))).toEqual({
      code: 1,
      out: [expect.stringMatching(/^full-round reviewer-a: \S/), "gate review-record: 1 finding(s)"],
    });
  });

  it("reads the bindings from bindings.yaml of the base", () => {
    const broken = STANDARD_BINDINGS.replace("cast-default:", "cast-other:");
    expect(go(inFile(plain(g()), "in.json", { "bindings.yaml": broken }))).toEqual({
      code: 2, out: [`gate: could not run (${NOT_WELL_FORMED})`],
    });
  });

  it.each([undefined, "astraimpl", "astrareview", "astraplan", "astra", "astraall"])("reads the real bindings.yaml with cast %s", (cast) => {
    const record = cast === undefined ? plain(g()) : plain(g(), { header: { cast } });
    const result = go(inFile(edit(record, { 0: OF_REAL, 1: OF_REAL }), "in.json", { "bindings.yaml": readRoot("bindings.yaml") }));
    expect(result).toEqual({ code: 0, out: ["gate review-record: green"] });
  });

  it("reads a cast-default whose planner is on a service that is declared (ST-51): the gate goes on", () => {
    const bindings = `${STANDARD_BINDINGS.replace('  service: "service-one"\n  model: "model-four"', '  service: "service-three"\n  model: "model-four"')}${serviceBlock("service-three", "app-three").join("\n").replace('guard_read: "confirmed"', 'guard_read: "declared"')}\n`;
    expect(go(inFile(plain(g()), "in.json", { "bindings.yaml": bindings }))).toEqual({ code: 0, out: ["gate review-record: green"] });
  });

  it("exits 2 with a fixed text when the input file is missing, is not JSON, does not fit the schema, or is not a chain: four different texts", () => {
    const texts = [
      go({ "bindings.yaml": STANDARD_BINDINGS }).out,
      go(inFile("{")).out,
      go(inFile({ ...plain(g()), pr: 0, extra: 1 })).out,
      go(inFile(facts(clearSteps(), { head: H(4) }))).out,
    ];
    expect(texts).toEqual([
      ["gate: could not run (the facts file is not there)"],
      ["gate: could not run (the facts file is not JSON)"],
      ["gate: could not run (the facts do not fit the schema (2 issue(s)))"],
      ["gate: could not run (the commits are not a chain from the merge base to the head)"],
    ]);
  });

  it.each([
    ["is not there", {}, "bindings.yaml is not there"],
    ["is refused by its reader, with a line number", { "bindings.yaml": 'a: true\nB: 1' }, "bindings.yaml: line 2: unsupported line"],
    ["has no cast-default", { "bindings.yaml": STANDARD_BINDINGS.replace("cast-default:", "cast-other:") }, NOT_WELL_FORMED],
    ["has a cast-default with a missing actor", { "bindings.yaml": STANDARD_BINDINGS.replace("actor-three:", "actor-spare:") }, NOT_WELL_FORMED],
    ["has a cast-default with a service block that lacks a key", { "bindings.yaml": STANDARD_BINDINGS.replace('  app: "app-two"\n', "") }, NOT_WELL_FORMED],
    ["has a cast-default of four keys: no planner", { "bindings.yaml": STANDARD_BINDINGS.replace('  planner: "four"\n', "") }, NOT_WELL_FORMED],
    ["has a cast-default whose planner has no actor block", { "bindings.yaml": STANDARD_BINDINGS.replace("actor-four:", "actor-spare:") }, NOT_WELL_FORMED],
    ["has a cast-default whose planner has no service", { "bindings.yaml": STANDARD_BINDINGS.replace('  service: "service-one"\n  model: "model-four"', '  model: "model-four"') }, NOT_WELL_FORMED],
    ["has a cast-default whose planner has no model", { "bindings.yaml": STANDARD_BINDINGS.replace('  model: "model-four"\n', "") }, NOT_WELL_FORMED],
    ["has a cast-default whose planner is on a service without a block", { "bindings.yaml": STANDARD_BINDINGS.replace('  service: "service-one"\n  model: "model-four"', '  service: "service-nine"\n  model: "model-four"') }, NOT_WELL_FORMED],
    ["has a cast-default that is a candidate", { "bindings.yaml": STANDARD_BINDINGS.replace('state: "active"', 'state: "candidate"') }, NOT_WELL_FORMED],
    ["has no identity block", { "bindings.yaml": STANDARD_BINDINGS.replace("\nidentity:\n", "\nidentity-x:\n") }, IDENTITY_STOP],
    ["has an identity block with a key missing", { "bindings.yaml": STANDARD_BINDINGS.replace('  author_name: "t"\n', "") }, IDENTITY_STOP],
  ])("exits 2 when bindings.yaml %s", (_name, extra, reason) => {
    const map: Record<string, string> = { "in.json": JSON.stringify(plain(g())), ...extra };
    expect(go(map)).toEqual({ code: 2, out: [`gate: could not run (${reason})`] });
  });

  it.each([
    ["a record that names a cast whose block is malformed, with a finding of the chain rules", plain(without(g(), 3), { header: { cast: "second" } }), { "bindings.yaml": bindingsText(named("second", "active")).replace("actor-second-implementer:", "actor-spare:") }, "bindings.yaml: the cast is not well formed"],
    ["a default cast that is not well formed while the record names an absent cast", plain(g(), { header: { cast: "third" } }), { "bindings.yaml": STANDARD_BINDINGS.replace("cast-default:", "cast-other:") }, NOT_WELL_FORMED],
    ["a commit at fault, a finding of the chain rules and an identity block with a key missing: the stop and nothing else", edit(plain(without(g(), 3)), { 0: { author: who("u") } }), { "bindings.yaml": STANDARD_BINDINGS.replace('  author_name: "t"\n', "") }, IDENTITY_STOP],
    ["a default cast that is not well formed and no identity block: the reason of the default cast", plain(g()), { "bindings.yaml": STANDARD_BINDINGS.replace("cast-default:", "cast-other:").replace("\nidentity:\n", "\nidentity-x:\n") }, NOT_WELL_FORMED],
    ["an identity block that is not well formed and a record that names a cast whose block is malformed: the reason of the identity block", plain(g(), { header: { cast: "second" } }), { "bindings.yaml": bindingsText(named("second", "active")).replace("actor-second-implementer:", "actor-spare:").replace('  author_name: "t"\n', "") }, IDENTITY_STOP],
  ])("exits 2 for %s, and prints nothing else (ST-32, 4.3)", (_name, given, extra, reason) => {
    expect(go({ "in.json": JSON.stringify(given), ...extra })).toEqual({ code: 2, out: [`gate: could not run (${reason})`] });
  });

  it("answers the usage line, with the three commands, to a missing or extra argument", () => {
    const f = fake({});
    expect(main(["review-record"], f.io)).toBe(2);
    expect(main(["review-record", "a", "b"], f.io)).toBe(2);
    expect(f.out).toEqual([...GATE_USAGE, ...GATE_USAGE]);
  });
});

describe("nothing a PR chose reaches the output (brief S0-2b1, done-when 4)", () => {
  const pathOf = `records/${MARKER}.json`;

  it.each([
    ["the place of a record", plain(g(), { header: { place: MARKER } }), 0],
    ["an owner in a link", plain([...without(g(), 4), rd("full", "reviewer-b", { commit: H(2), answer: answerLink(10, "pull", `${MARKER}/name`) })]), 1],
    ["an unknown key of a record", plain(JSON.stringify({ ...rec(g()), [MARKER]: 1 })), 1],
    ["a malformed version", plain(`{${MARKER}`), 1],
    ["the unit of a record that differs from its id", plain(g(), { header: { unit: MARKER } }), 1],
    ["the id of a record that is not the id of its file", plain(g(), { header: { id: MARKER, unit: MARKER } }), 1],
    ["the id of a record in the path that fits", plain(g(), { path: pathOf, header: { id: MARKER, unit: MARKER } }), 0],
    ["a round with a commit that is not a sha", plain([...g(), rd("basis", "reviewer-a", { commit: MARKER })]), 1],
    ["an unknown key of a round", plain(JSON.stringify(rec([{ ...fullA(H(2)), [MARKER]: 1 }]))), 1],
    ["the path of a commit under records/", facts([{ paths: [...src(1), RECORD_PATH, `records/${MARKER}.json`], record: rec(g()) }]), 1],
    ["a record path that fails the name pattern", plain(g(), { path: `records/${MARKER}/x.json` }), 1],
    ["a record path that fits it, with the id of the record another", plain(g(), { path: pathOf }), 1],
    ["a record path that fits it, in a malformed record", plain("{", { path: pathOf }), 1],
    ["a record entry of another path", plain(g(), { over: { records: [{ path: pathOf, status: "added" }] } }), 1],
    ["a commit path elsewhere", facts([{ paths: [...src(1), RECORD_PATH, MARKER], record: rec(g()) }]), 1],
  ])("prints no marker: %s", (_name, value, code) => {
    const result = go(inFile(value));
    expect(result.code).toBe(code);
    expect(result.out.filter((line) => line.includes(MARKER))).toEqual([]);
  });

  it("prints (record) for the record path that fits the pattern", () => {
    expect(go(inFile(plain(g(), { path: pathOf }))).out[0]).toMatch(/^record-name \(record\): /);
  });

  it.each([
    ["a record path outside records/", { ...plain(g()), recordPath: `${MARKER}/x.json` }],
    ["a records entry outside records/", { ...plain(g()), records: [{ path: `${MARKER}.json`, status: "added" }] }],
    ["an unknown key whose name is the marker", { ...plain(g()), [MARKER]: 1 }],
    ["the marker as a wrong value", { ...plain(g()), pr: MARKER }],
    ["a repository that is the marker with white space", { ...plain(g()), repository: `${MARKER} x` }],
    ["a head that is not a sha", { ...plain(g()), head: MARKER }],
    ["an input that is not JSON", `{${MARKER}`],
  ])("exits 2 and prints no marker: %s", (_name, value) => {
    const result = go(inFile(value, `${MARKER}-in.json`), `${MARKER}-in.json`);
    expect(result.code).toBe(2);
    expect(result.out).toHaveLength(1);
    expect(result.out[0]).toMatch(/^gate: could not run \(/);
    expect(result.out.filter((line) => line.includes(MARKER))).toEqual([]);
  });

  it("does not print the name of an input file that is missing", () => {
    const result = go({ "bindings.yaml": STANDARD_BINDINGS }, `${MARKER}.json`);
    expect(result.code).toBe(2);
    expect(result.out.join("")).not.toContain(MARKER);
  });
});

describe("the messages and the paths of binding-cast, and the name of a cast never reaches the output (ST-32, 4.3)", () => {
  const CAST = "zzmarkerzz";
  const messagesOf = (given: Raw, ...casts: readonly CastSpec[]): string[] =>
    reviewRecord(factsSchema.parse(given), bindingsOf(ROLES, ...casts)).filter((f) => f.rule === "binding-cast").map((f) => f.message);

  it("says why in the fixed sentence of the step", () => {
    expect(messagesOf(plain(g(), { header: { cast: "third" } }))).toEqual(["the record names a cast that the base does not have"]);
    expect(messagesOf(plain(g(), { header: { cast: "second" } }), named("second", "candidate"))).toEqual(["the record names a cast that is not active"]);
    expect(messagesOf(casted([undefined, "second"]), named("second", "active"))).toEqual(["the cast changed within the PR"]);
  });

  it.each([
    ["an absent cast", plain(g(), { header: { cast: CAST } }), []],
    ["a candidate cast", plain(g(), { header: { cast: CAST } }), [named(CAST, "candidate")]],
    ["a change to a cast", casted([undefined, CAST]), [named(CAST, "active")]],
  ])("neither the path nor the message of a finding holds the name of the cast: %s", (_name, given, casts) => {
    const found = reviewRecord(factsSchema.parse(given), bindingsOf(ROLES, ...casts));
    expect(found.map((f) => f.rule)).toContain("binding-cast");
    expect(found.filter((f) => f.path.includes(CAST) || f.message.includes(CAST))).toEqual([]);
  });

  it("the stop of a cast that is not well formed names no cast either, through the command", () => {
    const text = bindingsText(named(CAST, "active")).replace(`actor-${CAST}-implementer:`, "actor-spare:");
    const result = go({ "in.json": JSON.stringify(plain(g(), { header: { cast: CAST } })), "bindings.yaml": text });
    expect(result).toEqual({ code: 2, out: ["gate: could not run (bindings.yaml: the cast is not well formed)"] });
  });
});

describe("the rule commit-identity: the messages, the paths, and no value in an output (ST-33, 4.5)", () => {
  const found = (given: Raw, bindings: Bindings = bindingsOf(ROLES)) => reviewRecord(factsSchema.parse(given), bindings).filter((f) => f.rule === OTHER);

  it("says why in the four fixed sentences, the first line that applies", () => {
    const other = { form: "other", author: who("", ""), committer: who("", ""), keys: [] };
    expect(found(edit(plain(g()), { 0: other })).map((f) => f.message)).toEqual(["the commit object is not in the plain form"]);
    expect(found(edit(plain(g()), { 0: { author: who("u"), committer: who("v"), keys: ["co-authored-by"] } })).map((f) => f.message)).toEqual(["the author is not the identity of the bindings"]);
    expect(found(edit(plain(g()), { 0: { committer: who("v"), keys: ["co-authored-by"] } })).map((f) => f.message)).toEqual(["the committer is not the identity of the bindings"]);
    expect(found(edit(plain(g()), { 0: { keys: ["co-authored-by"] } })).map((f) => f.message)).toEqual(["a line of the message opens with a refused key"]);
  });

  it("the path is the first 8 characters of the id of the commit", () => {
    expect(found(edit(plain(g()), { 1: { keys: ["co-authored-by"] } })).map((f) => f.path)).toEqual([sha8(2)]);
  });

  it("no output holds the name, the address or the key: each is a marker used nowhere else", () => {
    const text = STANDARD_BINDINGS.replace('author_name: "t"', 'author_name: "zzblockname"').replace('committer_email: "t@example.com"', 'committer_email: "zzblock@example.com"').replace("refused-key", "zzblockkey");
    const given = edit(plain(g()), { 0: { author: who("zzcommitname", "zzcommit@example.com") }, 1: { keys: ["zzblockkey"] } });
    const out = found(given, readBindings(text));
    expect(out).toHaveLength(2);
    for (const f of out) expect(`${f.path} ${f.message}`).not.toMatch(/zz/);
    const result = go({ "in.json": JSON.stringify(given), "bindings.yaml": text });
    expect(result.out.join("\n")).not.toMatch(/zz/);
  });
});

describe("two small cases of the rules", () => {
  it("reports the findings of one rule in the order first reviewer, second reviewer", () => {
    expect(run(plain([bA, bB, basis, iB]))).toEqual(["full-round reviewer-a", "full-round reviewer-b"]);
  });

  it("takes a brief round without an answer, for a review made outside the repository", () => {
    expect(run(plain(g()))).toEqual([]);
  });
});
