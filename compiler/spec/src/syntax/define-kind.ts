import { keysOfSchema } from "./keys.ts";
import { defOf } from "./schema.ts";
import { STRICT_KEYS, type StrictKey } from "./strict-keys.table.ts";
import type { KeyInfo, KindId, KindSchema, Schema } from "./types.ts";

type Keys = ReadonlyMap<string, KeyInfo>;

/** What is wrong with the listed key itself, in a place that can be written, or null. */
function ownProblem({ path, omission }: StrictKey, keys: Keys): string | null {
  const key = keys.get(path);
  if (key === undefined || key.unsupported !== undefined) return "must be a key of the schema";
  if (key.required) return null;
  if (omission === "required") return "must be required";
  return key.omitted === "strict" ? null : "must be required, or declare its omission `strict`";
}

/** Why a schema with these keys would let the listed key fall to the loose side, or null. Inside a place that cannot be written, nothing can be left out. */
function loosened(row: StrictKey, keys: Keys): string | null {
  const steps = row.path.split(".").slice(0, -1);
  const places = steps.map((_, index) => keys.get(steps.slice(0, index + 1).join(".")));
  if (places.some((place) => place === undefined || place.unsupported !== undefined)) return null;
  return places.some((place) => place?.omitted === "neutral") ? "stands in a place whose omission is declared `neutral`" : ownProblem(row, keys);
}

/** What is wrong with a schema as the body of the kind `id`, or null. */
function bodyProblem(id: KindId, body: Schema<unknown>): string | null {
  if (defOf(body).t !== "object") return "the body must be an `s.object`.";
  const keys = new Map(keysOfSchema(body).map((key) => [key.path, key]));
  if (keys.has("doc_type")) return "the key `doc_type` belongs to no body.";
  for (const row of STRICT_KEYS.filter(({ kind }) => kind === id)) {
    const problem = loosened(row, keys);
    if (problem !== null) return `the key \`${row.path}\` ${problem}. It touches safety, authority or quantity.`;
  }
  return null;
}

/** Throws when `docType` is not the id, or when `body` would let a key of the closed list be left out silently or holds `doc_type`, which `parseWith` never hands to a body. */
export function defineKind<const K extends KindId, B extends Schema<unknown>>(def: { readonly id: K; readonly docType: string; readonly standard: string; readonly body: B }): KindSchema<K> & { readonly body: B } {
  const problem = def.docType === def.id ? bodyProblem(def.id, def.body) : "`docType` must be the id, which `sniffKind` gives.";
  if (problem !== null) throw new Error(`${def.id}: ${problem}`);
  return Object.freeze(def);
}
