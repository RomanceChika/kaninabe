import type { ACCESS_KINDS } from "@kaninabe/spec/access";
import type { DATA_KINDS } from "@kaninabe/spec/data";
import type { DOMAIN_KINDS } from "@kaninabe/spec/domain";
import type { PRODUCT_KINDS } from "@kaninabe/spec/product";
import type { Infer } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";
import { answer, FRAMEWORK, FULL, LANDED, withValue, without, type Landed } from "./documents.ts";

type Case = readonly [Landed, string, Parameters<typeof withValue>[2]];
/** What each case answers when the value is written at the path of the full document. */
const answers = (cases: readonly Case[]): readonly (readonly string[])[] => cases.map(([kind, path, value]) => answer(kind, withValue(FULL[kind], path, value)));
const pointerOf = (path: string): string => path.replaceAll(/\.(\d+)/gu, "[$1]");
const allWith = (check: string, cases: readonly Case[]): readonly (readonly string[])[] => cases.map(([, path]) => [`${check} ${pointerOf(path)}`]);
const allAccepted = (cases: readonly Case[]): readonly (readonly string[])[] => cases.map(() => []);

/** Keys of the standards and of the kinds of today that no reader of this version uses. */
const NOT_READ: readonly Case[] = [
  ["product_roots", "name", "Library"], ["product_roots", "summary", "a library"], ["product_roots", "targets", ["next"]], ["product_roots", "implemented", ["loan"]],
  ["product_roots", "entry", "desk"], ["product_roots", "roots.app", "app"], ["product_roots", "roots.generated", "gen"], ["product_roots", "roots.migrations", "db"], ["product_roots", "roots.tests", "tests"],
  ["entity_spec", "label", "Loan"], ["entity_spec", "context", ["loan"]], ["entity_spec", "fields.0.label", "Id"],
  ["state_spec", "machines", []], ["state_spec", "effects", []], ["state_spec", "states.0.label", "On loan"], ["state_spec", "events.0.label", "Return"], ["state_spec", "events.0.otherwise_forbidden", "it is back"],
  ["action_spec", "errors.additional", []], ["action_spec", "test_cases", []], ["action_spec", "runner", "manual"],
  ["role_spec", "roles.0.label", "Librarian"], ["role_spec", "roles.0.implies", ["staff"]], ["role_spec", "roles.0.binding", "loan.member == actor.id"],
  ["access_spec", "creates", []], ["access_spec", "writes", []], ["access_spec", "deletes", []], ["access_spec", "reads.0.filters", []], ["access_spec", "fields_hidden", ["note"]],
  ["data_table", "exclusions", []], ["data_table", "triggers", []], ["data_table", "functions.0.role", "service"],
  ["query_spec", "params", []], ["query_spec", "includes", []], ["query_spec", "via", "service"], ["query_spec", "scope_condition", "true"], ["query_spec", "test_cases", []], ["query_spec", "bounded_by", "a week"],
];

