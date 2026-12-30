import { readRootJson } from "../../../shared/src/__tests__/read-root.ts";
import { architectureSchema } from "../../../shared/src/schemas.ts";
import type { Architecture } from "../../../shared/src/schemas.ts";
import { readBook } from "../../../shared/src/book-reader.ts";
import { readRoot } from "../../../shared/src/__tests__/read-root.ts";
import type { ScopeInput } from "../input.ts";
import { headingsOf } from "../headings.ts";
import { prScope } from "../pr-scope.ts";
import { riderPathsSchema } from "../riders.ts";
import type { RiderPaths } from "../riders.ts";
import type { Finding } from "../finding.ts";
import type { Io } from "../main.ts";
import { present } from "./present.ts";
import type { Sys } from "../collect/sys.ts";

/** The real tables of the repository, as the gate reads them at the root of the base checkout. */
export const architecture: Architecture = architectureSchema.parse({
  tree: readRootJson("arch/v3/module-tree.json"),
  gate: readRootJson("arch/v3/gate-data.json"),
});

/** A scope input with the defaults of the schema filled in; a case names only what it changes. */
export const input = (over: Partial<ScopeInput> & Pick<ScopeInput, "kind">): ScopeInput => ({
  paths: [],
  bookSections: [],
  changedLines: 10,
  reviewerLines: 0,
  sizeClass: "normal",
  released: [],
  ...over,
});

/** The architecture with one module's release row changed (the rule of release 3.1 needs a table that the real file does not hold). */
export const withRelease = (module: string, release: string): Architecture => ({
  ...architecture,
  gate: { ...architecture.gate, release: { ...architecture.gate.release, [module]: release } },
});

/** What a check returned, reduced to what the cases compare: the rule id and the offending path. */
export const brief = (findings: readonly { rule: string; path: string }[]): string[] =>
  findings.map((f) => `${f.rule} ${f.path}`);

/** The headings of the real book, by section number (what the command line reads from the base checkout). */
export const headings = headingsOf(readBook(readRoot("arch/v3/interfaces.md")));

/** The rider paths of the real design file. */
export const riderPaths: RiderPaths = riderPathsSchema.parse(readRootJson("arch/v3/rider-paths.json"));

/** `prScope` over the real book and rider paths, on the real table unless a case brings another. */
export const scope = (given: ScopeInput, table: Architecture = architecture, riders: RiderPaths = riderPaths): Finding[] =>
  prScope(given, table, headings, riders);

/**
 * The rider paths with more rows for a host of the real table (a case about what a rider may and may not lift needs rows the
 * real file does not hold). Each row has its own place; the host place is the place the PR must name to use the rows.
 */
export const withRiderRows = (
  host: string,
  hostPlace: string,
  rows: readonly { place: string; paths: readonly string[] }[],
): { table: Architecture; riders: RiderPaths } => ({
  table: {
    ...architecture,
    gate: {
      ...architecture.gate,
      riders: { ...architecture.gate.riders, rows: [...architecture.gate.riders.rows, ...rows.map((_r, i) => ({ row: `X-${i}`, host, stage: 1 }))] },
    },
  },
  riders: { ...riderPaths, rows: [...riderPaths.rows, ...rows.map((r, i) => ({ row: `X-${i}`, place: r.place, hostPlace, paths: [...r.paths] }))] },
});

/** One more rider row whose place is the host place (the usual case). */
export const withRider = (host: string, hostPlace: string, paths: readonly string[]): { table: Architecture; riders: RiderPaths } =>
  withRiderRows(host, hostPlace, [{ place: hostPlace, paths }]);

/** A fake `Io` over a table of files; what the command prints is collected in `out`. */
export const fake = (files: Record<string, string>): { readonly io: Io; readonly out: string[] } => {
  const out: string[] = [];
  return {
    out,
    io: {
      read: (path) => files[path],
      out: (line) => {
        out.push(line);
      },
    },
  };
};

