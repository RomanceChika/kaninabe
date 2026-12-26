// The entry `./plan` of `contract`: the declarations of arch/v3/interfaces.md 4.1 that are not marked [frame], with `readonly` added (K1).
// Values are written as the book writes them and are frozen at the end of the file.

export const PLAN_VERSION = 2 as const;                                            // rises as kinds arrive (R38). Lock file: plan-shape.json

// ---- vocabulary: words the SQL writes and TypeScript reads ----
export const REFUSAL_KINDS = ['forbidden', 'guard', 'conflict'] as const;
export type RefusalKind = (typeof REFUSAL_KINDS)[number];
export const REFUSALS = {
  forbidden: { code: 'UC403', prefix: 'usecase_forbidden:', engineReasons: ['role_forbidden'] },
  guard:     { code: 'UC412', prefix: 'usecase_guard:',     engineReasons: ['guard_unsatisfied', 'guard_unknown'] },
  conflict:  { code: 'UC409', prefix: 'usecase_conflict:',  engineReasons: ['invalid_from', 'unknown_event'] },
} as const;
export type EngineReason = (typeof REFUSALS)[RefusalKind]['engineReasons'][number];
export function refusalKindOfReason(reason: EngineReason): RefusalKind {
  const found = REFUSAL_KINDS.find((kind) => REFUSALS[kind].engineReasons.some((listed) => listed === reason));
  if (found === undefined) throw new Error(`no refusal kind lists the engine reason ${reason}`);
  return found;
}
export function refusalKindOfCode(code: string): RefusalKind | undefined {
  return REFUSAL_KINDS.find((kind) => REFUSALS[kind].code === code);
}

/** Stages of a decision. The role comes first: a person without the right learns nothing about the target, not even that it exists. One table; the engine, the SQL classifier, lower/worlds and the reference interpreter all read it. */
export type Stage = 'premise' | 'state' | 'role' | 'resend' | 'guard' | 'race' | 'post';
export type OperationShape = 'create' | 'update' | 'delete' | 'transition';
export const SHAPE_ORDER = {
  transition: ['role', 'premise', 'state', 'guard', 'race', 'post'],
  update:     ['role', 'premise', 'guard', 'race', 'post'],
  delete:     ['role', 'premise', 'guard', 'race', 'post'],
  create:     ['role', 'resend', 'guard', 'post'],
} as const satisfies Record<OperationShape, readonly Stage[]>;
export const STAGE_KIND = { premise: 'conflict', state: 'conflict', role: 'forbidden', resend: 'conflict', guard: 'guard', race: 'conflict', post: 'conflict' } as const satisfies Record<Stage, RefusalKind>;
// at the `resend` stage a refusal that carries a FRAMEWORK_DETAIL_WORDS word takes that word's kind (table 4.3)

export const FRAMEWORK_DETAIL_WORDS = {
  resend_input_mismatch: { kind: 'guard' }, resend_already_saved: { kind: 'conflict' },
  resend_expired: { kind: 'guard' }, resend_target_deleted: { kind: 'guard' },
  append_full: { kind: 'guard', raisedBy: 'trigger' },
} as const;
export type FrameworkDetailWord = keyof typeof FRAMEWORK_DETAIL_WORDS;

