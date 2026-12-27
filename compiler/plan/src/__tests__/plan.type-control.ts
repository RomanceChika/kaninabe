// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import type { FORMATS } from "@kaninabe/contract/plan";
import type { DecimalText, WholeNumber } from "@kaninabe/expr";
import { idOf } from "@kaninabe/plan";
import type {
  AccessGrants, AggregateName, BodyPlan, ConstraintPlan, DefaultPlan, EffectId, EventId, FormatId, FunctionPlan, HelperPlan, Ident, InvariantId, JobId, MadeFunction, NumberedRow, Operand, OperationId, ParamName, PgType, PlatformProfile, PolicyPlan,
  QName, QueryId, QueryPlan, RoleGround, RoleId, RowAlias, RuleId, ScreenId, SequencePlan, SpecIds, TablePlan, TriggerPlan,
} from "@kaninabe/plan";

declare const name: Ident;
declare const table: QName;
declare const row: NumberedRow;
declare const param: ParamName;
declare const whole: WholeNumber;
declare const decimal: DecimalText;
type Ceiling = Extract<TriggerPlan, { family: "ceiling" }>["max"];
type Limit = Extract<QueryPlan["paging"], { kind: "cursor" }>["limit"];
type Source = QueryPlan["source"];

// control name-from-text TS2322
// @ts-expect-error
export const freeName: QName = { schema: "base", name: "loans" };
// twin name-from-text
export const checkedName: QName = { schema: "base", name };

// control name-from-id TS2322
// @ts-expect-error
export const nameFromId: QName = { schema: "base", name: idOf("aggregate", "x\"; drop") };
// twin name-from-id
export const roleFromId: { readonly role: RoleId } = { role: idOf("role", "librarian") };

// control id-of-no-kind TS2345
// @ts-expect-error
export const idOfNoKind = idOf("name", "x\"; drop");
// twin id-of-no-kind
export const roleId: RoleId = idOf("role", "librarian");

// control id-and-name TS2322
// @ts-expect-error
export const idAndName: RoleId & Ident = idOf("role", "x; drop");
// twin id-and-name
export const idAlone: RoleId = idOf("role", "x; drop");

// control type-of-the-caller TS2344
// @ts-expect-error
export const typeOfCaller = idOf<RoleId & Ident>("role", "x; drop");
// twin type-of-the-caller
export const kindOfCaller = idOf<"role">("role", "librarian");

// control type-never TS2345
// @ts-expect-error
export const typeNever: Ident = idOf<never>("role", "x; drop");
// twin type-never
export const typeOfRole = idOf<"role">("role", "x");

// control row-minus-one TS2322
// @ts-expect-error
export const rowMinusOne: RowAlias = "guard-1";
// twin row-minus-one
export const rowOfTarget: RowAlias = "target";

// control param-from-id TS2322
// @ts-expect-error
export const paramFromId: Operand = { k: "param", name: idOf("event", "Bad name)") };
// twin param-from-id
export const checkedParam: Operand = { k: "param", name: param };

// control param-from-name TS2322
// @ts-expect-error
export const paramFromName: Operand = { k: "param", name };
// twin param-from-name
export const nameFromParam: Ident = param;

// control row-from-text TS2322
// @ts-expect-error
export const rowFromText = (index: number): RowAlias => `guard${index}`;
// twin row-from-text
export const checkedRow: RowAlias = row;

// control unknown-type TS2322
// @ts-expect-error
export const openType: PgType = "varchar(10)";
// twin unknown-type
export const closedType: PgType = "text";

// control unknown-range TS2322
// @ts-expect-error
export const openRange: PgType = { range: "int4range" };
// twin unknown-range
export const closedRange: PgType = { range: "daterange" };

// control array-of-array TS2353
// @ts-expect-error
export const deepArray: PgType = { array: { array: "text" } };
// twin array-of-array
export const flatArray: PgType = { array: "text" };

// control operand-number TS2322
// @ts-expect-error
export const freeNumber: Operand = { k: "literal", type: "integer", value: 1 };
// twin operand-number
export const checkedNumber: Operand = { k: "literal", type: "integer", value: whole };

// control operand-decimal TS2322
// @ts-expect-error
export const freeDecimal: Operand = { k: "literal", type: "numeric", value: "1.5" };
// twin operand-decimal
export const checkedDecimal: Operand = { k: "literal", type: "numeric", value: decimal };

// control operand-text-as-number TS2322
// @ts-expect-error
export const textAsNumber: Operand = { k: "literal", type: "bigint", value: "1" };
// twin operand-text-as-number
export const nullOfType: Operand = { k: "literal", type: "bigint", value: null };

// control operand-null-of-row TS2322
// @ts-expect-error
export const nullOfRow: Operand = { k: "literal", type: { rowOf: table }, value: null };
// twin operand-null-of-row
export const nullOfText: Operand = { k: "literal", type: "text", value: null };

// control operand-session TS2322
// @ts-expect-error
export const fromSession: Operand = { k: "session", field: name };
// twin operand-session
export const fromActorRow: Operand = { k: "column", row: "actor", column: name };

// control operand-raw-sql TS2322
// @ts-expect-error
export const rawSql: Operand = { k: "sql", text: "now()" };
// twin operand-raw-sql
export const nowOperand: Operand = { k: "now" };

// control default-number TS2322
// @ts-expect-error
export const freeDefault: DefaultPlan = { d: "literal", type: "integer", value: 0 };
// twin default-number
export const checkedDefault: DefaultPlan = { d: "literal", type: "integer", value: whole };

