export interface Finding {
  /** `Infinity` for a finding of no section. */
  readonly section: number;
  /** The path of the entry, for a finding of no section. */
  readonly entry?: string;
  readonly name: string;
  readonly text: string;
}

const compare = (a: string, b: string): number => Number(a > b) - Number(a < b);

const bySection = (a: Finding, b: Finding): number => Number(a.section > b.section) - Number(a.section < b.section);

/** By the number of the section, then by the name in code unit order; the findings of no section last, by entry and name. */
export const inOrder = (findings: readonly Finding[]): Finding[] =>
  [...findings].sort((a, b) => bySection(a, b) || compare(a.entry ?? "", b.entry ?? "") || compare(a.name, b.name));