/** For each closed set: its path, its values, and words that are none of them. */
const SETS: readonly (readonly [Landed, string, readonly string[], readonly string[]])[] = [
  ...(["product_roots", "entity_spec", "state_spec", "role_spec", "access_spec"] as const).map((kind) => [kind, "scope", ["common"], ["backend", "frontend"]] as const),
  ...(["action_spec", "data_table", "query_spec"] as const).map((kind) => [kind, "scope", ["backend"], ["common", "frontend"]] as const),
  ["product_roots", "uses.0", [
    "actions", "queries", "data_tables", "notifications", "jobs", "config", "auth", "guarantees", "external", "surface", "screens", "usecases", "ux_principles", "design_tokens",
  ], ["domain", "product", "action"]],
  ["action_spec", "errors.inherits", ["common"], ["none"]],
  ["role_spec", "roles.1.kind", ["authenticated_default"], ["anonymous", "system", "contextual", "global"]],
  ["access_spec", "reads.0.scope", ["all", "none"], ["own", "context", "context(loan)", "related", "filtered"]],
  ["data_table", "functions.0.shape", ["transition", "list"], ["create", "manual"]],
  ["query_spec", "scope_used", ["all"], ["own", "context", "context(loan)", "none", "related"]],
  ["query_spec", "returns", ["many"], ["one"]],
  ["query_spec", "paging", ["cursor"], ["none", "limit(50)", "all"]],
];
/** The closed sets word for word: the type check is red when a schema has a word more or a word less. */
type Product = Infer<typeof PRODUCT_KINDS.product_roots.body>;
type Action = Infer<typeof DOMAIN_KINDS.action_spec.body>;
type Role = Infer<typeof ACCESS_KINDS.role_spec.body>["roles"][number];
type Access = Infer<typeof ACCESS_KINDS.access_spec.body>;
type Table = Infer<typeof DATA_KINDS.data_table.body>;
type Query = Infer<typeof DATA_KINDS.query_spec.body>;
/** `never` for `string`: a set that lost its words has no whole. */
type Whole<T extends string | undefined> = string extends T ? never : Readonly<Record<NonNullable<T>, true>>;
const WHOLE = {
  "uses.0": {
    actions: true, queries: true, data_tables: true, notifications: true, jobs: true, config: true, auth: true, guarantees: true, external: true, surface: true, screens: true, usecases: true,
    ux_principles: true, design_tokens: true,
  } satisfies Whole<Product["uses"][number]>,
  "errors.inherits": { common: true } satisfies Whole<Action["errors"]["inherits"]>,
  "roles.1.kind": { authenticated_default: true } satisfies Whole<Role["kind"]>,
  "reads.0.scope": { all: true, none: true } satisfies Whole<Access["reads"][number]["scope"]>,
  "functions.0.shape": { transition: true, list: true } satisfies Whole<NonNullable<Table["functions"]>[number]["shape"]>,
  scope_used: { all: true } satisfies Whole<Query["scope_used"]>,
  returns: { many: true } satisfies Whole<Query["returns"]>,
  paging: { cursor: true } satisfies Whole<Query["paging"]>,
};
/** The words of `scope` of each document, in the same way. */
const AREAS = {
  product_roots: { common: true } satisfies Whole<Product["scope"]>,
  entity_spec: { common: true } satisfies Whole<Infer<typeof DOMAIN_KINDS.entity_spec.body>["scope"]>,
  state_spec: { common: true } satisfies Whole<Infer<typeof DOMAIN_KINDS.state_spec.body>["scope"]>,
  role_spec: { common: true } satisfies Whole<Infer<typeof ACCESS_KINDS.role_spec.body>["scope"]>,
  access_spec: { common: true } satisfies Whole<Access["scope"]>,
  action_spec: { backend: true } satisfies Whole<Action["scope"]>,
  data_table: { backend: true } satisfies Whole<Table["scope"]>,
  query_spec: { backend: true } satisfies Whole<Query["scope"]>,
};
const FRAMEWORK_TABLES = { domain_events: true } satisfies Whole<Table["framework"]>;
const casesOf = (which: 2 | 3): readonly Case[] => SETS.flatMap((row) => row[which].map((word): Case => [row[0], row[1], word]));

