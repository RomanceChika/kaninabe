import { BOOK } from "../book-rule.ts";
import { checks } from "../done-when/checks.table.ts";
import { finding } from "../finding.ts";
import type { Finding } from "../finding.ts";
import type { ScopeInput } from "../input.ts";
import { holdsAt } from "./read.ts";
import { PBIS, briefPath, isOwnPaper, isUnitForm, paperOf, placeError, planPath } from "./papers.ts";
import { inside, partsOf } from "./touches.ts";
import { readBrief, readParents, readPlan } from "./typed.ts";
import type { Brief, Plan } from "./typed.ts";

/** Every rule id of `gate unit-form`: the form of a file, a reference that is not there, a file in a place that is closed, a question that is left. */
export const unitFormRuleIds = ["unit-form", "unit-ref", "unit-place", "unit-open"] as const;

/** What the base says: the text of the list of the parents, of the book, and of the table of the units. */
export interface BaseTexts {
  readonly pbis: string | undefined;
  readonly book: string;
  readonly units: string;
}

type Papers = NonNullable<ScopeInput["papers"]>;

export const sectionsOf = (book: string): ReadonlySet<string> => new Set([...book.matchAll(/^#{2,4} ([0-9]+(?:\.[0-9]+)*)\.? /gm)].map(([, number]) => String(number)));

/** The numbers of the sections whose text differs between two versions of the book; the text before the first numbered heading is the section 0. */
export const changedSections = (before: string, after: string): string[] => {
  const cut = (book: string): ReadonlyMap<string, string> => {
    const texts = new Map<string, string>();
    for (const part of book.split(/^(?=#{2,4} [0-9]+(?:\.[0-9]+)*\.? )/m)) {
      const number = /^#{2,4} ([0-9.]*[0-9])/.exec(part)?.[1] ?? "0";
      texts.set(number, `${texts.get(number) ?? ""}${part}`);
    }
    return texts;
  };
  const [old, now] = [cut(before), cut(after)];
  return [...new Set([...old.keys(), ...now.keys()])].filter((number) => (old.get(number) ?? "") !== (now.get(number) ?? ""));
};

/** Whether the book has a section, or may have it. */
type HasSection = (section: string) => boolean;

/** Before anything is built, a section that the unit will add stands under one that is there, or is the next one. */
const addable = (sections: ReadonlySet<string>): HasSection => (section) =>
  sections.has(section) || sections.has(section.includes(".") ? section.slice(0, section.lastIndexOf(".")) : String(Number(section) - 1));

/** The section of a path is one of the book; another file has no numbered section. */
const sectionError = (entry: string, has: HasSection): string | undefined => {
  const { path, section } = partsOf(entry);
  return section === undefined || (path === BOOK && has(section)) ? undefined : "names a section that is not there";
};

const isRuleDocument = (path: string): boolean => path.startsWith("docs/rules/") && path.endsWith(".md");
/** The documents beside those of the rules that a pull request may add. */
const NEW_DOCUMENT = /(?:^|\/)(?:SPEC|README|SKILL)\.md$|^docs\/(?:known-gaps|intake)\/[^/]+\.md$|^docs\/specs\/.+\.md$|^plan\/forecasts\/.+\.md$|\/fixtures\/.+\.[a-z]+$/;
/** A file that a program reads. */
const MACHINE = /\.(?:[cm]?[jt]sx?|json|sql|sh|tsv|ya?ml|toml|css|py|gyp|sha256|snap|lock)$|(?:^|\/)\.(?:gitignore|gitattributes|gitleaksignore|nvmrc)$|^\.githooks\/[a-z-]+$/;
/** The files of the site in `docs/`. Every other file of `docs/` is a document. */
const SITE = /^docs\/(?:\.vitepress\/.+|\.gitignore|package(?:-lock)?\.json)$/;
/** A file that only a person reads: any file that no program is known to read. */
const isDocument = (path: string): boolean => !MACHINE.test(path) || (path.startsWith("docs/") && !SITE.test(path));

const isPlainPath = (entry: string): boolean => !/[#*]/.test(entry);
/** Where the content of a unit is written: a file (a new document only in the places of such documents), or the folder of its tests. The book is changed by a design change only. */
const isContentPlace = (entry: string, added: ReadonlySet<string>): boolean => {
  if (!isPlainPath(entry) || entry === BOOK) return false;
  if (entry.endsWith("/")) return entry.endsWith("/__tests__/");
  return !isDocument(entry) || isRuleDocument(entry) || NEW_DOCUMENT.test(entry) || !added.has(entry);
};
const isDesignPlace = (entry: string): boolean => {
  const { path, section } = partsOf(entry);
  return path === BOOK ? section !== undefined : !path.includes("*") && isRuleDocument(path);
};

const briefErrors = (brief: Brief, unit: string, kind: string, parents: ReadonlySet<string>, has: HasSection, missing: readonly string[], units: string): string[] => [
  ...(brief.id === unit ? [] : ["id: not the name of the file"]),
  ...(parents.has(brief.parent) ? [] : [`parent: not in ${PBIS}`]),
  ...(brief.kind === kind ? [] : ["kind: not the kind of the record"]),
  ...brief.notOurs.flatMap((id, i) => (missing.includes(id) && !units.includes(`"${id}"`) ? [`scope.not_ours[${i}]: no unit of the base`] : [])),
  ...brief.touches.flatMap((entry, i) => {
    const error = missing.includes(entry) ? "names a place that is not there" : sectionError(entry, has);
    return error === undefined ? [] : [`scope.touches[${i}]: ${error}`];
  }),
];

/** What the paths of a plan are judged against. */
interface Around {
  readonly brief: Brief | undefined;
  readonly has: HasSection;
  readonly missing: readonly string[];
  readonly added: ReadonlySet<string>;
}

const placeOf = (entry: string, { brief, has, missing }: Around, fits: (entry: string) => boolean): string | undefined => {
  if (!fits(entry)) return "not a place that this key may name";
  if (brief !== undefined && !inside(entry, brief.touches)) return "outside the scope of the brief";
  return missing.includes(entry) ? "names a place that is not there" : sectionError(entry, has);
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

const questionErrors = (questions: readonly string[], plan: string, brief = ""): string[] =>
  questions.flatMap((at, i) => (holdsAt("plan", plan, at) || holdsAt("brief", brief, at) ? [] : [`questions[${i}].at: names a key that holds nothing`]));

/** The findings of the brief or the plan of the unit; the file of another unit may not change at all. */
const fileFindings = (path: string, text: string, input: ScopeInput, papers: Papers, parents: ReadonlySet<string>, sections: ReadonlySet<string>, units: string): Finding[] => {
  if (!isUnitForm(input.unit, path)) return [];
  const unit = String(input.unit);
  const all = (rule: "unit-form" | "unit-ref", errors: readonly string[]): Finding[] => errors.map((error) => finding(rule, path, error));
  const building = isBuilding(input);
  const missing = [...papers.misplaced, ...(building ? papers.missing : [])];
  const has: HasSection = building ? (section) => sections.has(section) : addable(sections);
  if (path === briefPath(unit)) {
    const read = readBrief(text);
    return "errors" in read ? all("unit-form", read.errors) : all("unit-ref", briefErrors(read.value, unit, input.kind, parents, has, missing, units));
  }
  const read = readPlan(text);
  if ("errors" in read) return all("unit-form", read.errors);
  const added = new Set(papers.changes.filter(({ status }) => status === "A").map((change) => change.path));
  return [
    ...all("unit-ref", planErrors(read.value, unit, { brief: briefOf(papers, unit), has, missing, added })),
    ...all("unit-ref", questionErrors(read.value.questions, text, textOf(papers, briefPath(unit)))),
    ...(building && read.value.questions.length > 0 ? [finding("unit-open", path, "questions: a question is left, so nothing but the papers of the unit may change")] : []),
  ];
};

const TEST_FILE = /\/__tests__\/(?:.+\/)?[^/]+\.(?:test|spec)\.[cm]?[jt]sx?$/;

/** Text that is written elsewhere than in the brief is found by no reader, so the plan names each file that is added and each document that is changed. The files of a carry are those of its list. */
const unnamedFiles = (input: ScopeInput, papers: Papers): Finding[] => {
  const read = input.unit === undefined ? undefined : readPlan(textOf(papers, planPath(input.unit)) ?? "");
  const { contentAt, designAt }: Pick<Plan, "contentAt" | "designAt"> = read !== undefined && "value" in read ? read.value : { contentAt: [], designAt: [] };
  const isNamed = (path: string): boolean => contentAt.includes(path) || designAt.includes(path) || (TEST_FILE.test(path) && contentAt.some((entry) => entry.endsWith("/") && path.startsWith(entry)));
  const asked = (path: string, status: string): boolean => (status === "A" ? input.kind !== "carry" && !path.startsWith("records/") : isDocument(path) || path === PBIS);
  return papers.changes
    .filter(({ path, status }) => status !== "D" && path !== BOOK && paperOf(path) === undefined && asked(path, status) && placeError(path) === undefined && !isNamed(path))
    .map(({ path }) => finding("unit-place", path, "a file is added or a document is changed that the plan does not name"));
};

/** The sections of the book that change, and that no design change of the plan names. */
const unnamedSections = (input: ScopeInput, papers: Papers): Finding[] => {
  const read = readPlan(textOf(papers, planPath(String(input.unit))) ?? "");
  const named = "value" in read ? read.value.designAt.map(partsOf).filter(({ path }) => path === BOOK).map(({ section }) => String(section)) : [];
  return papers.changedSections
    .filter((section) => !named.some((own) => section === own || section.startsWith(`${own}.`)))
    .map((section) => finding("unit-place", BOOK, `the section ${section} is changed, and no design change of the plan names it`));
};

/** What the change does to the closed places. */
const placeFindings = (changes: Papers["changes"], unit: string | undefined): Finding[] =>
  changes.flatMap(({ path, status }) => {
    const another = paperOf(path) !== undefined && !isOwnPaper(unit, path) ? "the brief or the plan of another unit" : undefined;
    const error = another ?? (status !== "D" ? placeError(path) : path === PBIS ? "the list of the parents stays" : undefined);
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
  return [...placeFindings(papers.changes, input.unit), ...unnamedFiles(input, papers), ...unnamedSections(input, papers), ...found, ...papers.files.flatMap(({ path, text }) => fileFindings(path, text, input, papers, known, sections, base.units))];
};

/** The path of the plan that a run of its checks reads, and the checks it names; an error when the plan or its brief is not of the form. */
export const doneWhenOf = (unit: string, papers: Papers, base: BaseTexts, kind: ScopeInput["kind"]): Plan["doneWhen"] => {
  const input: ScopeInput = { kind, unit, paths: ["(the work)"], papers, bookSections: [], changedLines: 0, reviewerLines: 0, sizeClass: "normal", released: [] };
  const [first] = unitForm(input, base);
  if (first !== undefined) throw new Error(`${first.path}: ${first.message}`);
  const read = readPlan(textOf(papers, planPath(unit)) ?? "");
  if ("errors" in read) throw new Error(`${planPath(unit)} is not there`);
  return read.value.doneWhen;
};
