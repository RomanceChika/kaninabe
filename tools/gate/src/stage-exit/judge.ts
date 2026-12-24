import { finding, type Finding } from "../finding.ts";
import type { ExitList, ExitRecord } from "./schema.ts";

/** The items of the stage the record names with no record, then the recorded items the list does not have. Throws when the list has no such stage. */
export const exitFindings = (list: ExitList, record: ExitRecord): Finding[] => {
  const stage = list.stages.find((s) => s.stage === record.stage);
  if (stage === undefined) throw new Error(`the list has no stage ${record.stage}`);
  const listed = new Set(stage.items.map((i) => i.id));
  const recorded = new Set(record.items.map((i) => i.id));
  return [
    ...stage.items.filter((i) => !recorded.has(i.id)).map((i) => finding("exit-missing", `${record.stage}/${i.id}`, "has no record")),
    ...record.items.filter((i) => !listed.has(i.id)).map((i) => finding("exit-unlisted", `${record.stage}/${i.id}`, "is not an item of the list")),
  ];
};
