import { createHash } from "node:crypto";
import type { GitRead } from "../git-read/reader.ts";
import type { ScopeInput } from "../input.ts";
import { BOOK } from "../book-rule.ts";
import { changedSections, sectionsOf } from "../unit-form/check.ts";
import { PBIS, briefPath, planPath } from "../unit-form/papers.ts";
import { misplaced } from "../unit-form/places.ts";
import { admits } from "../unit-form/touches.ts";
import type { RecordFile } from "../record.ts";
import { holdsAt } from "../unit-form/read.ts";
import { namedIn, readBrief } from "../unit-form/typed.ts";
import { blobBytes, entryAt, textOf, versionOfEntry } from "./facts.ts";
import { required } from "./read.ts";

type Papers = NonNullable<ScopeInput["papers"]>;

interface Shas {
  readonly mergeBase: string;
  readonly head: string;
}

const MOST = 64 * 1024;
const MOST_BOOK = 8 * 1024 * 1024;

/** The bytes of a paper at a commit: undefined when it is not there, empty for anything that is not a file of a readable size. */
const bytesAt = (git: GitRead, head: string, path: string, most = MOST): Buffer | undefined => {
  const entry = entryAt(git, head, path);
  if (entry === null) return undefined;
  const version = versionOfEntry(git, entry, most);
  return version !== null && typeof version === "object" ? blobBytes(git, version.object) : Buffer.alloc(0);
};

/** The digest and the text of one paper of a unit at the head; an empty one stands for no paper. */
export const paperAt = (git: GitRead, head: string, path: string): { readonly digest: { sha256: string } | null; readonly text: string | undefined } => {
  const bytes = bytesAt(git, head, path);
  if (bytes === undefined) return { digest: null, text: undefined };
  return { digest: bytes.length === 0 ? null : { sha256: createHash("sha256").update(bytes).digest("hex") }, text: textOf(bytes) };
};

/** The digests of the brief and the plan of a unit at the head, the parent that the brief names, and the text of its brief. */
export const digestsOf = (git: GitRead, head: string, unit: string | undefined) => {
  if (unit === undefined) return { brief: null, plan: null, briefText: undefined };
  const brief = paperAt(git, head, briefPath(unit));
  const read = readBrief(brief.text ?? "");
  return { brief: brief.digest === null || "errors" in read ? brief.digest : { ...brief.digest, parent: read.value.parent }, plan: paperAt(git, head, planPath(unit)).digest, briefText: brief.text };
};

/** For each version of the brief and the plan of the unit that a commit has, the places that the rounds of the record point at and that hold something in it. */
export const pointedAt = (git: GitRead, commits: readonly string[], record: RecordFile | undefined): { readonly sha256: string; readonly at: string[] }[] => {
  const asked = [...new Set(record?.rounds.flatMap((round) => round.at ?? []))];
  const unit = record?.unit;
  if (unit === undefined || asked.length === 0) return [];
  const held = new Map(
    (["brief", "plan"] as const).flatMap((form) =>
      commits.flatMap((commit): [string, string[]][] => {
        const { digest, text = "" } = paperAt(git, commit, form === "brief" ? briefPath(unit) : planPath(unit));
        return digest === null ? [] : [[digest.sha256, asked.filter((at) => holdsAt(form, text, at))]];
      })),
  );
  return [...held].map(([sha256, at]) => ({ sha256, at }));
};

const pathsAt = (git: GitRead, commit: string): readonly string[] => required(git.treeListing(commit)).map((entry) => entry.path);

/** The entries of the brief and the plan of the unit that name nothing (a scope names a path of one of the two commits, a plan a path of the head), and those that name a place that cannot be there. */
const wrongEntries = (git: GitRead, shas: Shas, brief: string, plan: string): Pick<Papers, "missing" | "misplaced"> => {
  const named = namedIn(brief, plan);
  const head = pathsAt(git, shas.head);
  const base = pathsAt(git, shas.mergeBase);
  const absent = (entries: readonly string[], paths: readonly string[]): string[] => entries.filter((entry) => !paths.some((path) => admits(entry, path)));
  const missing = [...absent(named.touches, [...head, ...base]), ...absent([...named.designAt, ...named.contentAt, ...named.targets], head)];
  return { missing: [...new Set(missing)], misplaced: [...new Set(misplaced(named, base, head))] };
};

/** The papers of a pull request: what it changes, the text of the brief and the plan of its unit, and of the list of the parents when it changes it. */
export const papersOf = (git: GitRead, shas: Shas, unit: string | undefined, changes: Papers["changes"]): Papers => {
  const asked = [...(unit === undefined ? [] : [briefPath(unit), planPath(unit)]), ...changes.map(({ path }) => path).filter((path) => path === PBIS)];
  const files = asked.flatMap((path) => {
    const { text } = paperAt(git, shas.head, path);
    return text === undefined ? [] : [{ path, text }];
  });
  const own = (path: string): string => files.find((file) => file.path === path)?.text ?? "";
  const wrong = unit === undefined ? { missing: [], misplaced: [] } : wrongEntries(git, shas, own(briefPath(unit)), own(planPath(unit)));
  const bookAt = (commit: string): string => (changes.some(({ path }) => path === BOOK) ? textOf(bytesAt(git, commit, BOOK, MOST_BOOK) ?? Buffer.alloc(0)) : "");
  const book = bookAt(shas.head);
  return { changes: [...changes], files, sections: [...sectionsOf(book)], changedSections: changedSections(bookAt(shas.mergeBase), book), ...wrong };
};
