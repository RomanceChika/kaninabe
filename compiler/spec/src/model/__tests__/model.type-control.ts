// Every `control` line below must fail; the code beside it is the diagnostic it fails with. The line after each `twin` marker is the same shape that compiles.
import type { AccessRule, Aggregate, Blocked, CompleteSpec, Event, Field, Origin, Query, ReadRule, Ref, Role, Slot, Spec } from "@kaninabe/spec/model";

declare const origin: Origin;
declare const loan: Aggregate;
declare const spec: Spec;
declare const complete: CompleteSpec;
declare const blocked: Blocked;

type Item<S> = S extends { readonly state: "loaded"; readonly value: readonly (infer T)[] } ? T : never;
type Value<S> = S extends { readonly state: "loaded"; readonly value: infer T } ? T : never;
type Job = Item<Spec["jobs"]>;
type Table = Item<Spec["dataTables"]>;

// control blocked-group TS2322
// @ts-expect-error
export const blockedGroup: CompleteSpec["actions"] = blocked;
// twin blocked-group
export const openGroup: Spec["actions"] = blocked;

// control spec-as-complete TS2322
// @ts-expect-error
export const forgedComplete: CompleteSpec = spec;
// twin spec-as-complete
export const completeAsSpec: Spec = complete;

// control slot-of-never TS2322
// @ts-expect-error
export const stopped: Slot<string, never> = blocked;
// twin slot-of-never
export const loaded: Slot<string, never> = { state: "loaded", value: "read" };

// control null-target TS2322
// @ts-expect-error
export const lost: Ref<Aggregate> = { target: null, origin };
// twin null-target
export const found: Ref<Aggregate> = { target: loan, origin };

// control undefined-target TS2322
// @ts-expect-error
export const vague: Ref<Aggregate> = { target: undefined, origin };
// twin undefined-target
export const known: Ref<Aggregate> = { target: loan, origin };

// control no-origin TS2741
// @ts-expect-error
export const placeless: Ref<Aggregate> = { target: loan };
// twin no-origin
export const placed: Ref<Aggregate> = { target: loan, origin };

// control null-origin TS2322
// @ts-expect-error
export const nowhere: Ref<Aggregate> = { target: loan, origin: null };
// twin null-origin
export const somewhere: Ref<Aggregate> = { target: loan, origin };

// control undefined-origin TS2322
// @ts-expect-error
export const unsaid: Ref<Aggregate> = { target: loan, origin: undefined };
// twin undefined-origin
export const said: Ref<Aggregate> = { target: loan, origin };

/** `true` for a reference that takes neither `null` nor `undefined` as its target. */
type Sure<T> = [Extract<Ref<T>["target"], null | undefined>] extends [never] ? true : false;
// ref-targets
export const sureTargets: { aggregate: Sure<Aggregate>; event: Sure<Event>; field: Sure<Field>; query: Sure<Query>; role: Sure<Role> } = { aggregate: true, event: true, field: true, query: true, role: true };
// open-target
export const openTarget: Ref<Aggregate | null> = { target: null, origin };

// control no-guard TS2741
// @ts-expect-error
export const unguarded: Pick<Event, "id" | "guard"> = { id: "return_item" };
// twin no-guard
export const saidOpen: Pick<Event, "id" | "guard"> = { id: "return_item", guard: null };

// control undefined-guard TS2322
// @ts-expect-error
export const vagueGuard: Pick<Event, "guard"> = { guard: undefined };
// twin undefined-guard
export const nullGuard: Pick<Event, "guard"> = { guard: null };

// control no-when TS2741
// @ts-expect-error
export const unconditional: Pick<ReadRule, "scope" | "when"> = { scope: "all" };
// twin no-when
export const saidAll: Pick<ReadRule, "scope" | "when"> = { scope: "all", when: null };

// control undefined-when TS2322
// @ts-expect-error
export const vagueWhen: Pick<ReadRule, "when"> = { when: undefined };
// twin undefined-when
export const nullWhen: Pick<ReadRule, "when"> = { when: null };

// control no-rule-when TS2741
// @ts-expect-error
export const freeRule: Pick<AccessRule, "id" | "when"> = { id: "borrow" };
// twin no-rule-when
export const saidFree: Pick<AccessRule, "id" | "when"> = { id: "borrow", when: null };

// control undefined-rule-when TS2322
// @ts-expect-error
export const vagueRule: Pick<AccessRule, "when"> = { when: undefined };
// twin undefined-rule-when
export const nullRule: Pick<AccessRule, "when"> = { when: null };

// control unread-job TS2741
// @ts-expect-error
export const madeJobs: Spec["jobs"] = { state: "loaded", value: [{ kind: "job", origin }] };
// twin unread-job
export const noJobs: Spec["jobs"] = { state: "loaded", value: [] };

// control late-job TS2353
// @ts-expect-error
export const lateJob: Job = { get unread(): never { throw new Error("a getter has the type never and gives a value to its object"); }, kind: "job", origin };
// twin late-job
export const emptyJobs: readonly Job[] = [];

// control written-node TS2540
// @ts-expect-error
export const rename = (): void => void (loan.table = "other");
// twin written-node
export const readName = (): string => loan.table;

// control written-list TS2339
// @ts-expect-error
export const grow = (): number => complete.aggregates.push(loan);
// twin written-list
export const count = (): number => complete.aggregates.length;

/** The keys of a type whose value is `never`. Of a union only the keys that every member has. */
type Dead<T> = { [K in keyof T]-?: [T[K]] extends [never] ? K : never }[keyof T];
/** `true` for a node of the spec that has no value: one of its keys is `never`, and that key is a symbol, which nobody can write without its name. */
type Unmakeable<T> = [T] extends [{ readonly origin: Origin }] ? ([Dead<T>] extends [never] ? false : [Dead<T>] extends [symbol] ? true : false) : false;
// unread-kinds
export const unread: {
  exclusion: Unmakeable<Table["exclusions"][number]>; trigger: Unmakeable<Table["triggers"][number]>; notification: Unmakeable<Item<Spec["notifications"]>>;
  job: Unmakeable<Job>; config: Unmakeable<Item<Spec["config"]>>; auth: Unmakeable<Value<Spec["auth"]>>; guarantee: Unmakeable<Item<Spec["guarantees"]>>;
  external: Unmakeable<Item<Spec["external"]>>; surface: Unmakeable<Value<Spec["surface"]>>; usecase: Unmakeable<Item<Spec["usecases"]>>;
  uxPrinciples: Unmakeable<Value<Spec["uxPrinciples"]>>; designTokens: Unmakeable<Value<Spec["designTokens"]>>;
} = {
  exclusion: true, trigger: true, notification: true, job: true, config: true, auth: true, guarantee: true, external: true, surface: true, usecase: true, uxPrinciples: true, designTokens: true,
};
// read-kinds
export const read: { table: Unmakeable<Table>; screens: Unmakeable<Value<Spec["screens"]>>; action: Unmakeable<Item<Spec["actions"]>> } = { table: false, screens: false, action: false };
/** The groups of a specification that could be blocked, for any reason. */
type Open<S> = { [K in keyof S]: [Extract<S[K], { readonly state: "blocked" }>] extends [never] ? never : K }[keyof S];
// open-groups
export const openGroups: [Open<CompleteSpec>] extends [never] ? true : false = true;
// spec-groups
export const specGroups: Record<Open<Spec>, true> = {
  actions: true, queries: true, dataTables: true, notifications: true, jobs: true, config: true, auth: true, guarantees: true, external: true, surface: true, screens: true, usecases: true, uxPrinciples: true, designTokens: true,
};
