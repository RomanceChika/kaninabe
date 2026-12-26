import { defineKind, keysOfSchema, parseWith, s, type KindId, type Optional, type Relation, type Schema } from "@kaninabe/spec/syntax";
import { describe, expect, it } from "vitest";

type How = "required" | "strict" | "neutral" | "later" | "gone";
const text = s.text("a text");
const LATER = s.unsupported("later", "v3.1");

/** Keys that must be written. */
const REQUIRED: readonly (readonly [KindId, string])[] = [
  ["state_spec", "events.guard"], ["state_spec", "events.by"], ["state_spec", "machines.events.guard"], ["state_spec", "machines.events.by"],
  ["access_spec", "reads.by"], ["access_spec", "reads.scope"], ["access_spec", "reads.when"], ["access_spec", "creates.by"], ["access_spec", "creates.when"],
  ["access_spec", "writes.by"], ["access_spec", "writes.fields"], ["access_spec", "writes.when"], ["access_spec", "deletes.by"], ["access_spec", "deletes.when"],
  ["screen_spec", "gate.requires_auth"], ["screen_spec", "gate.roles"],
];
/** Keys that may be left out when the omission is declared strict. */
const STRICT: readonly (readonly [KindId, string])[] = [["access_spec", "reads"], ["entity_spec", "fields.max_length"], ["entity_spec", "fields.session"], ["query_spec", "paging"]];
const ALL = [...REQUIRED, ...STRICT];

/** The field `key` holding `inner`, declared as `how` says. */
function field(key: string, inner: Schema<unknown>, how: How): Record<string, Schema<unknown> | Optional<unknown>> {
  if (how === "gone") return {};
  if (how === "later") return { [key]: LATER };
  return { [key]: how === "required" ? inner : s.opt(inner, how) };
}
/** The mapping of the listed keys below `prefix`, and of `other`. */
function mappingOf(paths: readonly string[], prefix: string, howOf: (path: string) => How): Schema<unknown> {
  const names = new Set(paths.filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length).split(".")[0] ?? ""));
  const fields = [...names].map((name) => {
    const path = prefix + name;
    return field(name, paths.some((one) => one.startsWith(`${path}.`)) ? s.list(mappingOf(paths, `${path}.`, howOf)) : text, howOf(path));
  });
  return s.object(Object.assign({ other: text }, ...fields));
}
/** A schema of the kind that has every listed key as required, but for `path`, which is declared as `how` says, and the places around it as `around` says. */
const bodyOf = (id: KindId, path: string, how: How, around: How = "required"): Schema<unknown> =>
  mappingOf([path, ...ALL.flatMap(([kind, listed]) => (kind === id ? [listed] : []))], "", (one) => (one === path ? how : path.startsWith(`${one}.`) ? around : "required"));
