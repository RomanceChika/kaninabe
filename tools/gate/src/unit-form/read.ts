import { textError } from "./text.ts";
import { readTree } from "./tree.ts";
import type { Tree } from "./tree.ts";
import { FORMS, isKeyPath } from "./schema.ts";
import type { Field, FormName, Key } from "./schema.ts";

/** A value that fits its field. The numbers stay the digits they were written as. */
export type Value = string | readonly Value[] | { readonly [key: string]: Value };

/** The id of a unit: up to three characters, then a number with its letters, one capital letter, or two or three small ones; after a number, one more such part or one word. */
const ID = /^[A-Z][A-Z0-9]{0,2}-(?:[A-Z]|[a-z]{2,3}|[A-Z]?[0-9]{1,4}(?:[a-z][0-9]?[a-z]?)?(?:-(?:[A-Z]?[0-9]{1,4}|[A-Z]|[a-z]{2,8}))?)$/;
const ISSUE = /^[1-9][0-9]{0,5}$/;
/** One part of a path: `**`, or a name with at most one `*`. A part is matched alone, so no path takes long to read. */
const PART = /^(?:\*\*|[A-Za-z0-9._][A-Za-z0-9._-]*(?:\*[A-Za-z0-9._-]*)?|\*[A-Za-z0-9._-]*)$/;
const SECTION = /^[0-9]{1,2}(?:\.[0-9]{1,2}){0,3}$/;
const PATH_MOST = 160;
const NAME_MOST = 60;
/** The most characters of the goals and the stops of a brief together: more is a procedure, an example or a reason, whatever the characters are. */
const TEXT_MOST = 240;

const partFits = (part: string): boolean => part !== "." && part !== ".." && part.length <= NAME_MOST && PART.test(part);

const pathError = (text: string): string | undefined => {
  const [path = "", section, ...more] = text.split("#");
  const parts = path.replace(/\/$/, "").split("/");
  const fits = text.length <= PATH_MOST && more.length === 0 && (section === undefined || SECTION.test(section)) && !String(parts[0]).includes("*") && parts.every(partFits) && parts.filter((part) => part === "**").length <= 2;
  return fits ? undefined : "not a path";
};

const scalarError = (field: Exclude<Field, { is: "map" | "list" }>, text: string): string | undefined => {
  switch (field.is) {
    case "version":
      return text === "1" ? undefined : "not the version 1";
    case "id":
      return ID.test(text) ? undefined : "not the id of a unit";
    case "issue":
      return ISSUE.test(text) ? undefined : "not the number of an issue";
    case "path":
      return pathError(text);
    case "key":
      return isKeyPath("brief", text) || isKeyPath("plan", text) ? undefined : "not a place of a brief or a plan";
    case "text":
      return textError(text, field.max);
    case "word":
      return field.of.includes(text) ? undefined : "not in the list of the values";
  }
};

const mapErrors = (keys: readonly Key[], tree: ReadonlyMap<string, Tree>, at: string): string[] => {
  const under = (name: string): string => (at === "" ? name : `${at}.${name}`);
  const unknown = [...tree.keys()].filter((name) => !keys.some((key) => key.name === name));
  return [
    ...(unknown.length === 0 ? [] : [`${at === "" ? "(top)" : at}: ${unknown.length} unknown key(s)`]),
    ...keys.flatMap((key) => {
      const value = tree.get(key.name);
      if (value === undefined) return key.optional === true ? [] : [`${under(key.name)}: missing`];
      return errorsOf(key.field, value, under(key.name));
    }),
  ];
};

const listErrors = (field: Extract<Field, { is: "list" }>, items: readonly Tree[], at: string): string[] => {
  const { least, most } = field;
  const written = items.map((item) => JSON.stringify(plain(item)));
  return [
    ...(items.length < least || items.length > most ? [`${at}: ${items.length} entries, ${least} to ${most}`] : []),
    ...(new Set(written).size === written.length ? [] : [`${at}: the same entry twice`]),
    ...items.flatMap((item, i) => errorsOf(field.of, item, `${at}[${i}]`)),
  ];
};

const errorsOf = (field: Field, tree: Tree, at: string): string[] => {
  if (field.is === "map") return tree instanceof Map ? mapErrors(field.keys, tree, at) : [`${at}: not a map`];
  if (field.is === "list") return Array.isArray(tree) ? listErrors(field, tree, at) : [`${at}: not a list`];
  if (typeof tree !== "string") return [`${at}: not a value of one line`];
  const error = scalarError(field, tree);
  return error === undefined ? [] : [`${at}: ${error}`];
};

const plain = (tree: Tree): Value => {
  if (typeof tree === "string") return tree;
  return tree instanceof Map ? Object.fromEntries([...tree].map(([key, value]) => [key, plain(value)])) : [...tree.values()].map((item) => plain(item));
};

/** The one written form of a value that fits its field, without its first indent. */
const render = (field: Field, value: Value, indent: string): string => {
  if (typeof value === "string" || (field.is !== "list" && field.is !== "map")) return ` ${String(value)}\n`;
  if (field.is === "list") {
    const items: readonly Value[] = Object.values(value);
    if (items.length === 0) return " []\n";
    return `\n${items.map((item) => `${indent}- ${field.of.is === "map" ? render(field.of, item, `${indent}  `).slice(1 + indent.length + 2) : render(field.of, item, "").slice(1)}`).join("")}`;
  }
  return `\n${field.keys.flatMap((key) => {
    const own: Value | undefined = Object.entries(value).find(([name]) => name === key.name)?.[1];
    return own === undefined ? [] : [`${indent}${key.name}:${render(key.field, own, `${indent}  `)}`];
  }).join("")}`;
};

export type Read = { readonly value: Value } | { readonly errors: readonly string[] };

/** Reads a file of one of the forms. It is of the form when it has every key and no other, and is, byte for byte, what its values are written as. */
export const readForm = (name: FormName, text: string): Read => {
  const read = readTree(text);
  if ("refused" in read) return { errors: [read.refused] };
  const field: Field = { is: "map", keys: FORMS[name] };
  const errors = errorsOf(field, read.tree, "");
  if (errors.length > 0) return { errors };
  const value = plain(read.tree);
  const { length } = Object.entries(value).flatMap(([key, own]) => (key === "goal" || key === "stops" ? Object.values(own) : [])).join("");
  if (length > TEXT_MOST) return { errors: [`(top): ${length} characters of text, at most ${TEXT_MOST}`] };
  return render(field, value, "").slice(1) === text ? { value } : { errors: ["(top): not in the written form (the order of the keys, the spaces)"] };
};

/** Whether a file holds something at the place of a key such as `scope.touches[2]`; a file that is not of its form holds nothing. */
export const holdsAt = (name: "brief" | "plan", text: string, at: string): boolean => {
  const read = readForm(name, text);
  if ("errors" in read || !isKeyPath(name, at)) return false;
  const steps = [...at.matchAll(/[a-z_]+|[0-9]+/g)].map(([step]) => step);
  return Object.keys(steps.reduce<Value | undefined>((value, step) => (value === undefined || typeof value === "string" ? undefined : Object.entries(value).find(([key]) => key === step)?.[1]), read.value) ?? "").length > 0;
};
