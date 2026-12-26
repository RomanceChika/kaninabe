import type { ExprPositionName, ObjectOf, Omission, Optional, Relation, Schema } from "./types.ts";

/** What a schema is inside this unit. Outside it is opaque. */
export type Def =
  | { readonly t: "text" | "bool"; readonly doc: string }
  | { readonly t: "int"; readonly doc: string; readonly min?: number; readonly max?: number }
  | { readonly t: "oneOf"; readonly doc: string; readonly values: readonly string[] }
  | { readonly t: "name"; readonly doc: string; readonly space: string }
  | { readonly t: "expr" | "condition"; readonly doc: string; readonly position: ExprPositionName }
  | { readonly t: "list"; readonly doc: string; readonly item: Def }
  | { readonly t: "map"; readonly doc: string; readonly item: Def }
  | ObjectDef;
export interface ObjectDef { readonly t: "object"; readonly doc: string; readonly fields: ReadonlyMap<string, FieldDef>; readonly relations: readonly Relation<string>[] }
export type FieldDef =
  | { readonly need: "required"; readonly def: Def }
  | { readonly need: "optional"; readonly def: Def; readonly omitted: Omission }
  | { readonly need: "unsupported"; readonly since: "v3.1"; readonly doc: string };

const defs = new WeakMap<object, Def>();
const fields = new WeakMap<object, FieldDef>();

function make<T>(def: Def): Schema<T> {
  const schema: Schema<T> = Object.freeze({});
  defs.set(schema, def);
  return schema;
}

function makeOptional<T>(field: FieldDef): Optional<T> {
  const optional: Optional<T> = Object.freeze({});
  fields.set(optional, field);
  return optional;
}

export function defOf(schema: object): Def {
  const def = defs.get(schema);
  if (def === undefined) throw new Error("This is no schema made by `s`.");
  return def;
}

const fieldOf = (value: object): FieldDef => fields.get(value) ?? { need: "required", def: defOf(value) };

function objectDef(entries: Readonly<Record<string, object>>, relations: readonly Relation<string>[]): ObjectDef {
  for (const key of Object.keys(entries)) {
    if (key === "" || key === "$at" || key.includes(".")) throw new Error(`\`${key}\` cannot be a key of a schema: an empty key has the path of its place, \`$at\` is the pointer of a node, and a \`.\` parts the keys of a path.`);
  }
  return { t: "object", doc: "", fields: new Map(Object.entries(entries).map(([key, value]) => [key, fieldOf(value)])), relations: structuredClone(relations) };
}

export const s: {
  text(doc: string): Schema<string>;
  int(doc: string, range?: { readonly min?: number; readonly max?: number }): Schema<number>;
  bool(doc: string): Schema<boolean>;
  oneOf<const V extends string>(values: readonly V[], doc: string): Schema<V>;
  name(space: string, doc: string): Schema<string>;
  expr(position: ExprPositionName, doc: string): Schema<string>;
  condition(position: ExprPositionName, doc: string): Schema<string | true>;
  list<T>(item: Schema<T>, doc?: string): Schema<readonly T[]>;
  map<T>(value: Schema<T>, doc?: string): Schema<Record<string, T>>;
  object<F extends Record<string, Schema<unknown> | Optional<unknown>>>(fields: F, relations?: readonly Relation<keyof F & string>[]): Schema<ObjectOf<F>>;
  opt<T>(schema: Schema<T>, omitted: Omission): Optional<T>;
  unsupported(doc: string, since: 'v3.1'): Optional<never>;
} = {
  text: (doc) => make({ t: "text", doc }),
  int: (doc, range = {}) => make({ t: "int", doc, ...range }),
  bool: (doc) => make({ t: "bool", doc }),
  oneOf: (values, doc) => make({ t: "oneOf", values: [...values], doc }),
  name: (space, doc) => make({ t: "name", space, doc }),
  expr: (position, doc) => make({ t: "expr", position, doc }),
  condition: (position, doc) => make({ t: "condition", position, doc }),
  list: (item, doc = "") => make({ t: "list", item: defOf(item), doc }),
  map: (value, doc = "") => make({ t: "map", item: defOf(value), doc }),
  object: (entries, relations = []) => make(objectDef(entries, relations)),
  opt: (schema, omitted) => makeOptional({ need: "optional", def: defOf(schema), omitted }),
  unsupported: (doc, since) => makeOptional({ need: "unsupported", since, doc }),
};
