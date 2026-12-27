import type { ObjectId, SchemaObjectKind } from "./types.ts";

// Names, and types such as `timestamp with time zone[]`. No line break and no ":", so an id is one line, and two different pairs never share an id.
const isKey = (key: string): boolean => /^[a-z0-9_.,()[\]]+( [a-z0-9_.,()[\]]+)*$/.test(key);

function branded<B extends string>(text: string): B;
function branded(text: string): string {
  return text;
}

/** The compiler makes the key from checked names, so a key of another form is an error of the compiler: it throws. */
export function objectId(kind: SchemaObjectKind, key: string): ObjectId {
  if (!isKey(key)) throw new Error(`not the key of a schema object: ${JSON.stringify(key)}`);
  return branded<ObjectId>(`${kind}:${key}`);
}
