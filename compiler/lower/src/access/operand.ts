import type { SourceLoc } from "@kaninabe/base/findings";
import type { namer, Operand } from "@kaninabe/plan";
import type { Aggregate, ResolvedPath } from "@kaninabe/spec/model";

export type Name = ReturnType<typeof namer>;

/** What a path of the spec is in SQL. Every root has its own case: a root that is new to the type does not compile here, and one that no type knows throws. None is ever read as a column for want of a better answer. */
export function operandOf(path: ResolvedPath, name: Name, at: SourceLoc): Operand {
  switch (path.root) {
    case "now":
      return { k: "now" };
    case "actor":
      return path.field === "id" ? { k: "actor_id" } : { k: "column", row: "actor", column: name(path.field.name, at) };
    case "row":
      if (path.hops.length > 0) throw new Error(`the path to ${path.field.name} goes over a reference, which access does not lower yet`);
      return { k: "column", row: "target", column: name(path.field.name, at) };
    default:
      return unknownRoot(path);
  }
}

/** The two rows that a condition may read. */
export interface Rows { readonly target: Aggregate; readonly actor: Aggregate | null }

/** Stops at a part that is not in its place. Two parts may have one name, so a part is known by itself and never by its name: by name, a condition would read the column of another aggregate. */
export function checkHeld<T extends { readonly name: string } | { readonly id: string }>(all: readonly T[], one: T, where: string): void {
  if (!all.includes(one)) throw new Error(`${where} does not hold the ${"id" in one ? one.id : one.name} that is named here`);
}

/** The value of a path in a condition: `operandOf`, for a field that its row has. */
export function operandIn({ target, actor }: Rows, path: ResolvedPath, name: Name, at: SourceLoc): Operand {
  const operand = operandOf(path, name, at);
  if (path.root === "row") checkHeld(target.entity.fields, path.field, target.name);
  if (path.root === "actor" && path.field !== "id") checkHeld(actor?.entity.fields ?? [], path.field, "the row of the actor");
  return operand;
}

function unknownRoot(path: never): never {
  throw new Error(`access knows no path of this kind: ${JSON.stringify(Reflect.get(Object(path), "root"))}`);
}
