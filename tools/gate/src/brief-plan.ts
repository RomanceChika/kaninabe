import type { BriefLine } from "./brief-text.ts";
import type { ScopeInput } from "./input.ts";

type Report = (rule: string, line: number) => void;
type Heading = BriefLine & { readonly index: number };

const TAG = /^\[(?:事実|決定|裁量|未確認|質問)\]/;
const OPEN = /^\[(?:質問|未確認)\]/;
const PARENT = /^親: ?(\S.*?) +受け持つ所: ?(\S.*)$/;
const FIELD = /^(?:親|触る file):/;
const CELLS = 3;

/** The lines under the heading `text`, or none when the plan has no such heading. */
const under = (lines: readonly BriefLine[], headings: readonly Heading[], text: string): { heading: Heading | undefined; body: BriefLine[] } => {
  const at = headings.findIndex((h) => h.text === text);
  const heading = headings[at];
  return { heading, body: heading === undefined ? [] : lines.slice(heading.index + 1, headings[at + 1]?.index) };
};

/** Whether the pull request changes anything besides the brief of its unit and the records: a plan alone is a draft that may still hold questions. */
const changesMore = (input: ScopeInput): boolean => input.paths.some((path) => path !== `docs/handoffs/${input.unit}.md` && !path.startsWith("records/"));

/** Reads what stands under the headings of the plan of an SBI (work-item-forms.md): the tags, the parent, the questions left, the cells of the test cases. */
export const readPlan = (lines: readonly BriefLine[], headings: readonly Heading[], report: Report, input: ScopeInput): void => {
  const plan = under(lines, headings, "## plan");
  const done = under(lines, headings, "## 完了条件");
  const cases = under(lines, headings, "## テストの場合");
  const prose = [...plan.body.filter((l) => !FIELD.test(l.text)), ...done.body].filter((l) => !l.text.startsWith("#"));
  const untagged = prose.find((l) => !TAG.test(l.text));
  if (untagged) report("plan-tag", untagged.number);
  if (plan.heading && !plan.body.some((l) => PARENT.test(l.text))) report("plan-parent", plan.heading.number);
  const open = [...plan.body, ...done.body].find((l) => OPEN.test(l.text));
  if (open && changesMore(input)) report("plan-open", open.number);
  const row = cases.body.find((l) => !l.text.startsWith("#") && (l.text.split("|").length !== CELLS || l.text.split("|").some((cell) => cell.trim() === "")));
  if (row) report("plan-test", row.number);
};
