import type { PathTable } from "../../../shared/src/path-class.ts";
import { BOOK } from "../book-rule.ts";
import { chainOf } from "../chain.ts";
import type { Facts } from "../facts.ts";
import type { ScopeInput } from "../input.ts";
import { stop } from "../load-facts.ts";
import type { RecordFile } from "../record.ts";
import { briefPath } from "../unit-form/papers.ts";
import { fullRounds } from "../review-record.ts";
import { bookSections } from "./book.ts";
import { carryOf } from "./carry.ts";
import type { CarryList } from "../carry/list.ts";
import { gitReader, type GitRead } from "../git-read/reader.ts";
import { papersOf } from "./papers.ts";
import { required } from "./read.ts";
import { REASONS } from "./reasons.ts";
import { sizeOf } from "./size.ts";
import type { Sys } from "./sys.ts";

/** What the scope needs besides git: the checked facts, the head's well-formed record, the reader of paths of the run and the path table of the base. */
interface ScopeSources {
  readonly facts: Facts;
  readonly record: RecordFile;
  readonly read: (field: Buffer) => string;
  readonly table: PathTable;
  /** The list of carry moves of the base; a carry PR needs it. */
  readonly carryList?: CarryList;
}

const REVIEWERS = 2;

/** Match every status to the complete, already counted path list of the same diff. */
const changesOf = (git: GitRead, facts: Facts, paths: readonly string[]): NonNullable<ScopeInput["briefScope"]>["changes"] => {
  const rows = required(git.diffNameStatus(facts.mergeBase, facts.head));
  if (rows.length !== paths.length) return stop(REASONS.gitRead);
  return rows.map(({ path: bytes, status }, i) => {
    const path = String(paths[i]);
    if (!bytes.equals(Buffer.from(path))) return stop(REASONS.gitRead);
    return { path, status };
  });
};

/** The scope input of a PR (brief S0-2b3b, 4.2): the header of the record, and what git and the base's tables say. Nothing here is a verdict. */
export const scopeOf = (sys: Sys, sources: ScopeSources, git = gitReader(sys)): ScopeInput => {
  const { facts, record, table } = sources;
  const paths = facts.netDiff.map(({ path }) => path);
  const sections = paths.includes(BOOK) ? bookSections(git, facts) : [];
  const size = sizeOf(git, { mergeBase: facts.mergeBase, head: facts.head, paths, recordPath: facts.recordPath, kind: record.kind, table });
  const carry = record.kind === "carry" ? carryOf(git, facts, paths, sources.carryList) : undefined;
  const changes = changesOf(git, facts, paths);
  const papers = papersOf(git, facts, record.unit, changes);
  const brief = record.unit === undefined ? undefined : briefPath(record.unit);
  const open = fullRounds(chainOf(facts), record.rounds).length;
  return {
    kind: record.kind,
    ...(record.cast === undefined ? {} : { cast: record.cast }),
    ...(record.place === undefined ? {} : { place: record.place }),
    ...(record.unit === undefined ? {} : { unit: record.unit }),
    paths,
    ...(papers.files.some(({ path }) => path === brief) ? { briefScope: { changes } } : {}),
    papers,
    ...(carry === undefined ? {} : { carry }),
    bookSections: sections,
    ...size,
    reviewerLines: REVIEWERS - open,
    released: [],
  };
};
