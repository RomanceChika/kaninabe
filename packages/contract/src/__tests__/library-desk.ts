import type { ColumnShape, OperationRequest, World, WorldActor, WorldRow, WorldShape } from "@kaninabe/contract/test-data";

// D-03a: the world, its shape and the request that the tests of `./test-data` start from. Each test changes one thing.

export const id = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

export type Values = WorldRow["values"];

/** One table of loans with a column of every kind, and one table of people. A test that changes the shape admits its own world with it: the text of the spec stays the same, although two specs would have two. */
export const shapeWith = (columns: Readonly<Record<string, ColumnShape>> = {}, rest: Partial<WorldShape> = {}): WorldShape => ({
  spec: "library",
  tables: [
    {
      table: "loans",
      aggregate: "loan",
      columns: Object.entries<ColumnShape>({
        id: { kind: "uuid", nullable: false },
        label: { kind: "text", nullable: false, maxLength: 5 },
        state: { kind: "text", nullable: false, values: ["on_loan", "returned"] },
        renewals: { kind: "integer", nullable: true },
        fee: { kind: "decimal", nullable: true },
        lost: { kind: "boolean", nullable: true },
        day: { kind: "date", nullable: true },
        due_at: { kind: "datetime", nullable: true },
        ...columns,
      }),
      uniques: [],
    },
    { table: "staff", aggregate: "staff", columns: [["id", { kind: "uuid", nullable: false }], ["is_librarian", { kind: "boolean", nullable: true }], ["is_auditor", { kind: "boolean", nullable: true }]], uniques: [] },
  ],
  actorTable: "staff",
  roles: [{ id: "librarian", claim: "is_librarian" }, { id: "auditor", claim: "is_auditor" }, { id: "member", claim: null }],
  ...rest,
});
export const shape = shapeWith();

export const loan = (key: string, n: number, values: Values = {}): WorldRow => ({
  aggregate: "loan", table: "loans", key, values: { id: id(n), label: "Atlas", state: "on_loan", renewals: null, fee: null, lost: null, day: null, due_at: null, ...values },
});
const staff = (key: string, n: number, flags: Values = {}): WorldRow => ({ aggregate: "staff", table: "staff", key, values: { id: id(n), is_librarian: false, is_auditor: false, ...flags } });

export const desk: World = {
  id: "desk",
  now: "2027-01-05T09:00:00Z",
  rows: [loan("open", 1), loan("done", 2, { state: "returned" }), staff("row-librarian", 11, { is_librarian: true }), staff("row-clerk", 12), staff("row-auditor", 14, { is_auditor: true })],
  actors: [
    { key: "librarian", position: "holder", role: "librarian", row: "row-librarian", userId: id(11), assurance: "multi" },
    { key: "clerk", position: "row_without_claim", role: null, row: "row-clerk", userId: id(12), assurance: "single" },
    { key: "stranger", position: "no_row", role: null, row: null, userId: id(13), assurance: "single" },
    { key: "auditor", position: "holder", role: "auditor", row: "row-auditor", userId: id(14), assurance: "single" },
    { key: "visitor", position: "anonymous", role: null, row: null, userId: null, assurance: "single" },
  ],
};

/** The desk with members of one row replaced. */
export const withRow = (key: string, change: object): World => ({ ...desk, rows: desk.rows.map((row) => (row.key === key ? { ...row, ...change } : row)) });
/** The desk with values of one row replaced. */
export const withValues = (key: string, values: Values): World => ({ ...desk, rows: desk.rows.map((row) => (row.key === key ? { ...row, values: { ...row.values, ...values } } : row)) });
/** The desk with members of one actor replaced. */
export const withActor = (key: string, change: Partial<WorldActor>): World => ({ ...desk, actors: desk.actors.map((actor) => (actor.key === key ? { ...actor, ...change } : actor)) });

export const giveBack: OperationRequest = { operation: "loan.return_item", actor: "librarian", target: "open", input: {}, expected: { state: "on_loan" } };
