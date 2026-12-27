import type { SourceLoc } from "@kaninabe/base/findings";

/** One declared name. */
export interface DeclaredName {
  readonly key: string;
  readonly file: string;
  readonly explicit: boolean;
  readonly at: SourceLoc;
}

/** The names are a list: a second declaration of one key is seen, and does not replace the first. */
export interface NamingStrategy {
  readonly kind: "declared";
  readonly names: readonly DeclaredName[];
}

export function declaredNames(table: { readonly names: readonly DeclaredName[] }): NamingStrategy {
  return { kind: "declared", names: table.names };
}

const NAME = /^\d{14}_[a-z0-9_]+\.sql$/u;
export const isMigrationName = (file: string): boolean => NAME.test(file);

/** A tool that applies migrations knows a file by its number alone. The name of a file written by hand can have any other sign after it. */
export const numberOf = (file: string): bigint => BigInt(file.replace(/\D.*$/su, ""));

/** Some tools take the files in the order of the names, some in the order of the numbers. After is after in either: the two differ where a number written by hand has other than 14 digits. */
export const isAfter = (file: string, other: string): boolean => file > other || numberOf(file) > numberOf(other);
