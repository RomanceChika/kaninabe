import type { Architecture } from "../../shared/src/schemas.ts";
import { basisClass } from "../../shared/src/basis-paths.ts";
import type { BasisList } from "../../shared/src/basis-paths.ts";
import { classify, pathTableOf } from "../../shared/src/path-class.ts";
import { BOOK } from "./book-rule.ts";
import { chainOf } from "./chain.ts";
import type { Chain } from "./chain.ts";
import type { Facts } from "./facts.ts";
import { PR, finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { resolvePlace } from "./place.ts";
import type { RecordFile } from "./record.ts";

/** Every rule id `gate basis` can answer with. Each has a red and a silent case in the tests. */
export const basisRuleIds = ["merge-commit", "mixed-commit", "implementation-before-basis", "basis-round", "record-malformed", "contract-basis"] as const;
type RuleId = (typeof basisRuleIds)[number];

/** What a commit is by the paths it changes (record path and `generated` paths are neutral). */
type Kind = "basis" | "implementation" | "mixed" | "neither";
type Version = Chain["versions"][number];

const red = (rule: RuleId, path: string, message: string): Finding => finding(rule, path, message);
const sha8 = (sha: string): string => sha.slice(0, 8);

const kindOf = (paths: readonly string[], recordPath: string | undefined, list: BasisList): Kind => {
  const classes = new Set(paths.filter((path) => path !== recordPath).map((path) => basisClass(list, path)));
  const basis = classes.has("basis");
  const implementation = classes.has("implementation");
  if (basis && implementation) return "mixed";
  if (basis) return "basis";
  return implementation ? "implementation" : "neither";
};

/** A version clears a basis commit when it is well-formed and the last basis round on that commit is clear. */
const clears = (version: Version | undefined, commit: string): boolean => {
  if (version === undefined || version === null || version === "malformed") return false;
  return version.rounds.filter((round) => round.scope === "basis" && round.commit === commit).at(-1)?.verdict === "clear";
};

/** Rules 3 and 4 for the implementation commit at `index`. */
const implementationFindings = (chain: Chain, kinds: readonly Kind[], index: number): Finding[] => {
  const shas = chain.facts.commits.map((commit) => commit.sha);
  const self = sha8(String(shas[index]));
  const basisAt = kinds.slice(0, index).lastIndexOf("basis");
  if (basisAt < 0) {
    return kinds.includes("basis") ? [red("implementation-before-basis", self, "no basis commit comes before this implementation commit")] : [];
  }
  const parent = chain.versions[index - 1];
  if (parent === "malformed") return [red("record-malformed", sha8(String(shas[index - 1])), "the record of the parent of an implementation commit is malformed")];
  return clears(parent, String(shas[basisAt])) ? [] : [red("basis-round", self, "the record of the parent has no clear basis round on the basis of this commit")];
};

const commitFindings = (chain: Chain, kinds: readonly Kind[]): Finding[] =>
  chain.facts.commits.flatMap((commit, index) => [
    ...(commit.parents.length > 1 ? [red("merge-commit", sha8(commit.sha), "a merge commit is not allowed")] : []),
    ...(kinds[index] === "mixed" ? [red("mixed-commit", sha8(commit.sha), "this commit changes both basis and implementation paths")] : []),
    ...(kinds[index] === "implementation" ? implementationFindings(chain, kinds, index) : []),
  ]);

/** Rule 5: the head's record clears the last basis commit of a PR that has both kinds of commit. */
const headFindings = (chain: Chain, kinds: readonly Kind[]): Finding[] => {
  const last = kinds.lastIndexOf("basis");
  const head = chain.versions.at(-1);
  if (last < 0 || !kinds.includes("implementation") || head === "malformed") return [];
  const sha = String(chain.facts.commits.map((commit) => commit.sha)[last]);
  return clears(head, sha) ? [] : [red("basis-round", sha8(sha), "the record of the head has no clear basis round on this basis commit")];
};

/** Rule 6: a contract change carries, in its basis commits, a test of the module, its SPEC.md and the interface book. */
const contractFindings = (chain: Chain, kinds: readonly Kind[], record: RecordFile, architecture: Architecture): Finding[] => {
  let module;
  try {
    module = resolvePlace(record.place, architecture).module;
  } catch {
    return [red("contract-basis", PR, "a contract change names a place of the table")];
  }
  const table = pathTableOf(architecture);
  const paths = chain.facts.commits.filter((_commit, index) => kinds[index] === "basis").flatMap((commit) => commit.paths);
  const spec = `${module.dir}/SPEC.md`;
  const tested = paths.some((path) => {
    const where = classify(path, table);
    return where.class === "test" && where.module === module.name;
  });
  return [
    ...(tested ? [] : [red("contract-basis", module.dir, "a contract change has a test of the module in its basis commits")]),
    ...(paths.includes(spec) ? [] : [red("contract-basis", spec, "a contract change has the SPEC.md of the module in its basis commits")]),
    ...(paths.includes(BOOK) ? [] : [red("contract-basis", BOOK, "a contract change has the interface book in its basis commits")]),
  ];
};

/** The findings of `gate basis`, in the order of the rules (brief S0-2b2, 4.1). */
export const basisRules = (facts: Facts, list: BasisList, architecture: Architecture): Finding[] => {
  const chain = chainOf(facts);
  const kinds = facts.commits.map((commit) => kindOf(commit.paths, facts.recordPath, list));
  const head = chain.versions.at(-1);
  const contract = head !== undefined && head !== null && head !== "malformed" && head.kind === "contract";
  return [...commitFindings(chain, kinds), ...headFindings(chain, kinds), ...(contract ? contractFindings(chain, kinds, head, architecture) : [])];
};
