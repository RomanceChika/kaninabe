import { childOf } from "./pointer.ts";
import { defOf, type Def, type FieldDef, type ObjectDef } from "./schema.ts";
import type { KeyInfo, Schema } from "./types.ts";

/** What stands inside any number of lists and mappings. */
const innermost = (def: Def): Def => (def.t === "list" || def.t === "map" ? innermost(def.item) : def);

function ownInfo(path: string, field: FieldDef): KeyInfo {
  if (field.need === "unsupported") return { path, type: "unsupported", required: false, doc: field.doc, unsupported: field.since };
  const inner = innermost(field.def);
  return {
    path, type: field.def.t, required: field.need === "required", doc: field.def.doc,
    ...(field.need === "optional" ? { omitted: field.omitted } : {}),
    ...("position" in inner ? { expr: inner.position } : {}),
  };
}

function keysOfObject(def: ObjectDef, prefix: string): KeyInfo[] {
  return [...def.fields].flatMap(([key, field]) => {
    const path = childOf(prefix, key);
    return [ownInfo(path, field), ...(field.need === "unsupported" ? [] : keysInside(field.def, path))];
  });
}

function keysInside(def: Def, prefix: string): KeyInfo[] {
  const inner = innermost(def);
  return inner.t === "object" ? keysOfObject(inner, prefix) : [];
}

/** Every key path of `body`, in declaration order, a key before the keys inside it. */
export function keysOfSchema(body: Schema<unknown>): readonly KeyInfo[] {
  return keysInside(defOf(body), "");
}
