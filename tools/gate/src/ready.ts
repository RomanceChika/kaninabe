import { pointOf } from "./chain.ts";
import type { Chain } from "./chain.ts";
import { finding } from "./finding.ts";
import type { Finding } from "./finding.ts";
import { globMatches } from "./glob.ts";
import { basisItems, carryItems, notAsked, otherItems, readyRows } from "./ready.table.ts";
import type { ReadyItem } from "./ready.table.ts";
import type { Ready, RecordFile, Round } from "./record.ts";
import { isOwnPaper } from "./unit-form/papers.ts";

const itemsOf = (path: string): readonly ReadyItem[] => (readyRows.find(({ globs }) => globs.some((glob) => globMatches(glob, path))) ?? { items: otherItems }).items;
const finished = (entry: Ready): boolean => (entry.item === "read" ? entry.findings === 0 : entry.judged === entry.found && entry.left === 0);
/** Where a commit stands in the PR; -1 for one that is not there. */
const placeOf = (chain: Chain, sha: string | undefined): number => chain.facts.commits.findIndex((commit) => commit.sha === sha);
/** Whether the rule asks the unit of the record for evidence. */
export const asked = (record: RecordFile): boolean => notAsked.every(({ unit }) => unit !== record.unit);

/** Whether a changed path needs the item: the brief, the plan and the record of the unit need none. */
const needs = (chain: Chain, record: RecordFile, item: ReadyItem, path: string): boolean =>
  path !== chain.facts.recordPath && !isOwnPaper(record.unit, path) && (record.kind === "carry" ? carryItems : itemsOf(path)).includes(item);

/** Whether no commit after the one of the entry, up to the one at `at`, made it old: for an entry that names no commit of the PR, that is any commit. A reading is of everything but the record; another item is of the paths that need it. */
const holds = (chain: Chain, record: RecordFile, entry: Ready, at: number): boolean => {
  const from = placeOf(chain, entry.commit);
  const makesOld = (path: string): boolean => (entry.item === "read" ? path !== chain.facts.recordPath : needs(chain, record, entry.item, path));
  return !chain.facts.commits.slice(from + 1, at + 1).some(({ paths }) => paths.some(makesOld));
};

/**
 * The items that the commits up to the one at `at` need and that `entries` do not hold for it, as `enough` asks. The last entry of an item decides. An entry on a later version
 * says nothing about this one and is passed over; an entry that names no commit of the PR is not, so a wrong name never brings back the entry before it.
 */
const lacking = (chain: Chain, record: RecordFile, entries: readonly Ready[], at: number, enough: (entry: Ready) => boolean): ReadyItem[] => {
  const paths = chain.facts.commits.slice(0, at + 1).flatMap((commit) => commit.paths);
  return otherItems.filter((item) => {
    if (!paths.some((path) => needs(chain, record, item, path))) return false;
    const last = entries.filter((entry) => entry.item === item && placeOf(chain, pointOf(chain, entry.commit)) <= at).at(-1);
    return last === undefined || !enough(last) || !holds(chain, record, last, at);
  });
};

/** What one version of the record holds. */
type Held = Pick<RecordFile, "rounds" | "ready">;

/** A round with something left to fix stands on evidence that says so: what the maker had left is kept as it was. Every other round needs that nothing is left. */
const enoughFor = ({ verdict }: Round): ((entry: Ready) => boolean) => (verdict === "findings" ? () => true : finished);

/** The rounds that `after` adds to `before` and that read a version of the PR without the evidence for it in `before`. A round that reads no commit of the PR (a brief, a plan, history) reads no version that needs any. */
const early = (chain: Chain, record: RecordFile, before: Held, after: Held): Finding[] =>
  after.rounds.flatMap((round, n) =>
    (n < before.rounds.length ? [] : lacking(chain, record, before.ready ?? [], placeOf(chain, round.commit), enoughFor(round)))
      .filter((item) => round.scope !== "basis" || basisItems.includes(item))
      .map((item) => finding("ready", `rounds[${n}]`, `${item} is not ready before the round: the record of an earlier commit needs an entry of \`ready\` on what the round reads, with nothing left if the round is clear`)),
  );

/** The findings about the rounds that a staged record adds to the record at `HEAD`; `chain` ends at `HEAD` (ST-260). The caller asks `asked` first. */
export const addedReady = (chain: Chain, staged: RecordFile): Finding[] => {
  const head = chain.versions.at(-1);
  const before = head === undefined || head === null || head === "malformed" || head.id !== staged.id ? { rounds: [] } : head;
  return early(chain, staged, before, staged);
};

/** The findings of the rule `ready` (ST-260): every round that a commit added before its evidence, and what the head lacks, so that the maker sees before asking what is still to do. */
export const readyFindings = (chain: Chain, record: RecordFile): Finding[] => {
  if (!asked(record)) return [];
  let before: Held = { rounds: [] };
  const rounds = chain.versions.flatMap((version) => {
    if (version === null || version === "malformed") return [];
    const found = early(chain, record, before, version);
    before = version;
    return found;
  });
  const head = lacking(chain, record, record.ready ?? [], chain.facts.commits.length - 1, finished);
  return [...rounds, ...head.map((item) => finding("ready", "(head)", `${item} is not ready: the record needs a finished entry of \`ready\` that no later change made old`))];
};
