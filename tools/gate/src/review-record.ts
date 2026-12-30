import { isDeepStrictEqual } from "node:util";
import type { Bindings } from "../../shared/src/bindings.ts";
import { configLinks, configRound } from "./ai-tool-config.ts";
import { castOf, castOfNaming } from "./casts.ts";
import { namingOf } from "./input.ts";
import { identityOf } from "./identity.ts";
import type { Identity } from "./identity.ts";
import { PR, finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { chainOf, isValid, rangeLegal, stands } from "./chain.ts";
import type { Chain } from "./chain.ts";
import type { ChainFacts, Facts } from "./facts.ts";
import { stop } from "./load-facts.ts";
import { answerParts } from "./record.ts";
import type { RecordFile, Round } from "./record.ts";
import { answersInOrder, isPaperRound } from "./round-order.ts";
import { readyFindings } from "./ready.ts";
import { rulingFindings } from "./round-ruling.ts";

/** The record and bindings rules, before the separate checks of the base config list. Each has a red and a silent case in the tests. */
export const reviewRuleIds = [
  "record-count", "record-name", "record-removed", "record-malformed", "record-rewritten", "full-round", "diff-open", "diff-range",
  "intent-round", "unit-missing", "brief-round", "plan-round", "round-at", "round-ruling", "ready", "answer", "binding-cast", "commit-identity",
] as const;
type RuleId = (typeof reviewRuleIds)[number];

/** What `bindings.yaml` says of one role. */
export interface Role {
  readonly service: string;
  readonly model: string;
}
export interface Roles {
  readonly planner: Role;
  readonly implementer: Role;
  readonly "reviewer-a": Role;
  readonly "reviewer-b": Role;
}

const RECORD = "(record)";
const DEFAULT = "default";
export const BINDINGS = "bindings.yaml";
/** The two reasons about `bindings.yaml` that the record gate and the check before a push share (brief ST-33, 4.5 and 4.6). */
export const BINDINGS_REASONS = { missing: `${BINDINGS} is not there`, identity: `${BINDINGS}: the identity block is not well formed` } as const;
const NAME = /^records\/([A-Za-z0-9][A-Za-z0-9-]*)\.json$/;
const WITH_INTENT: readonly string[] = ["module", "contract", "stopper"];
const REVIEWERS = ["reviewer-a", "reviewer-b"] as const;

const red = (rule: RuleId, path: string, message: string): Finding => finding(rule, path, message);
const sha8 = (sha: string): string => sha.slice(0, 8);

/** The record file as the facts name it: the id its name gives, and the label that stands for its path in an output. */
interface Named {
  readonly id: string | undefined;
  readonly label: string;
}
const namedOf = (facts: ChainFacts): Named => {
  const id = facts.recordPath === undefined ? undefined : NAME.exec(facts.recordPath)?.[1];
  return { id, label: id === undefined ? PR : RECORD };
};

const recordCount = (facts: ChainFacts): Finding[] => {
  const one = facts.records.length === 1 && facts.records.every((r) => r.status === "added" && r.path === facts.recordPath);
  const foreign = facts.commits.filter((c) => c.paths.some((p) => p.startsWith("records/") && p !== facts.recordPath));
  return [
    ...(one ? [] : [red("record-count", PR, "exactly one record file is added, at the record path")]),
    ...foreign.map((c) => red("record-count", sha8(c.sha), "this commit changes another file of records/")),
  ];
};

const recordName = (facts: ChainFacts, head: RecordFile | undefined | "malformed" | null, named: Named): Finding[] => {
  if (facts.recordPath !== undefined && named.id === undefined) return [red("record-name", PR, "the record path is not records/<id>.json")];
  const wrong = head !== undefined && head !== null && head !== "malformed" && (head.id !== named.id || (head.unit !== undefined && head.unit !== head.id));
  return wrong ? [red("record-name", RECORD, "the id and the unit of the record are the id of its file")] : [];
};

const removed = (chain: Chain): Finding[] => {
  const first = chain.versions.findIndex((v) => v !== null);
  return chain.facts.commits
    .filter((c, i) => first >= 0 && i > first && c.record === null)
    .map((c) => red("record-removed", sha8(c.sha), "the record file is not there after it was"));
};

const rewritten = (chain: Chain): Finding[] => {
  let before: Pick<RecordFile, "rounds" | "ready"> = { rounds: [] };
  return chain.entries.flatMap(({ sha, version }) => {
    if (version === null || version === "malformed") return [];
    const rounds = before.rounds.every((round, n) => isDeepStrictEqual(round, version.rounds[n]));
    const ready = (before.ready ?? []).every((entry, n) => isDeepStrictEqual(entry, version.ready?.[n]));
    before = version;
    return [...(rounds ? [] : ["rounds"]), ...(ready ? [] : ["entries of `ready`"])].map((what) => red("record-rewritten", sha8(sha), `the ${what} before are not kept as they were`));
  });
};

type Last = Round | undefined;
export const lastOf = (chain: Chain, rounds: readonly Round[], which: { scope: string; role: string }): Last =>
  rounds.filter((r) => r.scope === which.scope && r.role === which.role && isValid(chain, r)).at(-1);
export const closes = (chain: Chain, round: Last): round is Round => round !== undefined && round.verdict === "clear" && stands(chain, round);

/** Scope and push use only the standing of each round. The gate also checks its paths against the base list. */
export const fullRounds = (chain: Chain, rounds: readonly Round[], paths?: ReadonlySet<string>): Finding[] =>
  REVIEWERS.flatMap((role) => {
    const last = lastOf(chain, rounds, { scope: "full", role });
    if (!closes(chain, last)) return [red("full-round", role, `${role} has no clear full round on the reviewed point`)];
    return paths === undefined ? [] : configRound(role, paths, last.config);
  });

const diffRounds = (chain: Chain, rounds: readonly Round[]): Finding[] => {
  const cutoff = rounds.findLastIndex((r) => r.scope === "full" && r.role === "reviewer-a" && isValid(chain, r));
  const after = rounds.filter((r, i) => i > cutoff && r.scope === "diff" && isValid(chain, r));
  return [
    ...(after.some((r) => r.verdict === "findings") ? [red("diff-open", "reviewer-a", "a diff round with findings is not closed by a full round")] : []),
    ...after.filter((r) => !rangeLegal(chain, r)).map(() => red("diff-range", "reviewer-a", "the range of a diff round is not legal")),
  ];
};

const intentRed = (chain: Chain, record: RecordFile, rounds: readonly Round[]): boolean =>
  WITH_INTENT.includes(record.kind) && !closes(chain, lastOf(chain, rounds, { scope: "intent", role: "reviewer-b" }));

/**
 * The place, among the rounds, of the round that completes the acceptance of the brief or the plan as it is now, or -1: the last round of that scope
 * of each reviewer is clear, on that file. The rounds of a plan come after its brief is accepted (`since`). A round names the hash of what was read,
 * so a brief or a plan that is changed afterwards is accepted no more.
 */
const acceptedAt = (chain: Chain, rounds: readonly Round[], scope: "brief" | "plan", since = -1): number => {
  const accepts = (round: Last): boolean => round !== undefined && round.verdict === "clear" && isValid(chain, round);
  const last = REVIEWERS.map((role) => rounds.findLastIndex((round) => round.scope === scope && round.role === role));
  return last.every((i) => i > since && accepts(rounds[i])) ? Math.max(...last) : -1;
};

const GAP = "brief-gap";
const numberOf = (round: Round): number => Object.values({ ...round.causes }).reduce((sum, n) => sum + n, 0);

/** A full round that a later one replaces names as `config` only paths that a commit of the pull request changes; the last one is judged by `configRound`. */
const strangePaths = (chain: Chain, rounds: readonly Round[]): Finding[] => {
  const last = REVIEWERS.map((role) => lastOf(chain, rounds, { scope: "full", role }));
  const changed = new Set(chain.facts.commits.flatMap((commit) => commit.paths));
  return rounds.flatMap((round, i) => (!last.includes(round) && round.config?.every((path) => changed.has(path)) === false ? [red("round-at", `rounds[${i}]`, "`config` names a path that no commit changes")] : []));
};

/** What is wrong with a round of a brief or a plan: its findings point at a key each, and the second reviewer reads from outside, so its rounds link its answers. */
const paperFinding = (round: Round, place: string): Finding[] => {
  if (round.role === "reviewer-b" && round.answer === "") return [red("answer", place, "a round of reviewer-b on a brief or a plan links its answer")];
  return round.verdict === "clear" || round.at?.length === numberOf(round) ? [] : [red("round-at", place, "a round of a brief or a plan names in `at` the key of each finding")];
};

/** Each finding about a brief or a plan points at a key that its reader is asked about, and no other round has a finding about them: what has no key cannot be asked for. */
export const paperFindings = (rounds: readonly Round[]): Finding[] =>
  rounds.flatMap((round, i) => {
    const place = `rounds[${i}]`;
    if (round.answer !== "" && rounds.slice(0, i).some((other) => other.answer !== "" && (isPaperRound(round) || isPaperRound(other)) && answerParts(other.answer).id === answerParts(round.answer).id)) return [red("answer", place, "an earlier round links the same answer")];
    if (isPaperRound(round)) return paperFinding(round, place);
    return round.causes?.[GAP] === undefined ? [] : [red("round-at", place, "a finding about the brief is one of a round of the brief or the plan")];
  });

/** A finding points at something that the version of the brief or the plan holds that its reader read, and a commit has that version. */
const emptyPoints = (chain: Chain, rounds: readonly Round[]): Finding[] =>
  rounds.flatMap(({ scope, brief, plan, at = [] }, i) => {
    const held = chain.facts.pointed.find(({ sha256 }) => sha256 === (scope === "plan" ? plan : brief))?.at ?? [];
    return at.every((place) => held.includes(place)) ? [] : [red("round-at", `rounds[${i}]`, "`at` names a key that holds nothing in the version that was read, or no commit has that version")];
  });

/** A pull request needs a unit, its brief and its plan, each accepted, the brief first. */
const paperRounds = (chain: Chain, record: RecordFile, label: string): Finding[] => {
  const { facts } = chain;
  if (record.unit === undefined) return [red("unit-missing", label, "the change needs a unit")];
  const brief = acceptedAt(chain, record.rounds, "brief");
  const plan = acceptedAt(chain, record.rounds, "plan", brief);
  return [
    ...(facts.brief === null ? [red("brief-round", PR, "the unit has no brief file")] : brief < 0 ? [red("brief-round", PR, "the last round of a reviewer on the brief as it is now is not there or not clear")] : []),
    ...(facts.plan === null ? [red("plan-round", PR, "the unit has no plan file")] : plan < 0 ? [red("plan-round", PR, "the last round of a reviewer on the plan as it is now, after the brief, is not there or not clear")] : []),
  ];
};

/**
 * Whether the round of reviewer-b of the scope is not there yet on the reviewed point (ST-116): no valid round of it stands on the point.
 * Any round that is on the point, with findings or clear, and wherever it is among the rounds, is there; a round on an earlier point (clear or with findings) and a round that a re-stack made history are not.
 */
const notYet = (chain: Chain, rounds: readonly Round[], scope: "full" | "intent"): boolean => {
  return !rounds.some((r) => r.scope === scope && r.role === "reviewer-b" && isValid(chain, r) && stands(chain, r));
};

/**
 * The rules whose finding about reviewer-b comes only from a round of reviewer-b that is not there yet on the reviewed point (ST-116): `full-round` and
 * `intent-round` when reviewer-b has no valid round of that scope on the point (an earlier point's round, clear or with findings, is not on it). A round of reviewer-b with findings on the point, any other state, and a head without a well-formed
 * record hold nothing back.
 */
export const waitingRules = (facts: ChainFacts): readonly RuleId[] => {
  const chain = chainOf(facts);
  const record = chain.versions.at(-1);
  if (typeof record !== "object" || record === null) return [];
  const intent = WITH_INTENT.includes(record.kind) && notYet(chain, record.rounds, "intent");
  return [...(notYet(chain, record.rounds, "full") ? (["full-round"] as const) : []), ...(intent ? (["intent-round"] as const) : [])];
};

/** Whether the reviewer lines of the scope wait only for the full round of reviewer-b: it is not there yet on the point, and the full round of reviewer-a is clear on it. */
export const waitsForLines = (facts: ChainFacts): boolean => {
  const chain = chainOf(facts);
  const record = chain.versions.at(-1);
  if (typeof record !== "object" || record === null) return false;
  return notYet(chain, record.rounds, "full") && closes(chain, lastOf(chain, record.rounds, { scope: "full", role: "reviewer-a" }));
};

const answers = (facts: Facts, rounds: readonly Round[]): Finding[] => {
  const given = rounds
    .flatMap((r) => [{ link: r.answer, onIssue: isPaperRound(r) }, { link: r.ruling, onIssue: true }])
    .filter(({ link }) => link !== "")
    .map(({ link, onIssue }) => ({ onIssue, parts: answerParts(link) }));
  const place = given.some(({ parts }) => `${parts.owner}/${parts.name}`.toLowerCase() !== facts.repository.toLowerCase());
  const number = given.some(({ onIssue, parts }) => parts.number !== String(facts.pr) && !(onIssue && parts.number === (facts.brief?.parent ?? parts.number)));
  const order = !answersInOrder(rounds);
  return place || number || order ? [red("answer", PR, "an answer or a ruling is not on this pull request (a ruling, and an answer on the brief or the plan, may be on the issue of `parent`), or the comments are not in order")] : [];
};

/** The rules of one well-formed record, in order; the rule `answer` is added by the caller that has the identity of the PR. */
const roundRules = (chain: Chain, record: RecordFile, label: string, whole: Facts | undefined, paths?: ReadonlySet<string>): Finding[] => {
  const rounds = record.rounds;
  const intent = intentRed(chain, record, rounds);
  return [
    ...fullRounds(chain, rounds, paths),
    ...diffRounds(chain, rounds),
    ...(intent ? [red("intent-round", "reviewer-b", "reviewer-b has no clear intent round on the reviewed point")] : []),
    ...paperRounds(chain, record, label),
    ...paperFindings(rounds),
    ...emptyPoints(chain, rounds),
    ...strangePaths(chain, rounds),
    ...rulingFindings(rounds),
    ...readyFindings(chain, record),
    ...(whole === undefined ? [] : answers(whole, rounds)),
  ];
};

/** Whether an earlier version of the record names another cast than `name`, an absent key and `default` being the same cast. */
const changedCast = (chain: Chain, name: string): boolean =>
  chain.versions.slice(0, -1).some((v) => v !== null && v !== "malformed" && (v.cast ?? DEFAULT) !== name);

/**
 * The rules of the bindings and the identity block they come with: stops when the default cast is not well formed, then when the block
 * `identity` is absent or not well formed (brief ST-33, 4.5: directly after the default cast, before the named cast), then gives the findings of
 * the cast and the identity that `commit-identity` judges by.
 */
const bindingRules = (facts: ChainFacts, bindings: Bindings): { readonly found: Finding[]; readonly identity: Identity } => {
  const base = castOf(bindings, DEFAULT);
  if (typeof base === "string" || base.state !== "active") return stop(`${BINDINGS}: the default cast is not well formed`);
  // The identity block is judged directly after the default cast and before the named cast (brief ST-33, 4.5).
  const identity = identityOf(bindings);
  if (identity === "absent" || identity === "malformed") return stop(BINDINGS_REASONS.identity);
  return { found: castRules(facts, bindings), identity };
};

/** The findings of a per-role naming (ST-107): the base gives it its roles, or the record is one `binding-cast` finding. */
const namingFinding = (bindings: Bindings, name: string, label: string): Finding[] =>
  castOfNaming(bindings, name) === "malformed" ? [red("binding-cast", label, "the record names roles that the base cannot give")] : [];

/** The findings of a cast that is named by its name: absent and not active are one `binding-cast` finding each, a cast that is not well formed stops. */
const castFinding = (bindings: Bindings, name: string, label: string): Finding[] => {
  const cast = castOf(bindings, name);
  if (cast === "absent") return [red("binding-cast", label, "the record names a cast that the base does not have")];
  if (cast === "malformed") return stop(`${BINDINGS}: the cast is not well formed`);
  return cast.state === "active" ? [] : [red("binding-cast", label, "the record names a cast that is not active")];
};

/**
 * The rules of the cast (brief ST-32, 4.3): the cast to judge is the one the head's record names (`default` when it names none
 * or when the head has no well-formed record); a cast that changed within the PR, is not there or is not active is one `binding-cast`
 * finding. castOf checks all four role declarations and allows one actor to take multiple roles (ST-92, C3 and C7).
 * A per-role naming (ST-107) is judged as an active cast is, with no block `cast-<name>`; whatever the base cannot give it (an actor
 * or a service block that is missing or not well formed, an implementer that C6 refuses) is one `binding-cast` finding, never a stop.
 */
const castRules = (facts: ChainFacts, bindings: Bindings): Finding[] => {
  const chain = chainOf(facts);
  const head = chain.versions.at(-1);
  const readable = head !== undefined && head !== null && head !== "malformed";
  const name = readable ? (head.cast ?? DEFAULT) : DEFAULT;
  const label = namedOf(facts).label;
  if (readable && changedCast(chain, name)) return [red("binding-cast", label, "the cast changed within the PR")];
  return namingOf(name) === undefined ? castFinding(bindings, name, label) : namingFinding(bindings, name, label);
};

/** The finding of the rule `commit-identity` for one commit: the first line of the table of brief ST-33, 4.5 that applies. */
export const identityMessage = (commit: ChainFacts["commits"][number], identity: Identity): string | undefined => {
  if (commit.form === "other") return "the commit object is not in the plain form";
  if (commit.author.name !== identity.author.name || commit.author.email !== identity.author.email) return "the author is not the identity of the bindings";
  if (commit.committer.name !== identity.committer.name || commit.committer.email !== identity.committer.email) return "the committer is not the identity of the bindings";
  return commit.keys.some((key) => identity.refusedKeys.includes(key)) ? "a line of the message opens with a refused key" : undefined;
};

/** The findings of the rule `commit-identity` (ST-33, 4.5): at most one for each commit of the chain, in the order of the chain. The check before a push calls it with the head's own block. */
export const commitIdentityFindings = (facts: ChainFacts, identity: Identity): Finding[] =>
  facts.commits.flatMap((commit) => {
    const message = identityMessage(commit, identity);
    return message === undefined ? [] : [red("commit-identity", sha8(commit.sha), message)];
  });

/** The rules over the chain, in the order of the rules; `whole` is given when the identity of the PR is known (the rule `answer` needs it). */
const chainRules = (facts: ChainFacts, whole: Facts | undefined, paths?: ReadonlySet<string>): Finding[] => {
  const chain = chainOf(facts);
  const head = chain.versions.at(-1);
  const named = namedOf(facts);
  const readable = head !== undefined && head !== null && head !== "malformed";
  return [
    ...recordCount(facts),
    ...recordName(facts, head, named),
    ...removed(chain),
    ...(readable ? [] : [red("record-malformed", named.label, "the record of the head is missing or malformed")]),
    ...rewritten(chain),
    ...(readable ? roundRules(chain, head, named.label, whole, paths) : []),
  ];
};

/** The findings of `gate review-record`, in the order of the rules (brief S0-2b1, 4.4). */
export const reviewRecord = (facts: Facts, bindings: Bindings, paths?: ReadonlySet<string>): Finding[] => {
  const { found, identity } = bindingRules(facts, bindings);
  return [...chainRules(facts, facts, paths), ...found, ...commitIdentityFindings(facts, identity), ...configLinks(facts.netDiff)];
};

/**
 * The findings a head must be free of before a push (ST-26, 4.6): the rules of `reviewRecord` without the config checks, the rule `answer`, the rules of the
 * bindings and every finding named `reviewer-b`. It needs neither the identity of the PR nor the bindings. The rule of the commits' identity
 * is not among its rules: its caller, the check before a push, adds it by the head's own block.
 */
export const pushRules = (facts: ChainFacts): Finding[] => chainRules(facts, undefined).filter((f) => f.path !== "reviewer-b");
