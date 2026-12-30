/** What the maker of a pull request has checked before a round is asked for. */
export type ReadyItem = "same-words" | "inputs" | "mutants" | "read";

/** The paths of a row and the items that a change of one of them needs. */
export interface ReadyRow {
  readonly globs: readonly string[];
  readonly items: readonly ReadyItem[];
}

/** The first row that a path matches decides. */
export const readyRows: readonly ReadyRow[] = [
  { globs: ["**/__tests__/**", "tests/**", "**/fixtures/**", "docs/specs/**"], items: ["same-words", "inputs", "mutants", "read"] },
  { globs: ["**/*.md", "plan/pbis.yaml", "arch/v3/design-files.sha256"], items: ["same-words", "read"] },
];

/** What a path without a row needs: a path that nobody thought of needs everything. */
export const otherItems: readonly ReadyItem[] = ["same-words", "inputs", "mutants", "read"];

/** What a `carry` needs, whatever its paths are: `gate carry` shows that its content is the content of before. */
export const carryItems: readonly ReadyItem[] = ["read"];

/** What the round of the tests needs; every other round of a pull request needs all that its paths need. */
export const basisItems: readonly ReadyItem[] = ["inputs", "mutants"];

/** The reasons for an entry that found nothing: it only removes, it only changes values without a condition, it changes nothing that runs. */
export const zeroWords = ["only-removes", "only-values", "no-behavior"] as const;

/** The units that had asked for a round before this rule was there. No row is added after that. */
export const notAsked: readonly { readonly unit: string; readonly why: string }[] = [
  { unit: "ST-69", why: "its open pull request holds rounds of before" },
  { unit: "ST-133", why: "its open pull request holds rounds of before" },
  { unit: "ST-216", why: "its closed pull request holds rounds of before, and is opened again" },
  { unit: "ST-223", why: "its open pull request holds rounds of before" },
  { unit: "ST-229", why: "its open pull request holds rounds of before" },
  { unit: "ST-246", why: "its open pull request holds rounds of before" },
  { unit: "ST-252", why: "its open pull request holds rounds of before" },
  { unit: "ST-260", why: "it adds this rule, so its record is read by the schema of before" },
];
