import { classify, moduleNameOf, pathTableOf } from "../../shared/src/path-class.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { PR, finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import type { ScopeInput } from "./input.ts";
import { REGISTRY, judgeOf } from "./judges.ts";
import type { Context, Judge } from "./judges.ts";
import { admittedByRider, activeRiderRows } from "./riders.ts";
import type { RiderPaths, RiderRow } from "./riders.ts";
import { BOOK, bookJudgement } from "./book-rule.ts";
import { resolvePlace } from "./place.ts";
import type { Place } from "./place.ts";
import { securityFixFindings } from "./security-fix.ts";
import { isOwnPaper, isUnitForm } from "./unit-form/papers.ts";

/** Every rule id `gate pr-scope` can answer with. Each has a red and a silent case in the tests. */
export const scopeRuleIds = [
  "outside-scope", "stopper-path", "registry-path", "outside-contract", "book-section", "class-not-allowed", "not-gate-path",
  "design-hash-change", "fix-scope", "wiring-path", "wiring-step-row", "security-fix-test", "reviewers", "kind-not-built", "unreleased", "size",
] as const;

const SIZE_LIMIT = 1800;
const TWO_REVIEWERS = ["stopper", "gate-hotfix", "frozen-security-fix"];

const unreleased = (path: string, input: ScopeInput, context: Context): Finding[] => {
  const name = moduleNameOf(path, context.table);
  const cls = classify(path, context.table).class;
  const held = name !== undefined && context.architecture.gate.release[name] === "3.1" && !input.released.includes(name);
  return held && (cls === "src" || cls === "test") ? [finding("unreleased", path, `${name} is a 3.1 module and is not released`)] : [];
};

/** What the judging of one PR carries: its input, the table, the judge of its kind, the rows of its rider and, for the kinds that judge the book by section, the book rule. */
interface Run {
  readonly input: ScopeInput;
  readonly context: Context;
  readonly judge: Judge;
  readonly globs: readonly string[];
  readonly headings: ReadonlyMap<number, string>;
  readonly book?: { readonly place: Place; readonly riderPlaces: readonly Place[] };
}

interface Judged {
  readonly found: Finding[];
  /** Whether a rider had to admit something of this path (a rider path outside the PR's own scope needs two reviewers). */
  readonly rider: boolean;
}

/** The places of the rider rows that cover the book path; a place that is not in the table stops the gate. Other rows are not resolved. */
const bookPlacesOf = (rows: readonly RiderRow[], architecture: Architecture): Place[] =>
  rows.filter((r) => admittedByRider(r.paths, BOOK)).map((r) => resolvePlace(r.place, architecture));

const judgeBook = (run: Run): Judged | undefined => {
  if (run.book === undefined) return undefined;
  const { found, lifted } = bookJudgement(run.input.bookSections, run.book.place, run.headings, run.book.riderPlaces);
  return { found, rider: lifted };
};

/** A rider widens the ordinary scope of the kind (a wiring PR is not widened) and nothing else: the registry stays out of its reach, and the release rule still holds. */
const judgeOther = (path: string, run: Run): Judged => {
  const own = run.judge(path, run.context);
  const lifted = own.length > 0 && run.input.kind !== "wiring" && admittedByRider(run.globs, path) && !path.startsWith(REGISTRY);
  return { found: lifted ? [] : own, rider: lifted };
};

/** A record file is judged by `gate review-record`: no scope rule, no rider and no release rule is asked for it (a wiring PR is the exception: its record must be its own). */
const NOTHING: Judged = { found: [], rider: false };

/** The list of the hashes of the design files, which holds one line per design file a PR may fix (ST-132). */
const HASHES = "arch/v3/design-files.sha256";
const DESIGN = "arch/v3/";

/** The git status of a path of the PR, as the brief's file changes give it; `undefined` when they do not name it. */
const statusOf = (input: ScopeInput, path: string): string | undefined => input.briefScope?.changes.find((c) => c.path === path)?.status;

/** A contract PR may only change (status `M`) the book: a delete, an add, a type change and a rename (a delete and an add) of it are red. */
const contractBookJudged = (path: string, input: ScopeInput): Judged | undefined => {
  const status = statusOf(input, path);
  return input.kind === "contract" && path === BOOK && status !== undefined && status !== "M"
    ? { found: [finding("outside-contract", path, `${path} is ${status}, and a contract PR may only change the book`)], rider: false }
    : undefined;
};

const GAPS = "docs/known-gaps/";

/**
 * A module or contract PR carries the brief of its own unit and its plan (the unit of its record) and a new known gap
 * (a `.md` file directly in `docs/known-gaps/`, which is a stopper path); a sample PR carries the papers of its own unit only (ST-171).
 * An add (status `A`) counts, and an edit of the brief or the plan, and a PR with no file changes keeps the answer of its kind (ST-142).
 */