describe("what a kind refuses", () => {
  it("SY-062 a key that nothing reads yet gives `SYN3`", () => {
    expect(answers(NOT_READ)).toEqual(allWith("SYN3", NOT_READ));
  });
  it("SY-062 control: the same documents without the key are accepted", () => {
    expect(LANDED.filter((kind) => !NOT_READ.some(([named]) => named === kind))).toEqual([]);
    expect(LANDED.flatMap((kind) => answer(kind, FULL[kind]))).toEqual([]);
  });
  it("SY-063 `personal` of a field gives `SYN7`, whatever it holds", () => {
    const cases: readonly Case[] = [["entity_spec", "fields.0.personal", true], ["entity_spec", "fields.0.personal", false], ["entity_spec", "fields.1.personal", "name"]];
    expect(answers(cases)).toEqual(allWith("SYN7", cases));
  });
  it("SY-063 control: a field without `personal` is accepted", () => {
    expect(answer("entity_spec", FULL.entity_spec)).toEqual([]);
  });
  it("SY-064 a word outside of a closed set gives `SYN5`", () => {
    expect(answers(casesOf(3))).toEqual(allWith("SYN5", casesOf(3)));
    const framework = withValue(FRAMEWORK, "framework", "audit_log");
    expect(answer("data_table", framework)).toEqual(["SYN5 framework"]);
  });
  it("SY-064 control: every word of a closed set is accepted", () => {
    expect(answers(casesOf(2))).toEqual(allAccepted(casesOf(2)));
    expect(answer("data_table", FRAMEWORK)).toEqual([]);
    expect(Object.entries(WHOLE).map(([path, words]) => [path, Object.keys(words)])).toEqual(Object.keys(WHOLE).map((path) => [path, SETS.find((row) => row[1] === path)?.[2]]));
    expect(SETS.filter(([, path]) => path === "scope").map(([kind, , words]) => [kind, words])).toEqual(Object.entries(AREAS).map(([kind, words]) => [kind, Object.keys(words)]));
    expect(SETS.length).toBe(Object.keys(WHOLE).length + Object.keys(AREAS).length);
    expect(Object.keys(FRAMEWORK_TABLES)).toEqual([FRAMEWORK["framework"]]);
  });
  const ITEMS: readonly (readonly [Landed, string])[] = [
    ["state_spec", "final.0"], ["state_spec", "events.0.from.0"], ["state_spec", "events.0.by.0"], ["action_spec", "input.0"], ["data_table", "indexes.0.on.0"], ["data_table", "indexes.0.where"],
    ["query_spec", "for.0"], ["query_spec", "filters.0"], ["query_spec", "sort.0"], ["query_spec", "projection.0"],
  ];
  it("SY-070 an item of a list of names, texts or filters, and `where` of an index, are texts: `true` and a number give `SYN5`", () => {
    const cases = ITEMS.flatMap(([kind, path]) => [true, 1, ""].map((value): Case => [kind, path, value]));
    expect(answers(cases)).toEqual(allWith("SYN5", cases));
  });
  it("SY-070 control: a text is accepted there", () => {
    const cases = ITEMS.map(([kind, path]): Case => [kind, path, "id == 1"]);
    expect(answers(cases)).toEqual(allAccepted(cases));
  });
});

