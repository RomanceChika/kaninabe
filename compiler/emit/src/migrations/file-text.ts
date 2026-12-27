import type { SchemaObject } from "@kaninabe/base/artifact";
import { inOrder } from "./order.ts";

const MARK = "-- Generated from the specs. Do not edit: change the spec and generate again.";
const OBJECT = "-- object ";

/** With these the text does not depend on the connection: a body is read when it is made, a backslash in a plain literal is a backslash, and a name without its schema is found nowhere. */
const SETTINGS = ["set check_function_bodies = on;", "set standard_conforming_strings = on;", "set search_path = '';"];

/** The ids stand in the head, before the first statement: a body or a literal below cannot add one. */
export function fileText(objects: readonly SchemaObject[]): string {
  const ordered = inOrder(objects);
  return [MARK, ...ordered.map(({ id }) => `${OBJECT}${id}`), "", ...SETTINGS, ...ordered.map(({ sql }) => `\n${sql}`), ""].join("\n");
}

export function objectsOf(text: string): readonly string[] {
  const [mark, ...lines] = text.split("\n");
  if (mark !== MARK) return [];
  const end = [...lines, ""].findIndex((line) => !line.startsWith(OBJECT));
  return lines.slice(0, end).map((line) => line.slice(OBJECT.length));
}
