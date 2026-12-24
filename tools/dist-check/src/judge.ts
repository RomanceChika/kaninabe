import type { GateData } from "../../shared/src/schemas.ts";

export type Route = GateData["routes"][number];

/** What running one route showed: it was served, or why it was not. */
export type Result = { readonly served: true } | { readonly served: false; readonly why: string };

export interface Ran {
  readonly route: Route;
  readonly result: Result;
}

export const label = (route: Route): string => `route ${route.command} (target ${route.target}, since ${route.since})`;

/** The routes that are not served though their stage has come, and the routes that are served before their stage. */
export const servedFindings = (ran: readonly Ran[], stage: number): string[] =>
  ran.flatMap(({ route, result }) => {
    if (route.since <= stage && !result.served) return [`${label(route)} is not served at stage ${stage}: ${result.why}`];
    if (route.since > stage && result.served) return [`${label(route)} is served at stage ${stage}, before its stage`];
    return [];
  });

/** The finding for a link of the tree that does not point to a file of the tree. */
export const linkFinding = (link: string): string => `the tree has a link that does not point to a file of the tree, so the routes cannot be held to it: ${link}`;
