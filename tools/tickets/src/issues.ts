import type { Issue, Listing } from "./ports.ts";

/** The issues of a unit, open and closed together: the ones that carry its `unit:` label (the label alone says whose issue it is). */
export const issuesOf = (issues: readonly Issue[], id: string): Issue[] => issues.filter((issue) => issue.labels.includes(`unit:${id}`));

export const numbers = (issues: readonly Issue[]): string => issues.map((issue) => `#${String(issue.number)}`).join(" ");

/** Why a listing that is not ok stops the run. */
export const whyNotListed = (listing: Exclude<Listing, { status: "ok" }>): string =>
  listing.status === "unauthenticated" ? "the service says there is no authentication" : "cannot read the issues";
