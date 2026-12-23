import type { WorkUnits } from "../../arch/src/work-units.ts";

export type Row = WorkUnits["units"][number];

/** The PR rows of the table, split by the current stage: the rows to look at, how many are later, and the ids of the rows of the product. */
export interface View {
  readonly rows: readonly Row[];
  readonly later: number;
  readonly product: readonly string[];
}

const isProduct = (row: Row): boolean => row.place.startsWith("the product");

/** A row with a host is not a PR. A row of the product is out first; of the rest, a row after the current stage is out. */
export const viewOf = (table: WorkUnits, stage: number): View => {
  const prs = table.units.filter((row) => row.host === undefined);
  const product = prs.filter(isProduct);
  const rest = prs.filter((row) => !isProduct(row));
  return { rows: rest.filter((row) => row.stage <= stage), later: rest.filter((row) => row.stage > stage).length, product: product.map((row) => row.id) };
};
