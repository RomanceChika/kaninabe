import { existsSync, readFileSync } from "node:fs";
import * as access from "@kaninabe/spec/access";
import * as data from "@kaninabe/spec/data";
import * as domain from "@kaninabe/spec/domain";
import * as ops from "@kaninabe/spec/ops";
import * as product from "@kaninabe/spec/product";
import { keysOfSchema, parseWith, sniffKind, type Infer, type Schema } from "@kaninabe/spec/syntax";
import * as ui from "@kaninabe/spec/ui";
import { describe, expect, it } from "vitest";
import { answer, FRAMEWORK, FULL, KINDS, LANDED, LEAST, textOf, without, withValue, type Landed } from "./documents.ts";

const ROOT = new URL("../../../../", import.meta.url);

/** `<path> <type>`, the position of an expression, and `strict` or `neutral` for a key that may be left out. The type of a key that may not be written is `unsupported`. */
const keysOf = (kind: Landed): readonly string[] =>
  keysOfSchema(KINDS[kind].body).map(({ path, type, omitted, expr }) => [path, type, ...(expr === undefined ? [] : [expr]), ...(omitted === undefined ? [] : [omitted])].join(" "));

const KEYS: Readonly<Record<Landed, readonly string[]>> = {
  product_roots: ["scope oneOf", "id text", "roots object", "roots.specs text", "migrations object neutral", "migrations.opening text", "migrations.closing text", "uses list"],
  entity_spec: [
    "scope oneOf", "id text", "entity text", "table text neutral", "fields list", "fields.name text", "fields.type text", "fields.required bool neutral", "fields.auto bool neutral",
    "fields.session bool strict", "fields.personal unsupported", "fields.max_length int strict", "fields.unbounded text strict", "fields.min int neutral", "fields.max int neutral",
  ],
  state_spec: [
    "scope oneOf", "id text", "state_machine text", "states list", "states.id text", "initial name", "final list", "events list", "events.id text", "events.from list", "events.to name",
    "events.by list", "events.guard condition guard",
  ],
  action_spec: ["scope oneOf", "id text", "handles name", "input list", "errors object", "errors.inherits oneOf"],
  role_spec: ["scope oneOf", "id text", "roles list", "roles.id text", "roles.kind oneOf strict", "roles.claim name strict"],
  access_spec: ["scope oneOf", "id text", "entity name", "reads list", "reads.by name", "reads.scope oneOf", "reads.when condition reads_when"],
  data_table: [
    "scope oneOf", "id text", "table text", "entity name neutral", "framework oneOf neutral", "internal bool neutral", "ddl_migration text", "indexes list neutral", "indexes.name text",
    "indexes.on list", "indexes.unique bool neutral", "indexes.where expr index_where neutral", "functions list neutral", "functions.name text", "functions.shape oneOf", "functions.migration text",
  ],
  query_spec: [
    "scope oneOf", "id text", "name text", "for list", "source name", "scope_used oneOf", "returns oneOf", "filters list query_filter neutral", "sort list neutral", "paging oneOf", "projection list",
  ],
};
/** The path in the full document of a key path: the first item of each list. */
const LISTS = ["fields", "states", "events", "roles", "reads", "indexes", "functions"];
const inFull = (path: string): string => path.split(".").map((step, index, steps) => (LISTS.includes(step) && index < steps.length - 1 ? `${step}.0` : step)).join(".");
const pointerOf = (path: string): string => path.replaceAll(/\.(\d+)/gu, "[$1]");
const requiredOf = (kind: Landed): readonly string[] => keysOfSchema(KINDS[kind].body).filter(({ required }) => required).map(({ path }) => inFull(path));

