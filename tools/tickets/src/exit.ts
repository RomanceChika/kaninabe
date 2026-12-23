/** What a run found and what it could not do: a finding is red (1), a part that could not run is 2, and 2 wins when both happen. */
export interface Tally {
  readonly findings: number;
  readonly failures: number;
}

export const exitOf = (tally: Tally): number => {
  if (tally.failures > 0) return 2;
  return tally.findings > 0 ? 1 : 0;
};