/** The first name in the error that `defineKind` throws, or "taken". */
function answer(id: KindId, body: Schema<unknown>): string {
  try {
    defineKind({ id, docType: id, standard: "docs/standard.md", body });
    return "taken";
  } catch (error) {
    return /`([^`]+)`/u.exec(String(error))?.[1] ?? "";
  }
}
type Row = (typeof ALL)[number];
/** The rows that are not refused by name when `path` (or its place) is declared so. */
const notRefused = (rows: readonly Row[], how: How): readonly Row[] => rows.filter(([id, path]) => answer(id, bodyOf(id, path, how)) !== path || answer(id, bodyOf(id, path, how, "strict")) !== path);
const notTaken = (rows: readonly Row[], how: How): readonly Row[] => rows.filter(([id, path]) => answer(id, bodyOf(id, path, how)) !== "taken" || answer(id, bodyOf(id, path, how, "strict")) !== "taken");
/** The places of the listed keys: `events` of `events.guard`. */
const PLACES: readonly Row[] = [["state_spec", "events"], ["state_spec", "machines"], ["state_spec", "machines.events"], ["access_spec", "reads"], ["access_spec", "creates"], ["access_spec", "writes"], ["access_spec", "deletes"], ["screen_spec", "gate"], ["entity_spec", "fields"]];

describe("keysOfSchema", () => {
  const body = s.object({
    id: s.text("the id"),
    events: s.map(s.object({ guard: s.condition("guard", "when it may"), by: s.list(s.name("role", "who may"), "the roles") }), "the events"),
    filters: s.opt(s.list(s.expr("query_filter", "a filter"), "the filters"), "neutral"),
    paging: s.opt(s.object({ size: s.int("rows") }), "strict"),
    personal: LATER,
  });
  it("SY-047 gives every key path in declaration order, a key before the keys inside it", () => {
    expect(keysOfSchema(body)).toEqual([
      { path: "id", type: "text", required: true, doc: "the id" },
      { path: "events", type: "map", required: true, doc: "the events" },
      { path: "events.guard", type: "condition", required: true, doc: "when it may", expr: "guard" },
      { path: "events.by", type: "list", required: true, doc: "the roles" },
      { path: "filters", type: "list", required: false, doc: "the filters", omitted: "neutral", expr: "query_filter" },
      { path: "paging", type: "object", required: false, doc: "", omitted: "strict" },
      { path: "paging.size", type: "int", required: true, doc: "rows" },
      { path: "personal", type: "unsupported", required: false, doc: "later", unsupported: "v3.1" },
    ]);
  });
  it("SY-047 control: a body that is no mapping has no key", () => {
    expect(keysOfSchema(text)).toEqual([]);
  });
});

describe("defineKind", () => {
  it("SY-048 gives back what it is given", () => {
    const kind = { id: "role_spec", docType: "role_spec", standard: "docs/standard.md", body: s.object({ id: text }) } as const;
    expect(defineKind(kind)).toBe(kind);
  });
  it("SY-048 control: throws for a body that is no `s.object`, that has doc_type, or a docType that is not the id", () => {
    expect([text, s.map(s.object({ id: text })), s.object({ doc_type: text }), s.object({ doc_type: s.opt(text, "neutral") }), s.object({ doc_type: LATER })].filter((body) => answer("role_spec", body) === "taken")).toEqual([]);
    expect(answer("role_spec", s.object({ a: s.object({ doc_type: text }) }))).toBe("taken");
    expect(() => defineKind({ id: "role_spec", docType: "state_spec", standard: "docs/standard.md", body: s.object({ id: text }) })).toThrow();
  });

  it("SY-049 throws when a key that must be written may be left out", () => {
    expect([notRefused(REQUIRED, "strict"), notRefused(REQUIRED, "neutral")]).toEqual([[], []]);
  });
  it("SY-049 control: takes each of them as required", () => {
    expect(notTaken(ALL, "required")).toEqual([]);
  });

  it("SY-050 throws when a key that falls to the strict side is declared neutral", () => {
    expect(notRefused(STRICT, "neutral")).toEqual([]);
  });
  it("SY-050 control: takes each of them declared strict, and a key outside the list declared neutral", () => {
    expect([notTaken(STRICT, "strict"), notTaken([["role_spec", "events.guard"], ["state_spec", "events.note"]], "neutral")]).toEqual([[], []]);
  });

  it("SY-051 throws when the schema has the place but not the key, or has it as not supported", () => {
    expect([notRefused(ALL, "gone"), notRefused(ALL, "later")]).toEqual([[], []]);
    expect([answer("state_spec", s.object({ events: s.map(text) })), answer("screen_spec", s.object({ gate: text })), answer("access_spec", s.object({ reads: s.list(text), writes: text }))]).toEqual(["events.guard", "gate.requires_auth", "reads.by"]);
  });
  it("SY-051 control: takes a schema without the place, or with a place that is not supported", () => {
    const free = PLACES.filter(([, path]) => path !== "reads"); // `reads` is a listed key itself
    expect([notTaken(free, "gone"), notTaken(free, "later")]).toEqual([[], []]);
  });

  it("SY-052 throws when the place of such a key is declared neutral", () => {
    expect(PLACES.filter(([id, path]) => !answer(id, bodyOf(id, path, "neutral")).startsWith(path))).toEqual([]);
  });
  it("SY-052 control: takes the place declared strict", () => {
    expect(notTaken(PLACES, "strict")).toEqual([]);
  });

  it("SY-053 throws for a schema that `s` did not make, and for a key that is empty, `$at` or with a dot", () => {
    for (const make of [() => s.list({}), () => s.map({}), () => s.opt({}, "strict"), () => keysOfSchema({}), () => s.object({ a: {} }), () => s.object({ $at: text }), () => s.object({ "": text }), () => s.object({ "events.guard": text })]) expect(make).toThrow();
  });
  it("SY-053 control: takes the ones that it made", () => {
    expect(keysOfSchema(s.object({ at: s.list(text) }))).toHaveLength(1);
  });

  type Side = "a" | "b";
  /** The checks for the front matter `yaml`. */
  const checksOf = (body: Schema<unknown>, yaml: string): readonly string[] => parseWith(body, `---\n${yaml}\n---\n`, "docs/specs/loan.md").findings.map(({ check }) => check);
  it("SY-057 keeps a schema as it was made", () => {
    const fields: Record<string, Schema<string> | Optional<string>> = { requires_auth: text, roles: text };
    const { body } = defineKind({ id: "screen_spec", docType: "screen_spec", standard: "docs/standard.md", body: s.object({ gate: s.object(fields) }) });
    fields["roles"] = s.opt(text, "neutral");
    const states = ["new", "old"];
    const oneOf = s.object({ a: s.oneOf(states, "a state") });
    states.push("lost");
    const needs = { kind: "requires", key: "a", needs: "b", when: { key: "a", equals: "x" } } satisfies Relation<Side>;
    const keys: Side[] = ["a", "b"];
    const pair = (relation: readonly Relation<Side>[]): Schema<unknown> => s.object({ a: s.opt(text, "neutral"), b: s.opt(text, "neutral") }, relation);
    const [requires, single] = [pair([needs]), pair([{ kind: "one_of", keys }])];
    needs.when.equals = "y";
    keys.pop();
    expect([checksOf(body, "gate: { requires_auth: x }"), checksOf(oneOf, "a: lost"), checksOf(requires, "a: x"), checksOf(single, "a: x\nb: x")]).toEqual([["SYN4"], ["SYN5"], ["SYN6"], ["SYN6"]]);
  });
  it("SY-057 keeps a kind as it was checked, and a range", () => {
    const given = { id: "role_spec" as const, docType: "role_spec", standard: "docs/standard.md", body: s.object({ a: text }) };
    const checked = given.body;
    const kind = defineKind(given);
    expect([Reflect.set(given, "body", text), Reflect.set(kind, "body", text), Reflect.set(kind, "id", "state_spec"), kind.body === checked, kind.id]).toEqual([false, false, false, true, "role_spec"]);
    const range = { min: 1, max: 9 };
    const count = s.object({ a: s.int("a number", range) });
    range.max = 99;
    expect(checksOf(count, "a: 50")).toEqual(["SYN5"]);
  });
  it("SY-057 control: the same change before the schema is made counts", () => {
    expect([checksOf(s.object({ a: s.oneOf(["new", "old", "lost"], "a state") }), "a: lost"), checksOf(s.object({ requires_auth: text, roles: s.opt(text, "neutral") }), "requires_auth: x")]).toEqual([[], []]);
  });
  it("the types refuse an omission that is not said, or loose", () => {
    // @ts-expect-error: the omission must be said
    const unsaid = (): unknown => s.opt(text);
    // @ts-expect-error: there is no `loose`
    const loose = (): unknown => s.opt(text, "loose");
    expect([typeof unsaid, typeof loose]).toEqual(["function", "function"]);
  });
});