describe("what falls to the strict side", () => {
  const CONDITIONS = [["state_spec", "events.0.guard"], ["access_spec", "reads.0.when"]] as const;
  it("SY-065 `guard` and `when` that are left out give `SYN4`, and `false` and a quoted `true` give `SYN5`", () => {
    expect(CONDITIONS.map(([kind, path]) => answer(kind, without(FULL[kind], path)))).toEqual(CONDITIONS.map(([, path]) => [`SYN4 ${pointerOf(path)}`]));
    const cases = CONDITIONS.flatMap(([kind, path]) => [false, "true", "false", "", 1].map((value): Case => [kind, path, value]));
    expect(answers(cases)).toEqual(allWith("SYN5", cases));
  });
  it("SY-065 control: `true` and an expression are accepted", () => {
    const cases = CONDITIONS.flatMap(([kind, path]) => [true, "state == on_loan"].map((value): Case => [kind, path, value]));
    expect(answers(cases)).toEqual(allAccepted(cases));
  });
  it("SY-071 `reads` that is left out gives `SYN4`", () => {
    expect(answer("access_spec", without(FULL.access_spec, "reads"))).toEqual(["SYN4 reads"]);
  });
  it("SY-071 control: an empty `reads` is accepted: nobody reads", () => {
    expect(answer("access_spec", withValue(FULL.access_spec, "reads", []))).toEqual([]);
  });
  it("SY-066 a field with both `max_length` and `unbounded` gives `SYN6`, and an empty reason or a length below 1 gives `SYN5`", () => {
    expect(answer("entity_spec", withValue(FULL.entity_spec, "fields.1.unbounded", "a reason"))).toEqual(["SYN6 fields[1].unbounded"]);
    const cases: readonly Case[] = [
      ["entity_spec", "fields.2.unbounded", ""], ["entity_spec", "fields.2.unbounded", " "], ["entity_spec", "fields.2.unbounded", true],
      ["entity_spec", "fields.1.max_length", 0], ["entity_spec", "fields.1.max_length", -1], ["entity_spec", "fields.1.max_length", 1.5], ["entity_spec", "fields.1.max_length", "80"],
    ];
    expect(answers(cases)).toEqual(allWith("SYN5", cases));
  });
  it("SY-066 control: a field with one of the two is accepted", () => {
    const cases: readonly Case[] = [["entity_spec", "fields.2.unbounded", "a reason"], ["entity_spec", "fields.1.max_length", 1], ["entity_spec", "fields.1.max_length", Number.MAX_SAFE_INTEGER]];
    expect(answers(cases)).toEqual(allAccepted(cases));
  });
  const LIMITS = ["fields.1.min", "fields.1.max"] as const;
  it("SY-073 `min` and `max` are whole numbers: a fraction, a text and a truth value give `SYN5`, and one beyond 9007199254740991 on either side of 0 gives `SYN1`", () => {
    const cases = LIMITS.flatMap((path) => [1.5, "1", true].map((value): Case => ["entity_spec", path, value]));
    expect(answers(cases)).toEqual(allWith("SYN5", cases));
    const rounded: readonly Case[] = [...LIMITS, "fields.1.max_length"].flatMap((path) => [Number.MIN_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER + 1].map((value): Case => ["entity_spec", path, value]));
    expect(answers(rounded)).toEqual(rounded.map(() => ["SYN1 "]));
  });
  it("SY-073 control: every whole number up to 9007199254740991 on either side of 0 is accepted, below 0 too", () => {
    const cases = LIMITS.flatMap((path) => [Number.MIN_SAFE_INTEGER, -5, 0, Number.MAX_SAFE_INTEGER].map((value): Case => ["entity_spec", path, value]));
    expect(answers(cases)).toEqual(allAccepted(cases));
  });
  it("SY-067 a role with no ground and a role with two grounds give `SYN6`", () => {
    expect(answer("role_spec", without(FULL.role_spec, "roles.0.claim"))).toEqual(["SYN6 roles[0]"]);
    expect(answer("role_spec", withValue(FULL.role_spec, "roles.0.kind", "authenticated_default"))).toEqual(["SYN6 roles[0]"]);
  });
  it("SY-067 control: a role with one ground is accepted", () => {
    expect(answer("role_spec", { ...FULL.role_spec, roles: [{ id: "librarian", claim: "staff.is_librarian" }] })).toEqual([]);
    expect(answer("role_spec", { ...FULL.role_spec, roles: [{ id: "staff", kind: "authenticated_default" }] })).toEqual([]);
  });
  it("SY-068 a table is of an entity or of the framework: every other mixture of the three keys gives `SYN6`", () => {
    expect(answer("data_table", without(FULL.data_table, "entity"))).toEqual(["SYN6 "]);
    expect(answer("data_table", withValue(FRAMEWORK, "entity", "loan"))).toEqual(["SYN6 "]);
    expect(answer("data_table", without(FRAMEWORK, "framework"))).toEqual(["SYN6 framework"]);
    expect(answer("data_table", withValue(FULL.data_table, "framework", "domain_events"))).toEqual(["SYN6 internal"]);
    expect(answer("data_table", without(FRAMEWORK, "internal"))).toEqual(["SYN6 ", "SYN6 internal"]);
    expect([true, false].map((internal) => answer("data_table", withValue(FULL.data_table, "internal", internal)))).toEqual([["SYN6 ", "SYN6 framework"], ["SYN6 ", "SYN6 framework"]]);
  });
  it("SY-068 control: a table of an entity and a table of the framework are accepted", () => {
    expect(answer("data_table", FULL.data_table)).toEqual([]);
    expect(answer("data_table", FRAMEWORK)).toEqual([]);
  });
});
