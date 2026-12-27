import { fixedIdent } from "./names.ts";
import type { FunctionKey, MadeFunction, PgElement, PgType, PlatformRoleSlot, QName, SpecIds } from "./types.ts";

const typeKey = (type: PgType): string => {
  if (typeof type === "string") return type;
  if ("array" in type) return `${typeKey(type.array)}[]`;
  return "rowOf" in type ? `${type.rowOf.schema}.${type.rowOf.name}` : type.range;
};

function branded<B extends string>(text: string): B;
function branded(text: string): string {
  return text;
}
/** The id of a thing of the spec, as a plan holds it. The kind decides the type, so a caller cannot ask for a type that is also a name. Nothing is checked here: the reader of the spec has done that. */
export function idOf<K extends keyof SpecIds>(_kind: K, text: string): SpecIds[K] {
  return branded<SpecIds[K]>(text);
}

/** The name with its types, as PostgreSQL tells two functions apart. */
export function functionKey(name: QName, args: readonly PgType[]): FunctionKey {
  return branded<FunctionKey>(`${name.schema}.${name.name}(${args.map(typeKey).join(",")})`);
}

const copied = (name: QName): QName => Object.freeze({ schema: name.schema, name: name.name });
const copiedElement = (type: PgElement): PgElement => {
  if (typeof type === "string") return type;
  return Object.freeze("rowOf" in type ? { rowOf: copied(type.rowOf) } : { range: type.range });
};
const copiedType = (type: PgType): PgType => (typeof type === "object" && "array" in type ? Object.freeze({ array: copiedElement(type.array) }) : copiedElement(type));

/** What it returns shares nothing with what it was given, so the key stays the key of the arguments. */
export function madeFunction(name: QName, args: readonly PgType[], executors: readonly PlatformRoleSlot[]): MadeFunction {
  return Object.freeze({ key: functionKey(name, args), name: copied(name), args: Object.freeze(args.map(copiedType)), executors: Object.freeze([...executors]) });
}

const inBase = (name: string): QName => ({ schema: "base", name: fixedIdent(name) });

/** Tells the time to every function that needs it. Only the owner may call it. */
export const CLOCK: MadeFunction = madeFunction(inBase("clock"), [], []);
/** Raises the refusal of an operation. Only the owner may call it, and the functions of the operations run as the owner. */
export const REFUSE_OPERATION: MadeFunction = madeFunction(inBase("refuse_operation"), ["text", "text", "text"], []);
/** Raises the refusal of a list. A list with `via: 'rls'` runs under the rights of its reader, so a reader must be able to run this too. It tells nothing. */
export const REFUSE_READER: MadeFunction = madeFunction(inBase("refuse_reader"), ["text"], ["authenticated"]);
