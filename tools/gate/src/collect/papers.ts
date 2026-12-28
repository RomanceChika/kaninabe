import { createHash } from "node:crypto";
import type { GitRead } from "../git-read/reader.ts";
import type { ScopeInput } from "../input.ts";
import { BOOK } from "../book-rule.ts";
import { sectionsOf } from "../unit-form/check.ts";
import { PBIS, briefPath, paperOf, planPath } from "../unit-form/papers.ts";
import { admits } from "../unit-form/touches.ts";
import { readBrief, readPlan } from "../unit-form/typed.ts";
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

/** The digests of the brief and the plan of a unit at the head, and the text of its brief. */
export const digestsOf = (git: GitRead, head: string, unit: string | undefined) => {
  if (unit === undefined) return { brief: null, plan: null, briefText: undefined };
  const brief = paperAt(git, head, briefPath(unit));
  return { brief: brief.digest, plan: paperAt(git, head, planPath(unit)).digest, briefText: brief.text };
};

const pathsAt = (git: GitRead, commit: string): readonly string[] => required(git.treeListing(commit)).map((entry) => entry.path);

/** The entries of the brief and the plan of the unit that name nothing: a scope names a path of one of the two commits, a plan a path of the head. */
const missingOf = (git: GitRead, shas: Shas, brief: string, plan: string): string[] => {
  const scope = readBrief(brief);
  const planned = readPlan(plan);
  const head = pathsAt(git, shas.head);
  const both = [...head, ...pathsAt(git, shas.mergeBase)];
  const absent = (entries: readonly string[], paths: readonly string[]): string[] => entries.filter((entry) => !paths.some((path) => admits(entry, path)));
  return [
    ...("value" in scope ? absent(scope.value.touches, both) : []),
    ...("value" in planned ? absent([...planned.value.designAt, ...planned.value.contentAt, ...planned.value.doneWhen.flatMap((row) => row.target ?? [])], head) : []),
  ];
};

/** The papers of a pull request: what it changes, the text of each brief, plan and list of the parents that it changes, and of the brief and the plan of its unit. */
export const papersOf = (git: GitRead, shas: Shas, unit: string | undefined, changes: Papers["changes"]): Papers => {
  const changed = changes.filter(({ path, status }) => status !== "D" && (path === PBIS || paperOf(path) !== undefined)).map(({ path }) => path);
  // The brief of a changed plan is read too, whichever unit it is of: the plan is judged against it.
  const units = [...changed.flatMap((path) => paperOf(path)?.unit ?? []), ...(unit === undefined ? [] : [unit])];
  const asked = new Set([...changed, ...units.map(briefPath), ...(unit === undefined ? [] : [planPath(unit)])]);
  const files = [...asked].sort().flatMap((path) => {
    const { text } = paperAt(git, shas.head, path);
    return text === undefined ? [] : [{ path, text }];
  });
  const own = (path: string): string => files.find((file) => file.path === path)?.text ?? "";
  const missing = unit === undefined ? [] : missingOf(git, shas, own(briefPath(unit)), own(planPath(unit)));
  return { changes: [...changes], files, sections: changes.some(({ path }) => path === BOOK) ? [...sectionsOf(textOf(bytesAt(git, shas.head, BOOK, MOST_BOOK) ?? Buffer.alloc(0)))] : [], missing: [...new Set(missing)] };
};