const ownPaper = (path: string, run: Run): boolean => {
  const { input } = run;
  if (input.kind !== "module" && input.kind !== "contract" && input.kind !== "sample") return false;
  if (statusOf(input, path) === "M") return isUnitForm(input.unit, path);
  if (statusOf(input, path) !== "A") return false;
  return isOwnPaper(input.unit, path) || (input.kind !== "sample" && path.startsWith(GAPS) && classify(path, run.context.table).class === "stopper");
};

const judgePath = (path: string, run: Run): Judged => {
  const book = contractBookJudged(path, run.input);
  if (book !== undefined) return book;
  if (ownPaper(path, run)) return NOTHING;
  // a wiring PR names its own record only; every other kind leaves a record file to `gate review-record`
  if (classify(path, run.context.table).class === "record" && run.input.kind !== "wiring") return NOTHING;
  const judged = (path === BOOK ? judgeBook(run) : undefined) ?? judgeOther(path, run);
  return judged.found.length > 0 ? judged : { ...judged, found: unreleased(path, run.input, run.context) };
};

/**
 * The hash list is admitted, whatever the kind, when the PR changes (status `M`, both) a design file that the scope of its kind allows (a path of
 * `arch/v3/` other than the list that is judged without a finding): no design file changed, a changed one the scope refuses, and a delete, an add,
 * a type change or an unknown status of the list itself, whatever the kind allows, are `design-hash-change` (ST-132). A PR that carries no file
 * changes at all (no brief) keeps the answer of its kind: the list is not admitted by a rule it cannot check.
 */
const hashAdmitted = (input: ScopeInput, judged: readonly Judged[]): Judged[] => {
  const fixed = input.paths.some((p, i) => p !== HASHES && p.startsWith(DESIGN) && statusOf(input, p) === "M" && judged[i]?.found.length === 0);
  const refused = (j: Judged): Judged =>
    j.found.length > 0 || input.briefScope === undefined ? j : { found: [finding("design-hash-change", HASHES, `${HASHES} may only be changed (status M) together with a design file that the scope allows`)], rider: false };
  return judged.map((j, i) => (input.paths[i] !== HASHES ? j : statusOf(input, HASHES) === "M" && fixed ? NOTHING : refused(j)));
};

/** The reviewer lines that the kind of the PR asks for on its own: two for the kinds in `TWO_REVIEWERS`, none for the others. */
const askedByKind = (input: ScopeInput): number => (TWO_REVIEWERS.includes(input.kind) ? 2 : 0);

/** The reviewer lines that the paths ask for: two when a rider lifts a finding of any of them, otherwise none. */
const askedByRiders = (judged: readonly Judged[]): number => (judged.some((j) => j.rider) ? 2 : 0);

/** The findings of the PR as a whole, when it needs `needed` reviewer lines. */
const wholePr = (input: ScopeInput, needed: number): Finding[] => {
  return [
    ...(input.kind === "frozen-security-fix" ? securityFixFindings(input) : input.reviewerLines < needed ? [finding("reviewers", PR, `${input.kind} needs ${needed} reviewer lines`)] : []),
    ...(input.sizeClass === "normal" && input.changedLines > SIZE_LIMIT ? [finding("size", PR, `${input.changedLines} changed lines is above ${SIZE_LIMIT}`)] : []),
  ];
};

/** The kinds whose own rule judges the book section by section: a module PR and a contract PR. */
const placeOfBookKinds = (input: ScopeInput, architecture: Architecture): Place | undefined =>
  input.kind === "module" || input.kind === "contract" ? resolvePlace(input.place, architecture) : undefined;

/**
 * `gate pr-scope`: the paths of a PR against the kind it declares (brief S0-2a, 4.3; ST-29). Pure: it reads the table, the book
 * headings, the rider paths and the input, never candidate code. A place that is not in the table stops the gate (it throws),
 * and so does a rider row that covers the book with such a place.
 */
export const prScope = (input: ScopeInput, architecture: Architecture, headings: ReadonlyMap<number, string>, riderPaths: RiderPaths): Finding[] => {
  const rows = activeRiderRows(input, architecture, riderPaths);
  const riderPlaces = bookPlacesOf(rows, architecture);
  const judge = judgeOf(input.kind, input.place, architecture, input.unit);
  if (judge === undefined) return [finding("kind-not-built", PR, `the scope rule of kind ${input.kind} is not built yet`), ...wholePr(input, askedByKind(input))];
  const place = placeOfBookKinds(input, architecture);
  const run: Run = {
    input,
    judge,
    context: { architecture, table: pathTableOf(architecture) },
    headings,
    globs: rows.flatMap((r) => r.paths),
    ...(place === undefined ? {} : { book: { place, riderPlaces } }),
  };
  const judged = hashAdmitted(input, input.paths.map((p) => judgePath(p, run)));
  return [...judged.flatMap((j) => j.found), ...wholePr(input, Math.max(askedByKind(input), askedByRiders(judged)))];
};