export const DETAIL_WORD_SHAPE: RegExp = /^[a-z][a-z0-9_]*$/u;
export const OP_ID_SHAPE: RegExp = /^\S+$/u;
export const CONSTRAINT_VIOLATION = 'check_violation';
export const MISCONFIGURED_CODE = 'UC500';                                       // SQLSTATE of a call that the isolation level refuses (section 19.3). Not a refusal of the domain, so it is not in REFUSALS
export function triggerRefusalPrefix(trigger: string, invariantId: string): string {
  return `${trigger}: ${invariantId}: `;
}
/** The detail of a trigger refusal: the prefix of `triggerRefusalPrefix` followed by the count. */
const EDGE_DETAIL = /^([a-z_][a-z0-9_]*): (INV-[A-Z0-9-]+): (\d{1,9})$/u;
export function parseEdgeDetail(detail: string): { readonly trigger: string; readonly invariantId: string; readonly count: number } | undefined {
  const [, trigger, invariantId, count] = EDGE_DETAIL.exec(detail) ?? [];
  if (trigger === undefined || invariantId === undefined || count === undefined) return undefined;
  return { trigger, invariantId, count: Number(count) };
}
export const RETRY_HINT = { sqlFormat: 'YYYY-MM-DD"T"HH24:MI:SS"Z"' } as const;
/** The shape of a text that `RETRY_HINT.sqlFormat` writes. */
const RETRY_HINT_SHAPE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/u;
export function parseRetryHint(hint: string | null | undefined): string | null {
  if (typeof hint !== 'string' || !RETRY_HINT_SHAPE.test(hint)) return null;
  // A day or an hour that does not exist is read as a later instant or as none, so it does not come back as the same text.
  const instant = new Date(hint);
  return !Number.isNaN(instant.getTime()) && instant.toISOString() === `${hint.slice(0, -1)}.000Z` ? hint : null;
}
/** What a refusal of the database carries: SQLSTATE says the kind, the detail says the stage and the word, the message names the operation and nothing else. */
export interface Refusal { readonly kind: RefusalKind; readonly stage: Stage; readonly word: string | null }
/** The one writer of the detail. The generated SQL holds this text as a literal. It does not judge the pair: the reader does. */
export function refusalDetail(stage: Stage, word: string | null): string {
  return JSON.stringify({ stage, word });
}
const isFrameworkWord = (word: string): word is FrameworkDetailWord => Object.hasOwn(FRAMEWORK_DETAIL_WORDS, word);
const frameworkWords = Object.keys(FRAMEWORK_DETAIL_WORDS).filter(isFrameworkWord);
const isRaisedByTrigger = (word: FrameworkDetailWord): boolean => 'raisedBy' in FRAMEWORK_DETAIL_WORDS[word];
/** The words that the table of 4.3 names for each stage. */
const NAMED_AT: Readonly<Record<Stage, readonly string[]>> = {
  role: [],
  premise: ['target_missing', 'stale'],
  state: REFUSALS.conflict.engineReasons,
  resend: frameworkWords.filter((word) => !isRaisedByTrigger(word)),
  guard: ['guard_unsatisfied', ...frameworkWords.filter(isRaisedByTrigger)],
  race: ['stale'],
  post: [],
};
/** Every word that has a name: of the framework, of the engine, or of the table. A stage refuses all of them but the ones that it names. */
const NAMED_WORDS: readonly string[] = [...frameworkWords, ...REFUSAL_KINDS.flatMap((kind) => REFUSALS[kind].engineReasons), ...Object.values(NAMED_AT).flat()];
/** The stages whose refusal may carry no word. */
const BARE_STAGES: readonly Stage[] = ['role', 'guard', 'post'];
/** The stages whose refusal may carry a word that a product declared. */
const DECLARING_STAGES: readonly Stage[] = ['guard', 'post'];
const isWordOf = (stage: Stage, word: string | null): boolean => {
  if (word === null) return BARE_STAGES.includes(stage);
  const own = NAMED_AT[stage];
  if (own.includes(word)) return true;
  const refused = NAMED_WORDS.filter((named) => !own.includes(named));
  return DECLARING_STAGES.includes(stage) && DETAIL_WORD_SHAPE.test(word) && !refused.includes(word);
};
const kindAt = (stage: Stage, word: string | null): RefusalKind =>
  (stage === 'resend' && word !== null && isFrameworkWord(word) ? FRAMEWORK_DETAIL_WORDS[word].kind : STAGE_KIND[stage]);