describe("the kinds of a layer", () => {
  it("SY-058 the entry of each layer unit exports one const, whose keys are the kinds with a schema", () => {
    expect(Object.entries({ product, domain, access, data, ops, ui }).map(([unit, entry]) => [unit, Object.entries(entry).map(([name, kinds]) => [name, Object.keys(kinds)])])).toEqual([
      ["product", [["PRODUCT_KINDS", ["product_roots"]]]],
      ["domain", [["DOMAIN_KINDS", ["entity_spec", "state_spec", "action_spec"]]]],
      ["access", [["ACCESS_KINDS", ["role_spec", "access_spec"]]]],
      ["data", [["DATA_KINDS", ["data_table", "query_spec"]]]],
      ["ops", [["OPS_KINDS", []]]],
      ["ui", [["UI_KINDS", []]]],
    ]);
    expect(Object.entries(KINDS).filter(([key, kind]) => kind.id !== key || kind.docType !== key)).toEqual([]);
  });
  it("SY-058 control: each kind stands in the layer that the module table gives it", () => {
    const tree: { readonly layers: readonly { readonly name: string; readonly kinds: readonly string[] }[] } = JSON.parse(readFileSync(new URL("arch/v3/module-tree.json", ROOT), "utf8"));
    const kinds = { product: product.PRODUCT_KINDS, domain: domain.DOMAIN_KINDS, access: access.ACCESS_KINDS, data: data.DATA_KINDS, ops: ops.OPS_KINDS, ui: ui.UI_KINDS };
    const strays = Object.entries(kinds).flatMap(([unit, table]) => Object.keys(table).filter((kind) => tree.layers.find(({ name }) => name === unit)?.kinds.includes(kind) !== true));
    expect(strays).toEqual([]);
    expect(tree.layers.map(({ name }) => name)).toEqual(Object.keys(kinds));
  });
  it("SY-059 the standard of each kind is a file of the repository", () => {
    expect(LANDED.filter((kind) => !existsSync(new URL(KINDS[kind].standard, ROOT)))).toEqual([]);
  });
  it("SY-059 control: each standard speaks of its kind", () => {
    expect(LANDED.filter((kind) => !readFileSync(new URL(KINDS[kind].standard, ROOT), "utf8").includes(kind))).toEqual([]);
  });
});

