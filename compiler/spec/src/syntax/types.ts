export type KindId = 'product_roots' | 'directory_guide' | 'role_spec' | 'entity_spec' | 'state_spec' | 'access_spec'
  | 'invariant_spec' | 'action_spec' | 'query_spec' | 'usecase_spec' | 'data_table' | 'notification_spec' | 'job_spec'
  | 'auth_spec' | 'config_spec' | 'external_spec' | 'surface_spec' | 'guarantee_spec' | 'screen_spec' | 'chrome_spec'
  | 'ux_principles_spec' | 'design_token_spec'; // 22 kinds (R8)
export type ExprPositionName = 'guard' | 'when' | 'reads_when' | 'binding' | 'precondition' | 'query_filter' | 'index_where' | 'formal';

export interface Schema<T> { readonly __out?: T }
export type Infer<S> = S extends Schema<infer T> ? T : never;
export interface Optional<T> { readonly __opt?: T }
/** What it means that a key is left out: `strict` = forbidden, empty or bounded; `neutral` = the key touches neither safety, authority nor quantity. */
export type Omission = 'strict' | 'neutral';
export type ObjectOf<F> = { readonly [K in keyof F as F[K] extends Optional<unknown> ? never : K]: Infer<F[K]> }
  & { readonly [K in keyof F as F[K] extends Optional<unknown> ? K : never]?: F[K] extends Optional<infer T> ? T : never } & { readonly $at: string };
export type Relation<K extends string> =
  | { readonly kind: 'requires'; readonly key: K; readonly needs: K; readonly when?: { readonly key: K; readonly equals: string } }
  | { readonly kind: 'excludes'; readonly key: K; readonly with: K }
  | { readonly kind: 'one_of'; readonly keys: readonly K[] };

export interface KindSchema<K extends KindId> { readonly id: K; readonly docType: string; readonly body: Schema<unknown>; readonly standard: string }
export interface KeyInfo { readonly path: string; readonly type: string; readonly required: boolean; readonly doc: string; readonly omitted?: Omission; readonly expr?: ExprPositionName; readonly unsupported?: 'v3.1' }
