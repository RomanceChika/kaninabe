/** The files that a unit writes about itself, and the closed list of what the folders of such files may hold. */
export const BRIEFS = "plan/briefs/";
export const PLANS = "plan/plans/";
export const PBIS = "plan/pbis.yaml";
/** The briefs of the earlier forms: kept as they are, none is added and none is changed. */
export const OLD = "docs/handoffs/";

export const briefPath = (unit: string): string => `${BRIEFS}${unit}.yaml`;
export const planPath = (unit: string): string => `${PLANS}${unit}.yaml`;
export const recordPath = (unit: string): string => `records/${unit}.json`;

/** Whether the path is the brief or the plan of the unit. */
export const isUnitForm = (unit: string | undefined, path: string): boolean => unit !== undefined && [briefPath(unit), planPath(unit)].includes(path);

/** Whether the path is the brief, the plan or the record of the unit, or its brief in the earlier form. */
export const isOwnPaper = (unit: string | undefined, path: string): boolean => unit !== undefined && [briefPath(unit), planPath(unit), recordPath(unit), `${OLD}${unit}.md`].includes(path);

/** The unit that a file of the two folders is about, with its form; undefined for any other path. */
export const paperOf = (path: string): { readonly form: "brief" | "plan"; readonly unit: string } | undefined => {
  const [, folder, unit] = /^plan\/(briefs|plans)\/([A-Za-z0-9-]+)\.yaml$/.exec(path) ?? [];
  return unit === undefined ? undefined : { form: folder === "briefs" ? "brief" : "plan", unit };
};

/** Every form that a file under `plan/` may have. */
const PLAN_FILES = /^plan\/(?:dates\.json|stage-exit\.json|pbis\.yaml|exit-records\/[0-9]\.json|forecasts\/[0-9]\.md|briefs\/[A-Za-z0-9-]+\.yaml|plans\/[A-Za-z0-9-]+\.yaml)$/;

/** Why a path that a change adds or edits may not be there, or undefined. */
export const placeError = (path: string): string | undefined => {
  const low = path.toLowerCase();
  if (low.startsWith(OLD)) return "the briefs of the earlier forms are closed: none is added or changed";
  return low.startsWith("plan/") && !PLAN_FILES.test(path) ? "not one of the files that plan/ may hold" : undefined;
};
