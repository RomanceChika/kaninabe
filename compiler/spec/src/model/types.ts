import type { CheckId, Finding, Scope, SubjectRef } from "@kaninabe/base/findings";
import type { Expr, ValueKind } from "@kaninabe/expr";
import type { KindId } from "@kaninabe/spec/syntax";
import type { AuthFlowDecl, ConfigDecl, DesignTokens, ExclusionDecl, ExternalDecl, GuaranteeDecl, JobDecl, NotificationDecl, SurfaceDecl, TriggerDecl, Usecase, UxPrinciples } from "./frames.ts";

export type KindGroup =
  | "actions" | "queries" | "data_tables" | "notifications" | "jobs" | "config" | "auth" | "guarantees"
  | "external" | "surface" | "screens" | "usecases" | "ux_principles" | "design_tokens";
/** Where the documents of one group live, and which groups are resolved before it. */
export interface Placement {
  readonly group: KindGroup | "domain" | "product";
  readonly kinds: readonly KindId[];
  readonly shape: "file" | "dir";
  readonly paths: readonly string[];
  readonly guide: "none" | "data" | "prose";
  readonly resolveAfter: readonly (KindGroup | "domain")[];
}
/** `product.md` as it is read, before any other document. `at` keeps where its keys stand, for the findings about them. */
export interface ProductDecl {
  readonly id: string;
  readonly name: string | null;
  readonly roots: Readonly<Record<"specs" | "generated" | "migrations" | "app" | "tests", string | null>>;
  readonly uses: readonly KindGroup[];
  readonly implemented: readonly string[] | null;
  readonly targets: readonly string[];
  readonly summary: string | null;
  readonly migrations: SystemMigrations | null;
  readonly $at: string;
  readonly at: { readonly id: string; readonly implemented: string; readonly uses: readonly string[] };
}
/** The files that belong to no table: the schemas at the start, and the last word on every privilege at the end. */
export interface SystemMigrations {
  readonly opening: MigrationFile;
  readonly closing: MigrationFile;
}
export interface MigrationFile {
  readonly file: string;
  readonly origin: Origin;
}
export interface TableMigration extends MigrationFile {
  readonly of: { readonly kind: "table" } | { readonly kind: "function"; readonly name: string; readonly shape: "transition" | "list" };
}
/** What reading a product gives. `spec` is null only when the product or the domain cannot be used; `complete` is there exactly when no finding is an error. */
export interface ReadResult {
  readonly spec: Spec | null;
  readonly complete: CompleteSpec | null;
  readonly findings: readonly Finding[];
  readonly groups: Readonly<Record<KindGroup | "domain", GroupStatus>>;
}
export type GroupStatus =
  | { readonly state: "unselected" }
  | { readonly state: "loaded"; readonly documents: number }
  | Blocked;
export interface Blocked {
  readonly state: "blocked";
  readonly reason: "missing" | "invalid" | "depends";
  readonly on?: KindGroup | "domain";
}
/** One group of documents: not asked for, read, or stopped. With `B` = never the third state does not exist. */
export type Slot<T, B = Blocked> = { readonly state: "unselected" } | { readonly state: "loaded"; readonly value: T } | B;
export interface Origin {
  readonly file: string;
  readonly pointer: string;
}
/** A name that was resolved. The target is a node of the specification, and who needs the name reads it from the target. */
export interface Ref<T> {
  readonly target: T;
  readonly origin: Origin;
}
/** What a path of an expression means. `hops` holds at most two. */
export type ResolvedPath =
  | { readonly root: "actor"; readonly field: "id" | Field }
  | { readonly root: "now" }
  | { readonly root: "row"; readonly hops: readonly Hop[]; readonly field: Field };
