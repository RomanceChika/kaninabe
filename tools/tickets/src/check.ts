import { exitOf } from "./exit.ts";
import { issuesOf, numbers, whyNotListed } from "./issues.ts";
import type { Issue, Ports } from "./ports.ts";
import { viewOf } from "./rows.ts";
import type { Row } from "./rows.ts";
import { readTable } from "./table.ts";

export interface CheckArgs {
  readonly stage: number;
}

const ofRow = (row: Row, issues: readonly Issue[]): string[] => {
  const found = issuesOf(issues, row.id);
  if (found.length === 0) return [`issue-missing ${row.id}: no issue with the label unit:${row.id}`];
  return found.length > 1 ? [`issue-duplicate ${row.id}: ${numbers(found)}`] : [];
};

/** An issue that has a `unit:` label whose id is not the id of any row of the table (a host row, a row of the product and a later row are rows). */
const orphans = (issues: readonly Issue[], ids: ReadonlySet<string>): string[] =>
  issues.flatMap((issue) =>
    issue.labels
      .filter((label) => label.startsWith("unit:") && !ids.has(label.slice("unit:".length)))
      .map((label) => `issue-orphan ${label.slice("unit:".length)}: #${String(issue.number)} has no row in the table`),
  );

const productLine = (ids: readonly string[]): string => `対象外(product) ${String(ids.length)}${ids.length === 0 ? "" : ` ${ids.join(" ")}`}`;

/** `tickets check`: the three findings, then the two counts of the rows left out. A row left out is not a finding. */
export const check = async (ports: Omit<Ports, "scan">, args: CheckArgs): Promise<number> => {
  const table = readTable(ports.files);
  if (table.status === "unreadable") {
    ports.err(`tickets: ${table.reason}`);
    return 2;
  }
  const listing = await ports.issues.list();
  if (listing.status !== "ok") {
    ports.err(`tickets: ${whyNotListed(listing)}`);
    return 2;
  }
  const view = viewOf(table.table, args.stage);
  const findings = [...view.rows.flatMap((row) => ofRow(row, listing.issues)), ...orphans(listing.issues, new Set(table.table.units.map((row) => row.id)))];
  for (const line of findings) ports.out(line);
  ports.out(`対象外(後の stage) ${String(view.later)}`);
  ports.out(productLine(view.product));
  return exitOf({ findings: findings.length, failures: 0 });
};
