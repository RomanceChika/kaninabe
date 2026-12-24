import { finding, type Finding } from "../finding.ts";

export interface StageFacts {
  /** The unit of the pull request and its stage; absent for the nightly run. */
  readonly unit?: { readonly id: string; readonly stage: number };
  /** The calendar day of now, at the offset of the table of dates. */
  readonly day: string;
  /** The due day of each stage the nightly run judges (a stage with no due day is not here). */
  readonly dues: ReadonlyMap<string, string>;
  /** The stages whose exit is complete. */
  readonly exited: ReadonlySet<string>;
}

/** A unit of stage N waits for the exit of stage N-1 (stage 0 has no stage before it); a stage whose due day is past and whose exit is not complete is overdue. */
export const stageFindings = (facts: StageFacts): Finding[] => [
  ...(facts.unit !== undefined && facts.unit.stage > 0 && !facts.exited.has(String(facts.unit.stage - 1))
    ? [finding("stage-closed", facts.unit.id, `stage ${facts.unit.stage} is not open: the exit of stage ${facts.unit.stage - 1} is not complete`)]
    : []),
  ...[...facts.dues]
    .filter(([stage, due]) => facts.day > due && !facts.exited.has(stage))
    .map(([stage, due]) => finding("stage-overdue", `stage ${stage}`, `its due day ${due} is past and its exit is not complete`)),
];