// control default-null TS2322
// @ts-expect-error
export const nullDefault: DefaultPlan = { d: "literal", type: "text", value: null };
// twin default-null
export const textDefault: DefaultPlan = { d: "literal", type: "text", value: "" };

// control max-length TS2322
// @ts-expect-error
export const freeLength: ConstraintPlan = { name, invariant: null, c: "max_length", column: name, max: 10 };
// twin max-length
export const checkedLength: ConstraintPlan = { name, invariant: null, c: "max_length", column: name, max: whole };

// control range-bound TS2322
// @ts-expect-error
export const freeBound: ConstraintPlan = { name, invariant: null, c: "range", column: name, min: null, max: 10 };
// twin range-bound
export const checkedBound: ConstraintPlan = { name, invariant: null, c: "range", column: name, min: null, max: whole };

// control sequence-start TS2322
// @ts-expect-error
export const freeStart: SequencePlan = { name: table, ownedBy: null, start: 1 };
// twin sequence-start
export const checkedStart: SequencePlan = { name: table, ownedBy: null, start: whole };

// control ceiling TS2322
// @ts-expect-error
export const freeCeiling: Ceiling = 3;
// twin ceiling
export const checkedCeiling: Ceiling = whole;

// control query-limit TS2322
// @ts-expect-error
export const freeLimit: Limit = 50;
// twin query-limit
export const checkedLimit: Limit = whole;

// control list-of-a-view TS2322
// @ts-expect-error
export const viewRead: Source = { schema: "exposed", name };
// twin list-of-a-view
export const tableRead: Source = { schema: "base", name };

// control ground-said-by-caller TS2322
// @ts-expect-error
export const saidByCaller: RoleGround = { g: "session", kind: "authenticated" };
// twin ground-said-by-caller
export const readFromRow: RoleGround = { g: "actor_row", actorTable: table, claim: null };

// control policy-for-write TS2322
// @ts-expect-error
export const writePolicy: PolicyPlan["command"] = "update";
// twin policy-for-write
export const readPolicy: PolicyPlan["command"] = "select";

// control grant-of-write TS2322
// @ts-expect-error
export const writeGrant: AccessGrants["tables"][number]["privileged"] = ["update"];
// twin grant-of-write
export const readGrant: AccessGrants["tables"][number]["privileged"] = ["select"];

// control function-for-signed-in TS2322
// @ts-expect-error
export const openExecutors: FunctionPlan["executors"] = ["authenticated"];
// twin function-for-signed-in
export const closedExecutors: FunctionPlan["executors"] = ["privileged"];

// control function-search-path TS2322
// @ts-expect-error
export const openPath: FunctionPlan["searchPath"] = "public";
// twin function-search-path
export const closedPath: FunctionPlan["searchPath"] = "";

// control write-without-authz TS2322
// @ts-expect-error
export const uncheckedWrite: BodyPlan["write"] = { w: "delete", where: { premises: [], authz: false } };
// twin write-without-authz
export const checkedWrite: BodyPlan["write"] = { w: "delete", where: { premises: [], authz: true } };

// control plan-is-changed TS2339
// @ts-expect-error
export const changePlan = (plan: TablePlan): number => plan.columns.push();
// twin plan-is-changed
export const readPlan = (plan: TablePlan): number => plan.columns.length;

// control format-of-plan TS2322
// @ts-expect-error
export const freeFormat = (format: string): FormatId => format;
// twin format-of-plan
export const formatOfContract = (format: keyof typeof FORMATS): FormatId => format;

// control format-of-contract TS2322
// @ts-expect-error
export const freePattern = (format: string): keyof typeof FORMATS => format;
// twin format-of-contract
export const patternOfPlan = (format: FormatId): keyof typeof FORMATS => format;

/** True when the two types are the same, a wider one and `any` included. */
type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Surface = AccessGrants["tables"][number]["surface"][number];
type Fixed<K extends BodyPlan["write"]["w"]> = Extract<BodyPlan["write"], { w: K; where: unknown }>["where"]["authz"];
/** What a plan can grant and to whom, and what each kind of id is. A wider type in any of them is an error at `fixed`. */
export const fixed: readonly [
  Same<Surface["role"], "anonymous" | "authenticated" | "api_connector">, Same<Surface["grants"], readonly ["select"] | readonly []>, Same<AccessGrants["tables"][number]["privileged"], readonly ["select"] | readonly []>,
  Same<PlatformProfile["privilegedGrants"], readonly ["select"]>, Same<PolicyPlan["command"], "select">, Same<PolicyPlan["to"] | MadeFunction["executors"][number], "anonymous" | "authenticated" | "privileged" | "api_connector">,
  Same<FunctionPlan["security"] | HelperPlan["security"], "definer">, Same<FunctionPlan["executors"], readonly ["privileged"]>, Same<FunctionPlan["searchPath"], "">, Same<Fixed<"update">, true>, Same<Fixed<"delete">, true>,
  Same<SpecIds, { readonly aggregate: AggregateName; readonly role: RoleId; readonly rule: RuleId; readonly event: EventId; readonly operation: OperationId; readonly query: QueryId;
    readonly invariant: InvariantId; readonly effect: EffectId; readonly job: JobId; readonly screen: ScreenId }>, Same<Extract<SpecIds[keyof SpecIds], Ident>, never>,
  Same<Source["schema"], "base">, Same<Source["name"], Ident>,
] = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];
