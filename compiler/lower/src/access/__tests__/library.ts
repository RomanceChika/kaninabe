import { typeExpr } from "@kaninabe/expr";
import type { PathType, PositionName } from "@kaninabe/expr";
import type { Lowered, AccessPlan, PlatformProfile, TableAccess } from "@kaninabe/plan";
import { planAccess } from "@kaninabe/lower/access";
import type { Access, Aggregate, CompleteSpec, Entity, Event, Field, Machine, Origin, ReadRule, Ref, ResolvedPath, Role, SpecExpr, State, TableDecl } from "@kaninabe/spec/model";

/** The specification of a library, made in memory: a person of the staff takes a loan back. Every piece can be changed in one place. */
export const at = (pointer: string): Origin => ({ file: "docs/specs/domain/loan.md", pointer });
export const ref = <T>(target: T): Ref<T> => ({ target, origin: at("ref") });
export const field = (name: string, type: Field["type"]): Field => ({ name, type, required: true, auto: false, session: false, personal: null, label: null, limits: {}, onDelete: null, origin: at(`fields.${name}`) });

const text = { kind: "scalar", value: "text" } as const;
export const isLibrarian = field("is_librarian", { kind: "scalar", value: "boolean" });
export const desk = field("desk", { kind: "enum", values: ["front", "back", "archive"] });
export const status = field("status", { kind: "state", machine: "loan" });
export const borrower = field("borrower_id", { kind: "ref", to: "staff" });
export const dueAt = field("due_at", { kind: "scalar", value: "datetime" });
export const pages = field("pages", { kind: "scalar", value: "integer" });

export const entityOf = (name: string, fields: readonly Field[]): Entity => ({ name, fields: [field("id", { kind: "scalar", value: "ref" }), field("title", text), ...fields], context: [], origin: at("entity") });
export const NO_ACCESS: Access = { creates: [], writes: [], deletes: [], reads: [], origin: at("access") };
export const aggregate = (name: string, table: string, change: Partial<Aggregate> = {}): Aggregate => ({
  name, label: null, table, entity: entityOf(name, name === "loan" ? [status, borrower, dueAt, pages] : []), access: NO_ACCESS, machines: [], invariants: [], bindings: [], isActor: false, origin: at(`aggregates.${name}`), ...change,
});
export const staff = aggregate("staff", "staff_members", { isActor: true, entity: entityOf("staff", [isLibrarian, desk]) });

export const role = (id: string, change: Partial<Role> = {}): Role => ({ id, label: null, kind: "global", implies: [], claim: { aggregate: ref(staff), field: ref(isLibrarian), values: null }, binding: null, origin: at(`roles.${id}`), ...change });
export const librarian = role("librarian");
export const clerk = role("clerk", { claim: { aggregate: ref(staff), field: ref(desk), values: ["front", "archive"] } });
export const member = role("member", { kind: "authenticated_default", claim: null });

const row = (of: Field): ResolvedPath => ({ root: "row", hops: [], field: of });
const PATHS: ReadonlyMap<string, PathType<ResolvedPath>> = new Map<string, PathType<ResolvedPath>>([
  ["status", { kind: "enum", values: ["on_loan", "returned", "lost"], nullable: false, resolved: row(status) }],
  ["due_at", { kind: "datetime", nullable: false, resolved: row(dueAt) }],
  ["borrower_id", { kind: "ref", nullable: false, resolved: row(borrower) }],
  ["pages", { kind: "integer", nullable: false, resolved: row(pages) }],
  ["actor.id", { kind: "ref", nullable: false, resolved: { root: "actor", field: "id" } }],
  ["actor.desk", { kind: "enum", values: ["front", "back", "archive"], nullable: false, resolved: { root: "actor", field: desk } }],
  ["now", { kind: "datetime", nullable: false, resolved: { root: "now" } }],
]);
/** `more` are paths for this one condition, before those of the library. */
export const expr = (source: string, position: PositionName, more: Readonly<Record<string, PathType<ResolvedPath>>> = {}): SpecExpr => {
  const read = typeExpr<ResolvedPath>(source, {
    resolve: (segments) => {
      const key = segments.join(".");
      const type = more[key] ?? PATHS.get(key);
      return type === undefined ? { ok: false, reason: "no such path" } : { ok: true, type };
    },
  }, position);
  if (!read.ok) throw new Error(JSON.stringify(read.problems));
  return read.expr;
};

export const state = (name: string): State => ({ name, label: null, origin: at(`states.${name}`) });
export const [onLoan, returned, lost] = [state("on_loan"), state("returned"), state("lost")];
export const event = (id: string, change: Partial<Event> = {}): Event => ({
  id, label: null, from: [onLoan], to: returned, by: [ref(librarian)], guard: null, otherwiseForbidden: null, recordsActor: [], recordsTime: [], clears: [], effects: [], boundaries: [], origin: at(`events.${id}`), ...change,
});
export const machine = (events: readonly Event[], change: Partial<Machine> = {}): Machine => ({ name: "loan", field: status, states: [onLoan, returned, lost], initial: onLoan, final: [returned], events, origin: at("machine"), ...change });
export const read = (id: string, change: Partial<ReadRule> = {}): ReadRule => ({ id, by: [ref(librarian)], scope: "all", filters: [], when: null, hidden: [], origin: at(`reads.${id}`), ...change });
export const reads = (...rules: readonly ReadRule[]): Partial<Aggregate> => ({ access: { ...NO_ACCESS, reads: rules } });

const none = { state: "unselected" } as const;
export const specOf = (roles: readonly Role[], aggregates: readonly Aggregate[], tables: readonly TableDecl[] | null = null): CompleteSpec => ({
  product: { name: null, uses: [], targets: [], roots: { specs: null, generated: null, migrations: null, app: null, tests: null }, summary: null, migrations: null, origin: at("product") },
  roles, aggregates, dataTables: tables === null ? none : { state: "loaded", value: tables },
  actions: none, queries: none, notifications: none, jobs: none, config: none, auth: none, guarantees: none, external: none, surface: none, screens: none, usecases: none, uxPrinciples: none, designTokens: none,
  testCases: [], acceptances: [], scope: { all: true },
});
export const tableDecl = (table: string, framework: TableDecl["framework"], of: Aggregate | null): TableDecl => ({ aggregate: of === null ? null : ref(of), table, framework, migrations: [], indexes: [], exclusions: [], triggers: [], handWritten: false, origin: at(`tables.${table}`) });

export const PROFILE: PlatformProfile = {
  id: "plain", schemas: { base: "app", exposed: "api", platform_auth: "auth" }, roles: { anonymous: "anon", authenticated: "signed_in", privileged: "service", api_connector: "connector" },
  objectOwner: "app_owner", roleMembers: [], privilegedBypassesRowSecurity: false, actorId: { setting: "request.claims", claim: "sub" }, sessionAliveExpr: null, sessionClaimsPath: [],
  exposure: { kind: "unsupported", reason: "a test" }, functionCreators: [], privilegedGrants: ["select"], sessionToken: null, testBootstrap: { sql: "" },
};

export const planned = (spec: CompleteSpec): Lowered<AccessPlan> => planAccess(spec, PROFILE);
/** The access to the loans, in a specification with three roles. */
export const loansOf = (change: Partial<Aggregate>): TableAccess => {
  const { plan, problems } = planned(specOf([librarian, clerk, member], [staff, aggregate("loan", "loans", change)]));
  const [, loans] = plan.tables;
  if (problems.length > 0 || loans === undefined) throw new Error(JSON.stringify(problems));
  return loans;
};
