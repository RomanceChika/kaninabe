import { checkId, findingsFor, type Finding, type SourceLoc } from "@kaninabe/base/findings";

interface Report {
  readonly file: string;
  readonly at?: SourceLoc | undefined;
  readonly message: string;
  readonly fix: string;
}

/** The subject is the file that has the problem. The place is the declaration of its name, or the file itself where nothing declares it. */
export const report = (id: `MG${number}`, { file, at, message, fix }: Report): Finding =>
  findingsFor(checkId(id)).error({ message, fix, at: at ?? { file }, subject: { kind: "file", id: file } });

/** The first slice makes a database once. Where a set was generated there are two ways, and what is wrong does not decide between them: whether a database is kept does. So every finding about such a set says the same. */
export const ONCE_GENERATED = [
  "Where a database made from these migrations is kept, this version cannot change it: put the specs, the migration directory and the version of the compiler back to the revision that it was made from.",
  "Where none is kept, delete all the generated migration files, generate again, make the database anew (the data in it is lost), and name a base revision that has no migration.",
].join(" ");

/** What was generated stays as it is. */
export const unsupported = (id: `MG${number}`, input: Omit<Report, "fix">): Finding => ({ ...report(id, { ...input, fix: ONCE_GENERATED }), reason: "unsupported" });
