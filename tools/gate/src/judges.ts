import { classify, moduleNameOf, unitOf } from "../../shared/src/path-class.ts";
import type { PathClassName, PathTable } from "../../shared/src/path-class.ts";
import type { Architecture } from "../../shared/src/schemas.ts";
import { BOOK, bookFindings } from "./book-rule.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches, isTestPath } from "./glob.ts";
import type { Kind } from "./input.ts";
import { resolvePlace } from "./place.ts";
import type { Place } from "./place.ts";

/** What a judge may look at: the table, the book sections of the diff and the book headings. Judges are pure functions of one path. */
export interface Context {
  readonly architecture: Architecture;
  readonly table: PathTable;
  readonly bookSections: readonly number[];
  readonly headings: ReadonlyMap<number, string>;
}

/** A judge answers, for one path of the diff, the findings it earns under one kind (none = in scope). */
export type Judge = (path: string, context: Context) => Finding[];

const REGISTRY = "compiler/cli/src/registry/";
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

/** The findings that the module and contract kinds share: the book, the registry. Undefined when the path is neither. */
const sharedFindings = (path: string, context: Context, place: Place): Finding[] | undefined => {
  if (path === BOOK) return bookFindings(context.bookSections, place, context.headings);
  if (path.startsWith(REGISTRY)) return one("registry-path", path, `${path} is the registry; only a wiring PR may change it`);
  return undefined;
};

const stopperPathFinding = (path: string): Finding[] => one("stopper-path", path, `${path} is a stopper path and this PR is not a stopper PR`);

const moduleJudge = (place: Place): Judge => (path, context) => {
  const shared = sharedFindings(path, context, place);
  if (shared !== undefined) return shared;
  if (moduleNameOf(path, context.table) === place.module.name && insidePlace(path, context, place)) return [];
  if (classify(path, context.table).class === "stopper") return stopperPathFinding(path);
  return one("outside-scope", path, `${path} is outside the scope of ${place.module.name}`);
};

const contractJudge = (place: Place): Judge => (path, context) => {
  const shared = sharedFindings(path, context, place);
  if (shared !== undefined) return shared;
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

const fixJudge: Judge = (path, context) =>
  classify(path, context.table).class === "frozen" || isTestPath(path) ? [] : one("fix-scope", path, `${path} is neither a frozen path nor a test`);

const plain: Readonly<Partial<Record<Kind, Judge>>> = {
  stopper: stopperJudge,
  "gate-hotfix": hotfixJudge,
  "frozen-security-fix": fixJudge,
};

/**
 * The per-path judge of a PR's kind; a module or contract PR needs its place in the table (a place that is not there
 * stops the gate). Kinds with no scope rule yet have no judge and are refused as a whole (`kind-not-built`).
 */
export const judgeOf = (kind: Kind, place: string | undefined, architecture: Architecture): Judge | undefined => {
  if (kind === "module") return moduleJudge(resolvePlace(place, architecture));
  if (kind === "contract") return contractJudge(resolvePlace(place, architecture));
  return plain[kind];
};