const isStage = (value: unknown): value is Stage => typeof value === 'string' && Object.hasOwn(STAGE_KIND, value);
const parsed = (text: string): unknown => { try { return JSON.parse(text); } catch { return undefined; } };
/** The stage and the word of a detail, only when the text is the very one that `refusalDetail` writes for them. */
const readDetail = (detail: string): { readonly stage: Stage; readonly word: string | null } | undefined => {
  const found = parsed(detail);
  if (typeof found !== 'object' || found === null || !('stage' in found) || !('word' in found)) return undefined;
  const { stage, word } = found;
  if (!isStage(stage) || !(word === null || typeof word === 'string')) return undefined;
  return refusalDetail(stage, word) === detail ? { stage, word } : undefined;
};
/** The one reader. Undefined when the code is no refusal, the detail is not the written text, the word does not belong to the stage, or the stage is of another kind than the code says. */
export function readRefusal(sqlstate: string, detail: string | null): Refusal | undefined {
  const kind = refusalKindOfCode(sqlstate);
  const found = detail === null ? undefined : readDetail(detail);
  if (kind === undefined || found === undefined) return undefined;
  const { stage, word } = found;
  return isWordOf(stage, word) && kindAt(stage, word) === kind ? { kind, stage, word } : undefined;
}
export const PARAMS = { prefix: 'p_', id: 'p_id', actorId: 'p_actor_id', expected: 'p_expected', input: 'p_input', onBehalfOf: 'p_on_behalf_of' } as const;
export const SESSION_SETTINGS = { resentId: 'st.resent_id' } as const;
export const SYSTEM_ROLE = 'system';
/** The scalar types of a column, by the names PostgreSQL prints. `plan` builds `PgType` on this list, so a type name is written once. */
export type SqlScalarType = 'uuid' | 'text' | 'boolean' | 'integer' | 'bigint' | 'numeric' | 'timestamp with time zone' | 'date' | 'jsonb';
export interface FrameworkColumn { readonly type: SqlScalarType; readonly nullable: boolean; readonly default: 'sequence' | 'now' | 'uuid' | { readonly literal: string | number } | null }
export interface FrameworkTable { readonly table: string; readonly columns: Readonly<Record<string, FrameworkColumn>>; readonly insertOrder: readonly string[]; readonly statuses?: readonly string[]; readonly claimFunction?: string }
const must = (type: SqlScalarType, value: FrameworkColumn['default'] = null): FrameworkColumn => ({ type, nullable: false, default: value });
const may = (type: SqlScalarType): FrameworkColumn => ({ type, nullable: true, default: null });
const INSTANT = 'timestamp with time zone';
export const FRAMEWORK_TABLE_SURFACE: { readonly jobs: FrameworkTable; readonly domainEvents: FrameworkTable; readonly resendDigests: FrameworkTable } = {
  jobs: {
    table: 'jobs',
    columns: {
      id: must('uuid', 'uuid'), type: must('text'), payload: must('jsonb', { literal: '{}' }), idempotency_key: must('text'), status: must('text', { literal: 'pending' }), attempts: must('integer', { literal: 0 }), max_attempts: must('integer', { literal: 5 }),
      next_run_at: must(INSTANT, 'now'), last_error: may('text'), locked_at: may(INSTANT), locked_by: may('text'), created_at: must(INSTANT, 'now'), updated_at: must(INSTANT, 'now'),
    },
    insertOrder: ['id', 'type', 'payload', 'idempotency_key'],
    statuses: ['pending', 'running', 'succeeded', 'failed', 'dead'],
    claimFunction: 'claim_due_jobs',
  },
  domainEvents: {
    table: 'domain_events',
    columns: {
      id: must('bigint', 'sequence'), occurred_at: must(INSTANT), event_id: must('text'), entity: must('text'), entity_id: must('uuid'), actor_id: may('uuid'),
      from_state: may('text'), to_state: may('text'), payload: may('jsonb'),
    },
    insertOrder: ['occurred_at', 'event_id', 'entity', 'entity_id', 'actor_id', 'from_state', 'to_state', 'payload'],
  },
  resendDigests: {
    table: 'resend_digests',
    columns: { id: must('uuid', 'uuid'), event_id: must('text'), entity_id: must('uuid'), actor_id: may('uuid'), input_digest: must('text'), created_at: must(INSTANT, 'now') },
    insertOrder: ['event_id', 'entity_id', 'actor_id', 'input_digest'],
  },
};
export const FORMATS: Readonly<Record<'url' | 'email' | 'slug', { readonly pattern: string }>> = {       // one regex text for DDL CHECK, zod and the run-time test
  url: { pattern: '^[Hh][Tt][Tt][Pp][Ss]?://[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:[.][A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*(?::[0-9]{1,5})?(?:[/?#][-A-Za-z0-9._~:/?#@!$&()*+,;=%]*)?$' },
  email: { pattern: '^[A-Za-z0-9_+-]+(?:[.][A-Za-z0-9_+-]+)*@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:[.][A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$' },
  slug: { pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$' },
};

// ---- guard data: the serialized form of a run-time expression ----
export type GuardValue = string | number | boolean | null;
export type GuardEnv = Readonly<Record<string, GuardValue>>;
export type GuardData =                                                            // [data]
  | { readonly kind: 'and'; readonly left: GuardData; readonly right: GuardData } | { readonly kind: 'or'; readonly left: GuardData; readonly right: GuardData } | { readonly kind: 'not'; readonly operand: GuardData }
  | { readonly kind: 'compare'; readonly path: string; readonly op: '==' | '!=' | '<' | '<=' | '>' | '>='; readonly rhs: { readonly kind: 'literal'; readonly value: string | number } | { readonly kind: 'path'; readonly path: string }; readonly as?: GuardValueKind }
  | { readonly kind: 'in'; readonly path: string; readonly values: readonly (string | number)[]; readonly as?: GuardValueKind }
  | { readonly kind: 'contains'; readonly path: string; readonly ref: string };

export type GuardValueKind = 'decimal' | 'datetime';                               // how the values of a node are compared when not as number, boolean or text

// ---- engine tables (table types only; contexts and decisions stay in the runtime) ----
export interface TransitionDef { readonly event: string; readonly from: readonly string[]; readonly to: string; readonly by: readonly string[]; readonly guard?: GuardData; readonly guardSource?: string; readonly otherwiseForbidden?: string; readonly effects: readonly string[] }
export interface MachineTable { readonly machine: string; readonly states: readonly string[]; readonly initial: string; readonly final: readonly string[]; readonly transitions: readonly TransitionDef[] }
export interface CreateRuleDef { readonly by: string; readonly guard?: GuardData; readonly guardSource?: string; readonly self?: readonly string[] }
export interface DeleteRuleDef { readonly by: string; readonly guard?: GuardData; readonly guardSource?: string }
export interface WriteRuleDef { readonly by: string; readonly fields: readonly string[]; readonly guard?: GuardData; readonly guardSource?: string; readonly effects?: readonly string[] }
export interface CreateTable { readonly entity: string; readonly rules: readonly CreateRuleDef[] }
export interface DeleteTable { readonly entity: string; readonly rules: readonly DeleteRuleDef[] }
export interface WriteTable { readonly entity: string; readonly rules: readonly WriteRuleDef[] }
export type StepRules =
  | { readonly kind: 'transition'; readonly machine: MachineTable; readonly event: string; readonly stateFrom: FactSource }
  | { readonly kind: 'create'; readonly table: CreateTable } | { readonly kind: 'delete'; readonly table: DeleteTable } | { readonly kind: 'update'; readonly table: WriteTable };

// ---- role tables ----
export interface RowCondition { readonly field: string; readonly values?: readonly string[] }                 // values absent = boolean field must be true
export interface RoleTables {
  readonly implications: Readonly<Record<string, readonly string[]>>;                                          // reflexive transitive closure of `implies`
  readonly gates: Readonly<Record<string, readonly RowCondition[]>>;                                           // ADR-0018: claims of implied roles, AND-ed
  readonly authenticated: { readonly role: string; readonly condition: RowCondition | null } | null;          // the default login role: held by everyone whose actor row exists and meets the condition (R36, F3). Null: the product declares none
  readonly claims: readonly { readonly role: string; readonly condition: RowCondition }[];
}

// ---- run plan ----
export type ReadIdSource = { readonly kind: 'actor' } | { readonly kind: 'input'; readonly step: number; readonly field: string } | { readonly kind: 'context'; readonly ref: string };
export type ResultIdSource = { readonly kind: 'idempotency' } | { readonly kind: 'input'; readonly step: number; readonly field: string };
export type FactSource =
  | { readonly kind: 'external'; readonly ref: string } | { readonly kind: 'predicted'; readonly value: string } | { readonly kind: 'input'; readonly step: number; readonly field: string }
  | { readonly kind: 'actor' } | { readonly kind: 'session'; readonly field: string } | { readonly kind: 'now' };      // 'session' exists only here, never in a SQL plan (R36, F5)
export interface GuardFact { readonly variable: string; readonly source: FactSource }
export interface RoleFact { readonly role: string; readonly source: FactSource }
export interface ClaimFact extends RowCondition { readonly role: string }
export interface RunRead { readonly entity: string; readonly table: string; readonly idFrom: ReadIdSource; readonly fields: readonly string[];
  /** The type of every column of `fields`. A fact in another form is a fault and no refusal; a date-time has to come in UTC. */
  readonly types: Readonly<Record<string, SqlScalarType>> }
export interface RunResultPlan { readonly entity: string; readonly idFrom: ResultIdSource; readonly state: string | null }
export type RunParamSource =                                                       // 13 kinds. Identity never travels as a parameter: the adapter writes it
  | { readonly kind: 'idempotency_key' } | { readonly kind: 'expected_state'; readonly ref: string } | { readonly kind: 'next_state'; readonly state: string }
  | { readonly kind: 'effects'; readonly effects: readonly string[] } | { readonly kind: 'write_effects' } | { readonly kind: 'event_id'; readonly event: string }
  | { readonly kind: 'input_field'; readonly field: string } | { readonly kind: 'input_target_id' }
  | { readonly kind: 'input_values'; readonly fields: readonly string[] } | { readonly kind: 'input_changes'; readonly fields: readonly string[] }
  | { readonly kind: 'computed'; readonly field: string; readonly ref: string } | { readonly kind: 'not_written'; readonly field: string; readonly contract: 'untouched' | 'cleared' }
  | { readonly kind: 'on_behalf_of' };                                                      // the user a system entry acts for; SQL may only record it (R36, F6)
export interface RunParam { readonly name: string; readonly source: RunParamSource }
export type RunCall = { readonly kind: 'composite' } | { readonly kind: 'named'; readonly params: readonly RunParam[] } | { readonly kind: 'manual' };
/** One read rule of the aggregate: the roles, and the condition on the row. No condition: every row, also one that is not there. */
export interface VisibilityRule { readonly by: readonly string[]; readonly when: GuardData | null }
export interface RunStep {
  readonly op: string; readonly alias: string; readonly label: string; readonly aggregate: string; readonly repeat: boolean; readonly self: boolean;
  readonly rules: StepRules;
  readonly visibleTo: readonly VisibilityRule[];  // who may see the target. Whoever may not is refused at the stage `role`, whether the target exists or not
  readonly guardFacts: readonly GuardFact[]; readonly roleFacts: readonly RoleFact[]; readonly claimFacts: readonly ClaimFact[];
  readonly unresolvableRoles: readonly string[]; readonly inputKeys: readonly string[];
}
export interface RunPlan {
  readonly id: string;                            // '{action}' or '{usecase}.{save}'; the id refusals and logs carry
  readonly label: string;
  readonly entry: 'human' | 'system';             // system: no Server Action is generated (ADR-0024)
  readonly rpc: string; readonly call: RunCall;
  readonly reads: readonly RunRead[]; readonly expectedKeys: readonly string[]; readonly steps: readonly RunStep[];
  readonly invariantHooks: readonly string[]; readonly computes: readonly string[];
  readonly result: RunResultPlan;
  readonly attributes: { readonly destructive: boolean; readonly bulk: boolean };
}
export interface FunctionSignature { readonly identity: boolean; readonly onBehalfOf: boolean; readonly params: readonly string[] }           // identity: the function declares p_actor_id, which only the adapter writes
export interface SystemEntry { readonly id: string; readonly kind: 'scan' | 'job' | 'inbound' | 'sign_in'; readonly operations: readonly string[] }
export interface ActorPolicy { readonly actorTable: string; readonly keyColumn: string; readonly sessionFields: readonly string[]; readonly erased: { readonly column: string; readonly value: string } | null }
/** A list that a person reads in parts. The function takes the place after which the part starts, one text for each column of the order, or null for the first part. */
export interface ListPlan { readonly id: string; readonly rpc: string; readonly forRoles: readonly string[]; 
  /** The types of the columns that a cursor holds a value of, in their order. */
  readonly cursor: readonly SqlScalarType[] }
export interface PlanSet {
  readonly queries: Readonly<Record<string, ListPlan>>;
  readonly version: typeof PLAN_VERSION;
  readonly operations: Readonly<Record<string, RunPlan>>;
  readonly functions: Readonly<Record<string, FunctionSignature>>;                                    // every generated and declared hand function the product may call
  readonly roles: RoleTables;
  readonly mfa: { readonly scope: 'all' } | { readonly scope: 'roles'; readonly roles: readonly string[] } | null;
  readonly systemEntries: readonly SystemEntry[];
  readonly actorPolicy: ActorPolicy | null;
  readonly invariantMessages: readonly { readonly match: string; readonly invariant: string }[];
}

// ---- browser defense data (R36, F12): declared once here; pipeline and host-next read this type ----
export interface DefenseHeader { readonly name: string; readonly value: string }
export interface CspDirective { readonly name: string; readonly sources: readonly string[] }
export interface BrowserDefenseData {
  readonly headers: readonly DefenseHeader[];                                                        // HSTS, nosniff, Referrer-Policy, frame denial
  readonly csp: { readonly directives: readonly CspDirective[]; readonly nonceDirectives: readonly string[]; readonly development: readonly (CspDirective & { readonly reason: string })[] };
  readonly noStore: DefenseHeader; readonly clearSiteData: DefenseHeader;
  readonly relaxations: readonly { readonly directive: string; readonly source: string; readonly reason: string }[];
  readonly gateExcludedPrefixes: readonly string[];
  readonly originCheck: 'same-origin-on-unsafe-methods'; readonly cors: 'none';
}
/** Every letter of a lower-case name as a class of both cases: the source carries no flag. */
const anyCase = (name: string): string => name.replace(/[a-z]/g, (letter) => `[${letter.toUpperCase()}${letter}]`);
/** Sources that open the origin of a load to anyone. */
const WIDE_OPEN = ['*', 'http:', 'https:', 'data:', 'blob:'];
export const DEFENSE_FLOOR: {                                                      // minimum values and banned sources; data, read by the floor check and by host-next at start
  readonly hstsMinMaxAge: 31536000; readonly hstsIncludeSubDomains: true; readonly requiredHeaders: readonly string[]; readonly contentTypeOptions: 'nosniff'; readonly strictReferrer: readonly string[]; readonly frameOptions: readonly string[];
  readonly forbiddenStaticHeader: string;                                                   // regex source: content-security-policy | access-control-*
  readonly csp: Record<string, { readonly allowed: readonly string[]; readonly required: readonly string[]; readonly relaxable: boolean; readonly banned: readonly string[] }>;
  readonly productionBanned: Record<string, readonly string[]>;
  readonly nonceRequired: readonly string[];                                                // directives that must be in `csp.nonceDirectives`
  readonly noStore: { readonly name: 'cache-control'; readonly directive: 'no-store' };
  readonly clearSiteData: { readonly name: 'clear-site-data'; readonly kinds: readonly string[] };
  readonly gatePrefix: string;                                                              // regex source: the spelling a `gateExcludedPrefixes` entry must have
} = {
  hstsMinMaxAge: 31536000,
  hstsIncludeSubDomains: true,
  requiredHeaders: ['strict-transport-security', 'x-content-type-options', 'referrer-policy', 'x-frame-options'],
  contentTypeOptions: 'nosniff',
  strictReferrer: ['no-referrer', 'same-origin', 'strict-origin', 'strict-origin-when-cross-origin'],
  frameOptions: ['deny', 'sameorigin'],
  forbiddenStaticHeader: `^(?:${anyCase('content-security-policy')}|${anyCase('access-control-')}.*)$`,
  csp: {
    'script-src': { allowed: ["'strict-dynamic'", "'report-sample'"], required: ["'strict-dynamic'"], relaxable: true, banned: ["'unsafe-inline'", "'unsafe-hashes'", ...WIDE_OPEN] },
    'default-src': { allowed: ["'self'"], required: ["'self'"], relaxable: true, banned: [...WIDE_OPEN] },
    'connect-src': { allowed: ["'self'"], required: ["'self'"], relaxable: true, banned: [...WIDE_OPEN] },
    'img-src': { allowed: ["'self'", 'data:'], required: ["'self'"], relaxable: true, banned: ['*', 'http:', 'https:', 'blob:'] },
    'object-src': { allowed: ["'none'"], required: ["'none'"], relaxable: false, banned: [] },
    'base-uri': { allowed: ["'none'"], required: [], relaxable: true, banned: [...WIDE_OPEN] },
    'frame-ancestors': { allowed: ["'none'"], required: [], relaxable: true, banned: [...WIDE_OPEN] },
  },
  productionBanned: { 'script-src': ["'unsafe-eval'"] },
  nonceRequired: ['script-src'],
  noStore: { name: 'cache-control', directive: 'no-store' },
  clearSiteData: { name: 'clear-site-data', kinds: ['"cache"', '"cookies"', '"storage"'] },
  gatePrefix: /^[A-Za-z0-9_.-]+(\/[A-Za-z0-9_.-]+)*\/?$/.source,
};

// ---- catalogs ----
export type RouteClass = 'public' | 'session' | 'machine';
export interface RouteClasses { readonly rules: readonly { readonly pattern: string; readonly class: RouteClass }[] }
export interface HttpEntry { readonly id: string; readonly urlPath: string; readonly methods: readonly string[]; readonly kind: 'job' | 'inbound' | 'auth_callback' | 'auth_start' | 'auth_logout' | 'external_endpoint'; readonly originGuard: boolean }

// Every exported value is deeply frozen, functions included.
const deepFreeze = (value: unknown): void => {
  if ((typeof value !== 'object' && typeof value !== 'function') || value === null) return;
  Object.values(value).forEach(deepFreeze);
  Object.freeze(value);
};
[REFUSAL_KINDS, REFUSALS, SHAPE_ORDER, STAGE_KIND, FRAMEWORK_DETAIL_WORDS, DETAIL_WORD_SHAPE, OP_ID_SHAPE, RETRY_HINT, PARAMS, SESSION_SETTINGS, FRAMEWORK_TABLE_SURFACE, FORMATS, DEFENSE_FLOOR].forEach(deepFreeze);
[refusalKindOfReason, refusalKindOfCode, triggerRefusalPrefix, parseEdgeDetail, parseRetryHint, refusalDetail, readRefusal].forEach(deepFreeze);
