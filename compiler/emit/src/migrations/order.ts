import type { SchemaObject } from "@kaninabe/base/artifact";

const isClosing = ({ objectKind }: SchemaObject): boolean => objectKind === "acl_sweep";

/** An object stands after what it depends on, and the closing privileges stand after everything. The given order decides between the rest. */
export function inOrder(objects: readonly SchemaObject[]): readonly SchemaObject[] {
  const waiting = new Set(objects);
  const out: SchemaObject[] = [];
  const twice = objects.find(({ id }, index) => objects.findIndex((other) => other.id === id) < index);
  if (twice !== undefined) throw new Error(`${twice.id} is made twice`);
  const ids = new Set(objects.map(({ id }) => id));
  const isReady = (object: SchemaObject): boolean => (isClosing(object) ? waiting.size === 1 : object.dependsOn.every((id) => id === object.id || !ids.has(id)));
  while (waiting.size > 0) {
    const next = [...waiting].find(isReady);
    if (next === undefined) throw new Error(`these objects wait for each other: ${[...waiting].map(({ id }) => id).join(", ")}`);
    waiting.delete(next);
    ids.delete(next.id);
    out.push(next);
  }
  return out;
}

/** What only a defect of the compiler can give. No spec can be corrected, so this is no finding. The names are not known here: one id in two files is told later. */
export function assertWhole(objects: readonly SchemaObject[]): void {
  const broken = objects.find(({ id }) => /[\n\r]/u.test(id));
  if (broken !== undefined) throw new Error(`an id of more than one line: ${JSON.stringify(broken.id)}`);
  const closing = objects.filter(isClosing).length;
  if (objects.length > 0 && closing !== 1) throw new Error(`one object closes the privileges, and there are ${closing}`);
  inOrder(objects.filter(({ id }, index) => objects.findIndex((other) => other.id === id) === index));
}
