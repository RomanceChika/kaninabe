export const childOf = (pointer: string, key: string): string => (pointer === "" ? key : `${pointer}.${key}`);
export const itemOf = (pointer: string, index: number): string => `${pointer}[${String(index)}]`;

/** The pointer of a child of a node that `parseWith` gave. */
export function at(node: { readonly $at: string }, key?: string, index?: number): string {
  const base = key === undefined ? node.$at : childOf(node.$at, key);
  return index === undefined ? base : itemOf(base, index);
}