/** One step along a reference: the name of an aggregate, of its field, and of the aggregate that the field points to. */
export interface Hop {
  readonly from: string;
  readonly via: string;
  readonly to: string;
}
export type SpecExpr = Expr<ResolvedPath>;
export interface Held<T> {
  readonly value: T;
  readonly origin: Origin;
}
/** The whole specification of a product. Lists keep the order of the documents, and no map by name is given. */
export interface Spec<B = Blocked> {
  readonly product: Product;
  readonly roles: readonly Role[];
  readonly aggregates: readonly Aggregate[];
  readonly actions: Slot<readonly Action[], B>;
  readonly queries: Slot<readonly Query[], B>;
  readonly dataTables: Slot<readonly TableDecl[], B>;
  readonly notifications: Slot<readonly NotificationDecl[], B>;
  readonly jobs: Slot<readonly JobDecl[], B>;
  readonly config: Slot<readonly ConfigDecl[], B>;
  readonly auth: Slot<AuthFlowDecl, B>;
  readonly guarantees: Slot<readonly GuaranteeDecl[], B>;
  readonly external: Slot<readonly ExternalDecl[], B>;
  readonly surface: Slot<SurfaceDecl, B>;
  readonly screens: Slot<ScreenCatalog, B>;
  readonly usecases: Slot<readonly Usecase[], B>;
  readonly uxPrinciples: Slot<UxPrinciples, B>;
  readonly designTokens: Slot<DesignTokens, B>;
  readonly testCases: readonly TestCase[];
  readonly acceptances: readonly Acceptance[];
  readonly scope: Scope;
}
/** A specification without an error: no group of it is blocked. The only input of what is made from a specification. */
export type CompleteSpec = Spec<never>;
export interface Product {
  readonly name: string | null;
  readonly uses: readonly KindGroup[];
  readonly targets: readonly string[];
  readonly roots: ProductDecl["roots"];
  readonly summary: string | null;
  readonly migrations: SystemMigrations | null;
  readonly origin: Origin;
}
export interface Role {
  readonly id: string;
  readonly label: string | null;
  readonly kind: "global" | "contextual" | "system" | "anonymous" | "authenticated_default";
  readonly implies: readonly Ref<Role>[];
  readonly claim: { readonly aggregate: Ref<Aggregate>; readonly field: Ref<Field>; readonly values: readonly string[] | null } | null;
  readonly binding: Held<string> | null;
  readonly origin: Origin;
}
export interface Aggregate {
  readonly name: string;
  readonly label: string | null;
  readonly table: string;
  readonly entity: Entity;
  readonly access: Access;
  readonly machines: readonly Machine[];
  readonly invariants: readonly Invariant[];
  readonly bindings: readonly { readonly role: Ref<Role>; readonly expr: SpecExpr }[];
  readonly isActor: boolean;
  readonly origin: Origin;
}
/** `to` is the name of an aggregate, not the object, so that no entity leads back to itself. A `Ref` elsewhere may: a role names an aggregate whose rules name the role. */
export interface Entity {
  readonly name: string;
  readonly fields: readonly Field[];
  readonly context: readonly { readonly field: Ref<Field>; readonly to: string }[];
  readonly origin: Origin;
}
export interface Field {
  readonly name: string;
  readonly type: FieldType;
  readonly required: boolean;
  readonly auto: boolean;
  readonly session: boolean;
  readonly personal: boolean | null;
  readonly label: string | null;
  readonly limits: { readonly maxLength?: number; readonly min?: number; readonly max?: number; readonly format?: "url" | "email" | "slug" | "markdown" };
  readonly onDelete: "restrict" | "cascade" | "set_null" | null;
  readonly origin: Origin;
}
export type FieldType =
  | { readonly kind: "scalar"; readonly value: ValueKind }
  | { readonly kind: "enum"; readonly values: readonly string[] }
  | { readonly kind: "state"; readonly machine: string }
  | { readonly kind: "ref"; readonly to: string }
  | { readonly kind: "ref_set"; readonly to: string };
