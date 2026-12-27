import type { SchemaObject, WorkingMigrations } from "@kaninabe/base/artifact";
import type { Finding } from "@kaninabe/base/findings";
import { isAfter, isMigrationName, numberOf, type DeclaredName } from "./names.ts";
import { report } from "./report.ts";

export interface Placed {
  readonly object: SchemaObject;
  readonly name: DeclaredName;
}

const keyOf = ({ objectKind, group }: SchemaObject): string => `${objectKind}:${group}`;

export function placeObjects(objects: readonly SchemaObject[], names: readonly DeclaredName[]): { readonly placed: readonly Placed[]; readonly findings: readonly Finding[] } {
  const made = new Set(objects.map(keyOf));
  const findings: Finding[] = names.flatMap(({ key, file, explicit, at }, index) => [
    ...(isMigrationName(file) ? [] : [report("MG1", { file, at, message: `${JSON.stringify(file)} is not a name of a migration.`, fix: "Declare 14 digits, `_`, a word of `a-z`, `0-9` and `_`, and `.sql`." })]),
    ...(names.findIndex((other) => other.key === key) < index ? [report("MG6", { file, at, message: `${key} has a second migration name.`, fix: "Declare one name for it." })] : []),
    ...(explicit && !made.has(key) ? [report("MG8", { file, at, message: `A migration name is declared for ${key}, and nothing of that name is made.`, fix: "Correct the name, or remove the declaration." })] : []),
  ]);
  const placed = objects.flatMap((object): Placed[] => {
    const name = names.find(({ key }) => key === keyOf(object));
    return name === undefined ? [] : [{ object, name }];
  });
  const nameless = [...made].filter((key) => !names.some((name) => name.key === key));
  findings.push(...nameless.map((key) => {
    const at = objects.find((object) => keyOf(object) === key)?.provenance[0] ?? { file: "product.md" };
    return report("MG1", { file: at.file, at, message: `No migration name is declared for ${key}.`, fix: "Declare the name of its migration file." });
  }));
  return { placed, findings };
}

interface Need {
  readonly from: string;
  readonly to: string;
}
/** The files that a file needs, directly or through others. */
function neededBy(file: string, needs: readonly Need[]): ReadonlySet<string> {
  const reached = new Set([file]);
  for (const from of reached) for (const need of needs) if (need.from === from) reached.add(need.to);
  return reached;
}

/** The order of the names is the order in which a database gets the files. */
function checkDependencies(placed: readonly Placed[]): readonly Finding[] {
  const nameOf = new Map(placed.map(({ object, name }) => [object.id, name]));
  const needs = placed.flatMap(({ object, name }) => object.dependsOn.flatMap((needed): Need[] => {
    const other = nameOf.get(needed);
    return other === undefined ? [] : [{ from: name.file, to: other.file }];
  }));
  return placed.flatMap(({ object, name: { file, at } }) => object.dependsOn.flatMap((needed): Finding[] => {
    const other = nameOf.get(needed);
    if (other === undefined) return [report("MG7", { file, at, message: `${object.id} needs ${needed}, which nothing makes.`, fix: "Declare what is missing." })];
    if (other.file <= file) return [];
    const isCircle = neededBy(other.file, needs).has(file);
    return [report("MG2", {
      file,
      at,
      message: `${object.id} needs ${needed}, which the later ${other.file} makes${isCircle ? ", and that file needs this one" : ""}.`,
      fix: isCircle ? "No order of the two files is right: declare one name for both." : "Declare a later name for this file.",
    })];
  }));
}

export function checkOrder(placed: readonly Placed[], working: WorkingMigrations): readonly Finding[] {
  const byHand = working.files.filter(({ generated }) => !generated).map(({ name }) => name);
  const files = new Map(placed.map(({ name }) => [name.file, name]));
  const closing = placed.find(({ object }) => object.objectKind === "acl_sweep")?.name.file;
  const withNumberOf = (file: string, others: readonly string[]): readonly string[] => others.filter((other) => numberOf(other) === numberOf(file));
  const ofOneNumber = ({ file, at }: DeclaredName): readonly Finding[] => [
    ...withNumberOf(file, [...files.keys()].filter((other) => other !== file)).map((other) =>
      report("MG2", { file, at, message: `${other} has the same number, and a tool that applies migrations can know a file by its number alone.`, fix: "Declare a name with another number." })),
    // The generated files keep their names: a file that lost its first line would else be left beside a new one.
    ...withNumberOf(file, byHand).map((other) =>
      report("MG2", { file, at, message: `${other} has this number, and is not a generated file: it was written by hand, or its first line or its line ends were changed.`, fix: "Take it away, or give the file written by hand another number." })),
  ];
  const again = placed.flatMap(({ object, name: { file, at } }) => placed.filter((other) => other.object.id === object.id && other.name.file < file).map((other) =>
    report("MG10", { file, at, message: `${object.id} is made by ${other.name.file}, and this later file makes it again.`, fix: "Declare it once." })));
  // With one object in two files the place of what needs it is not known.
  if (again.length > 0) return again;
  return [
    ...checkDependencies(placed),
    ...[...files.keys(), ...byHand].filter((file) => closing !== undefined && isAfter(file, closing)).map((file) =>
      report("MG2", { file, at: files.get(file)?.at, message: `This migration comes after ${closing}, which closes the privileges.`, fix: "Declare a later name for the closing migration." })),
    ...[...files.values()].flatMap(ofOneNumber),
  ];
}
