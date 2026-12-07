import type { PathTable } from "../../../shared/src/path-class.ts";
import { BOOK } from "../book-rule.ts";
import { chainOf } from "../chain.ts";
import type { Facts } from "../facts.ts";
import type { ScopeInput } from "../input.ts";
import type { RecordFile } from "../record.ts";
import { fullRounds } from "../review-record.ts";
import { bookSections } from "./book.ts";
import { changedPaths } from "./facts.ts";
import { sizeOf } from "./size.ts";
import type { Sys } from "./sys.ts";

/** What the scope needs besides git: the checked facts, the head's well-formed record, the reader of paths of the run and the path table of the base. */
export interface ScopeSources {
  readonly facts: Facts;
  readonly record: RecordFile;
  readonly read: (field: Buffer) => string;
  readonly table: PathTable;
}

const REVIEWERS = 2;

/** The scope input of a PR (brief S0-2b3b, 4.2): the header of the record, and what git and the base's tables say. Nothing here is a verdict. */
export const scopeOf = (sys: Sys, sources: ScopeSources): ScopeInput => {
  const { facts, record, read, table } = sources;
  const paths = changedPaths(sys, read, facts.mergeBase, facts.head);
  const sections = paths.includes(BOOK) ? bookSections(sys, facts) : [];
  const size = sizeOf(sys, { mergeBase: facts.mergeBase, head: facts.head, paths, recordPath: facts.recordPath, kind: record.kind, table });
  const open = fullRounds(chainOf(facts), record.rounds).length;
  return {
    kind: record.kind,
    ...(record.place === undefined ? {} : { place: record.place }),
    ...(record.unit === undefined ? {} : { unit: record.unit }),
    paths,
    bookSections: sections,
    ...size,
    reviewerLines: REVIEWERS - open,
    released: [],
  };
};