/** The commands read three design files, the list of carry moves, basis-paths.tsv and tools/gate/ai-tool-config.tsv from the base checkout. */
export const baseFiles = (): Record<string, string> => ({
  "architecture.json": readRoot("architecture.json"),
  "arch/v3/interfaces.md": readRoot("arch/v3/interfaces.md"),
  "arch/v3/rider-paths.json": readRoot("arch/v3/rider-paths.json"),
  "tools/gate/fixtures/carry-moves.json": readRoot("tools/gate/fixtures/carry-moves.json"),
  "tools/gate/ai-tool-config.tsv": readRoot("tools/gate/ai-tool-config.tsv"),
  "basis-paths.tsv": readRoot("basis-paths.tsv"),
  "plan/pbis.yaml": readRoot("plan/pbis.yaml"), "arch/v3/work-units.json": readRoot("arch/v3/work-units.json"),
});

// ---- the review record: builders of facts, records and rounds (brief S0-2b1). Plain data only; no module of the unit is imported. ----

export type Raw = Record<string, unknown>;

/** A made-up commit sha: the number first, so that the first 8 characters tell commits apart. */
export const H = (n: number): string => `${n.toString(16).padStart(8, "0")}${"0".repeat(32)}`;
export const BRIEF = "e".repeat(64);
export const OLD_BRIEF = "d".repeat(64);
export const PLAN = "c".repeat(64);
export const REPO = "owner/name";
const PR_NUMBER = 80;
export const RECORD_PATH = "records/ST-99.json";
export const MERGE_BASE = H(900);
export const MARKER = "ZZMARKERZZ";

export const answerLink = (id: number, kind = "pull", repo = REPO, pr = PR_NUMBER): string =>
  `https://github.com/${repo}/${kind}/${pr}#issuecomment-${id}`;

/** One round: `causes` given means `findings`. */
export const rd = (scope: string, role: string, fields: Raw = {}, causes?: Raw): Raw => ({
  scope,
  role,
  ...fields,
  ...(causes === undefined ? { verdict: "clear" } : { verdict: "findings", causes }),
});
export const briefA = (text = BRIEF, causes?: Raw): Raw => rd("brief", "reviewer-a", { brief: text }, causes);
export const briefB = (text = BRIEF, causes?: Raw): Raw => rd("brief", "reviewer-b", { brief: text, answer: answerLink(3, "issues", REPO, 1) }, causes);
export const planA = (text = PLAN, causes?: Raw, brief = BRIEF): Raw => rd("plan", "reviewer-a", { brief, plan: text }, causes);
export const planB = (text = PLAN, causes?: Raw, brief = BRIEF): Raw => rd("plan", "reviewer-b", { brief, plan: text, answer: answerLink(4, "issues", REPO, 1) }, causes);
/** The rounds that accept the brief and the plan. */
export const papers = (): Raw[] => [briefA(), briefB(), planA(), planB()];
export const basisA = (commit: string, causes?: Raw): Raw => rd("basis", "reviewer-a", { commit }, causes);
export const diffA = (commit: string, since: string, causes?: Raw): Raw => rd("diff", "reviewer-a", { commit, since }, causes);
export const fullA = (commit: string, causes?: Raw): Raw => rd("full", "reviewer-a", { commit }, causes);
export const fullB = (commit: string, id: number, causes?: Raw): Raw => rd("full", "reviewer-b", { commit, answer: answerLink(id) }, causes);
export const intentB = (commit: string, id: number, causes?: Raw): Raw => rd("intent", "reviewer-b", { commit, answer: answerLink(id) }, causes);
export const FINDING: Raw = { "test-gap": 1 };
export const GAP: Raw = { "brief-gap": 1 };

/** A record file: the header of a stopper PR with a unit, unless a case changes it (an `undefined` value drops the key). */
export const rec = (rounds: readonly Raw[], header: Raw = {}): Raw => ({ record: 1, id: "ST-99", unit: "ST-99", kind: "stopper", ...header, rounds });

/** An entry of `ready` about a commit: a finished one, unless `over` changes it. */
export const entry = (item: string, commit: string, over: Raw = {}): Raw =>
  item === "read" ? { item, commit, findings: 0, kept: 1, minutes: 2, ...over } : { item, commit, found: 3, judged: 3, left: 0, evidence: "a".repeat(64), minutes: 2, ...over };
export const ITEMS = ["same-words", "inputs", "mutants", "read"] as const;
/** Everything that the maker of a PR shows about a commit. */
export const ready = (commit: string): Raw[] => ITEMS.map((item) => entry(item, commit));