describe("the keys of a kind", () => {
  it("SY-060 every kind has the listed keys and no other, with what it means to leave one out", () => {
    expect(Object.fromEntries(LANDED.map((kind) => [kind, keysOf(kind)]))).toEqual(KEYS);
    expect(Object.keys(KINDS)).toEqual([...LANDED]);
  });
  it("SY-060 control: a document with every key is accepted", () => {
    expect(LANDED.map((kind) => [kind, answer(kind, FULL[kind])])).toEqual(LANDED.map((kind) => [kind, []]));
    expect(LANDED.map((kind) => sniffKind(textOf(kind, FULL[kind]), "a.md"))).toEqual(LANDED.map((value) => ({ ok: true, value, findings: [] })));
  });
  it("SY-061 a required key that is left out gives `SYN4` there", () => {
    const cases = LANDED.flatMap((kind) => requiredOf(kind).map((path) => [kind, path] as const));
    expect(cases.length).toBe(61);
    expect(cases.map(([kind, path]) => answer(kind, without(FULL[kind], path)))).toEqual(cases.map(([, path]) => [`SYN4 ${pointerOf(path)}`]));
  });
  it("SY-061 control: a document with the required keys only is accepted", () => {
    expect(LANDED.map((kind) => [kind, answer(kind, LEAST[kind])])).toEqual(LANDED.map((kind) => [kind, []]));
  });
  const FIELD_KEYS = ["required", "auto", "session", "min", "max"];
  it("SY-072 a key with `?` may be left out alone", () => {
    const cases: readonly (readonly [Landed, string])[] = [
      ["product_roots", "migrations"], ["entity_spec", "table"], ...["fields.1", "fields.2"].flatMap((field) => FIELD_KEYS.map((key) => ["entity_spec", `${field}.${key}`] as const)),
      ["entity_spec", "fields.1.max_length"], ["entity_spec", "fields.2.unbounded"],
      ["data_table", "indexes"], ["data_table", "indexes.0.unique"], ["data_table", "indexes.0.where"], ["data_table", "functions"], ["query_spec", "filters"], ["query_spec", "sort"],
    ];
    expect(cases.map(([kind, path]) => [path, answer(kind, without(FULL[kind], path))])).toEqual(cases.map(([, path]) => [path, []]));
  });
  it("SY-072 control: and may be written alone", () => {
    const index = { name: "loans_open_idx", on: ["id"] };
    const cases: readonly (readonly [Landed, string, Parameters<typeof withValue>[2]])[] = [
      ["product_roots", "migrations", { opening: "001.sql", closing: "090.sql" }], ["entity_spec", "table", "loans"],
      ["entity_spec", "fields.0.required", true], ["entity_spec", "fields.0.auto", true], ["entity_spec", "fields.0.session", true], ["entity_spec", "fields.0.max_length", 80],
      ["entity_spec", "fields.0.unbounded", "a reason"], ["entity_spec", "fields.0.min", 1], ["entity_spec", "fields.0.max", 1],
      ["data_table", "indexes", [index]], ["data_table", "indexes", [{ ...index, unique: true }]], ["data_table", "indexes", [{ ...index, where: "id == 1" }]],
      ["data_table", "functions", [{ name: "list_open_loans", shape: "list", migration: "030.sql" }]], ["query_spec", "filters", ["id == 1"]], ["query_spec", "sort", ["id asc"]],
    ];
    expect(cases.map(([kind, path, value]) => [path, answer(kind, withValue(LEAST[kind], path, value))])).toEqual(cases.map(([, path]) => [path, []]));
    const tables = cases.filter(([kind]) => kind === "data_table");
    expect(tables.map(([kind, path, value]) => [path, answer(kind, withValue(FRAMEWORK, path, value))])).toEqual(tables.map(([, path]) => [path, []]));
  });
  /** The value of the full document of a kind, with the type of the kind. */
  function valueOf<B extends Schema<unknown>>(kind: Landed, body: B): Infer<B> {
    const read = parseWith(body, textOf(kind, FULL[kind]), "a.md");
    if (!read.ok) throw new Error(`The document of ${kind} is not accepted.`);
    return read.value;
  }
  it("SY-069 the value of every kind is read by its keys without a cast", () => {
    const specs: string = valueOf("product_roots", product.PRODUCT_KINDS.product_roots.body).roots.specs;
    const length: number | undefined = valueOf("entity_spec", domain.DOMAIN_KINDS.entity_spec.body).fields[1]?.max_length;
    const guard: string | true | undefined = valueOf("state_spec", domain.DOMAIN_KINDS.state_spec.body).events[0]?.guard;
    const input: readonly string[] = valueOf("action_spec", domain.DOMAIN_KINDS.action_spec.body).input;
    const claim: string | undefined = valueOf("role_spec", access.ACCESS_KINDS.role_spec.body).roles[0]?.claim;
    const when: string | true | undefined = valueOf("access_spec", access.ACCESS_KINDS.access_spec.body).reads[0]?.when;
    const table: string = valueOf("data_table", data.DATA_KINDS.data_table.body).table;
    const readers: readonly string[] = valueOf("query_spec", data.DATA_KINDS.query_spec.body).for;
    expect([specs, length, guard, input, claim, when, table, readers]).toEqual(["docs/specs", 80, true, ["loan.id"], "staff.is_librarian", "state == on_loan", "loans", ["librarian"]]);
  });
  it("SY-069 control: a key that the kind does not have is no key of the type", () => {
    const rule = valueOf("access_spec", access.ACCESS_KINDS.access_spec.body).reads[0];
    type InType<K extends string> = K extends keyof NonNullable<typeof rule> ? "a key" : "no key";
    const inType: readonly [InType<"when">, InType<"label">] = ["a key", "no key"];
    const inValue = ["when", "label"].map((key) => (rule !== undefined && key in rule ? "a key" : "no key"));
    expect(inValue).toEqual(inType);
  });
});
