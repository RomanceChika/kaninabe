/** One changed path of the diff. A rename is a deleted path and an added one. */
export interface Change {
  readonly path: string;
  readonly isDeleted: boolean;
}

/** A path that the table lists and that Stryker did not run on, with the reason. */
export interface NotRun {
  readonly path: string;
  readonly reason: string;
}

/** The changes of `git diff --no-renames --name-status -z`: a status and a path in turn, each ended by NUL. */
export const readChanges = (text: string): Change[] => {
  const words = text.split("\0");
  const isWhole = words.pop() === "";
  const changes: Change[] = [];
  const rest = words.values();
  for (const status of rest) {
    const { value: path } = rest.next();
    if (!isWhole || path === undefined) throw new Error("差分の一覧が読めない");
    changes.push({ path, isDeleted: status === "D" });
  }
  return changes;
};

/** The trees whose tests `vitest.v3.config.mts` runs without git and without a database. */
const TREES = ["compiler/", "packages/", "conformance/"];

const isTest = (path: string): boolean => path.includes("/__tests__/") || path.endsWith(".test.ts");

/** The first reason that fits, or nothing for a file that Stryker runs on. */
const reasonOf = ({ path, isDeleted }: Change): string | undefined => {
  if (isDeleted) return "消した";
  if (isTest(path)) return "test の file";
  if (!path.endsWith(".ts")) return "`.ts` でない";
  return TREES.some((tree) => path.startsWith(tree)) ? undefined : "流す木の外";
};

/** Every listed path of the diff is in one of the two lists. */
export const sortPaths = (changes: readonly Change[], isListed: (path: string) => boolean): { readonly run: string[]; readonly notRun: NotRun[] } => {
  const run: string[] = [];
  const notRun: NotRun[] = [];
  for (const change of changes.filter(({ path }) => isListed(path))) {
    const reason = reasonOf(change);
    if (reason === undefined) run.push(change.path);
    else notRun.push({ path: change.path, reason });
  }
  return { run, notRun };
};