/** What one commit changes and the text of the record file as of that commit (an object is written as JSON; `null` is no file). */
export interface Step {
  readonly paths: readonly string[];
  readonly record: unknown;
}
const textOf = (record: unknown): string | null => (record === null ? null : typeof record === "string" ? record : JSON.stringify(record));

/** The identity that `facts()` gives every commit, and that the `identity` block of the made-up bindings below demands. */
export const IDENTITY = { name: "t", email: "t@example.com" } as const;
/** The made-up `identity` block of the bindings cases: the values of `IDENTITY`, and two refused keys. */
export const identityBlock = (): string[] => [
  "identity:",
  `  author_name: "${IDENTITY.name}"`,
  `  author_email: "${IDENTITY.email}"`,
  `  committer_name: "${IDENTITY.name}"`,
  `  committer_email: "${IDENTITY.email}"`,
  "  refused_keys: [co-authored-by, refused-key]",
];

/** The facts of a chain of commits (oldest first), parents made from the order; `over` replaces any key. */
export const facts = (steps: readonly Step[], over: Raw = {}): Raw => ({
  base: H(901),
  head: H(steps.length),
  mergeBase: MERGE_BASE,
  // These synthetic steps assume ordinary files and no reversions unless the case supplies its own diff.
  netDiff: [...new Set(steps.flatMap((s) => s.paths))].sort().map((path) => ({ path, mode: "100644" })),
  repository: REPO,
  pr: PR_NUMBER,
  recordPath: RECORD_PATH,
  records: [{ path: RECORD_PATH, status: "added" }],
  commits: steps.map((s, i) => ({ sha: H(i + 1), parents: [i === 0 ? MERGE_BASE : H(i)], paths: s.paths, record: textOf(s.record), form: "plain", author: { ...IDENTITY }, committer: { ...IDENTITY }, keys: [] })),
  brief: { sha256: BRIEF, parent: "1" },
  plan: { sha256: PLAN },
  pointed: [{ sha256: BRIEF, at: ["goal[0]"] }, { sha256: PLAN, at: ["done_when[0].check"] }],
  ...over,
});

/** Two source commits that carry the same record (the first one adds it): the reviewed point is commit 2. */
export const plain = (record: readonly Raw[] | string, options: { header?: Raw; over?: Raw; path?: string } = {}): Raw => {
  const path = options.path ?? RECORD_PATH;
  const text = typeof record === "string" ? record : rec(record, options.header);
  const steps = Array.from({ length: 2 }, (_, i) => ({ paths: i === 0 ? ["tools/gate/src/c1.ts", path] : [`tools/gate/src/c${i + 1}.ts`], record: text }));
  return facts(steps, { recordPath: path, records: [{ path, status: "added" }], ...options.over });
};

/** The rounds that make `plain(…)` green (the head is commit 2). */
export const green = (commit = 2): Raw[] => [...papers(), basisA(H(1)), fullA(H(commit)), fullB(H(commit), 10), intentB(H(commit), 11)];

/** The chain of the fixture `record-clear`: tests + record, record only, source, record only, record only. `at` is the commit the full and intent rounds name. */
export const clearSteps = (at = 3): Step[] => {
  const r2 = [...papers(), basisA(H(1))];
  const r4 = [...r2, fullA(H(at))];
  const r5 = [...r4, fullB(H(at), 10), intentB(H(at), 11)];
  return [
    { paths: ["tools/gate/src/__tests__/a.test.ts", RECORD_PATH], record: rec(papers()) },
    { paths: [RECORD_PATH], record: rec(r2) },
    { paths: ["tools/gate/src/a.ts"], record: rec(r2) },
    { paths: [RECORD_PATH], record: rec(r4) },
    { paths: [RECORD_PATH], record: rec(r5) },
  ];
};

/** A service block that passes the gate's reading (W3 to W5 of brief ST-31) with the reader's model confirmed. */
export const serviceBlock = (name: string, app: string): string[] => [
  `service-${name}:`,
  '  guard_scan: "before"',
  '  guard_words: "before"',
  '  guard_refuse: "before"',
  '  guard_read: "confirmed"',
  '  guard_read_model: "model-four"',
  '  guard_texts: "sender"',
  '  git_identity: "clone"',
  '  setup: "script"',
  '  network: "policy"',
  '  inputs: "any"',
  '  start: "session"',
  `  app: "${app}"`,
];

