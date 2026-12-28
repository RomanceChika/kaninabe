import { BOOK } from "../book-rule.ts";
import { checks } from "../done-when/checks.table.ts";
import { finding } from "../finding.ts";
import type { Finding } from "../finding.ts";
import { isTestPath } from "../glob.ts";
import type { ScopeInput } from "../input.ts";
import { PBIS, briefPath, isOwnPaper, paperOf, placeError, planPath } from "./papers.ts";
import { inside, partsOf } from "./touches.ts";
import { readBrief, readParents, readPlan } from "./typed.ts";
import type { Brief, Plan } from "./typed.ts";

/** Every rule id of `gate unit-form`: the form of a file, a reference that is not there, a file in a place that is closed, a question that is left. */
export const unitFormRuleIds = ["unit-form", "unit-ref", "unit-place", "unit-open"] as const;

/** What the base says: the text of the list of the parents, and the text of the book. */
export interface BaseTexts {
  readonly pbis: string | undefined;
  readonly book: string;
}

type Papers = NonNullable<ScopeInput["papers"]>;

export const sectionsOf = (book: string): ReadonlySet<string> => new Set([...book.matchAll(/^#{2,4} ([0-9]+(?:\.[0-9]+)*)\.? /gm)].map(([, number]) => String(number)));

/** The section of a path is one of the book; another file has no numbered section. */
const sectionError = (entry: string, sections: ReadonlySet<string>): string | undefined => {
  const { path, section } = partsOf(entry);
  if (section === undefined) return undefined;
  return path === BOOK && sections.has(section) ? undefined : "names a section that is not there";
};

const isRuleDocument = (path: string): boolean => path.startsWith("docs/rules/") && path.endsWith(".md");
/** The documents beside those of the rules that a pull request may add. */
const NEW_DOCUMENT = /(?:^|\/)(?:SPEC|README|SKILL)\.md$|^docs\/(?:known-gaps|intake)\/[^/]+\.md$|^docs\/specs\/.+\.md$|^plan\/forecasts\/[0-9]+\.md$|\/fixtures\/.+\.[a-z]+$/;
/** A file that only a person reads. */
const DOCUMENT = /\.(?:md|mdx|markdown|txt|text|rst|adoc|html?|rtf|pdf|docx?)$/i;

const isPlainPath = (entry: string): boolean => !/[#*]/.test(entry);
/** Where the content of a unit is written: a test, a section of the book, or a document (a new one only in the places of such documents). */
const isContentPlace = (entry: string, added: ReadonlySet<string>): boolean => {
  const { path, section } = partsOf(entry);
  if (path === BOOK) return section !== undefined;
  if (!isPlainPath(entry)) return false;
  return path.endsWith("/__tests__/") || isTestPath(path) || isRuleDocument(path) || NEW_DOCUMENT.test(path) || (DOCUMENT.test(path) && !added.has(path));
};
const isDesignPlace = (entry: string): boolean => {
  const { path, section } = partsOf(entry);
  return path === BOOK ? section !== undefined : !path.includes("*") && isRuleDocument(path);
};

const briefErrors = (brief: Brief, unit: string, kind: string | undefined, parents: ReadonlySet<string>, sections: ReadonlySet<string>, missing: readonly string[]): string[] => [
  ...(brief.id === unit ? [] : ["id: not the name of the file"]),
  ...(parents.has(brief.parent) ? [] : [`parent: not in ${PBIS}`]),
  ...(kind === undefined || brief.kind === kind ? [] : ["kind: not the kind of the record"]),
  ...brief.touches.flatMap((entry, i) => {
    const error = missing.includes(entry) ? "names a place that is not there" : sectionError(entry, sections);
    return error === undefined ? [] : [`scope.touches[${i}]: ${error}`];
  }),
];

/** What the paths of a plan are judged against. */
interface Around {
  readonly brief: Brief | undefined;
  readonly sections: ReadonlySet<string>;
  readonly missing: readonly string[];
  readonly added: ReadonlySet<string>;
}

const placeOf = (entry: string, { brief, sections, missing }: Around, fits: (entry: string) => boolean): string | undefined => {
  if (!fits(entry)) return "not a place that this key may name";
  if (brief !== undefined && !inside(entry, brief.touches)) return "outside the scope of the brief";
  return missing.includes(entry) ? "names a place that is not there" : sectionError(entry, sections);
};

const placed = (key: (i: number) => string, entries: readonly string[], around: Around, fits: (entry: string) => boolean): string[] =>
  entries.flatMap((entry, i) => {
    const error = placeOf(entry, around, fits);
    return error === undefined ? [] : [`${key(i)}: ${error}`];
  });

const planErrors = (plan: Plan, unit: string, around: Around): string[] => [
  ...(plan.brief === unit ? [] : ["brief: not the name of the file"]),
  ...(around.brief === undefined ? ["brief: there is no brief of this unit that can be read"] : []),
  ...placed((i) => `design_changes[${i}].at`, plan.designAt, around, isDesignPlace),
  ...placed((i) => `content_at[${i}]`, plan.contentAt, around, (entry) => isContentPlace(entry, around.added)),
  ...plan.doneWhen.flatMap(({ check, target }, i) => {
    const needed = checks.find((row) => row.id === check)?.target === "needed";
    if (needed !== (target !== undefined)) return [`done_when[${i}].target: ${needed ? "missing" : "the check takes none"}`];
    const error = target === undefined ? undefined : placeOf(target, around, isPlainPath);
    return error === undefined ? [] : [`done_when[${i}].target: ${error}`];
  }),
];

const textOf = (papers: Papers, path: string): string | undefined => papers.files.find((file) => file.path === path)?.text;

const briefOf = (papers: Papers, unit: string): Brief | undefined => {
  const read = readBrief(textOf(papers, briefPath(unit)) ?? "");
  return "value" in read ? read.value : undefined;
};

/** Whether more than the papers of the unit changes: from there on every path that the papers name is there, and no question is left. */
const isBuilding = (input: ScopeInput): boolean => !input.paths.every((path) => isOwnPaper(input.unit, path));

/** The findings of one file of the two folders. */
const fileFindings = (path: string, text: string, input: ScopeInput, papers: Papers, parents: ReadonlySet<string>, sections: ReadonlySet<string>): Finding[] => {
  const paper = paperOf(path);
  if (paper === undefined) return [];
  const formed = (errors: readonly string[]): Finding[] => errors.map((error) => finding("unit-form", path, error));
  const referred = (errors: readonly string[]): Finding[] => errors.map((error) => finding("unit-ref", path, error));
  const building = paper.unit === input.unit && isBuilding(input);
  const missing = building ? papers.missing : [];
  if (paper.form === "brief") {
    const read = readBrief(text);
    return "errors" in read ? formed(read.errors) : referred(briefErrors(read.value, paper.unit, paper.unit === input.unit ? input.kind : undefined, parents, sections, missing));
  }
  const read = readPlan(text);
  if ("errors" in read) return formed(read.errors);
  return [
    ...referred(planErrors(read.value, paper.unit, { brief: briefOf(papers, paper.unit), sections, missing, added: new Set(papers.changes.filter(({ status }) => status === "A").map(({ path: changed }) => changed)) })),
    ...(building && read.value.questions > 0 ? [finding("unit-open", path, "questions: a question is left, so nothing but the papers of the unit may change")] : []),
  ];
};

/** Text that is written in a document and not in the brief is found by no reader, so the plan names each document that is added or changed. */
const unnamedDocuments = (input: ScopeInput, papers: Papers): Finding[] => {
  const read = input.unit === undefined ? undefined : readPlan(textOf(papers, planPath(input.unit)) ?? "");
  const named = read !== undefined && "value" in read ? [...read.value.contentAt, ...read.value.designAt] : [];
  return papers.changes
    .filter(({ path, status }) => status !== "D" && path !== BOOK && DOCUMENT.test(path) && placeError(path) === undefined && !named.includes(path))
    .map(({ path }) => finding("unit-place", path, "a document is changed that the plan does not name"));
};

/** What the change does to the closed places. */
const placeFindings = (changes: Papers["changes"], unit: string | undefined): Finding[] =>
  changes.flatMap(({ path, status }) => {
    const another = paperOf(path) !== undefined && !isOwnPaper(unit, path) ? "the brief or the plan of another unit" : undefined;
    const error = status !== "D" ? (placeError(path) ?? another) : path === PBIS ? "the list of the parents stays" : undefined;
    return error === undefined ? [] : [finding("unit-place", path, error)];
  });

type Listed = ReturnType<typeof readParents>;

/** What a change does to the list of the parents: it keeps every row and adds at most three. */
const listErrors = (listed: Listed, base: ReadonlyMap<string, string> | undefined): readonly string[] => {
  if ("errors" in listed) return listed.errors;
  if (base === undefined) return [];
  return [
    ...([...base].every(([issue, title]) => listed.value.get(issue) === title) ? [] : ["pbis: a row of the base is changed or gone"]),
    ...(listed.value.size > base.size + 3 ? ["pbis: more than 3 rows are added"] : []),
  ];
};

/** The parents that a brief may name (those of the base; only the change that brings the list has none there), and what is wrong with the list of the head. */
const parentsOf = (papers: Papers, atBase: string | undefined): { readonly known: ReadonlySet<string>; readonly found: Finding[] } => {
  const text = textOf(papers, PBIS);
  const listed = readParents(text ?? "");
  const base = atBase === undefined ? undefined : readParents(atBase);
  if (base !== undefined && "errors" in base) throw new Error(`${PBIS} of the base is not of its form`);
  const wrong = text === undefined ? [] : listErrors(listed, base?.value);
  const known = base ?? listed;
  return { known: new Set("value" in known ? known.value.keys() : []), found: wrong.map((error) => finding("unit-form", PBIS, error)) };
};

/**
 * `gate unit-form`: every brief and plan that the pull request changes, and those of its own unit, are of the form of the schema, name what is there,
 * and stand in the one place they may stand. The schema, the checks, the parents and the book are those of the base.
 */
export const unitForm = (input: ScopeInput, base: BaseTexts): Finding[] => {
  const { papers } = input;
  if (papers === undefined) return [];
  const { known, found } = parentsOf(papers, base.pbis);
  const sections = new Set([...sectionsOf(base.book), ...papers.sections]);
  return [...placeFindings(papers.changes, input.unit), ...unnamedDocuments(input, papers), ...found, ...papers.files.flatMap(({ path, text }) => fileFindings(path, text, input, papers, known, sections))];
};

/** The path of the plan that a run of its checks reads, and the checks it names; an error when the plan or its brief is not of the form. */
export const doneWhenOf = (unit: string, papers: Papers, base: BaseTexts, kind: ScopeInput["kind"]): Plan["doneWhen"] => {
  const input: ScopeInput = { kind, unit, paths: [], papers, bookSections: [], changedLines: 0, reviewerLines: 0, sizeClass: "normal", released: [] };
  const [first] = unitForm(input, base);
  if (first !== undefined) throw new Error(`${first.path}: ${first.message}`);
  const read = readPlan(textOf(papers, planPath(unit)) ?? "");
  if ("errors" in read) throw new Error(`${planPath(unit)} is not there`);
  return read.value.doneWhen;
};
