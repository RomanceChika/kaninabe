import type { Architecture } from "./schemas.ts";

export type PathClassName =
  | "src"
  | "test"
  | "spec"
  | "generated"
  | "book"
  | "design"
  | "brief"
  | "plan"
  | "rules-doc"
  | "data"
  | "stopper"
  | "record"
  | "frozen";

export interface PathClass {
  readonly class: PathClassName;
  readonly module?: string;
  readonly unit?: string;
}

export interface PathTable {
  readonly modules: readonly { readonly name: string; readonly dir: string; readonly units: readonly string[] }[];
  readonly allowRootFiles: readonly string[];
}

export const pathTableOf = (architecture: Architecture): PathTable => ({
  modules: architecture.tree.modules.map((m) => ({ name: m.name, dir: m.dir, units: m.units })),
  allowRootFiles: architecture.gate.freeze.allowRootFiles,
});

const under = (path: string, dir: string): boolean => path === dir || path.startsWith(`${dir}/`);

/** Trees that are classified by their place alone, first match wins (brief S0-1a, 12.7 (a)). */
const TREES: readonly (readonly [dir: string, cls: PathClassName])[] = [
  ["arch/v3", "design"],
  ["docs/handoffs", "brief"],
  ["plan", "plan"],
  ["docs/rules", "rules-doc"],
  ["labs", "data"],
  ["samples", "data"],
  ["records", "record"],
];

const BOOK = "arch/v3/interfaces.md";

const byPlace = (path: string): PathClassName | undefined => {
  if (path === BOOK) return "book";
  return TREES.find(([dir]) => under(path, dir))?.[1];
};

/** The folders of the gates that v3 maintains, which are on the allowlist of `gate-data.json` (so that the v3 trees can be entered in them); they include the document tests of the rule documents (the playbook ledger, the hierarchy of the rule documents). */
const GATE_DIRS = ["tests/basis-paths", "tests/pr-gate", "tests/slot-ledger", "tests/review-record", "tests/basis-record", "tests/strip-signature", "tests/push-gate", "tests/playbook-ledger", "tests/rule-hierarchy", ".githooks"];
/** The files of those gates that are named one by one: what the job `gate` runs and what it pins. */
const GATE_FILES = [
  "scripts/strip-pr-signature.sh",
  "scripts/scan-pr-text.sh",
  "scripts/check-workflows.mjs",
  "scripts/required-contexts.tsv",
  "scripts/privileged-workflows.tsv",
  "docs/known-gaps.md",
];

/** The raw sources of rules (ST-85): outside the hierarchy of `docs/rules`, never a norm. The prefix keeps the bare folder and `docs/intakex/` frozen, like the glob `docs/intake/**`. */
const INTAKE = "docs/intake/";

/** New known gaps, one file each (ST-77): a `.md` file directly in the folder; a nested path, another extension, the bare folder and `docs/known-gaps.md.bak` stay frozen. */
const GAPS = "docs/known-gaps/";

/** The skills may be reduced to pointers to the playbooks (ST-75); the prefix keeps the bare folder and `.claude/skillsx/` frozen, like the glob `.claude/skills/**`. */
const SKILLS = ".claude/skills/";

/** The product CI template (ST-127): the one path of `templates/` that may change; the other templates (the pr-gate template included), a like name and a nested path stay frozen. */
const PRODUCT_CI_TEMPLATE = "templates/workflows/ci.product.yml";

const isGapFile = (path: string): boolean => path.startsWith(GAPS) && path.endsWith(".md") && !path.slice(GAPS.length).includes("/");

const isStopper = (path: string, table: PathTable): boolean =>
  under(path, "tools") ||
  under(path, ".github") ||
  path.startsWith(SKILLS) ||
  path.startsWith(INTAKE) ||
  isGapFile(path) ||
  path === PRODUCT_CI_TEMPLATE ||
  path === "architecture.json" ||
  table.allowRootFiles.includes(path) ||
  GATE_DIRS.some((dir) => under(path, dir)) ||
  GATE_FILES.includes(path);

const moduleOf = (path: string, table: PathTable): PathTable["modules"][number] | undefined =>
  table.modules.filter((m) => under(path, m.dir)).sort((a, b) => b.dir.length - a.dir.length)[0];

/** The module that owns a path: the one with the longest directory that is a prefix on whole segments. */
export const moduleNameOf = (path: string, table: PathTable): string | undefined => moduleOf(path, table)?.name;

/** The unit folder of a path under `<dir>/src/<unit>/`, when the module names that unit. */
export const unitOf = (path: string, table: PathTable): string | undefined => {
  const owner = moduleOf(path, table);
  if (owner === undefined) return undefined;
  const [first, second] = path.slice(owner.dir.length + 1).split("/");
  return first === "src" && second !== undefined && owner.units.includes(second) ? second : undefined;
};

const insideModule = (path: string, dir: string): PathClassName => {
  const rest = path.slice(dir.length + 1);
  if (rest === "SPEC.md") return "spec";
  if (rest === "tsconfig.json") return "generated";
  if (rest === "package.json" && !dir.includes("/")) return "generated"; // the tree-root package.json of a one-module tree (R119)
  return rest.split("/").includes("__tests__") ? "test" : "src";
};

const located = (cls: PathClassName, module: string, unit: string | undefined): PathClass =>
  unit === undefined ? { class: cls, module } : { class: cls, module, unit };

/** `compiler/package.json` and `packages/package.json`: written by `arch sync`, in no module (R119). */
const isTopPackage = (path: string, table: PathTable): boolean => {
  const [top, file, ...more] = path.split("/");
  return file === "package.json" && more.length === 0 && table.modules.some((m) => m.dir.split("/").slice(0, 1).join("") === top);
};

export const classify = (path: string, table: PathTable): PathClass => {
  const place = byPlace(path);
  if (place !== undefined) return { class: place };
  if (isStopper(path, table)) return { class: "stopper" };
  const owner = moduleOf(path, table);
  if (owner === undefined) return { class: isTopPackage(path, table) ? "generated" : "frozen" };
  return located(insideModule(path, owner.dir), owner.name, unitOf(path, table));
};
