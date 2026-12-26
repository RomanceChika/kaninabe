import type { Access, Aggregate, CompleteSpec, Field, Origin } from "@kaninabe/spec/model";

/** A specification of a library, made in memory: a member borrows a book. */
export const origin: Origin = { file: "docs/specs/domain/loan.md", pointer: "fields[0]" };
const access: Access = { creates: [], writes: [], deletes: [], reads: [], origin };
export const field = (name: string, type: Field["type"]): Field => ({ name, type, required: true, auto: false, session: false, personal: null, label: null, limits: {}, onDelete: null, origin });
export const aggregate = (name: string, table: string, fields: readonly Field[]): Aggregate => ({
  name, label: null, table, entity: { name, fields, context: [], origin }, access, machines: [], invariants: [], bindings: [], isActor: false, origin,
});
const id = field("id", { kind: "scalar", value: "ref" });
export const book = aggregate("book", "books", [id]);
export const member = aggregate("member", "members", [id]);
export const loan = aggregate("loan", "loans", [id, field("book_id", { kind: "ref", to: "book" }), field("member_id", { kind: "ref", to: "member" })]);

const none = { state: "unselected" } as const;
export const specOf = (aggregates: readonly Aggregate[]): CompleteSpec => ({
  product: { name: null, uses: ["actions"], targets: [], roots: { specs: null, generated: null, migrations: null, app: null, tests: null }, summary: null, migrations: null, origin },
  roles: [], aggregates,
  actions: { state: "loaded", value: [] }, queries: none, dataTables: none, notifications: none, jobs: none, config: none, auth: none, guarantees: none,
  external: none, surface: none, screens: none, usecases: none, uxPrinciples: none, designTokens: none,
  testCases: [], acceptances: [], scope: { all: true },
});
