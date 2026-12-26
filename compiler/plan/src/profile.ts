import type { PlatformRoleSlot, SchemaSlot } from "./types.ts";

/** Where the platform keeps the id of the person who asks: a claim in a setting that holds JSON. It is data and no SQL, so no text of a platform goes into a statement. */
export interface ActorIdSource { readonly setting: string; readonly claim: string }

export interface SqlFragment { readonly sql: string } // platform-supplied expression; every name inside is schema-qualified (target promise)
export type FunctionCreator = { readonly role: string; readonly handling: 'migration' } | { readonly role: string; readonly handling: 'external'; readonly reason: string };
export interface PlatformProfile {                                                 // [data] no optional bag: every field is required
  readonly id: string;
  readonly schemas: Readonly<Record<SchemaSlot, string>>;
  readonly roles: Readonly<Record<PlatformRoleSlot, string>>;
  /** Owns every table and function. It cannot log in, nobody is a member of it but who stands in `roleMembers`, and row level security holds for it too. */
  readonly objectOwner: string;
  /** Who is a member of one of these roles because the platform made it so, each with the reason. Every other member stops the install: whoever is a member of the privileged role may call what trusts the id of the actor. */
  readonly roleMembers: readonly { readonly member: string; readonly of: string; readonly reason: string }[];
  /** Whether the privileged role passes row level security. A platform may give it that and leave no choice: it may then read every table it has `select` on, and still write none. */
  readonly privilegedBypassesRowSecurity: boolean;
  readonly actorId: ActorIdSource;                // current actor id inside RLS
  readonly sessionAliveExpr: SqlFragment | null;  // true while the login session is alive (restrictive policy). null: the platform knows no sessions. A policy for it is not lowered yet
  readonly sessionClaimsPath: readonly string[];
  readonly exposure: { readonly kind: 'sql-is-api'; readonly schemasSetting: string; readonly reloadStatements: readonly string[]; readonly otherApiExtensions: readonly string[] } | { readonly kind: 'unsupported'; readonly reason: string };
  readonly functionCreators: readonly FunctionCreator[];
  readonly privilegedGrants: readonly ['select'];  // on tables: the facts and the actor's row. Every write goes through a function
  readonly sessionToken: { readonly format: string; readonly issuer: string; readonly algorithm: string; readonly scope: string } | null;
  readonly testBootstrap: SqlFragment;            // roles and auth stand-ins for a stock PostgreSQL (testkit DisposableDb); includes a session_alive stand-in read from a request setting
}
