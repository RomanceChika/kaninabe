import type { SubjectRef } from "@kaninabe/base/findings";
import type { HttpEntry, RouteClasses } from "@kaninabe/contract/plan";
import type { OperationId, QName } from "./types.ts";

export interface CatalogPlan {
  // The members for jobs, notifications, config, auth, external, labels, tokens and lint facts enter with the PR that lowers them. An empty stand-in would read as "the product has none".
  readonly routeClasses: RouteClasses; readonly httpEntries: readonly HttpEntry[];                             // every declared HTTP entry: job endpoints, inbound, auth callback / start / logout
  readonly inbound: readonly InboundDecl[];
  readonly docs: DocFacts;                                                                   // R53: what emit/docs prints that no other plan holds
  readonly unsupported: readonly { readonly subject: SubjectRef; readonly feature: 'user_sync' | 'jobs_worker' | 'send_limit' | 'ui_parts' }[];     // each also a LoweringProblem class 'unsupported' (R37)
}
export interface DocFacts { readonly documents: readonly { readonly path: string; readonly blocks: readonly { readonly marker: string; readonly facts: readonly DocFact[] }[] }[] }
export type DocFact = { readonly t: 'row'; readonly cells: readonly string[] } | { readonly t: 'edge'; readonly from: string; readonly to: string; readonly label: string } | { readonly t: 'text'; readonly text: string };
export interface InboundDecl { readonly integration: string; readonly signature: 'hmac_sha256' | 'none'; readonly signatureKey: string | null; readonly maxBodyBytes: number;
  readonly eventIdTable: QName; readonly onConflict: 'ignore' | 'refuse'; readonly emits: readonly OperationId[] }
