import { childOf, itemOf } from "./pointer.ts";
import { isMapping, type Mapping } from "./read-yaml.ts";
import type { Def, FieldDef, ObjectDef } from "./schema.ts";
import type { Relation } from "./types.ts";

export type SchemaCheck = "SYN3" | "SYN4" | "SYN5" | "SYN6" | "SYN7";
export type Report = (check: SchemaCheck, pointer: string, message: string, fix: string) => void;

const isText = (value: unknown): value is string => typeof value === "string" && value.trim() !== "";
const inRange = (value: unknown, min = -Infinity, max = Infinity): boolean => typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;

/** Whether a single value fits, and the accepted form in words. */
function scalarForm(def: Exclude<Def, { t: "object" | "list" | "map" }>, value: unknown): readonly [fits: boolean, form: string] {
  switch (def.t) {
    case "bool": return [typeof value === "boolean", "`true` or `false`"];
    case "int": return [inRange(value, def.min, def.max), `an integer${def.min === undefined ? "" : `, ${String(def.min)} or more`}${def.max === undefined ? "" : `, ${String(def.max)} or less`}`];
    case "oneOf": return [typeof value === "string" && def.values.includes(value), `one of ${def.values.map((one) => `\`${one}\``).join(", ")}`];
    case "condition": return [value === true || (isText(value) && !/^\s*(?:true|false)\s*$/u.test(value)), "an expression, or `true` without quotes for no condition"];
    default: return [isText(value), "a text that is not empty (a number or a truth value in double quotes)"];
  }
}

/** How a single value is written, so that `when` can name a truth value or a number too. */
const spelling = (value: unknown): string | null => (typeof value === "object" || value === undefined ? null : String(value));

interface RelationProblem { readonly key: string | null; readonly message: string; readonly fix: string }

function needProblem({ key, needs, when }: Extract<Relation<string>, { kind: "requires" }>, value: Mapping): RelationProblem | null {
  const isAsked = Object.hasOwn(value, key) && (when === undefined || spelling(value[when.key]) === when.equals);
  if (!isAsked || Object.hasOwn(value, needs)) return null;
  return { key: needs, message: `\`${key}\` needs \`${needs}\`${when === undefined ? "" : ` when \`${when.key}\` is \`${when.equals}\``}.`, fix: `Add \`${needs}\`.` };
}

function relationProblem(relation: Relation<string>, value: Mapping): RelationProblem | null {
  if (relation.kind === "requires") return needProblem(relation, value);
  const keys = relation.kind === "one_of" ? relation.keys : [relation.key, relation.with];
  const count = keys.filter((key) => Object.hasOwn(value, key)).length;
  const names = keys.map((key) => `\`${key}\``).join(", ");
  if (relation.kind === "one_of") return count === 1 ? null : { key: null, message: `Exactly one of ${names} is needed.`, fix: `Write exactly one of ${names}.` };
  return count < 2 ? null : { key: relation.with, message: `${names} exclude each other.`, fix: "Remove one of the two keys." };
}

/** Applies schemas to the values of one document and reports every problem. */
export class Applier {
  readonly #report: Report;
  constructor(report: Report) {
    this.#report = report;
  }

  apply(def: Def, value: unknown, pointer: string): unknown {
    if (def.t === "object") return this.#object(def, value, pointer);
    if (def.t === "list") return Array.isArray(value) ? value.map((item: unknown, index) => this.apply(def.item, item, itemOf(pointer, index))) : this.#mistyped(pointer, "a list");
    if (def.t === "map") return isMapping(value) ? Object.fromEntries(Object.entries(value).map(([key, item]) => [key, this.apply(def.item, item, childOf(pointer, key))])) : this.#mistyped(pointer, "a mapping");
    const [fits, form] = scalarForm(def, value);
    return fits ? value : this.#mistyped(pointer, form);
  }

  #mistyped(pointer: string, form: string): void {
    this.#report("SYN5", pointer, `\`${pointer}\` must be ${form}.`, `Write ${form}.`);
  }

  #object(def: ObjectDef, value: unknown, pointer: string): unknown {
    if (!isMapping(value)) return this.#mistyped(pointer, "a mapping");
    for (const key of Object.keys(value)) {
      if (!def.fields.has(key)) this.#report("SYN3", childOf(pointer, key), `\`${key}\` is not a key of this place.`, `Remove the key, or write one of ${[...def.fields.keys()].join(", ")}.`);
    }
    const entries = [...def.fields].flatMap(([key, field]) => (Object.hasOwn(value, key) ? [[key, this.#field(field, value[key], childOf(pointer, key))]] : this.#absent(field, childOf(pointer, key))));
    for (const relation of def.relations) this.#relation(relation, value, pointer);
    return { ...Object.fromEntries(entries), $at: pointer };
  }

  #field(field: FieldDef, value: unknown, pointer: string): unknown {
    if (field.need !== "unsupported") return this.apply(field.def, value, pointer);
    return this.#report("SYN7", pointer, `\`${pointer}\` is not supported in v3.0.`, "Remove the key.");
  }

  #absent(field: FieldDef, pointer: string): [] {
    if (field.need === "required") this.#report("SYN4", pointer, `\`${pointer}\` is missing.`, `Add the key: ${field.def.doc}.`);
    return [];
  }

  #relation(relation: Relation<string>, value: Mapping, pointer: string): void {
    const problem = relationProblem(relation, value);
    if (problem !== null) this.#report("SYN6", problem.key === null ? pointer : childOf(pointer, problem.key), problem.message, problem.fix);
  }
}
