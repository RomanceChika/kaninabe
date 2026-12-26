import type { SubjectKind, SubjectRef } from "@kaninabe/base/findings";
import type { Aggregate, Origin, Spec } from "./types.ts";

/** The only way from a name to its aggregate. After the names are resolved every one of them is there, so an unknown one is a mistake of the caller. */
export function aggregateOf(spec: Spec, name: string): Aggregate {
  const found = spec.aggregates.find((aggregate) => aggregate.name === name);
  if (found === undefined) throw new Error(`no aggregate is named ${JSON.stringify(name)}`);
  return found;
}

/** The one table-name rule: the name that the entity writes, or the regular English plural. */
export function tableNameOf(entityName: string, override: string | undefined): string {
  if (override !== undefined) return override;
  if (/[^aeiou]y$/u.test(entityName)) return `${entityName.slice(0, -1)}ies`;
  return /(?:s|x|z|ch|sh)$/u.test(entityName) ? `${entityName}es` : `${entityName}s`;
}

/** The subject of a finding about `node`. A value without an origin, such as a boundary row, cannot own one: its node does. */
export function subjectOf(node: { readonly origin: Origin }, kind: SubjectKind, id: string): SubjectRef {
  return { kind, id };
}
