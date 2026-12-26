import { classify, moduleNameOf, unitOf } from "../../shared/src/path-class.ts";
import type { PathClassName, PathTable } from "../../shared/src/path-class.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches, isTestPath } from "./glob.ts";
import type { Kind } from "./input.ts";
import { resolvePlace } from "./place.ts";
import type { Place } from "./place.ts";

/** What a judge may look at: the table. Judges are pure functions of one path. */
export interface Context {
  readonly architecture: Architecture;
  readonly table: PathTable;
}

/** A judge answers, for one path of the diff, the findings it earns under one kind (none = in scope). */
export type Judge = (path: string, context: Context) => Finding[];

export const REGISTRY = "compiler/cli/src/registry/";
const GATE_PATHS = ["tools/gate/**", "tools/shared/**", ".github/workflows/**", "bindings.yaml"];
const STOPPER_CLASSES: readonly PathClassName[] = ["stopper", "brief", "design", "book", "plan", "rules-doc", "generated", "spec", "test"];

const one = (rule: string, path: string, message: string): Finding[] => [finding(rule, path, message)];

/** Source and test paths of one unit, or of the whole module when the place names no unit; `SPEC.md`; the entry `src/index.ts`. */
const insidePlace = (path: string, context: Context, place: Place): boolean => {
  const cls = classify(path, context.table);
  if (cls.class === "spec") return true;
  if (cls.class !== "src" && cls.class !== "test") return false;
  const unit = unitOf(path, context.table);
  return place.unit === undefined || unit === place.unit || path === `${place.module.dir}/src/index.ts`;
};

const stopperPathFinding = (path: string): Finding[] => one("stopper-path", path, `${path} is a stopper path and this PR is not a stopper PR`);

const moduleJudge = (place: Place): Judge => (path, context) => {
  if (path.startsWith(REGISTRY)) return one("registry-path", path, `${path} is the registry; only a wiring PR may change it`);
  if (moduleNameOf(path, context.table) === place.module.name && insidePlace(path, context, place)) return [];
  if (classify(path, context.table).class === "stopper") return stopperPathFinding(path);
  return one("outside-scope", path, `${path} is outside the scope of ${place.module.name}`);
};

const contractJudge = (place: Place): Judge => (path, context) => {
  const owner = moduleNameOf(path, context.table);
  const dependents = context.architecture.tree.modules.filter((m) => m.imports.includes(place.module.name)).map((m) => m.name);
  if (owner !== undefined && (owner === place.module.name || dependents.includes(owner))) return [];
  if (classify(path, context.table).class === "stopper") return stopperPathFinding(path);
  return one("outside-contract", path, `${path} is neither in ${place.module.name} nor a file of a module that imports it`);
};

const isShell = (path: string, context: Context): boolean => {
  const module = context.table.modules.find((m) => m.name === moduleNameOf(path, context.table));
  const rest = module === undefined ? "" : path.slice(module.dir.length + 1);
  return module !== undefined && (rest === "src/index.ts" || module.units.some((u) => rest === `src/${u}/index.ts`));
};

const stopperJudge: Judge = (path, context) =>
  STOPPER_CLASSES.includes(classify(path, context.table).class) || isShell(path, context)
    ? []
    : one("class-not-allowed", path, `${path} is of a class that a stopper PR may not change`);

const hotfixJudge: Judge = (path) =>
  GATE_PATHS.some((g) => globMatches(g, path)) ? [] : one("not-gate-path", path, `${path} is not a gate path`);

/** A frozen-security-fix PR may change the frozen paths, tests, and the brief of its own unit (`docs/handoffs/<unit>.md`, the unit taken as a text); no other brief. */
const fixJudge = (unit: string | undefined): Judge => (path, context) =>
  classify(path, context.table).class === "frozen" || isTestPath(path) || (unit !== undefined && path === `docs/handoffs/${unit}.md`)
    ? []
    : one("fix-scope", path, `${path} is neither a frozen path, nor a test, nor the brief of the unit`);

/** The two files that hold the rows of the stages. The gate has no rule yet that lets a wiring PR edit a row (known gap 107). */
const STEP_ROW_FILES = ["architecture.json", "arch/v3/gate-data.json"];

/** A wiring PR (R45): the registry, the brief of its unit and the record of its unit. The rows of the stages are out of its reach. */
const wiringJudge = (unit: string | undefined): Judge => (path) => {
  if (path.startsWith(REGISTRY)) return [];
  if (unit !== undefined && (path === `docs/handoffs/${unit}.md` || path === `records/${unit}.json`)) return [];
  if (STEP_ROW_FILES.includes(path)) return one("wiring-step-row", path, `${path} holds the rows of the stages; a wiring PR may not edit them`);
  return one("wiring-path", path, `${path} is neither a path of the registry nor the brief or the record of the unit of this wiring PR`);
};

/** A carry PR is judged by `gate carry` (it needs the list of moves and what git says of the contents): no path rule is asked here. */
const carryJudge: Judge = () => [];

/** The tree of each place that a sample PR may name; a PR changes the files of its own place only (ST-171). */
const SAMPLE_TREES: Readonly<Record<string, string>> = { labs: "labs/", samples: "samples/" };

/**
 * A sample PR (ST-171): the files of its own place, and the brief of its own unit (an add, which `pr-scope` admits before it asks a judge).
 * A module's files and the other tree of samples are `outside-scope`; a stopper path is `stopper-path`, as for a module PR.
 */
const sampleJudge = (place: string | undefined): Judge => {
  const tree = place === undefined ? undefined : SAMPLE_TREES[place];
  if (place === undefined || tree === undefined || !Object.hasOwn(SAMPLE_TREES, place)) throw new Error(`place ${place ?? "(missing)"} is not a place of a sample PR`);
  return (path, context) => {
    if (path.startsWith(tree)) return [];
    if (classify(path, context.table).class === "stopper") return stopperPathFinding(path);
    return one("outside-scope", path, `${path} is outside the scope of the samples in ${place}`);
  };
};

const plain: Readonly<Partial<Record<Kind, Judge>>> = {
  stopper: stopperJudge,
  "gate-hotfix": hotfixJudge,
  carry: carryJudge,
};

/**
 * The per-path judge of a PR's kind; a module or contract PR needs its place in the table, a sample PR a place of `SAMPLE_TREES` (a place that is not there
 * stops the gate; a wiring PR needs the unit it names for its brief and record). Kinds with no scope rule yet (docs, legacy-removal) have no judge and are refused as a whole (`kind-not-built`).
 */
export const judgeOf = (kind: Kind, place: string | undefined, architecture: Architecture, unit?: string): Judge | undefined => {
  if (kind === "wiring") return wiringJudge(unit);
  if (kind === "module") return moduleJudge(resolvePlace(place, architecture));
  if (kind === "contract") return contractJudge(resolvePlace(place, architecture));
  if (kind === "sample") return sampleJudge(place);
  return kind === "frozen-security-fix" ? fixJudge(unit) : plain[kind];
};
