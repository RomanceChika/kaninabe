import type { SourceLoc } from "../findings/index.ts";
export type RelPath = string & { readonly __rel: never }; // relative to the product root, "/" separated, no "..", no leading "/"
export interface FileTree {                                                        // immutable snapshot; synchronous (section 0)
  list(dir: RelPath): readonly RelPath[];                                                   // files under dir, recursive, sorted by code unit; [] when dir is missing
  read(file: RelPath): string | null;                                              // null when the file is missing
  has(file: RelPath): boolean;
  readonly unreadable: readonly { readonly path: RelPath; readonly reason: string }[];                                 // a directory or file the shell could not read: consumers must report it, never treat it as empty
}
export interface TreeSource { snapshot(globs: readonly string[]): Promise<FileTree> }
export interface PlannedWrite { readonly path: RelPath; readonly content: string | null } // [data] null = delete
export type WriteRefusalReason = 'outside_writable_tree' | 'applied_migration' | 'hand_file' | 'symlink' | 'not_generated_header';
export interface WriteRefusal { readonly path: RelPath; readonly reason: WriteRefusalReason } // [data]
export interface WritePort { commit(writes: readonly PlannedWrite[], writableTrees: readonly RelPath[]): Promise<{ readonly written: readonly RelPath[]; readonly refused: readonly WriteRefusal[] }> }
export interface WorkingMigrations { readonly files: readonly { readonly name: string; readonly generated: boolean; readonly sha256: string; readonly objects: readonly string[] }[] } // [data] objects: ids of the schema objects a generated file holds; the migration directory of the working tree; here (not in emit/migrations) because `pipeline` names it in `Slices` and may not import `emit`; cli/registry maps evidence.RepoFacts.migrations into it
export type BaseRevision =                                                         // [data] the migration directory at the base revision that the caller names (R36, F15)
  | { readonly state: 'available'; readonly ref: string; readonly files: readonly { readonly name: string; readonly sha256: string }[] }
  | { readonly state: 'unavailable'; readonly reason: string }; // an error for `check:migrations`, never a skip
export interface HistoryPort { migrationsAt(baseRef: string, dir: RelPath): Promise<BaseRevision> }
export type OutputRole =                                                           // closed for v3.0; a new role is a contract PR. No UI role (R37)
  | 'domain-data'        // TypeScript data modules: zod, transition tables, plan set, catalogs, labels, test ids, db types
  | 'test-data'          // worlds, cases, expectations
  | 'test-instance'      // one generated instance file per suite
  | 'migration'          // one migration file; key = the declared file name
  | 'server-action' | 'composition-root' | 'http-entry' | 'request-gate' | 'defense-config' | 'host-config-test';
export interface FileArtifact { readonly kind: 'file'; readonly role: OutputRole; readonly key: string; readonly text: string; readonly emitter: string } // [data] addressed by (role, key); no path (R18)
export interface BlockArtifact { readonly kind: 'block'; readonly doc: RelPath; readonly marker: string; readonly text: string; readonly emitter: string } // [data] body of a spec document only; never front matter (R25)
export type ObjectId = string & { readonly __object: never }; // 'table:base.loans', 'function:exposed.create_loan(uuid,jsonb)', 'acl:closing'
export type SchemaObjectKind = 'schema' | 'table' | 'constraint' | 'index' | 'sequence' | 'trigger' | 'function' | 'policy_set' | 'view' | 'acl' | 'acl_sweep' | 'exposure';
export interface SchemaObject {                                                    // [data]
  readonly kind: 'schema-object'; readonly id: ObjectId; readonly objectKind: SchemaObjectKind;
  readonly group: string;                         // owner for file grouping: a table name, a function name, 'system'
  readonly sql: string;                           // runs once. An object that takes a name is made with a plain `create`: a taken name stops the migration. No file name, date or version
  readonly reapply: 'create';                     // the one value of the first slice. A kind that takes no name (`acl`, `acl_sweep`, `exposure`) runs once too
  readonly dependsOn: readonly ObjectId[];
  readonly supersedes: readonly { readonly pattern: 'same_name_other_signature'; readonly schema: string; readonly name: string }[];
  readonly provenance: readonly SourceLoc[]; readonly sha256: string; readonly emitter: string;
}
export type Artifact = FileArtifact | BlockArtifact | SchemaObject;
export type OutputClaim =                                                          // [data] what an emitter row may produce
  | { readonly form: 'file'; readonly role: OutputRole; readonly keyPattern: string }                         // keyPattern: literal or one trailing "*"
  | { readonly form: 'block'; readonly marker: string }
  | { readonly form: 'schema'; readonly objectKinds: readonly SchemaObjectKind[] };