export interface State {
  readonly name: string;
  readonly label: string | null;
  readonly origin: Origin;
}
export interface Machine {
  readonly name: string;
  readonly field: Field;
  readonly states: readonly State[];
  readonly initial: State;
  readonly final: readonly State[];
  readonly events: readonly Event[];
  readonly origin: Origin;
}
/** `guard` is null when the document says that there is no condition. A document that leaves the guard out has a finding and never gets here. */
export interface Event {
  readonly id: string;
  readonly label: string | null;
  readonly from: readonly State[];
  readonly to: State;
  readonly by: readonly Ref<Role>[];
  readonly guard: SpecExpr | null;
  readonly otherwiseForbidden: string | null;
  readonly recordsActor: readonly Ref<Field>[];
  readonly recordsTime: readonly Ref<Field>[];
  readonly clears: readonly Ref<Field>[];
  readonly effects: readonly string[];
  readonly boundaries: readonly BoundaryRow[];
  readonly origin: Origin;
}
export interface BoundaryRow {
  readonly left: string;
  readonly right: string;
  readonly before: boolean | "out_of_range";
  readonly at: boolean | "out_of_range";
  readonly after: boolean | "out_of_range";
  readonly note: string;
}
/** Who may do what to a row. `when: null` is "written: no condition", as the guard of an event. */
export interface AccessRule {
  readonly id: string;
  readonly by: readonly Ref<Role>[];
  readonly when: SpecExpr | null;
  readonly fields: readonly Ref<Field>[] | null;
  readonly effects: readonly string[];
  readonly boundaries: readonly BoundaryRow[];
  readonly origin: Origin;
}
/** `when` is null when the document says that there is no condition. A document that leaves it out has a finding and never gets here. */
export interface ReadRule {
  readonly id: string;
  readonly by: readonly Ref<Role>[];
  readonly scope: "all" | "own" | "context" | "none";
  readonly filters: readonly SpecExpr[];
  readonly when: SpecExpr | null;
  readonly hidden: readonly Ref<Field>[];
  readonly origin: Origin;
}
export interface Access {
  readonly creates: readonly AccessRule[];
  readonly writes: readonly AccessRule[];
  readonly deletes: readonly AccessRule[];
  readonly reads: readonly ReadRule[];
  readonly origin: Origin;
}
export interface Invariant {
  readonly id: string;
  readonly formal: { readonly type: "row" | "uniqueness" | "exclusion" | "ceiling" | "cross"; readonly expr: SpecExpr | null; readonly keys: readonly Ref<Field>[] };
  readonly message: string;
  readonly origin: Origin;
}
export interface Action {
  readonly id: string;
  readonly label: string;
  readonly aggregate: Ref<Aggregate>;
  readonly shape: "create" | "update" | "delete" | "transition";
  readonly event: Ref<Event> | null;
  readonly runner: "plan" | "manual";
  readonly decisionFn: string | null;
  readonly inputs: readonly ActionInput[];
  readonly computes: readonly string[];
  readonly hooks: readonly string[];
  readonly destructive: boolean;
  readonly bulk: boolean;
  readonly resend: "own" | "recorded" | "conflict" | null;
  readonly scans: readonly string[];
  readonly ux: readonly Acceptance[];
  readonly origin: Origin;
}
export interface ActionInput {
  readonly name: string;
  readonly field: Ref<Field> | null;
  readonly source: "user" | "server" | "route" | "expected_state" | "computed";
  readonly required: boolean;
  readonly origin: Origin;
}
export interface Query {
  readonly id: string;
  readonly aggregate: Ref<Aggregate>;
  readonly returns: "one" | "many";
  readonly for: readonly Ref<Role>[];
  readonly via: "rls" | "privileged";
  readonly params: readonly { readonly name: string; readonly kind: ValueKind }[];
  readonly where: readonly SpecExpr[];
  readonly scopeCondition: SpecExpr | null;
  readonly columns: readonly Ref<Field>[];
  readonly includes: readonly { readonly name: string; readonly hop: Hop; readonly columns: readonly Ref<Field>[] }[];
  readonly sort: readonly { readonly field: Ref<Field>; readonly direction: "asc" | "desc" }[];
  readonly paging: "none" | "cursor";
  readonly boundedBy: string | null;
  readonly origin: Origin;
}
export interface TableDecl {
  readonly aggregate: Ref<Aggregate> | null;
  readonly table: string;
  readonly framework: "domain_events" | null;
  readonly migrations: readonly TableMigration[];
  readonly indexes: readonly IndexDecl[];
  readonly exclusions: readonly ExclusionDecl[];
  readonly triggers: readonly TriggerDecl[];
  readonly handWritten: boolean;
  readonly origin: Origin;
}
export interface TestCase {
  readonly id: string;
  readonly implementation: string;
  readonly byRole: Ref<Role> | null;
  readonly type: "unit" | "integration" | "e2e";
  readonly covers: readonly string[];
  readonly specIds: readonly string[];
  readonly planned: boolean;
  readonly owner: SubjectRef;
  readonly origin: Origin;
}
/** A risk that the specification accepts, with its reason. */
export interface Acceptance {
  readonly check: CheckId;
  readonly subject: SubjectRef;
  readonly reason: string;
  readonly origin: Origin;
}
export interface IndexDecl {
  readonly name: string;
  readonly on: readonly Ref<Field>[];
  readonly unique: boolean;
  readonly where: SpecExpr | null;
  readonly origin: Origin;
}
export interface ScreenRead {
  readonly id: string;
  readonly query: Ref<Query>;
  readonly origin: Origin;
}
export interface ScreenPart {
  readonly id: string;
  readonly kind: "table";
  readonly label: string;
  readonly read: ScreenRead;
  readonly columns: readonly Ref<Field>[];
  readonly rowActions: readonly { readonly event: Ref<Event>; readonly origin: Origin }[];
  readonly origin: Origin;
}
export interface ScreenNav {
  readonly id: string;
  readonly on: { readonly kind: "link" } | { readonly kind: "success"; readonly event: string };
  readonly to: string;
  readonly origin: Origin;
}
export interface ScreenDecl {
  readonly id: string;
  readonly name: string;
  readonly label: string;
  readonly path: string;
  readonly container: "generated" | "hand";
  readonly gate: { readonly requiresAuth: boolean; readonly roles: readonly Ref<Role>[] };
  readonly reads: readonly ScreenRead[];
  readonly parts: readonly ScreenPart[];
  readonly layout: { readonly center: readonly string[] };
  readonly navigations: readonly ScreenNav[];
  readonly states: readonly "empty"[];
  readonly origin: Origin;
}
export interface ScreenCatalogDecl {
  readonly screens: readonly ScreenDecl[];
}
export type ScreenCatalog = ScreenCatalogDecl;