/** The `bindings.yaml` that every review-record case reads unless it brings its own: the default cast takes four actors on the models of the planner, the implementer and the two reviewers, the external reviewer on another service. */
export const STANDARD_BINDINGS = [
  "planner:",
  "  writes: true",
  "implementer:",
  "  writes: true",
  "reviewer-a:",
  "  writes: false",
  "reviewer-b:",
  "  writes: false",
  "actor-four:",
  '  name: "four"',
  '  service: "service-one"',
  '  model: "model-four"',
  '  request: "session"',
  "actor-one:",
  '  name: "one"',
  '  service: "service-one"',
  '  model: "model-one"',
  '  request: "session"',
  "actor-two:",
  '  name: "two"',
  '  service: "service-one"',
  '  model: "model-two"',
  '  request: "subagent"',
  "actor-three:",
  '  name: "three"',
  '  service: "service-two"',
  '  model: "model-three"',
  '  request: "cli"',
  "cast-default:",
  '  state: "active"',
  '  planner: "four"',
  '  implementer: "one"',
  '  reviewer_a: "two"',
  '  reviewer_b: "three"',
  ...serviceBlock("service-one", "app-one"),
  ...serviceBlock("service-two", "app-two"),
  ...identityBlock(),
  "",
].join("\n");

/** One cast of a made-up `bindings.yaml`: its name, its state, and the service and model of the actor that takes each role. */
export interface CastSpec {
  readonly name: string;
  readonly state: "active" | "candidate";
  readonly roles: {
    readonly planner: { readonly service: string; readonly model: string };
    readonly implementer: { readonly service: string; readonly model: string };
    readonly "reviewer-a": { readonly service: string; readonly model: string };
    readonly "reviewer-b": { readonly service: string; readonly model: string };
  };
}

/**
 * A well-formed `bindings.yaml` text for the given casts: per cast four actor blocks (one per role), the cast block, and one
 * well-formed service block for each service named. The gate reads none of the role blocks, so they are left out.
 */
export const castsText = (casts: readonly CastSpec[]): string => {
  const services = [...new Set(casts.flatMap((c) => Object.values(c.roles).map((r) => r.service)))];
  const actorKey = (cast: CastSpec, role: string): string => `${cast.name}-${role}`;
  return [
    ...casts.flatMap((cast) =>
      (["planner", "implementer", "reviewer-a", "reviewer-b"] as const).flatMap((role) => [
        `actor-${actorKey(cast, role)}:`,
        `  name: "${actorKey(cast, role)}"`,
        `  service: "${cast.roles[role].service}"`,
        `  model: "${cast.roles[role].model}"`,
        '  request: "session"',
      ]),
    ),
    ...casts.flatMap((cast) => [
      `cast-${cast.name}:`,
      `  state: "${cast.state}"`,
      `  planner: "${actorKey(cast, "planner")}"`,
      `  implementer: "${actorKey(cast, "implementer")}"`,
      `  reviewer_a: "${actorKey(cast, "reviewer-a")}"`,
      `  reviewer_b: "${actorKey(cast, "reviewer-b")}"`,
    ]),
    ...services.flatMap((service) => serviceBlock(service, `app-${service}`)),
    ...identityBlock(),
    "",
  ].join("\n");
};

/** A readable test name for an input line: every character outside printable ASCII shows as \uXXXX. */
export const show = (line: string): string =>
  line === "" ? "(empty)" : [...line].map((c) => (c >= " " && c <= "~" ? c : `\\u${present(c.codePointAt(0)).toString(16).padStart(4, "0")}`)).join("");

const unused = (name: string) => (): never => {
  throw new Error(`the case does not use sys.${name}`);
};
/** The interface of the process of `gate collect`, where each part that a case does not give fails when it is used. */
export const sysWith = (over: Partial<Sys>): Sys => ({
  get root(): string {
    throw new Error("the case does not use sys.root");
  },
  git: unused("git"),
  realDir: unused("realDir"),
  entry: unused("entry"),
  makeTemp: unused("makeTemp"),
  write: unused("write"),
  rename: unused("rename"),
  remove: unused("remove"),
  ...over,
});
