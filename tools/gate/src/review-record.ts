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
import { answersInOrder } from "./round-order.ts";

/** The record and bindings rules, before the separate checks of the base config list. Each has a red and a silent case in the tests. */
export const reviewRuleIds = [
  "record-count", "record-name", "record-removed", "record-malformed", "record-rewritten", "full-round", "diff-open", "diff-range",
  "intent-round", "unit-missing", "brief-round", "answer", "binding-cast", "commit-identity",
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
  let before: readonly Round[] = [];
  return chain.entries.flatMap(({ sha, version }) => {
    if (version === null || version === "malformed") return [];
    const kept = before.every((round, n) => isDeepStrictEqual(round, version.rounds[n]));
    before = version.rounds;
    return kept ? [] : [red("record-rewritten", sha8(sha), "the rounds before are not kept as they were")];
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

/** The last brief round of a role on one version of the brief (any version: the chain walks the earlier ones). */
const lastOn = (rounds: readonly Round[], role: string, version: string): Last =>
  rounds.filter((r) => r.scope === "brief" && r.role === role && r.brief === version).at(-1);

/**
 * Whether `role` is covered for a version of the brief (brief ST-50): its own last round on the version is clear, or it has no round
 * on the version and the last round of one of the two roles on it is clear and carries `from`, and the version `from` names covers
 * the role in the same way. A version is taken once; a role whose last round on a version is findings is not covered by the chain.
 */
const covers = (rounds: readonly Round[], role: string, version: string, taken: readonly string[]): boolean => {
  if (taken.includes(version)) return false;
  const own = lastOn(rounds, role, version);
  if (own !== undefined) return own.verdict === "clear";
  return REVIEWERS.some((other) => {
    const link = lastOn(rounds, other, version);
    return link !== undefined && link.verdict === "clear" && link.from !== "" && covers(rounds, role, link.from, [...taken, version]);
  });
};

type IntentRound = "missing" | "there";

/**
 * Whether reviewer-b is covered for the brief (ST-50): the version is covered, or it has no round on the version and its last brief round
 * is clear and the intent round is there (reviewer-b reads the last brief by its intent round). `intent` says whether that round is missing.
 */
const bBriefOk = (rounds: readonly Round[], record: RecordFile, version: string, intent: IntentRound): boolean => {
  const earlier = rounds.filter((r) => r.scope === "brief" && r.role === "reviewer-b").at(-1);
  return covers(rounds, "reviewer-b", version, []) ||
    (lastOn(rounds, "reviewer-b", version) === undefined && WITH_INTENT.includes(record.kind) && intent === "there" && earlier?.verdict === "clear");
};

const briefRounds = (chain: Chain, record: RecordFile, rounds: readonly Round[]): Finding[] => {
  if (record.unit === undefined) return [];
  const text = chain.facts.brief;
  if (text === null) return [red("brief-round", PR, "the unit has no brief file")];
  return [
    ...(covers(rounds, "reviewer-a", text.sha256, []) ? [] : [red("brief-round", "reviewer-a", "reviewer-a has no clear brief round on the brief")]),
    ...(bBriefOk(rounds, record, text.sha256, intentRed(chain, record, rounds) ? "missing" : "there") ? [] : [red("brief-round", "reviewer-b", "reviewer-b has no clear brief round on the brief")]),
  ];
};

/**
 * Whether the round of reviewer-b of the scope is not there yet on the reviewed point (ST-116): no valid round of it stands on the point.
 * Any round that is on the point, with findings or clear, and wherever it is among the rounds, is there; a round on an earlier point (clear or with findings) and a round that a re-stack made history are not.
 */
const notYet = (chain: Chain, rounds: readonly Round[], scope: "full" | "intent"): boolean => {
  return !rounds.some((r) => r.scope === scope && r.role === "reviewer-b" && isValid(chain, r) && stands(chain, r));
};

/** Whether the finding of reviewer-b about the brief follows only from the missing intent round: the brief has a version, and reviewer-b would be covered if the intent round were there. */
const briefWaits = (chain: Chain, record: RecordFile): boolean => {
  const version = chain.facts.brief?.sha256;
  if (record.unit === undefined || version === undefined) return false;
  return !bBriefOk(record.rounds, record, version, "missing") && bBriefOk(record.rounds, record, version, "there");
};

/**
 * The rules whose finding about reviewer-b comes only from a round of reviewer-b that is not there yet on the reviewed point (ST-116): `full-round` and
 * `intent-round` when reviewer-b has no valid round of that scope on the point (an earlier point's round, clear or with findings, is not on it), and
 * `brief-round` when that finding follows only from the missing intent round (reviewer-b has no round on this version, its last brief round is clear,
 * and with an intent round it would be covered). A round of reviewer-b with findings on the point, any other state, and a head without a well-formed
 * record hold nothing back.
 */
export const waitingRules = (facts: ChainFacts): readonly RuleId[] => {
  const chain = chainOf(facts);
  const record = chain.versions.at(-1);
  if (typeof record !== "object" || record === null) return [];
  const intent = WITH_INTENT.includes(record.kind) && notYet(chain, record.rounds, "intent");
  return [...(notYet(chain, record.rounds, "full") ? (["full-round"] as const) : []), ...(intent ? (["intent-round"] as const) : []), ...(intent && briefWaits(chain, record) ? (["brief-round"] as const) : [])];
};

/** Whether the reviewer lines of the scope wait only for the full round of reviewer-b: it is not there yet on the point, and the full round of reviewer-a is clear on it. */
export const waitsForLines = (facts: ChainFacts): boolean => {
  const chain = chainOf(facts);
  const record = chain.versions.at(-1);
  if (typeof record !== "object" || record === null) return false;
  return notYet(chain, record.rounds, "full") && closes(chain, lastOf(chain, record.rounds, { scope: "full", role: "reviewer-a" }));
};

const answers = (facts: Facts, rounds: readonly Round[]): Finding[] => {
  const given = rounds.filter((r) => r.answer !== "").map((r) => ({ r, parts: answerParts(r.answer) }));
  const place = given.some(({ parts }) => `${parts.owner}/${parts.name}`.toLowerCase() !== facts.repository.toLowerCase());
  const number = given.some(({ r, parts }) => r.scope !== "brief" && r.scope !== "plan" && parts.number !== String(facts.pr));
  const order = !answersInOrder(rounds);
  return place || number || order ? [red("answer", PR, "an answer is of another repository or pull request, or the comments are not in order")] : [];
};

/** The rules of one well-formed record, in order; the rule `answer` is added by the caller that has the identity of the PR. */
const roundRules = (chain: Chain, record: RecordFile, label: string, whole: Facts | undefined, paths?: ReadonlySet<string>): Finding[] => {
  const rounds = record.rounds;
  const intent = intentRed(chain, record, rounds);
  return [
    ...fullRounds(chain, rounds, paths),
    ...diffRounds(chain, rounds),
    ...(intent ? [red("intent-round", "reviewer-b", "reviewer-b has no clear intent round on the reviewed point")] : []),
    ...(WITH_INTENT.includes(record.kind) && record.unit === undefined ? [red("unit-missing", label, "the kind needs a unit")] : []),
    ...briefRounds(chain, record, rounds),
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
 * bindings and every finding of the external reviewer. It needs neither the identity of the PR nor the bindings. The rule of the commits' identity
 * is not among its rules: its caller, the check before a push, adds it by the head's own block.
 */
export const pushRules = (facts: ChainFacts): Finding[] => chainRules(facts, undefined).filter((f) => f.path !== "reviewer-b");
