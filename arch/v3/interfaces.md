# kaninabe v3 — the interface book (R30)

Status: text after rulings v1 (R1–R29), v2 (R30–R57) and v3 (R58–R102), rewritten onto the module tree on 2026-12-06 (sections 0, 3, 8, 10, 11, 20, 21, 26, 27 and all names). The rewrite was read by the internal and the external reviewer (decisions 38 and 39). Ruling numbers (R1 and up) and "area A" to "area F" refer to the design log, which is kept outside this repository; the text of this book is complete without it. Planning ends with rulings v3; a later change goes through the `contract-change` playbook. A section that carries no `Landed:` line has no consumer yet: a change to it is a fix of the design, and it enters by a PR that changes only this book and its hash (besides the brief and the record of that PR), read by both reviewers. Authority: rulings v3 > rulings v2 > rulings v1 > **this book** > the unit table > area documents > skeleton. A differing shape in an area document is void. A contract row copies its section from here into the PR of the first module that uses it (Stage 1, R60) or into the stage's contract batch (Stage 2 on).

## 0. How to read this book

**The premise of the framework (everything below follows from it):**

1. The starting point is a spec that a machine can verify. Nothing is built on text of which nobody can tell whether it is right. So a spec is held in a form (YAML) in which contradictions and gaps can be checked by a machine.
2. Code, SQL and tests are all derived from a spec that has passed verification.
3. The same spec is also printed in a form a person can read. A person confirms the intent with it. That form may change later.
4. What is not written is forbidden. What is written is what was loosened on purpose. A key that is left out falls to the strict side (section 5).

**Conventions (they are part of the text):**

- K1 *Readonly.* Every property, array, tuple, map and set in this book is `readonly`. The keyword is omitted here for width; the contract PR adds it mechanically, and the lint rule `arch/ir-plain` fails on a member that is not `readonly`.
- K2 *Plain data.* Every type marked **[data]** is JSON-plain: no function member, no `Map`/`Set`, no class instance, no `undefined` value (absence is `null` or an optional key that is omitted). Brands are phantom (`string & { __x: never }`), so data stays JSON-assignable. One canonical printer exists: `base.toCanonicalJson` (keys sorted, arrays in given order).
- K3 *Names, not objects.* Only `spec`, `lower`, `rules`, `pipeline` (its `./check-rows`, `./targets` and `./engine` entries), `cli`, `reference` and `conformance` may mention a Spec node type. A check row of a `targets` unit (layer `target`) may need `spec.*` keys; a printer may not. `plan`, `emit` and `targets` have no import of `spec` (`module-tree.json`), so no plan type and no printer can name one (R31, R53): `emit/docs` prints document facts that `lower/catalog` lowered. Plans use the id brands of `plan` and `SourceLoc` for provenance.
- K4 *Entries.* A compiler module has one entry, except `pipeline`, which has four (section 20). A unit is a folder with one entry file (`index.ts`); a file outside it reaches the unit only through that entry. Module-to-module imports are project references generated from `module-tree.json`; unit-to-unit rules (`unitImports`, `unitBans`, library units) are lint rules generated from the same file, each with a plant that must fail (R90, R91).
- K4b *Where imports are written.* This book no longer lists imports per section. The only source is `module-tree.json`; `module-tree-check.py` (and `tools/arch check` on the real tree) checks it.
- K5 *Ids.* Check and finding ids match `/^[A-Z]{1,3}[0-9]+(\.[a-z_]+)?$/` (`V21`, `SYN1`, `MG4`, `J2.closed`). Promise ids match `/^[A-Z]{2}-[0-9]{3}$/` with the module prefix of section 26 (`PO-009`). Work-unit ids are the ids of the unit table (`C-11a`, `ST-15`, `BR-2`): `/^[A-Z]{1,3}[0-9]?-[0-9A-Za-z]+$/`. No other id form exists.
- K6 *Results.* A function that can fail on user input returns findings or problems as data. `throw` is for programmer errors only (a broken promise of a caller inside the framework).
- K7 *Disagreement lines.* Where area documents disagreed, the section ends with lines of the form `chosen: X (from area N); rejected: Y because …`.
- K8 *Staged text (R38, R48).* Types of kinds that Stage 1 does not lower are fixed here as a frame (name, owner, place, rule of construction). Their member text enters this book in the contract batch at the start of the stage that lowers them. A frame is marked **[frame]**. The mark is also used for a name whose text never enters this book (the name is fixed, its value is not); the place that uses it says so.
- K9 *Test layers.* Every path is in a layer where tests are written (coverage 100%; rows marked `migration-pending` are not measured yet) or in a layer where no decision may be placed and no test file is written. The table is `arch/v3/test-layers.tsv`; the definition is `docs/rules/process/common/standards/test-layers.md`.
- K10 *Hashes of the design files.* `arch/v3/design-files.sha256` holds the sha256 of every other file directly under `arch/v3/`. This book has one line per part, in the order of the book, instead of one line: the text before section 0 (`interfaces.md#start`) and each section (`interfaces.md#<number>`), each without the runs of `Landed:` lines that stand outside a code fence and without the one empty line right after each run. A change of the text of a section changes the line of that section and no other, and an empty line stands between every two lines, so git merges the changes of two pull requests that change the text of different sections. `tools/arch check` names a line that is out of date and prints the line that is right.

**Decided once: `FileTree` is synchronous.** The compiler core is pure (principle P2). A pure function over an `async` reader is not pure in practice: every caller becomes a promise, reads interleave, and a test must fake timing. So the shell (`cli/node`) reads the wanted files once into an immutable snapshot, and everything else reads that value synchronously. The only asynchronous interfaces are the three ports the shell drives: `TreeSource.snapshot`, `SolverPort.solve`, `WritePort.commit` (plus `HistoryPort` for the base revision). They are called by `cli/registry`'s two drivers and by nothing else.

---

## 1. `base`, unit `findings` — `compiler/base/findings` (prefix DG; the former module diagnostics)

Landed: `compiler/base/src/findings/index.ts`: `Severity`, `SourceLoc`, `CheckId`, `checkId`, `SubjectKind`, `SubjectRef`, `Finding`, `FindingInput`, `FindingFactory`, `findingsFor`, `Result`, `hasError`, `sortFindings`, `toCanonicalJson`, `Scope`, `inScope`

```ts
export type Severity = 'error' | 'warning';
export interface SourceLoc { file: string; pointer?: string; line?: number }       // [data] file: relative to the product root, "/" separated. pointer: YAML path "events[2].guard" (spec files). line: 1-based (non-spec files)
export type CheckId = string & { __check: never };                                 // K5 grammar
export function checkId(text: string): CheckId;                                    // throws on a text outside the grammar

export type SubjectKind = 'product' | 'role' | 'aggregate' | 'field' | 'machine' | 'event' | 'rule' | 'invariant' | 'action' | 'query'
  | 'usecase' | 'table' | 'screen' | 'job' | 'notification' | 'config' | 'auth' | 'external' | 'surface' | 'guarantee' | 'token' | 'file';
export interface SubjectRef { kind: SubjectKind; id: string }                      // [data] the spec item that owns the problem. id = spec id; for 'file' the path

export interface Finding {                                                         // [data] the whole result of a check. No routing field (R19)
  check: CheckId;
  severity: Severity;
  message: string;                       // what. Never empty
  at: SourceLoc;                         // where
  fix: string;                           // how to fix. Never empty
  subject: SubjectRef;                   // required. Scope deferral and acceptance matching read it
  reason?: string;                       // one of the check row's declared `reasons`, when the check has several causes
  absent?: true;                         // "the counterpart the spec names does not exist yet" (set only by `missing`)
  example?: Readonly<Record<string, string>>;      // counterexample, printed as a table
}
export type FindingInput = Omit<Finding, 'check' | 'severity' | 'absent'>;
export interface FindingFactory {                                                  // bound to one check id
  error(input: FindingInput): Finding;
  warning(input: FindingInput): Finding;
  missing(input: FindingInput): Finding;                                           // severity error, absent: true
}
export function findingsFor(check: CheckId): FindingFactory;                       // throws on empty message, fix or at.file

export type Result<T> = { ok: true; value: T; findings: Finding[] } | { ok: false; findings: Finding[] };   // ok is false exactly when hasError(findings)
export function hasError(findings: readonly Finding[]): boolean;
export function sortFindings(findings: readonly Finding[]): Finding[];             // the one order: file, pointer, line, check, message
export function toCanonicalJson(value: unknown): string;                           // K2 printer. throws on a function, Map, Set, undefined, cycle

/** Scope of the implemented part of a product. Built only by spec (`scopeOf`); read only through `inScope` below (R10). */
export type Scope = { all: true } | { all: false; subjects: SubjectRef[] };        // [data]
export function inScope(scope: Scope, subject: SubjectRef): boolean;               // the one scope function (R10): used for plan restriction (lower units) and for deferring findings (pipeline)
```

`Result<T>` of this section and `Result<T, E>` of `runtime ./result` (section 22) are two different types: the compiler modules use this one, and `runtime` and the modules that import its results use the one of section 22.

**The wording of a finding.** The standard for the text of a verification error is that an AI reading it can fix the spec in one pass: it says the place, the form that is accepted, and the fix.

Classification inputs (what the pipeline needs to classify, and what it must not find on a `Finding`): `check`, `subject`, `absent`, `severity`. Basis, deferral, accepted / limit / unclassified are computed in `pipeline` (section 20).

chosen: fields `subject, reason, absent, example` (from area B); rejected: `basis, owner, accepted, data` (area A) because R19 forbids routing fields and `owner` is `subject` under another name.
chosen: `SubjectRef` and `Scope` live here (this book); rejected: `OwnerNode` of `spec` in `Finding` (area A) because `base` imports nothing and plans may not name a `spec` type (R31).
chosen: one id grammar K5; rejected: B's `/^[A-Z]{1,2}\d+…/` because it refuses `SYN1` and C's `M-CHANGED` form (now `MG3`).


---

## 2. `base`, unit `artifact` — `compiler/base/artifact` (prefix AR; the former modules artifact and ports)

Landed: `compiler/base/src/artifact/index.ts`: `RelPath`, `relPath`, `FileTree`, `treeOf`, `sha256Of`, `TreeSource`, `PlannedWrite`, `WriteRefusalReason`, `WriteRefusal`, `WritePort`, `WorkingMigrations`, `BaseRevision`, `HistoryPort`, `OutputRole`, `FileArtifact`, `BlockArtifact`, `ObjectId`, `objectId`, `SchemaObjectKind`, `SchemaObject`, `Artifact`, `OutputClaim`

```ts
// ---- file tree (read side) ----
export type RelPath = string & { __rel: never };                                   // relative to the product root, "/" separated, no "..", no leading "/"
export function relPath(text: string): RelPath | null;                             // null when the text is not a legal RelPath
export interface FileTree {                                                        // immutable snapshot; synchronous (section 0)
  list(dir: RelPath): RelPath[];                                                   // files under dir, recursive, sorted by code unit; [] when dir is missing
  read(file: RelPath): string | null;                                              // null when the file is missing
  has(file: RelPath): boolean;
  unreadable: { path: RelPath; reason: string }[];                                 // a directory or file the shell could not read: consumers must report it, never treat it as empty
}
export function treeOf(files: Readonly<Record<string, string>>): FileTree;         // the in-memory tree for tests and for spec
export function sha256Of(text: string): string;

// ---- ports the shell implements (async; called only by the drivers of cli/registry) ----
export interface TreeSource { snapshot(globs: readonly string[]): Promise<FileTree> }
export interface PlannedWrite { path: RelPath; content: string | null }            // [data] null = delete
export type WriteRefusalReason = 'outside_writable_tree' | 'applied_migration' | 'hand_file' | 'symlink' | 'not_generated_header';
export interface WriteRefusal { path: RelPath; reason: WriteRefusalReason }        // [data]
export interface WritePort { commit(writes: readonly PlannedWrite[], writableTrees: readonly RelPath[]): Promise<{ written: RelPath[]; refused: WriteRefusal[] }> }
export interface WorkingMigrations { files: { name: string; generated: boolean; sha256: string; objects: string[] }[] }   // [data] the migration directory of the working tree; here (not in emit/migrations) because `pipeline` names it in `Slices` and may not import `emit`; cli/registry maps evidence.RepoFacts.migrations into it
export type BaseRevision =                                                         // [data] the migration directory at the base revision that the caller names (R36, F15)
  | { state: 'available'; ref: string; files: { name: string; sha256: string }[] }
  | { state: 'unavailable'; reason: string };                                      // an error for `check:migrations`, never a skip
export interface HistoryPort { migrationsAt(baseRef: string, dir: RelPath): Promise<BaseRevision> }

// ---- outputs ----
export type OutputRole =                                                           // closed for v3.0; a new role is a contract PR. No UI role (R37)
  | 'domain-data'        // TypeScript data modules: zod, transition tables, plan set, catalogs, labels, test ids, db types
  | 'test-data'          // worlds, cases, expectations
  | 'test-instance'      // one generated instance file per suite
  | 'migration'          // one migration file; key = the declared file name
  | 'server-action' | 'composition-root' | 'http-entry' | 'request-gate' | 'defense-config' | 'host-config-test';
export interface FileArtifact { kind: 'file'; role: OutputRole; key: string; text: string; emitter: string }      // [data] addressed by (role, key); no path (R18)
export interface BlockArtifact { kind: 'block'; doc: RelPath; marker: string; text: string; emitter: string }     // [data] body of a spec document only; never front matter (R25)
export type ObjectId = string & { __object: never };                               // 'table:base.loans', 'function:exposed.create_loan(uuid,jsonb)', 'acl:closing'
export function objectId(kind: SchemaObjectKind, key: string): ObjectId;               // `kind:key`; throws unless the key is words of a-z 0-9 _ . , ( ) [ ] with one space between them
export type SchemaObjectKind = 'schema' | 'table' | 'constraint' | 'index' | 'sequence' | 'trigger' | 'function' | 'policy_set' | 'view' | 'acl' | 'acl_sweep' | 'exposure';
export interface SchemaObject {                                                    // [data]
  kind: 'schema-object'; id: ObjectId; objectKind: SchemaObjectKind;
  group: string;                         // owner for file grouping: a table name, a function name, 'system'
  sql: string;                           // runs once. An object that takes a name is made with a plain `create`: a taken name stops the migration. No file name, date or version
  reapply: 'create';                     // the one value of the first slice. A kind that takes no name (`acl`, `acl_sweep`, `exposure`) runs once too
  dependsOn: ObjectId[];
  supersedes: { pattern: 'same_name_other_signature'; schema: string; name: string }[];
  provenance: SourceLoc[]; sha256: string; emitter: string;
}
export type Artifact = FileArtifact | BlockArtifact | SchemaObject;

export type OutputClaim =                                                          // [data] what an emitter row may produce
  | { form: 'file'; role: OutputRole; keyPattern: string }                         // keyPattern: literal or one trailing "*"
  | { form: 'block'; marker: string }
  | { form: 'schema'; objectKinds: SchemaObjectKind[] };
// EmitterRow: see section 20 (`pipeline`, entry ./plan-rows). `OutputClaim` stays here.
```

chosen: synchronous `FileTree` snapshot (area B's shape, with `unreadable` added); rejected: F's async `list/read` because it makes every scanner and the pipeline asynchronous for no gain; rejected: A's bare `ReadonlyMap` as the port because "unreadable" must be a fact.
chosen: `FileArtifact` by `(role, key)` (area E, R18); rejected: `{root, path}` (areas A, F) and `DataRow.path` (area D).
chosen: `OutputClaim` over role and key pattern, matched before placement (this book, review finding 24); rejected: `{root, pattern}` path claims (area F).
chosen: closed `OutputRole` union (area E) without UI roles; rejected: string brand (review finding 21) because `Record<OutputRole, …>` is what makes `PlacementLayout.place` total by type.
chosen: `SchemaObject` of area C (identity, reapply, dependsOn); rejected: area A's four-field form because `migrations` and the differential job need identity and order.


---

## 3. Check rows and availability — `pipeline`, entry `./check-rows` (prefix PI) (R90, R91)

The former module check-api is gone. Its row types live in `pipeline`, its solver protocol types in `solver` (section 8). There is **one** `Slices` map, declared in `pipeline` (section 20); a row no longer brings its own map, so `Provides`, `Accepts`, `SliceError`, `RegisteredCheck<M, N>` and the per-module `…Slices` interfaces do not exist.

```ts
// entry: ./check-rows — imported by `rules` units and by the check rows of `targets`. May name `spec` and `evidence` types.
export type Availability<T> =
  | { state: 'ready'; value: T }
  | { state: 'blocked'; by: 'spec-errors' | 'lowering-errors' | 'scan-errors' | 'depends'; on?: SliceKey }   // on = the slice key it waits for
  | { state: 'unselected'; group: string }                                         // product.md does not use this kind group
  | { state: 'absent'; what: 'app-tree' | 'test-tree' | 'repo-files' | 'solver' }; // nothing to read yet
export type SliceKey = keyof Slices & string;                                      // Slices: section 20

export interface StandardRef { doc: string; anchor?: string }                      // path under docs/rules
/** R70. `needs` is a tuple of slice keys; the functions receive exactly `Pick<Slices, N[number]>`. */
export interface Check<N extends readonly SliceKey[]> {
  id: CheckId;
  title: string;                         // one English sentence: what is guaranteed
  standard: StandardRef | 'none';
  layer: Exclude<SpecLayer, 'product'> | 'trace' | 'docs' | 'target';   // R92, R93: the unit that owns the row; `rules/<layer>` rows carry their layer, checked against the folder. `product` has no rules unit. A `docs` value is added when `rules/docs` is decided (decision 37c)
  needs: N;                              // a tuple literal, e.g. ['spec.actions', 'plan.access'] as const
  reasons?: string[];                    // closed set of Finding.reason values this check may emit
  queries?(inputs: Readonly<Pick<Slices, N[number]>>): SolverQuery[];               // phase 1 (optional)
  run(inputs: Readonly<Pick<Slices, N[number]>>, answers: SolverAnswers): Finding[]; // phase 2. Reports only (R19)
}
export interface RegisteredCheck {                                                 // what the registry holds; produced only by defineCheck
  id: CheckId; title: string; standard: StandardRef | 'none'; layer: Check<[]>['layer']; needs: readonly SliceKey[]; reasons: string[];
  queries(inputs: Partial<Slices>): SolverQuery[];
  run(inputs: Partial<Slices>, answers: SolverAnswers): Finding[];
}
export type { TupleOnly } from './plan-rows';                                      // declared in section 20. A non-tuple `needs` (a widened array) does not compile: the row would otherwise receive the whole map
export function defineCheck<const N extends readonly SliceKey[]>(check: Check<N> & TupleOnly<N>): RegisteredCheck;
// lint `arch/no-explicit-define-args`: `defineCheck`, `defineEmitter`, `defineHandPoint`, `defineSlice` are called without explicit type arguments
// the returned row wraps `run`: every returned Finding must carry `check === id` and a `reason` inside `reasons` (throws otherwise)
export type SpecLayer = 'product' | 'domain' | 'access' | 'data' | 'ops' | 'ui';   // R92
export interface KnownLimit { id: string; check: CheckId; reason?: string; subjectKind?: SubjectKind; note: string }   // [data] a framework expressiveness gap; a warning that matches is class 'limit'
```

**Why the R70 guarantee still holds without `Accepts`.** A row can only name keys of the one `Slices` map, and receives exactly `Pick<Slices, needs>`: "unknown key" and "reading an undeclared input" are compile errors at the row. "Declared with a different value type" cannot be written, because a row does not declare value types. What remains is the provider side: section 20's `SliceProviders` is a mapped type over `keyof Slices`, so a key without a provider, or a provider that returns another type, is a compile error in `cli/registry`.

**Tests (R70, R91).** A unit's own tests build inputs as `Pick<Slices, …>` literals from its own typed fixtures and never import `cli`. Tests that cross slices live in `conformance`. Negative type tests:

| negative type test | where | what must not compile |
|---|---|---|
| unknown key | `pipeline` | `needs: ['plan.acces']` |
| reading an undeclared input | `pipeline` | `run(inputs)` reading `inputs['plan.schema']` when `needs` is `['plan.access']` |
| a widened `needs` | `pipeline` | `needs` typed `SliceKey[]` (not a tuple literal), for `defineCheck`, `defineEmitter`, `defineHandPoint`, `defineSlice` |
| explicit type argument | lint plant | `defineCheck<SliceKey[]>(…)` |
| key without a provider | `cli/registry` fixture | a `SliceProviders` literal with one key of `Slices` removed |
| provider of the wrong type | `cli/registry` fixture | a provider for `'plan.access'` whose `compute` returns `SliceOutcome<SchemaPlan>` |

No `controls` field and no `phase` field exist on a row. Controls are a typed exhaustive map `id → { red, silent }` in the unit's tests (R19); `silent` is a near-miss: `{ base, edit }` with one changed document node.

chosen: one `Slices` map in `pipeline`, `needs` as a tuple of its keys (R90, R91); rejected: the per-module maps with `Provides` / `Accepts` of the earlier text (three negative type tests and a phantom member existed only to reconcile maps that are now one).
chosen: four availability states (R3); rejected: `loaded | blocked`.
chosen: `KNOWN_LIMITS` rows typed here, the table owned by `rules` and by each target unit (R19).

---

## 4. `contract` — `packages/contract` (prefix CT). Shipped. Three entries, three versions (R40; `./ui` of skeleton 2)

Landed: `packages/contract/src/plan/index.ts`: `PLAN_VERSION`, `REFUSAL_KINDS`, `RefusalKind`, `REFUSALS`, `EngineReason`, `refusalKindOfReason`, `refusalKindOfCode`, `Stage`, `OperationShape`, `SHAPE_ORDER`, `STAGE_KIND`, `FRAMEWORK_DETAIL_WORDS`, `FrameworkDetailWord`, `DETAIL_WORD_SHAPE`, `OP_ID_SHAPE`, `CONSTRAINT_VIOLATION`, `MISCONFIGURED_CODE`, `triggerRefusalPrefix`, `parseEdgeDetail`, `RETRY_HINT`, `parseRetryHint`, `Refusal`, `refusalDetail`, `readRefusal`, `PARAMS`, `SESSION_SETTINGS`, `SYSTEM_ROLE`, `FRAMEWORK_TABLE_SURFACE`, `FrameworkTable`, `SqlScalarType`, `FrameworkColumn`, `FORMATS`, `GuardValue`, `GuardEnv`, `GuardData`, `GuardValueKind`, `TransitionDef`, `MachineTable`, `CreateRuleDef`, `DeleteRuleDef`, `WriteRuleDef`, `CreateTable`, `DeleteTable`, `WriteTable`, `StepRules`, `RowCondition`, `RoleTables`, `ReadIdSource`, `ResultIdSource`, `FactSource`, `GuardFact`, `RoleFact`, `ClaimFact`, `RunRead`, `RunResultPlan`, `RunParamSource`, `RunParam`, `RunCall`, `VisibilityRule`, `RunStep`, `RunPlan`, `FunctionSignature`, `SystemEntry`, `ActorPolicy`, `ListPlan`, `PlanSet`, `DefenseHeader`, `CspDirective`, `BrowserDefenseData`, `DEFENSE_FLOOR`, `RouteClass`, `RouteClasses`, `HttpEntry`

Landed: `packages/contract/src/test-data/index.ts`: `TESTDATA_VERSION`, `Scalar`, `WorldRow`, `ActorPosition`, `WorldActor`, `World`, `OperationRequest`, `Answer`, `OperationCell`, `RlsCell`, `WritableCell`, `Obligation`, `ConcurrencyForm`, `ConcurrencyCase`, `ManualDecisionCase`, `GeneratedCase`, `OracleData`, `GrantExpectation`, `FunctionExpectation`, `LockExpectation`, `TestData`, `WorldError`, `ColumnKind`, `ColumnShape`, `UniqueShape`, `TableShape`, `WorldShape`, `Target`, `admitWorld`, `assertAdmitted`, `admitRequest`, `admitTransition`

There is no root entry. `@kaninabe/contract/plan` is run-time data (checked by the executor). `@kaninabe/contract/test-data` is test data (checked by the testkit). `@kaninabe/contract/ui` is the data of the screens (read by `@kaninabe/ui`; section 4.4). The package has no dependency and imports nothing from outside itself: its only import statement is the relative `import type` by which `./test-data` names types of `./plan` (4.2). Every exported value is deeply frozen.

### 4.1 `./plan`

```ts
export const PLAN_VERSION = 2 as const;                                            // rises as kinds arrive (R38). Lock file: contract/plan-shape.json = { version, sha256 of the emitted .d.ts of ./plan }

// ---- vocabulary: words the SQL writes and TypeScript reads ----
export const REFUSAL_KINDS = ['forbidden', 'guard', 'conflict'] as const;
export type RefusalKind = (typeof REFUSAL_KINDS)[number];
export const REFUSALS = {
  forbidden: { code: 'UC403', prefix: 'usecase_forbidden:', engineReasons: ['role_forbidden'] },
  guard:     { code: 'UC412', prefix: 'usecase_guard:',     engineReasons: ['guard_unsatisfied', 'guard_unknown'] },
  conflict:  { code: 'UC409', prefix: 'usecase_conflict:',  engineReasons: ['invalid_from', 'unknown_event'] },
} as const;
export type EngineReason = (typeof REFUSALS)[RefusalKind]['engineReasons'][number];
export function refusalKindOfReason(reason: EngineReason): RefusalKind;
export function refusalKindOfCode(code: string): RefusalKind | undefined;

/** Stages of a decision. The refusal order of v3.0 is role, premise, state, guard (table 4.3). One table; the engine, the SQL classifier, lower/worlds and the reference interpreter all read it. */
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
  resend_input_mismatch: { kind: 'guard' }, resend_already_saved: { kind: 'conflict' },       // legacy raises UC412 for the three words below and UC409 for resend_already_saved; kept (R35)
  resend_expired: { kind: 'guard' }, resend_target_deleted: { kind: 'guard' },
  append_full: { kind: 'guard', raisedBy: 'trigger' },
} as const;
export type FrameworkDetailWord = keyof typeof FRAMEWORK_DETAIL_WORDS;
export const DETAIL_WORD_SHAPE: RegExp;                                            // /^[a-z][a-z0-9_]*$/u
export const OP_ID_SHAPE: RegExp;                                                  // /^\S+$/u
export const CONSTRAINT_VIOLATION = 'check_violation';
export const MISCONFIGURED_CODE = 'UC500';                                       // SQLSTATE of a call that the isolation level refuses (section 19.3). Not a refusal of the domain, so it is not in REFUSALS
export function triggerRefusalPrefix(trigger: string, invariantId: string): string;                       // `${trigger}: ${invariantId}: `
export function parseEdgeDetail(detail: string): { trigger: string; invariantId: string; count: number } | undefined;
export const RETRY_HINT = { sqlFormat: 'YYYY-MM-DD"T"HH24:MI:SS"Z"' } as const;
export function parseRetryHint(hint: string | null | undefined): string | null;
export interface Refusal { kind: RefusalKind; stage: Stage; word: string | null }
export function refusalDetail(stage: Stage, word: string | null): string;
export function readRefusal(sqlstate: string, detail: string | null): Refusal | undefined;
export const PARAMS = { prefix: 'p_', id: 'p_id', actorId: 'p_actor_id', expected: 'p_expected', input: 'p_input', onBehalfOf: 'p_on_behalf_of' } as const;
export const SESSION_SETTINGS = { resentId: 'st.resent_id' } as const;
export const SYSTEM_ROLE = 'system';
export const FRAMEWORK_TABLE_SURFACE: { jobs: FrameworkTable; domainEvents: FrameworkTable; resendDigests: FrameworkTable };   // values copied from legacy sql/framework-tables.ts at PR entry, but for one: `domainEvents.occurred_at` has no default and comes first in `insertOrder`, so the writer always gives the time it judged by
export interface FrameworkTable { table: string; columns: Readonly<Record<string, FrameworkColumn>>; insertOrder: string[]; statuses?: string[]; claimFunction?: string }
export type SqlScalarType = 'uuid' | 'text' | 'boolean' | 'integer' | 'bigint' | 'numeric' | 'timestamp with time zone' | 'date' | 'jsonb';
export interface FrameworkColumn { type: SqlScalarType; nullable: boolean; default: 'sequence' | 'now' | 'uuid' | { literal: string | number } | null }
export const FORMATS: Readonly<Record<'url' | 'email' | 'slug', { pattern: string }>>;       // one regex text for DDL CHECK, zod and the run-time test

// ---- guard data: the serialized form of a run-time expression ----
export type GuardValue = string | number | boolean | null;
export type GuardEnv = Readonly<Record<string, GuardValue>>;
export type GuardData =                                                            // [data] exactly the six node kinds of legacy GuardExprData; `as` is the one addition
  | { kind: 'and'; left: GuardData; right: GuardData } | { kind: 'or'; left: GuardData; right: GuardData } | { kind: 'not'; operand: GuardData }
  | { kind: 'compare'; path: string; op: '==' | '!=' | '<' | '<=' | '>' | '>='; rhs: { kind: 'literal'; value: string | number } | { kind: 'path'; path: string }; as?: GuardValueKind }
  | { kind: 'in'; path: string; values: (string | number)[]; as?: GuardValueKind }
  | { kind: 'contains'; path: string; ref: string };
export type GuardValueKind = 'decimal' | 'datetime';                               // how the values of a node are compared when not as number, boolean or text. Absent = number, boolean or text.
//   With `as: 'decimal'` every literal of the node is decimal text (a string), also one written without a fraction; a path value is decimal text or an integer number,
//   which counts as its decimal text. The run time never tells the kind from the shape of a string (legacy did, for datetime, in `compare` only).

// ---- engine tables (table types only; contexts and decisions stay in the runtime) ----
export interface TransitionDef { event: string; from: string[]; to: string; by: string[]; guard?: GuardData; guardSource?: string; otherwiseForbidden?: string; effects: string[] }
export interface MachineTable { machine: string; states: string[]; initial: string; final: string[]; transitions: TransitionDef[] }
export interface CreateRuleDef { by: string; guard?: GuardData; guardSource?: string; self?: string[] }
export interface DeleteRuleDef { by: string; guard?: GuardData; guardSource?: string }
export interface WriteRuleDef { by: string; fields: string[]; guard?: GuardData; guardSource?: string; effects?: string[] }
export interface CreateTable { entity: string; rules: CreateRuleDef[] }
export interface DeleteTable { entity: string; rules: DeleteRuleDef[] }
export interface WriteTable { entity: string; rules: WriteRuleDef[] }
export type StepRules =
  | { kind: 'transition'; machine: MachineTable; event: string; stateFrom: FactSource }
  | { kind: 'create'; table: CreateTable } | { kind: 'delete'; table: DeleteTable } | { kind: 'update'; table: WriteTable };

// ---- role tables ----
export interface RowCondition { field: string; values?: string[] }                 // values absent = boolean field must be true
export interface RoleTables {
  implications: Readonly<Record<string, string[]>>;                                       // reflexive transitive closure of `implies`
  gates: Readonly<Record<string, RowCondition[]>>;                                        // ADR-0018: claims of implied roles, AND-ed
  authenticated: { role: string; condition: RowCondition | null } | null;
  claims: { role: string; condition: RowCondition }[];
}

// ---- run plan ----
export type ReadIdSource = { kind: 'actor' } | { kind: 'input'; step: number; field: string } | { kind: 'context'; ref: string };
export type ResultIdSource = { kind: 'idempotency' } | { kind: 'input'; step: number; field: string };
export type FactSource =
  | { kind: 'external'; ref: string } | { kind: 'predicted'; value: string } | { kind: 'input'; step: number; field: string }
  | { kind: 'actor' } | { kind: 'session'; field: string } | { kind: 'now' };      // 'session' exists only here, never in a SQL plan (R36, F5)
export interface GuardFact { variable: string; source: FactSource }
export interface RoleFact { role: string; source: FactSource }
export interface ClaimFact extends RowCondition { role: string }
export interface RunRead { entity: string; table: string; idFrom: ReadIdSource; fields: string[]; types: Readonly<Record<string, SqlScalarType>> }
export interface RunResultPlan { entity: string; idFrom: ResultIdSource; state: string | null }
export type RunParamSource =                                                       // 13 kinds. Identity never travels as a parameter: the adapter writes it
  | { kind: 'idempotency_key' } | { kind: 'expected_state'; ref: string } | { kind: 'next_state'; state: string }
  | { kind: 'effects'; effects: string[] } | { kind: 'write_effects' } | { kind: 'event_id'; event: string }
  | { kind: 'input_field'; field: string } | { kind: 'input_target_id' }
  | { kind: 'input_values'; fields: string[] } | { kind: 'input_changes'; fields: string[] }
  | { kind: 'computed'; field: string; ref: string } | { kind: 'not_written'; field: string; contract: 'untouched' | 'cleared' }
  | { kind: 'on_behalf_of' };                                                      // the user a system entry acts for; SQL may only record it (R36, F6)
export interface RunParam { name: string; source: RunParamSource }
export type RunCall = { kind: 'composite' } | { kind: 'named'; params: RunParam[] } | { kind: 'manual' };
export interface VisibilityRule { by: string[]; when: GuardData | null }
export interface RunStep {
  op: string; alias: string; label: string; aggregate: string; repeat: boolean; self: boolean;
  rules: StepRules;
  visibleTo: VisibilityRule[];
  guardFacts: GuardFact[]; roleFacts: RoleFact[]; claimFacts: ClaimFact[];
  unresolvableRoles: string[]; inputKeys: string[];
}
export interface RunPlan {
  id: string;                            // '{action}' or '{usecase}.{save}'; the id refusals and logs carry
  label: string;
  entry: 'human' | 'system';             // system: no Server Action is generated (ADR-0024)
  rpc: string; call: RunCall;
  reads: RunRead[]; expectedKeys: string[]; steps: RunStep[];
  invariantHooks: string[]; computes: string[];
  result: RunResultPlan;
  attributes: { destructive: boolean; bulk: boolean };
}
export interface FunctionSignature { identity: boolean; onBehalfOf: boolean; params: string[] }           // identity: the function declares p_actor_id
export interface SystemEntry { id: string; kind: 'scan' | 'job' | 'inbound' | 'sign_in'; operations: string[] }
export interface ActorPolicy { actorTable: string; keyColumn: string; sessionFields: string[]; erased: { column: string; value: string } | null }
export interface ListPlan { id: string; rpc: string; forRoles: string[]; cursor: SqlScalarType[] }
export interface PlanSet {
  queries: Readonly<Record<string, ListPlan>>;
  version: typeof PLAN_VERSION;
  operations: Readonly<Record<string, RunPlan>>;
  functions: Readonly<Record<string, FunctionSignature>>;                                 // every generated and declared hand function the product may call
  roles: RoleTables;
  mfa: { scope: 'all' } | { scope: 'roles'; roles: string[] } | null;
  systemEntries: SystemEntry[];
  actorPolicy: ActorPolicy | null;
  invariantMessages: { match: string; invariant: string }[];
}

// ---- browser defense data (R36, F12): declared once here; pipeline and host-next read this type ----
export interface DefenseHeader { name: string; value: string }
export interface CspDirective { name: string; sources: string[] }
export interface BrowserDefenseData {
  headers: DefenseHeader[];                                                        // HSTS, nosniff, Referrer-Policy, frame denial
  csp: { directives: CspDirective[]; nonceDirectives: string[]; development: (CspDirective & { reason: string })[] };
  noStore: DefenseHeader; clearSiteData: DefenseHeader;
  relaxations: { directive: string; source: string; reason: string }[];
  gateExcludedPrefixes: string[];
  originCheck: 'same-origin-on-unsafe-methods'; cors: 'none';
}
export const DEFENSE_FLOOR: {                                                      // minimum values and banned sources; data, read by the floor check and by host-next at start
  hstsMinMaxAge: 31536000; hstsIncludeSubDomains: true; requiredHeaders: string[]; contentTypeOptions: 'nosniff'; strictReferrer: string[]; frameOptions: string[];
  forbiddenStaticHeader: string;                                                   // regex source: content-security-policy | access-control-*
  csp: Record<string, { allowed: string[]; required: string[]; relaxable: boolean; banned: string[] }>;
  productionBanned: Record<string, string[]>;
  nonceRequired: string[];                                                         // directives that must be in `csp.nonceDirectives`: script-src
  noStore: { name: 'cache-control'; directive: 'no-store' };                       // `BrowserDefenseData.noStore` has this name, and its value contains this directive
  clearSiteData: { name: 'clear-site-data'; kinds: string[] };                     // every kind must be in `BrowserDefenseData.clearSiteData`: "cache", "cookies", "storage"
  gatePrefix: string;                                                              // regex source: the spelling a `gateExcludedPrefixes` entry must have
};
// Every value above is the legacy floor's (legacy browser-defense.ts). The floor's rules that have no value are not fields; `defenseFloorProblems` (section 10) judges them:
//   header names are matched without regard to case; one header per name; no line break in a header name or value; one CSP directive per name;
//   every directive named in `csp` is in the CSP; a source outside its `allowed` list needs a relaxation; no line break, `;` or empty value in a directive; every name in
//   `nonceDirectives` is a directive of the CSP; a relaxation has a reason, names a directive the floor marks relaxable, and its source is written in the production CSP;
//   a development source has a reason, names a directive of the production CSP that the floor does not mark unrelaxable, and is not in that directive's `banned` list.

// ---- catalogs ----
export type RouteClass = 'public' | 'session' | 'machine';
export interface RouteClasses { rules: { pattern: string; class: RouteClass }[] }
export interface HttpEntry { id: string; urlPath: string; methods: string[]; kind: 'job' | 'inbound' | 'auth_callback' | 'auth_start' | 'auth_logout' | 'external_endpoint'; originGuard: boolean }
// [frame] JobCatalog, NotificationCatalog, ConfigCatalog, AuthFlow, ExternalCatalog, LintFacts, LabelTables, TokenTables:
//   one interface per catalog; closed framework axes (JobSource, JobOnFailure, ConfigRequirement) are unions here; product words are `string`.
//   Member text enters in the contract batch of the stage that lowers the kind (K8). Field source: the legacy generated module of the same name.
```

### 4.2 `./test-data`

```ts
export const TESTDATA_VERSION = 1 as const;
import type { RefusalKind, Stage } from './plan';                                  // relative import inside the package; the package has no external import

export type Scalar = string | number | boolean | null;
export interface WorldRow { aggregate: string; table: string; key: string; values: Readonly<Record<string, Scalar>> }          // column name = field name (PS-001)
export type ActorPosition = 'holder' | 'row_without_claim' | 'no_row' | 'anonymous';
export interface WorldActor { key: string; position: ActorPosition; role: string | null; row: string | null;        // row = key of the actor's own WorldRow
  userId: string | null; assurance: 'single' | 'multi' }
export interface World { id: string; now: string; rows: WorldRow[]; actors: WorldActor[] }    // now: ISO 8601 instant

export interface OperationRequest {
  operation: string; actor: string;
  target: string | null;                 // row key; null for create
  input: Readonly<Record<string, Scalar>>; expected: Readonly<Record<string, string | null>>;
}
/** The answer every party gives for one request: reference interpreter, runtime engine, generated SQL, and the plan's own expectation (R32). */
export type Answer = { outcome: 'permit' } | { outcome: 'refuse'; kind: RefusalKind; stage: Stage; word: string | null };
export interface OperationCell { id: string; world: string; request: OperationRequest; expected: Answer; tags: string[] }   // tags: plan tags this cell witnesses
export interface RlsCell { world: string; actor: string; row: string; visible: boolean; hidden: string[] }                  // hidden: fields that must read as null
export interface WritableCell { world: string; actor: string; row: string; fields: string[] }                               // fields the actor may change
export interface Obligation { tag: string; operation: string | null; table: string | null; witness: [cell: string, cell: string] | { unreachable: string } }
export type ConcurrencyForm = 'occ_parent_moves' | 'guard_parent_moves' | 'actor_loses_role' | 'gate_column_moves' | 'deadline_passes_in_wait'
  | 'same_key_twice' | 'delete_then_resend' | 'mutual_edit' | 'cascade_vs_child_update' | 'tail_number_race' | 'ceiling_race' | 'erase_vs_personal_edit'
  | 'inbound_duplicate_concurrent';
export interface ConcurrencyCase { form: ConcurrencyForm; world: string; first: OperationRequest; second: OperationRequest | null; expect: { firstOutcome: Answer; secondOutcome: Answer | null; effects: number } }
export interface ManualDecisionCase { operation: string; decisionFn: string; cells: string[] }                              // decision-only comparison for runner: manual (R36, F7)
export interface GeneratedCase { tc: string; specIds: string[]; suite: string; title: string }                              // R14: read by trace checks, emit/ts and emit/docs
/** R62. What the reference side writes: the cells it enumerated from the Spec (never from a plan) and its answers. `testkit ./oracle` reads it; a product gets it from `bin oracle`. */
export interface OracleData {
  version: typeof TESTDATA_VERSION;
  worlds: World[];
  operations: { id: string; world: string; request: OperationRequest; answer: Answer }[];
  rls: RlsCell[]; writable: WritableCell[];
}

// structure parity is kept only for grants, functions and locks (R40)
export interface GrantExpectation { object: string; objectKind: 'table' | 'view' | 'function' | 'sequence' | 'schema' | 'database'; role: string; privileges: string[] }
export interface FunctionExpectation { signature: string; security: 'definer' | 'invoker'; searchPath: ''; executors: string[] }
export interface LockExpectation { function: string; cell: string; locks: { table: string; row: string; mode: 'share' | 'update' }[] }

export interface TestData {
  version: typeof TESTDATA_VERSION;
  worlds: World[];
  operations: OperationCell[]; rls: RlsCell[]; writable: WritableCell[];
  obligations: Obligation[]; concurrency: ConcurrencyCase[]; manual: ManualDecisionCase[];
  folded: { operation: string; axis: string; kept: string[] }[];                   // what folding removed, by name
  grants: GrantExpectation[]; functions: FunctionExpectation[]; locks: LockExpectation[];
  cases: GeneratedCase[];
}

// ---- what a world must satisfy ----
export class WorldError extends Error {}
export type ColumnKind = 'uuid' | 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime';
export interface ColumnShape { kind: ColumnKind; nullable: boolean; values?: string[]; min?: number; max?: number; maxLength?: number }
type Values = WorldRow['values'];
export interface UniqueShape { name: string; columns: string[]; where: { source: string; holds: (values: Values) => boolean } | null }
export interface TableShape { table: string; aggregate: string; columns: [name: string, shape: ColumnShape][]; uniques: UniqueShape[] }
export interface WorldShape { spec: string; tables: TableShape[]; actorTable: string | null; roles: { id: string; claim: string | null }[] }
export interface Target { id: string; row: WorldRow | null }
export function admitWorld(given: World, shape: WorldShape): World;
export function assertAdmitted(world: World, shape: WorldShape): void;
export function admitRequest(asked: OperationRequest): OperationRequest;
export function admitTransition(given: { world: World; shape: WorldShape; table: string; stateColumn: string }, request: OperationRequest): { target: Target; expected: string; actor: WorldActor };
```
chosen: `./plan` and `./test-data` with separate versions, no mirror of compiler IR (R40); rejected: one `PLAN_VERSION` over five files (area D, R22). `UiData` has its own entry `./ui` and its own version (section 4.4): it is read by `@kaninabe/ui`, which neither the executor nor the testkit is.
chosen: `lower/worlds` builds `TestData` directly; world ids are plain strings (review finding 6); rejected: a compiler-side `Worlds` over `QName`/`Ident` plus a contract mirror (area C + D).
chosen: explicit cells with `expected: Answer` (this book); rejected: C's `axes + ExpectRule` computed by the runner, because the reference interpreter, the engine and the SQL must be asked the same enumerated request, and a runner that expands axes is a fourth implementation.
chosen: `RoleTables.authenticated: { role, condition } | null`, held only by an actor with a row (R36); rejected: D's `authenticatedWhen: RowCondition | null`, which can express "authenticated without a row".
chosen: the three resend words `resend_input_mismatch`, `resend_expired`, `resend_target_deleted` are kind `guard` (UC412) as legacy raises them (R35: no behaviour change); rejected: the earlier text of this book, which had them as `conflict`.
chosen: `SHAPE_ORDER` as contract data with the role first (table 4.3); rejected: the legacy order state, role, guard, which told a caller without the role the state of the target, and C's order keyed by policy (no `refusal_policy` key exists).
chosen: `rolesOf` is a `runtime` function over `RoleTables` (section 22); the contract holds only the table type.

### 4.3 Refusal decision table (R64)

One row per situation. A request is refused in this order: the shape of the input and the operation, then role, premise, state, guard, race, post. The stage sequence of a shape is `SHAPE_ORDER`. `kind`, `code` and `prefix` are the rows of `REFUSALS`; in a database refusal the SQLSTATE says the kind, the detail is `{"stage":…,"word":…}` and the message is `<prefix><operation id>` and nothing else. The table adds no behaviour: it lists what `REFUSALS`, `MISCONFIGURED_CODE`, `SHAPE_ORDER`, `STAGE_KIND`, `FRAMEWORK_DETAIL_WORDS` and `runtime ./result` already fix, and the differential job (R34) is the proof against legacy. The generated SQL, the runtime engine, `lower/worlds` and the reference interpreter read these tables and no other.

| situation | decided at stage | refusal kind | SQLSTATE or code | wire word (prefix; detail word) | `ActionError` the caller sees |
|---|---|---|---|---|---|
| the actor may not see the target: no read rule of a role the actor holds covers it, or a rule with a condition does not hold for it, also when the row does not exist | `role` | `forbidden` | `UC403` | `usecase_forbidden:`; no word | `forbidden` |
| the target does not exist, asked by an actor who may see the target | `premise` | `conflict` | `UC409` | `usecase_conflict:`; `target_missing` | `guard_unsatisfied`, `blockedBy: 'state'` |
| wrong state (no transition from the current state; engine reasons `invalid_from`, `unknown_event`) | `state` | `conflict` | `UC409` | `usecase_conflict:`; the engine reason | `guard_unsatisfied`, `blockedBy: 'state'` |
| missing role (the actor holds no role that may run the operation; engine reason `role_forbidden`) | `role` | `forbidden` | `UC403` | `usecase_forbidden:`; no word | `forbidden` |
| tenant mismatch (the actor holds the role for another tenant; the role does not resolve on this row) | `role` | `forbidden` | `UC403` | `usecase_forbidden:`; no word; not distinguishable from a missing role on the wire | `forbidden` |
| guard false (engine reasons `guard_unsatisfied`, `guard_unknown`) | `guard` | `guard` | `UC412` | `usecase_guard:`; `guard_unsatisfied` (`guard_unknown` closes to the same word); retry hint when the guard has a deadline | `guard_unsatisfied`, `blockedBy: 'guard'` |
| stale version (an expected value in `p_expected` no longer holds) | `premise` when seen before the write; `race` when the write matches zero rows | `conflict` | `UC409` | `usecase_conflict:`; `stale` | `guard_unsatisfied`, `blockedBy: 'state'` |
| duplicate key on create, resend with the same key | `resend` | `conflict` for `resend_already_saved`; `guard` for `resend_input_mismatch`, `resend_expired`, `resend_target_deleted` | `UC409`; `UC412` for the three | prefix of the kind; the detail word | `guard_unsatisfied` |
| duplicate key, declared uniqueness or exclusion violated | `post` (constraint) | `conflict` | PostgreSQL class 23 (`23505`, `23P01`), mapped through `invariantMessages` | constraint name → invariant id | `invariant_violated` |
| input invalid | before any database call (`humanAction` step parse; `validate` of the function for a system entry) | none (not a refusal kind) | no SQLSTATE; code `invalid_input` (`CONSTRAINT_VIOLATION` = `check_violation` when only the DDL CHECK catches it) | `invalid_input` | `invalid_input` with `issues` |
| system failure (transport, timeout, unknown SQLSTATE, serialization failure) | none | none | any other SQLSTATE or transport error, and a refusal code whose detail cannot be read or whose message names another operation, and `UC500` whose message is not the operation id; never mapped to a refusal kind | `temporarily_unavailable` | `temporarily_unavailable` with `commit` `not_committed` or `unknown` |
| the isolation level of the transaction is not `read committed` (section 19.3) | none | none | `MISCONFIGURED_CODE` (`UC500`), and the message is the operation id and nothing else | no word | `misconfigured` with `commit` `not_committed` |

A situation not in this table is a `contract-change`. A row of this table is quoted in the brief of every unit that implements a decision (R68).

The words a stage may carry. A word of another stage, or a stage whose kind is not the SQLSTATE's, is no refusal. The one exception is the `resend` stage: its kind is `conflict`, and a refusal there that carries one of the three words `resend_input_mismatch`, `resend_expired`, `resend_target_deleted` takes the kind `guard` of that word (`UC412`), as section 4.1 and the table above say. The runtime and the database give the same word for the same event, so the `ActionError` is the same whichever finds it.

| stage | word |
|---|---|
| `role` | none |
| `premise` | `target_missing` or `stale` |
| `state` | `invalid_from` or `unknown_event` |
| `guard` | none, `guard_unsatisfied`, a declared detail word, or a framework word that a trigger raises |
| `resend` | a framework word of the resend (required) |
| `race` | `stale` |
| `post` | none, or a declared detail word |


### 4.4 `./ui` (skeleton 2; the screens, as data)

`@kaninabe/contract/ui` is the one thing `@kaninabe/ui` reads: what each screen is, as plain data. Ids are plain strings; the contract holds no compiler brand and no function. A change of a member is a change of `UI_DATA_VERSION`. Section 28 says how it is made (28.4) and how it is read (28.5). **Ran:** the whole entry (skeleton 2, the type checks of every package that imports it, 558 tests of the `ui` suite).

```ts
export const UI_DATA_VERSION: 1;
export const SIGN_IN_PATH: '/sign-in';
export type LabelTable = 'field' | 'event' | 'screen' | 'part' | 'state';
export interface LabelRef { table: LabelTable; key: string }
export type LabelTables = Record<LabelTable, Record<string, string>>;     // the words of the product; a name of the spec is never shown in place of a missing word
// how a value is shown. A value of a state is shown by its label: key `{machine}.{value}` in the table `state`
export type CellData = { cell: 'text' } | { cell: 'datetime' } | { cell: 'state'; machine: string };
export type CellKind = CellData['cell'];
export type ColumnData = { field: string; label: LabelRef } & CellData;
export interface ButtonData {
  op: string; label: LabelRef; leaf: string;
  roles: string[];                // the roles that the operation names
  expectedField: string;          // the key of the input that carries the state that was seen: the name the plan of the operation has (`expectedKeyOf`, section 9)
  expectedState: string;          // the one state the operation starts from
}
export interface TablePartData {
  kind: 'table'; stateColumn: string | null; id: string; testId: string; label: LabelRef; read: string;
  columns: ColumnData[]; buttons: ButtonData[]; paging: 'cursor' | 'none';
}
export type PartData = TablePartData;
export interface LinkData { id: string; to: string; toPath: string; testId: string; label: LabelRef; visibleTo: string[] }   // visibleTo: the roles that may open the target; empty: everybody
export interface LandingData { op: string; navigation: string | null; screen: string | null; refresh: boolean }
export interface ScreenData {
  id: string; name: string; path: string; testId: string; title: LabelRef;
  requiresAuth: boolean; roles: string[]; container: 'generated' | 'hand';
  slots: { header: string[]; center: string[]; footer: string[] };       // parts are placed in `center` only: a part in `header` or `footer` is a finding (SYN7); the two lists are always empty
  parts: Record<string, PartData>; links: LinkData[]; landings: LandingData[]; states: 'empty'[];
}
export interface NavData { screen: string; path: string; testId: string; label: LabelRef; visibleTo: string[] }
export interface UiData { version: typeof UI_DATA_VERSION; signInPath: string; screens: Record<string, ScreenData>; nav: NavData[]; tables: LabelTables }
```

The entry screen (28.3) is **decided, not run**: `UiData` gets a member `entry: string` (the `name` of a screen) in order 2 (`contract/ui`); `lower/screens` fills it in order 3b. `ScreenPlans.ui` is `null` for a product that has no screens, and then no `ui-data.ts` is printed. The type above is the one that ran.

---

## 5. `spec`, unit `syntax`, the layer units `spec/product`, `spec/domain`, `spec/access`, `spec/data`, `spec/ops`, `spec/ui`, and the kind table of unit `model` — `compiler/spec` (prefix SY; unit `model`: SM)

Text of one document → `RawDoc<K>` plus syntax findings. Knows no other document, no entity name, no expression grammar (expressions are strings here), no directory.

The names of this section are exported from eight unit entries, as the unit rules of `module-tree.json` require: `syntax` imports no sibling, each layer unit imports `syntax` only, `model` imports all seven. 5.1 is the entry of `syntax`, 5.2 the entries of the six layer units, 5.3 the part of the entry of `model` that needs every layer (the rest of that entry is section 7). Promises of 5.1 and 5.2 have the prefix SY; promises of 5.3 have the prefix of `model` (SM).

Finding ids owned by this section (all are given by `syntax`): `SYN1` no front matter or unreadable YAML, `SYN2` unknown `doc_type`, `SYN3` unknown key, `SYN4` missing required key, `SYN5` mistyped value, `SYN6` relation violated, `SYN7` key not supported in v3.0.

### 5.1 Unit `syntax` — `compiler/spec/syntax`

Landed: `compiler/spec/src/syntax/index.ts`: `KindId`, `ExprPositionName`, `Schema`, `Infer`, `s`, `Optional`, `Omission`, `ObjectOf`, `Relation`, `KindSchema`, `defineKind`, `sniffKind`, `parseWith`, `KeyInfo`, `keysOfSchema`, `at`
Landed: `compiler/spec/src/product/index.ts`: `PRODUCT_KINDS`
Landed: `compiler/spec/src/domain/index.ts`: `DOMAIN_KINDS`
Landed: `compiler/spec/src/access/index.ts`: `ACCESS_KINDS`
Landed: `compiler/spec/src/data/index.ts`: `DATA_KINDS`
Landed: `compiler/spec/src/ops/index.ts`: `OPS_KINDS`
Landed: `compiler/spec/src/ui/index.ts`: `UI_KINDS`
Landed: `compiler/spec/src/model/index.ts`: `KINDS`, `RawDoc`, `parseDoc`, `keysOf`

Everything here is independent of the 22 schemas: the unit holds the schema language and applies a schema it is handed. It never holds the schema of a kind.

```ts
export type KindId = 'product_roots' | 'directory_guide' | 'role_spec' | 'entity_spec' | 'state_spec' | 'access_spec'
  | 'invariant_spec' | 'action_spec' | 'query_spec' | 'usecase_spec' | 'data_table' | 'notification_spec' | 'job_spec'
  | 'auth_spec' | 'config_spec' | 'external_spec' | 'surface_spec' | 'guarantee_spec' | 'screen_spec' | 'chrome_spec'
  | 'ux_principles_spec' | 'design_token_spec';                                    // 22 kinds (R8)
export type ExprPositionName = 'guard' | 'when' | 'reads_when' | 'binding' | 'precondition' | 'query_filter' | 'index_where' | 'formal';   // same spelling as expr.PositionName; a conformance test compares the two lists

// the schema language: a closed set of combinators. A schema file contains only calls of these (file class `*.schema.ts`, R41)
export interface Schema<T> { __out?: T }                                           // opaque
export type Infer<S> = S extends Schema<infer T> ? T : never;
export const s: {
  text(doc: string): Schema<string>;
  int(doc: string, range?: { min?: number; max?: number }): Schema<number>;
  bool(doc: string): Schema<boolean>;
  oneOf<const V extends string>(values: readonly V[], doc: string): Schema<V>;
  name(space: string, doc: string): Schema<string>;                                // a reference by name; resolved by spec. space: 'role' | 'entity' | 'field' | 'event' | …
  expr(position: ExprPositionName, doc: string): Schema<string>;
  condition(position: ExprPositionName, doc: string): Schema<string | true>;       // an expression, or `true` without quotes = no condition (5.3)
  list<T>(item: Schema<T>, doc?: string): Schema<T[]>;
  map<T>(value: Schema<T>, doc?: string): Schema<Record<string, T>>;
  object<F extends Record<string, Schema<unknown> | Optional<unknown>>>(fields: F, relations?: readonly Relation<keyof F & string>[]): Schema<ObjectOf<F>>;
  opt<T>(schema: Schema<T>, omitted: Omission): Optional<T>;                       // the key may be left out, and `omitted` says what that means
  unsupported(doc: string, since: 'v3.1'): Optional<never>;                         // key is known but gets the finding "not supported" (R37, principle P7)
};
export interface Optional<T> { __opt?: T }
export type Omission = 'strict' | 'neutral';                                       // see below: there is no value `loose`
export type ObjectOf<F> = { readonly [K in keyof F as F[K] extends Optional<unknown> ? never : K]: Infer<F[K]> }
                        & { readonly [K in keyof F as F[K] extends Optional<unknown> ? K : never]?: F[K] extends Optional<infer T> ? T : never } & { $at: string };
export type Relation<K extends string> =                                           // key-presence relations, optionally conditioned on a literal value (review finding 32)
  | { kind: 'requires'; key: K; needs: K; when?: { key: K; equals: string } }
  | { kind: 'excludes'; key: K; with: K }
  | { kind: 'one_of'; keys: readonly K[] };

export interface KindSchema<K extends KindId> { id: K; docType: string; body: Schema<unknown>; standard: string }      // standard: path of the writing standard under docs/rules
export function defineKind<const K extends KindId, B extends Schema<unknown>>(def: { id: K; docType: string; standard: string; body: B }): KindSchema<K> & { body: B };

export function sniffKind(text: string, file: string): Result<KindId | null>;      // reads doc_type only; null = no front matter
export function parseWith<B extends Schema<unknown>>(body: B, text: string, file: string): Result<Infer<B>>;      // the front matter of `text` against `body`: the top-level key `doc_type` belongs to no `body` and is skipped; unknown, missing, mistyped or unsupported key = finding SYN1, SYN3..SYN7
export interface KeyInfo { path: string; type: string; required: boolean; doc: string; omitted?: Omission; expr?: ExprPositionName; unsupported?: 'v3.1' }
export function keysOfSchema(body: Schema<unknown>): KeyInfo[];                    // every key path of `body`, in declaration order; `omitted` is there exactly for a key with `opt`
export function at(node: { $at: string }, key?: string, index?: number): string;   // pointer of a child
```

**A key that may be left out declares what its omission means.** A schema that lets a key be left out says the meaning of the omission as one of two values: `strict` (forbidden, empty, or bounded) or `neutral` (the key touches neither safety, authority nor quantity). There is no value `loose`. A closed list names the keys that touch safety, authority or quantity, and a key of that list declared `neutral` is red. The list starts with the four keys whose omission is an error (`guard` of an event, `when` of a read rule, `max_length` of a text field, `requires_auth` of a `gate`), the keys that already fall to the strict side (`by` of an event, the role rows of `reads`, `paging` of a query, `roles` of a `gate`, `session` of a field), and `creates[].when`, `writes[].when`, `deletes[].when`, which no schema accepts yet: they are listed by name first, so that the PR that adds them cannot declare them `neutral`. For the same reason it has `scope` of `reads`, `by` of `creates`, `writes` and `deletes`, `fields` of `writes`, and the keys of an event below `machines` too. `opt` carries the declaration as its second argument, and `KeyInfo.omitted` shows it. The list is a table inside the unit `syntax`, by kind and key path, and `defineKind` throws for a schema that breaks it: no schema that breaks it can be loaded. `reads`, `max_length`, `session` and `paging` may be `opt` with `strict`, and every other key of the list may not be `opt` at all. A key of the list may not be missing where the schema has the mapping that holds it, nor be `unsupported` there, and neither that mapping nor one around it may be declared `neutral`. That a text field has `max_length` or `unbounded` is checked by `model`, which knows the type of the field.

### 5.2 The six layer units — `compiler/spec/product`, `domain`, `access`, `data`, `ops`, `ui`

```ts
// [frame] PRODUCT_KINDS, DOMAIN_KINDS, ACCESS_KINDS, DATA_KINDS, OPS_KINDS, UI_KINDS:
//   one const per layer unit, and the only name of this section that its entry exports.
//   Rule of construction, the same for all six: an object whose keys are kinds of that layer (`module-tree.json`, `layers`) and whose value at key K is
//   the result of `defineKind` with `id: K`; the declared type keeps each `body` (it is not widened to `KindSchema<K>`). A key enters with the unit that
//   lands the schema of that kind; before the first one the const is the empty object, and after the last one the keys are exactly the kinds of the layer.
//   The member text of a `body` is its schema file (R41); unlike the other frames (K8), it never enters this book.
```

### 5.3 The kind table — `compiler/spec/model`

Exported from the entry of the unit `model`, together with the names of section 7.

```ts
export const KINDS: typeof PRODUCT_KINDS & typeof DOMAIN_KINDS & typeof ACCESS_KINDS & typeof DATA_KINDS & typeof OPS_KINDS & typeof UI_KINDS;   // the one table: parsing, allowed keys and the key reference docs come from it (R11)
export type RawDoc<K extends keyof typeof KINDS> = Infer<(typeof KINDS)[K]['body']>;
export function parseDoc<K extends keyof typeof KINDS>(kind: K, text: string, file: string): Result<RawDoc<K>>;      // parseWith over the `body` of KINDS[kind]
export function keysOf(kind: keyof typeof KINDS): KeyInfo[];                       // keysOfSchema over the `body` of KINDS[kind]
```

`UI_KINDS` is the closed range of `screen_spec` of section 28.1: a key that it does not read is a finding of the reader (`SYN7`, `SYN3`, `P5`, `P0`; section 28.1 names each), never read as nothing.

chosen: the kind table in the entry of `model`, built over the kind-independent functions of `syntax` (`parseWith`, `keysOfSchema`); rejected: `KINDS` in the entry of `syntax`, because `syntax` may import no layer unit, and `{ [K in KindId]: KindSchema<K> }` as its type, because it widens every `body`, so that `RawDoc<K>` would be `unknown`.


**A value reads one way only.** A value of a spec must be readable in one way by how it is written. What can be read in two ways is an error, not a choice; a spelling whose meaning changes with what else is declared is not accepted. `expr` and the resolution of `spec/model` follow this table, and a test holds every "two ways" example of it.

| place of a value | error | the one reading |
|---|---|---|
| YAML value | `yes`, `no`, `on`, `off`, `y`, `n`, `True`; `null`, `~`; a number with a leading zero, a base prefix, `+`, `_` or an exponent, or one that JavaScript rounds; an unquoted date or time; tag, anchor, alias, `<<`; a `#` comment after a value on its line; a key that is not a string; a text without quotes that goes on on the next line; a directive (`%`), `---` or `...` inside the front matter | `true` / `false`; no value is written as nothing; a number is `-`, digits and a fraction; a comment stands on a line of its own; the key `on` is the string key `on` |
| text | a form other than NFC; a character that shows nothing | a name is lower-case letters, digits and `_` (a document id may also join parts with one `-` or `_`) |
| operand of an expression | in a value place (the right side of a comparison, the list of `in`), an unquoted word that is no value of the enum and no `true` / `false`; a number with a leading zero or `+`; `== null`; `actor` without `.id`; `and` mixed with `or` without brackets; `not` not followed by `(`; a field compared with itself | text is `'…'`; a field on the left side, or after `contains`, is `field` or `entity.field`, and in a value place `entity.field` (the list of `in` takes literals only, section 6); absence is `is null` |
| name | a field named like its entity, a state, a value of an enum or a word of the expression language; a name written twice | the key that holds a name says its kind, so two things of different kinds may share a name |

Text inside `'…'` and a label may hold full-width characters and spaces; a sort key without `asc` or `desc` is ascending.

**A key that is left out falls to the strict side.** The yardstick: a key whose omission would widen *who*, *which rows* or *how much* makes its omission an error, and the spec must write the loosening. Every other key may have a default, and the default is a fixed rule. *Who* is the roles and actors that reach an operation or a row; *which rows* is the rows that can be seen and written; *how much* is the number of rows one call can take and the size of one value (for a text, its length). Whether a value is present (`required`) and the range of a value (`min`, `max`) widen none of the three, so they are on the default side: this is the result of the yardstick, not an exception to it.

| key | when left out | to loosen, write |
|---|---|---|
| `guard` of an event | error | `guard: true` (no condition) |
| `when` of a read rule | error | `when: true` (no condition; `scope` and `filters` still apply) |
| `max_length` of a text field | error | `max_length`, or `unbounded: <reason>` |
| `requires_auth` of the `gate` of a screen | error: it has no default | `requires_auth: false` is an `unsupported` finding in this version |
| `required` of a field | default: `null` is allowed | |
| `min`, `max` of a field | default: the range of the type | |
| `filters` of a query (`Query.where`; not the `filters` of a read rule) | default: no narrowing. It narrows what is shown; authority is held by the role, `when` and the database | |
| `unique` of an index | default: the index states no uniqueness. Uniqueness comes from the declaration of an invariant | |
| `personal` of a field | always left out in this version: writing it is an error (`unsupported`). The unit that handles personal data makes it required | |

`true` here adds no grammar: in a value place, the only words written without quotes stay the values of an enum and `true` / `false`. The `true` of `guard` and `when` is not an expression: it is accepted only when it is the whole value. The value in `spec/model` is then `null` (`Event.guard` and `ReadRule.when` as declared), and `null` means "written as no condition". An omission is a finding and never reaches `spec/model`. A whole value of `false`, and a quoted `"true"`, are findings. The plan of `guard: true` or `when: true` is the plan of no condition. Only `unbounded` asks for a reason: the reason is not empty, and it is printed neither into SQL nor into a comment of SQL.

`creates[].when`, `writes[].when` and `deletes[].when` are treated like the `when` of a read rule from the moment these keys are accepted (an omission is a finding; with no condition, write `when: true`). The schema of the first skeleton has neither the three keys nor `creates`, `writes` and `deletes`, so writing one is an error: a schema that takes one of the three mappings must take its `when`.

---

## 6. `expr` — `compiler/expr` (prefix XP)

Landed: `compiler/expr/src/index.ts`: `CompareOp`, `WholeNumber`, `wholeNumber`, `DecimalText`, `decimalText`, `Literal`, `Span`, `Node`, `RawPath`, `parseExpr`, `printExpr`, `mapPaths`, `ValueKind`, `PathType`, `TypeEnv`, `PositionName`, `PositionRule`, `POSITIONS`, `TypedPath`, `Expr`, `ExprProblem`, `typeExpr`, `Truth`, `Value`, `Valuation`, `evaluate`, `holds`, `pathsOf`, `toGuardData`, `compareDecimal`, `SemanticCase`, `SEMANTIC_CASES`, `ExprBackend`, `runCaseKit`

```ts
export type CompareOp = '==' | '!=' | '<' | '<=' | '>' | '>=';
export type WholeNumber = number & { __whole: never };                             // a whole number that JavaScript holds without rounding; -0 is none
export type DecimalText = string & { __decimal: never };                           // a decimal as `./test-data` writes it: no needless zero in front, no `+`, no exponent, no sign on a zero, at most 31 digits and a fraction of at most 30
export function wholeNumber(value: number): WholeNumber | null;                    // the only maker of each: null when the value is not of the form
export function decimalText(text: string): DecimalText | null;
export type Literal = { kind: 'number'; value: WholeNumber } | { kind: 'symbol'; value: string } | { kind: 'text'; value: string } | { kind: 'decimal'; text: DecimalText };   // decimal: kept as text, with the scale that was written
export interface Span { offset: number; length: number }
/** The one AST. P is what a path position holds: RawPath after parsing, TypedPath<R> after typing, a bind key (string) inside a plan Cond. */
export type Node<P> =
  | { kind: 'and' | 'or'; left: Node<P>; right: Node<P> }
  | { kind: 'not'; operand: Node<P> }
  | { kind: 'compare'; path: P; op: CompareOp; rhs: Literal | { kind: 'path'; path: P }; span: Span }
  | { kind: 'in'; path: P; values: Literal[]; span: Span }
  | { kind: 'contains'; path: P; ref: P; span: Span }
  | { kind: 'null'; path: P; span: Span };
export interface RawPath { segments: string[]; span: Span }
export function parseExpr(source: string): { ok: true; ast: Node<RawPath> } | { ok: false; error: { message: string; span: Span } };
export function printExpr(ast: Node<{ segments: readonly string[] }>): string;     // canonical text; printExpr(parse(s)) re-parses to an equal AST, unless it is longer or deeper than an expression may be (the text of `not in` grows by a bracket)
export function mapPaths<P, Q>(ast: Node<P>, f: (path: P) => Q): Node<Q>;          // the only tree rewriter other modules may use
```

**Normal form** (the only form that exists after `parseExpr`): `x not in […]` is `not(in)`; `x is not null` is `not(null)`; `and` / `or` are left-associated binary nodes, and the two are mixed only with brackets; no parenthesis node exists; a number token without a fraction is `number`, with a fraction is `decimal`; the operand before an operator, and the one after `contains`, is always a path, also when it is a bare word; in a value place a bare token is a path only when it contains a dot or is `actor` or `now`, and every other bare word is a `symbol`, which stands only for a value of an enum or for `true` / `false` (section 5). The list of `in` holds literals only (a number, a text in `'…'`, a value of an enum, `true` / `false`) and at least one; a path, `actor`, `now` or `null` there is an error. `not` is followed by `(`. A number that its literal cannot hold, a text with a NUL or with half a character, more than 64 open brackets and more than 10,000 characters are errors.

```ts
export type ValueKind = 'boolean' | 'integer' | 'decimal' | 'datetime' | 'date' | 'text' | 'enum' | 'ref' | 'ref_set';
export interface PathType<R> { kind: ValueKind; values?: string[]; nullable: boolean; resolved: R }
export interface TypeEnv<R> { resolve(segments: readonly string[]): { ok: true; type: PathType<R> } | { ok: false; reason: string; ambiguous?: string[] } }
export type PositionName = 'guard' | 'when' | 'reads_when' | 'binding' | 'precondition' | 'query_filter' | 'index_where' | 'formal';
export interface PositionRule { nullTest: boolean; actorAttributes: boolean; now: boolean; runtime: boolean }
export const POSITIONS: { readonly [K in PositionName]: PositionRule };
//                 nullTest  actorAttributes  now    runtime
// guard            false     true            true   true
// when             false     true            true   true
// reads_when       false     false           false  true
// binding          false     false           false  true
// precondition     false     true            true   true
// query_filter     false     true            true   false      (SQL only)
// index_where      false     false           false  false
// formal           true      false           false  false
export interface TypedPath<R> { segments: string[]; key: string; type: PathType<R> }                    // key = segments.join('.'): the one join rule for valuations and bind keys
export interface Expr<R> { source: string; ast: Node<TypedPath<R>>; position: PositionName }
export interface ExprProblem { code: 'syntax' | 'path' | 'ambiguous_path' | 'literal' | 'operator' | 'position'; message: string; span: Span }
export function typeExpr<R>(source: string, env: TypeEnv<R>, position: PositionName): { ok: true; expr: Expr<R> } | { ok: false; problems: ExprProblem[] };   // reports all problems, not only the first

export type Truth = 'true' | 'false' | 'unknown';
export type Value = string | number | boolean | null | string[] | undefined;       // undefined = not supplied. decimal and datetime travel as strings; where a decimal is compared (a node that gets `as: 'decimal'`), the value of a decimal path is decimal text or an integer number, and that of an integer path an integer number; a number counts as its decimal text
export type Valuation = (key: string) => Value;
export function evaluate<R>(expr: Expr<R>, valuation: Valuation): Truth;           // the reference meaning: Kleene three-valued; a null or missing or mistyped value makes a comparison atom unknown; `null` atoms are total
export function holds<R>(expr: Expr<R>, valuation: Valuation): boolean;            // unknown → false, once, at the top
export function pathsOf<R>(expr: Expr<R>): TypedPath<R>[];
export function toGuardData<R>(expr: Expr<R>): GuardData;                          // from @kaninabe/contract/plan. throws unless POSITIONS[expr.position].runtime. Sets `as` on a `compare` or `in` node when a path of the node has `PathType.kind` decimal or a literal of the node is `decimal` (then 'decimal', and every literal of the node becomes decimal text), or when a path has kind datetime (then 'datetime'). `true` and `false` of a boolean are the texts "true" and "false", which equal the truth value of the path. No set travels: the environment holds the answer of the database to `contains`, a truth value or null, under the key `<path> contains <ref>`: null whenever the set or the reference is null, also for an empty set, where `null = any('{}')` of PostgreSQL is false. Loses nothing for values that are of the kind of their path, null or missing: evaluating the data by the contract rules equals `evaluate`. The data carries no other kind, so the run time cannot tell every mistyped value (a text that is no date, 1.5 for an integer), and whoever supplies the values checks their kind first
export function compareDecimal(a: string, b: string): -1 | 0 | 1;                  // exact, scale-aware; the runtime carries the same function and passes the same cases

// ---- the case kit every back end must pass ----
export interface SemanticCase { id: string; source: string; position: PositionName;
  types: Readonly<Record<string, { kind: ValueKind; values?: string[]; nullable: boolean }>>; valuation: Readonly<Record<string, Value>>; wellTyped: boolean; expected: Truth }   // wellTyped false: a typed store cannot hold a value of it, so a back end that has typed values only (sql, smt, enumerator) may leave the case out; guard-data and reference answer every case that has a form at their side
export const SEMANTIC_CASES: SemanticCase[];                                       // every cell: node kind × operator × value kind × {value, null, not supplied, wrong type}, plus named counterexamples
export function seededCases(seed: number, count: number): SemanticCase[];          // deterministic; expected from `evaluate`
export interface ExprBackend { id: 'sql' | 'guard-data' | 'smt' | 'enumerator' | 'reference'; decide(c: SemanticCase): Promise<Truth> | Truth }
export function runCaseKit(backend: ExprBackend, cases: readonly SemanticCase[]): Promise<{ ran: number; failed: { id: string; got: Truth; expected: Truth }[] }>;
```

Named semantics every back end must match: datetime compares by instant, to the microsecond, and a text is a datetime only as `YYYY-MM-DDTHH:MM:SS`, a fraction of at most six digits, and `Z` or an offset of at most 15:59 (no second 60, hour 24 or year 0000); text order is the order of code points (SQL printer adds `collate "C"`); `contains` takes a `ref_set` and a `ref`, and no other operator takes a `ref_set`; two enums are compared only when they have the same values; `decimal` compares by `compareDecimal` (never as a JS number); `date` and `datetime` are not comparable (operator problem). Equality (`==`, `!=`, `in`) follows the same rule as order: two decimals are equal when `compareDecimal` gives 0. At run time the kind comes from `GuardData` (`as`, section 4.1), not from the value.

chosen: `toGuardData` here (area A, R7); rejected: "the access unit's guard lowering" (area E) and lowering null tests in `lower/operation` (area D) — one lowering exists.
chosen: `TypedPath.key` join rule and decimal as text (this book, review findings 22 and 28); rejected: unstated key rule and JS-number decimals.


---

## 7. `spec`, unit `model` — `compiler/spec/model` (prefix SM)

Landed: `compiler/spec/src/model/index.ts`: `KindGroup`, `Placement`, `ProductDecl`, `SystemMigrations`, `MigrationFile`, `TableMigration`, `ReadResult`, `GroupStatus`, `Blocked`, `Slot`, `Origin`, `Ref`, `ResolvedPath`, `Hop`, `SpecExpr`, `Held`, `Spec`, `CompleteSpec`, `Product`, `Role`, `Aggregate`, `Entity`, `Field`, `FieldType`, `State`, `Machine`, `Event`, `BoundaryRow`, `AccessRule`, `ReadRule`, `Access`, `Invariant`, `Action`, `ActionInput`, `Query`, `TableDecl`, `TestCase`, `Acceptance`, `IndexDecl`, `ScreenRead`, `ScreenPart`, `ScreenNav`, `ScreenDecl`, `ScreenCatalogDecl`, `ScreenCatalog`, `aggregateOf`, `tableNameOf`, `subjectOf`, `PLACEMENTS`, `readProduct`, `wantedGlobs`, `readSpec`

```ts
export type KindGroup = 'actions' | 'queries' | 'data_tables' | 'notifications' | 'jobs' | 'config' | 'auth' | 'guarantees'
  | 'external' | 'surface' | 'screens' | 'usecases' | 'ux_principles' | 'design_tokens';
export interface Placement { group: KindGroup | 'domain' | 'product'; kinds: KindId[]; shape: 'file' | 'dir'; paths: string[];
  guide: 'none' | 'data' | 'prose'; resolveAfter: (KindGroup | 'domain')[] }
export const PLACEMENTS: Placement[];                                              // the one table that names "backend/actions"
export interface ProductDecl { id: string; name: string | null; roots: Readonly<Record<'specs' | 'generated' | 'migrations' | 'app' | 'tests', string | null>>; uses: KindGroup[]; implemented: string[] | null; targets: string[];
  summary: string | null; migrations: SystemMigrations | null; $at: string; at: { id: string; implemented: string; uses: string[] } }
export interface SystemMigrations { opening: MigrationFile; closing: MigrationFile }
export interface MigrationFile { file: string; origin: Origin }
export interface TableMigration extends MigrationFile { of: { kind: 'table' } | { kind: 'function'; name: string; shape: 'transition' | 'list' } }
export function readProduct(text: string): Result<ProductDecl>;
export function wantedGlobs(product: ProductDecl): string[];                       // what the shell must put in the snapshot for readSpec
export function readSpec(product: ProductDecl, tree: FileTree): ReadResult;        // parses each file once; no other module parses front matter

export interface ReadResult {
  spec: Spec | null;                     // for checks. null only when product.md or the domain is unusable (R6)
  complete: CompleteSpec | null;         // non-null exactly when no error finding exists. The only input of lowering and of the reference interpreter (emitters read plans only, sections 19 and 20)
  findings: Finding[];                   // SYN* (owned by section 5), and the resolve findings P0..P16, FR1.. (front-resolve) owned here
  groups: Readonly<Record<KindGroup | 'domain', GroupStatus>>;
}
export type GroupStatus = { state: 'unselected' } | { state: 'loaded'; documents: number } | Blocked;
export interface Blocked { state: 'blocked'; reason: 'missing' | 'invalid' | 'depends'; on?: KindGroup | 'domain' }
export type Slot<T, B = Blocked> = { state: 'unselected' } | { state: 'loaded'; value: T } | B;

export interface Origin { file: string; pointer: string }
export interface Ref<T> { target: T; origin: Origin }                // target is never null. Names are resolved once (principle P3)
export type ResolvedPath =
  | { root: 'actor'; field: 'id' | Field } | { root: 'now' }
  | { root: 'row'; hops: Hop[]; field: Field };                                    // hops.length ≤ 2
export interface Hop { from: string; via: string; to: string }                     // aggregate name, field name, aggregate name
export type SpecExpr = Expr<ResolvedPath>;
export interface Held<T> { value: T; origin: Origin }

export interface Spec<B = Blocked> {
  product: Product;
  roles: Role[];                         // arrays in document order; no name-keyed map is exposed (principle P3 stopper)
  aggregates: Aggregate[];
  actions: Slot<Action[], B>;            queries: Slot<Query[], B>;
  dataTables: Slot<TableDecl[], B>;      notifications: Slot<NotificationDecl[], B>;
  jobs: Slot<JobDecl[], B>;              config: Slot<ConfigDecl[], B>;
  auth: Slot<AuthFlowDecl, B>;           guarantees: Slot<GuaranteeDecl[], B>;
  external: Slot<ExternalDecl[], B>;     surface: Slot<SurfaceDecl, B>;
  screens: Slot<ScreenCatalog, B>;       usecases: Slot<Usecase[], B>;
  uxPrinciples: Slot<UxPrinciples, B>;   designTokens: Slot<DesignTokens, B>;
  testCases: TestCase[];                 // every declared test case of every kind, one list (R10)
  acceptances: Acceptance[];             // every accepted risk declared in any spec (R10, R19)
  scope: Scope;                          // from base; built from product.implemented
}
export type CompleteSpec = Spec<never>;

export interface Product { name: string | null; uses: KindGroup[]; targets: string[]; roots: ProductDecl['roots']; summary: string | null; migrations: SystemMigrations | null; origin: Origin }
export interface Role { id: string; label: string | null; kind: 'global' | 'contextual' | 'system' | 'anonymous' | 'authenticated_default';
  implies: Ref<Role>[]; claim: { aggregate: Ref<Aggregate>; field: Ref<Field>; values: string[] | null } | null; binding: Held<string> | null; origin: Origin }
export interface Aggregate { name: string; label: string | null; table: string; entity: Entity; access: Access; machines: Machine[]; invariants: Invariant[];
  bindings: { role: Ref<Role>; expr: SpecExpr }[]; isActor: boolean; origin: Origin }
export interface Entity { name: string; fields: Field[]; context: { field: Ref<Field>; to: string }[]; origin: Origin }      // to: aggregate name (no object cycle)
export interface Field { name: string; type: FieldType; required: boolean; auto: boolean; session: boolean; personal: boolean | null; label: string | null;
  limits: { maxLength?: number; min?: number; max?: number; format?: 'url' | 'email' | 'slug' | 'markdown' }; onDelete: 'restrict' | 'cascade' | 'set_null' | null; origin: Origin }
export type FieldType = { kind: 'scalar'; value: ValueKind } | { kind: 'enum'; values: string[] } | { kind: 'state'; machine: string } | { kind: 'ref'; to: string } | { kind: 'ref_set'; to: string };
export interface State { name: string; label: string | null; origin: Origin }
export interface Machine { name: string; field: Field; states: State[]; initial: State; final: State[]; events: Event[]; origin: Origin }
export interface Event { id: string; label: string | null; from: State[]; to: State; by: Ref<Role>[]; guard: SpecExpr | null; otherwiseForbidden: string | null;
  recordsActor: Ref<Field>[]; recordsTime: Ref<Field>[]; clears: Ref<Field>[]; effects: string[]; boundaries: BoundaryRow[]; origin: Origin }
export interface BoundaryRow { left: string; right: string; before: boolean | 'out_of_range'; at: boolean | 'out_of_range'; after: boolean | 'out_of_range'; note: string }
export interface AccessRule { id: string; by: Ref<Role>[]; when: SpecExpr | null; fields: Ref<Field>[] | null; effects: string[]; boundaries: BoundaryRow[]; origin: Origin }
export interface ReadRule { id: string; by: Ref<Role>[]; scope: 'all' | 'own' | 'context' | 'none'; filters: SpecExpr[]; when: SpecExpr | null; hidden: Ref<Field>[]; origin: Origin }
export interface Access { creates: AccessRule[]; writes: AccessRule[]; deletes: AccessRule[]; reads: ReadRule[]; origin: Origin }
export interface Invariant { id: string; formal: { type: 'row' | 'uniqueness' | 'exclusion' | 'ceiling' | 'cross'; expr: SpecExpr | null; keys: Ref<Field>[] } ; message: string; origin: Origin }
export interface Action { id: string; label: string; aggregate: Ref<Aggregate>; shape: 'create' | 'update' | 'delete' | 'transition'; event: Ref<Event> | null;
  runner: 'plan' | 'manual'; decisionFn: string | null; inputs: ActionInput[]; computes: string[]; hooks: string[]; destructive: boolean; bulk: boolean;
  resend: 'own' | 'recorded' | 'conflict' | null; scans: string[]; ux: Acceptance[]; origin: Origin }
export interface ActionInput { name: string; field: Ref<Field> | null; source: 'user' | 'server' | 'route' | 'expected_state' | 'computed'; required: boolean; origin: Origin }
export interface Query { id: string; aggregate: Ref<Aggregate>; returns: 'one' | 'many'; for: Ref<Role>[]; via: 'rls' | 'privileged'; params: { name: string; kind: ValueKind }[];
  where: SpecExpr[]; scopeCondition: SpecExpr | null; columns: Ref<Field>[]; includes: { name: string; hop: Hop; columns: Ref<Field>[] }[]; sort: { field: Ref<Field>; direction: 'asc' | 'desc' }[]; paging: 'none' | 'cursor'; boundedBy: string | null; origin: Origin }
export interface TableDecl { aggregate: Ref<Aggregate> | null; table: string; framework: 'domain_events' | null; migrations: TableMigration[]; indexes: IndexDecl[]; exclusions: ExclusionDecl[]; triggers: TriggerDecl[]; handWritten: boolean; origin: Origin }
export interface TestCase { id: string; implementation: string; byRole: Ref<Role> | null; type: 'unit' | 'integration' | 'e2e'; covers: string[]; specIds: string[]; planned: boolean; owner: SubjectRef; origin: Origin }
export interface Acceptance { check: CheckId; subject: SubjectRef; reason: string; origin: Origin }       // the spec's own "accepted with reason" node
export interface IndexDecl { name: string; on: Ref<Field>[]; unique: boolean; where: SpecExpr | null; origin: Origin }
// screens (skeleton 2, section 28.1): the range that the reader accepts; a key outside it never reaches these types
export interface ScreenRead { id: string; query: Ref<Query>; origin: Origin }
export interface ScreenPart { id: string; kind: 'table'; label: string; read: ScreenRead; columns: Ref<Field>[];
  rowActions: { event: Ref<Event>; origin: Origin }[]; origin: Origin }
export interface ScreenNav { id: string; on: { kind: 'link' } | { kind: 'success'; event: string }; to: string; origin: Origin }
export interface ScreenDecl { id: string; name: string; label: string; path: string; container: 'generated' | 'hand';
  gate: { requiresAuth: boolean; roles: Ref<Role>[] }; reads: ScreenRead[]; parts: ScreenPart[]; layout: { center: string[] };
  navigations: ScreenNav[]; states: 'empty'[]; origin: Origin }
export interface ScreenCatalogDecl { screens: ScreenDecl[] }
export type ScreenCatalog = ScreenCatalogDecl;
// [frame] ExclusionDecl, TriggerDecl, NotificationDecl, JobDecl, ConfigDecl, AuthFlowDecl, GuaranteeDecl, ExternalDecl, SurfaceDecl, Usecase, UxPrinciples, DesignTokens:
//   Rule of construction, the same for all:
//   every key of the kind's schema appears once; a `s.name` key becomes Ref<…>; a `s.expr` key becomes SpecExpr; lists keep document order; every node ends with `origin`.

// inScope lives in base/findings (section 1), beside Scope and SubjectRef: lower/worlds may not import spec and still restricts by scope
export function aggregateOf(spec: Spec, name: string): Aggregate;                  // the only by-name accessor, for FieldType.ref.to / Hop / Entity.context; throws on an unknown name (cannot happen after resolve)
export function reachOf(spec: Spec, from: Aggregate, to: Aggregate): { kind: 'path'; hops: Hop[] } | { kind: 'none' } | { kind: 'ambiguous'; via: string[] };
export function tableNameOf(entityName: string, override: string | undefined): string;                   // the one table-name rule
export function subjectOf(node: { origin: Origin }, kind: SubjectKind, id: string): SubjectRef;
```

Resolve findings: `P0` a document in a wrong place; `P3` a name that does not resolve; `P4` a value that is wrong; `P5` a legal text that this version does not support; `P6` a second declaration of one name; `P7` something that must be there and is not, or cannot be read.

**No field has the name of a parameter.** A field whose name starts with `PARAMS.prefix` (`p_`, section 4.1) is `P4`: in the body of a function a column of that name would be read in place of the parameter (section 19.3, "A parameter and a column"). `spec` does not import `contract`, so the unit `model` holds the text of the prefix itself. Condition of completion for the unit that lands the reading of the entities: a field `p_actor_id` stops with `P4`, and the fields `p` and `price` pass. Condition of completion for `lower/schema`, the first unit that imports both modules: a test sees that the two texts are the same: `readSpec` answers with `P4` for the field `PARAMS.prefix` with `x` behind it, and accepts the field made in the same way from the prefix without its last character. Were the two texts ever to differ in spite of it, `PG2` (section 13) would still stop the plans.

Slot rules: `unselected` = `uses` does not list the group; `blocked/missing` = listed, no document; `blocked/invalid` = a document of the group has an error finding; `blocked/depends` = a group it resolves into is blocked (no further finding); `loaded` includes an empty catalog. One broken document blocks its own group only, so unrelated checks still run (R6).

chosen: three-state slots and `complete: CompleteSpec | null` (area A, R6); rejected: "spec is null iff a front-end error; no check runs" (area B).
chosen: `inScope(scope, subject)` (R10); rejected: `inScope(spec, owner)` (area A) and "one inScope in pipeline" (area B).
chosen: arrays plus `Ref` (review finding 20 on principle P3, finding 27); rejected: `ReadonlyMap<string, …>` catalogs (area A) because a public name-keyed map invites lookups by name and is not JSON-plain.
chosen: `FileTree` as the input of `readSpec` (this book); rejected: `SpecTree = ReadonlyMap` (area A): one tree type exists.
chosen: `Role.kind` includes `'authenticated_default'` and `'anonymous'` as resolved facts (this book, F3); rejected: deriving the default login role from absence of `kind` in each consumer.


---

## 8. `solver` — `compiler/solver` (prefix SO)

```ts
export type Domain = { kind: 'finite'; values: string[] } | { kind: 'ordered'; discrete: boolean; min?: number; max?: number } | { kind: 'opaque' };
export type DomainEnv = Readonly<Record<string, { domain: Domain; nullable: boolean }>>;                 // keyed by TypedPath.key
export function domainEnvOf<R>(expr: Expr<R>): DomainEnv;
export interface SatResult { verdict: 'satisfiable' | 'unsatisfiable' | 'tautology' | 'unknown'; reason?: 'no-solver' | 'timeout' | 'too-large'; witness?: Record<string, string>; failure?: string }
// finite-domain enumerator: synchronous, pure
export function satisfiable<R>(expr: Expr<R>, env?: DomainEnv): SatResult;
export function coexist<R>(a: Expr<R> | null, b: Expr<R> | null, env?: DomainEnv): { coexists: boolean; witness?: Record<string, string> };   // unknown → coexists: true
export function enumerate<R>(exprs: readonly Expr<R>[], env: DomainEnv, limit: number): Record<string, string>[] | 'too_many';              // one representative valuation per truth cell
// two-phase SMT protocol types (R9, R90: owned here)
export interface SolverQuery { key: string; smtlib: string; wantModel: boolean; timeoutMs: number }        // [data] deterministic text; key unique per run
export interface SolverAnswer { key: string; status: 'sat' | 'unsat' | 'unknown' | 'failed';               // [data] unknown = timeout; failed = solver did not run or rejected the text
  model?: [name: string, value: string][]; failure?: string }
export type SolverAnswers = ReadonlyMap<string, SolverAnswer>;                     // a missing key reads as "no solver" (readSat → unknown/no-solver)
export interface SolverPort { solve(queries: readonly SolverQuery[]): Promise<SolverAnswer[]> }            // implemented by cli/node; one call per run
export function satQuery<R>(key: string, expr: Expr<R>, env?: DomainEnv): SolverQuery;
export function readSat(query: SolverQuery, answers: SolverAnswers): SatResult;    // no answer → unknown/no-solver; status 'failed' → verdict unknown with `failure` set (callers report an error)
export interface TransitionSystem { machines: { key: string; states: string[]; initial: string; events: { id: string; from: string[]; to: string; guard: Expr<unknown> | null }[] }[];
  variables: DomainEnv; writes: { event: string; path: string; value: string | 'any' }[] }
export interface ReachProblem { key: string; machine: string; kind: 'state' | 'event'; id: string }
export function reachQueries(system: TransitionSystem, problems: readonly ReachProblem[], bound: number): SolverQuery[];
export interface ReachResult { verdict: 'reachable' | 'unreachable' | 'unknown'; reason?: 'no-solver' | 'timeout'; failure?: string; bound: number; truncated: boolean }
export function reachable(problem: ReachProblem, answers: SolverAnswers): ReachResult;
export interface ShiftInput<R> { key: string; expr: Expr<R>; atom: Span; moving: string; step: number; offsets: (-1 | 0 | 1)[]; env?: DomainEnv }
export function shiftQueries<R>(input: ShiftInput<R>): SolverQuery[];              // V27 boundary rows: one query per offset, keys `${key}@${offset}`
```

The V21 transition-system builder lives in `rules` (R9). With no solver the verdict is `unknown/no-solver`, never "reachable".


---

## 9. `plan` — `compiler/plan` (prefix PK). The intermediate representation: shared types and constructors (the former `plan`), plus the plan types of sections 12–18

Landed: `compiler/plan/src/index.ts`: `Ident`, `ident`, `SchemaSlot`, `PlatformRoleSlot`, `QName`, `PgElement`, `PgType`, `FunctionKey`, `functionKey`, `MadeFunction`, `madeFunction`, `expectedKeyOf`, `AggregateName`, `RoleId`, `RuleId`, `EventId`, `OperationId`, `QueryId`, `InvariantId`, `EffectId`, `JobId`, `ScreenId`, `SpecIds`, `idOf`, `NumberedRow`, `numberedRow`, `RowAlias`, `ReachStep`, `ParamName`, `paramName`, `TypedValue`, `typedValue`, `fixedNumber`, `Operand`, `Cond`, `CondOrConst`, `LoweringProblem`, `Lowered`, `fixedIdent`, `namer`, `primaryKeyOf`, `recordOf`, `condOf`

`plan` re-exports from `contract` the names the compiler side names through it (so `pipeline`, which does not import `contract`, can name them). The three `export … from` lines that open the block below are those re-exports, and they are the only ones of `plan`; the declarations are in section 4.

```ts
export type { RouteClass, RouteClasses, BrowserDefenseData } from '@kaninabe/contract/plan';
export { DEFENSE_FLOOR } from '@kaninabe/contract/plan';
export type { TestData } from '@kaninabe/contract/test-data';
export type Ident = string & { __ident: never };                                   // a PostgreSQL identifier: a to z, 0 to 9 and _, no digit in front, ≤ 63 bytes, no name of a system column, not 63 times _
export function ident(text: string, at: SourceLoc): Ident | LoweringProblem;       // the only constructor
export type SchemaSlot = 'base' | 'exposed' | 'platform_auth';                     // the profile maps slots to names
export type PlatformRoleSlot = 'anonymous' | 'authenticated' | 'privileged' | 'api_connector';
export interface QName { schema: SchemaSlot; name: Ident }
export type PgElement = SqlScalarType | { rowOf: QName } | { range: 'tstzrange' | 'daterange' };
export type PgType = PgElement | { array: PgElement };                             // no array of an array: PostgreSQL has one type for every number of dimensions, so one function would have two keys
export type FunctionKey = string & { __fn: never };                                // 'exposed.create_loan(uuid,jsonb)': QName + canonical argument types
export function functionKey(name: QName, args: readonly PgType[]): FunctionKey;
export interface MadeFunction { key: FunctionKey; name: QName; args: PgType[]; executors: PlatformRoleSlot[] }
export function madeFunction(name: QName, args: readonly PgType[], executors: readonly PlatformRoleSlot[]): MadeFunction;
export function expectedKeyOf(stateColumn: string): string;                           // `expected_{stateColumn}`: the key of the input that carries the state a person saw; operations and screens both take the name from here (section 28.4)

// id brands: names of spec items. Plans hold these, never Ref<…> (R31)
export type AggregateName = string & { __agg: never };   export type RoleId = string & { __role: never };
export type RuleId = string & { __rule: never };         export type EventId = string & { __event: never };
export type OperationId = string & { __op: never };      export type QueryId = string & { __query: never };
export type InvariantId = string & { __inv: never };     export type EffectId = string & { __effect: never };
export type JobId = string & { __job: never };           export type ScreenId = string & { __screen: never };
export interface SpecIds { aggregate: AggregateName; role: RoleId; rule: RuleId; event: EventId; operation: OperationId; query: QueryId;
  invariant: InvariantId; effect: EffectId; job: JobId; screen: ScreenId }
export function idOf<K extends keyof SpecIds>(_kind: K, text: string): SpecIds[K]; // identity cast to an id of the spec: the kind decides the type, so no caller can ask for a name or a checked value; callable only inside `plan` and `lower` (lint `arch/no-brand-assertion` bans `as` to a brand everywhere)

export type NumberedRow = Ident & { __row: never };                                // 'guard0', 'lock2'
export function numberedRow(kind: 'guard' | 'lock', index: number): NumberedRow;   // the only constructor: throws for a number that is no count
export type RowAlias = 'target' | 'actor' | 'new' | 'old' | NumberedRow;
export interface ReachStep { table: QName; via: Ident }
export type ParamName = Ident & { __param: never };                                // 'p_…'; fixed names come from contract PARAMS
export function paramName(name: Ident): ParamName;                                 // the only constructor: throws for a name without the prefix, but for the `_` of `namer`
/** A constant with its type in SQL. A number and a decimal are of the checked types of `expr` (section 6), so no unchecked number reaches SQL. */
export type TypedValue =
  | { type: 'boolean'; value: boolean } | { type: 'integer' | 'bigint'; value: WholeNumber } | { type: 'numeric'; value: DecimalText }
  | { type: 'uuid' | 'text' | 'timestamp with time zone' | 'date' | 'jsonb'; value: string };
export function typedValue(type: SqlScalarType, value: string | number | boolean): TypedValue | null;   // null: no value of the type, by the forms of `expr` (section 6) and, for jsonb, the one spelling that JavaScript writes. A number is never read out of a text, nor a text out of a number
export function fixedNumber(value: number): WholeNumber;                           // for a number that the framework writes itself or that a reader has checked: throws for any other
/** A value in SQL. There is no 'session' operand: an actor attribute in SQL is a column of the locked actor row (R36, F5). */
export type Operand =
  | { k: 'column'; row: RowAlias; column: Ident }
  | { k: 'reach'; from: RowAlias; steps: ReachStep[]; column: Ident }              // scalar subquery along foreign keys
  | { k: 'param'; name: ParamName }
  | { k: 'change'; param: ParamName; key: Ident; type: PgType; onAbsent: Operand } // value of a change-set key
  | ({ k: 'literal' } & (TypedValue | { type: SqlScalarType; value: null }))
  | { k: 'actor_id' } | { k: 'now' };
export interface Cond { ast: Node<string>;                                         // expr AST whose path positions are keys of `bind`
  bind: Readonly<Record<string, Operand>>; kinds: Readonly<Record<string, ValueKind>>; source: string } // source: the spec text, for comments and messages only
export type CondOrConst = { c: 'always' } | { c: 'never' } | { c: 'cond'; cond: Cond };

export interface LoweringProblem {                                                 // [data] what a plan function reports instead of a Finding; always an error
  id: CheckId; message: string; at: SourceLoc; fix: string; subject: SubjectRef;
  class: 'invalid' | 'unsupported';      // unsupported: the spec is legal but v3.0 does not lower it ("not supported", R37, principle P7)
  legacy?: string;                       // the legacy check id this problem replaces (R20)
}
export interface Lowered<P> { plan: P; problems: LoweringProblem[] }               // the result of every plan function (R12)
export function fixedIdent(text: string): Ident;                                   // for a name that the framework writes itself: throws for any other
export function namer(report: (problem: LoweringProblem) => void): (text: string, at: SourceLoc) => Ident;   // `ident` that reports a bad name once for each place and gives `_` for it
export function primaryKeyOf({ name }: { name: QName }): string;
export function recordOf<T>(entries: Iterable<[string, T]>): Readonly<Record<string, T>>;
export function condOf<R>(expr: Expr<R>, operandOf: (path: TypedPath<R>) => Operand): Cond;
```

chosen: these types in `plan` (R5); rejected: `lower/schema/names.ts` (area C).
chosen: `Cond.ast: Node<string>` over `expr`'s AST type (this book); rejected: `Cond.expr: ExprAst` carrying resolved Spec paths (area C) because resolved paths hold `spec` nodes (R31).
chosen: no `session` operand (R36); rejected: `{ k: 'session'; field }` (area C).
chosen: `Lowered<P> = { plan, problems }` (R12); rejected: `{ plan, findings }` (area C).

Findings of the constructors of this module: `PK1` a text cannot be a database name; `PG1` two plans make one function, or one name with two argument lists.


---

## 10. Platform profile (`plan`), placement (`base`, unit `artifact`), and target descriptors (`pipeline`) (R90: the former module target-api is divided by what each type is)

Landed: `compiler/plan/src/index.ts`: `SqlFragment`, `ActorIdSource`, `FunctionCreator`, `PlatformProfile`

Where each type of this section lives (the text of the types is unchanged):

| types | module, entry | why there |
|---|---|---|
| `SqlFragment`, `FunctionCreator`, `PlatformProfile`, the slot types, `BrowserDefenseProfile`, `defenseFloorProblems` | `plan` | lowering reads the profile and plans carry platform words only through it; `plan` already imports `contract` |
| `ExtensionPointId`, `FolderRule`, `PlacementLayout`, `place`, `HandPoint` | `base` (unit `artifact`) | they turn `(role, key)` into a path; `OutputRole` is in the same unit; nothing but `SourceLoc` and `RelPath` is needed |
| `HandPointRow` | `pipeline`, `./plan-rows` | a plugin row over plan keys (section 20 gives its final text; the one below is superseded) |
| `RoutingRules`, `RequestGateRules`, `AppFrameTarget`, `PlatformTarget`, `HostTarget`, `TargetSet`, `TargetRegistry`, `selectTargets` | `pipeline`, `./targets` | descriptors that hold rows and evidence layouts; `RouteClass` and `RouteClasses` are named through `plan` (which re-exports them from `contract`; section 9) |


```ts
export interface SqlFragment { sql: string }                                       // platform-supplied expression; every name inside is schema-qualified (target promise)
export interface ActorIdSource { setting: string; claim: string }
export type FunctionCreator = { role: string; handling: 'migration' } | { role: string; handling: 'external'; reason: string };
export interface PlatformProfile {                                                 // [data] no optional bag: every field is required
  id: string;
  schemas: Readonly<Record<SchemaSlot, string>>;
  roles: Readonly<Record<PlatformRoleSlot, string>>;
  objectOwner: string;
  roleMembers: { member: string; of: string; reason: string }[];
  privilegedBypassesRowSecurity: boolean;
  actorId: ActorIdSource;
  sessionAliveExpr: SqlFragment | null;  // true while the login session is alive (restrictive policy)
  sessionClaimsPath: string[];
  exposure: { kind: 'sql-is-api'; schemasSetting: string; reloadStatements: string[]; otherApiExtensions: string[] } | { kind: 'unsupported'; reason: string };
  functionCreators: FunctionCreator[];
  privilegedGrants: ['select'];                                                    // the whole set; TRUNCATE, REFERENCES, TRIGGER, MAINTAIN are revoked (R36, F16)
  sessionToken: { format: string; issuer: string; algorithm: string; scope: string } | null;
  testBootstrap: SqlFragment;            // roles and auth stand-ins for a stock PostgreSQL (testkit DisposableDb); includes a session_alive stand-in read from a request setting
}
export type BrowserDefenseProfile = BrowserDefenseData;                            // from @kaninabe/contract/plan: headers, CSP with nonce, HSTS, relaxations, origin check, CORS none (R36, F12)
export function defenseFloorProblems(profile: BrowserDefenseProfile, floor: typeof DEFENSE_FLOOR): { message: string; fix: string }[];   // pure; the one floor judgement, used by the target's check row and by host-next's start-up assertion via generated data

export type ExtensionPointId = `EP-${number}`;
export type FolderRule =
  | { kind: 'generated'; glob: string; roles: OutputRole[] }
  | { kind: 'hand'; glob: string; ep: ExtensionPointId }
  | { kind: 'mixed'; glob: string; roles: OutputRole[]; handFiles: { pattern: string; ep: ExtensionPointId | 'frame'; required: boolean }[] };
export interface PlacementLayout {
  templates: Record<OutputRole, string>;                                           // data: '{generated}/domain/{key}.ts'. Total by type. `{key}` is the artifact key; root names come from product.md
  folders: FolderRule[];
  generatedHeader: string;                                                         // first line of every generated file
}
export function place(layout: PlacementLayout, roots: Record<string, string | null>, role: OutputRole, key: string): RelPath | { unplaceable: string };   // the one interpreter of templates

export interface HandPoint { ep: ExtensionPointId; path: RelPath; required: boolean; origin: SourceLoc }                 // a hand-written file the spec declares (a compute, a hook, a manual operation, a hand route)
// HandPointRow: see section 20 (`pipeline`, entry ./plan-rows)
export interface RoutingRules {                                                    // code (not data): tested by case lists in the target
  urlOfEntryFile(file: RelPath): { url: string } | { unnameable: string } | null;  // null = not an HTTP entry file
  routeOfPageFile(file: RelPath): string | null;
  skippedDirs: string[];
}
export interface RequestGateRules { classes: { class: RouteClass; sessionRequired: boolean }[]; matcherOf(classes: RouteClasses): string }
export interface AppFrameTarget {
  id: string; layout: PlacementLayout; routing: RoutingRules; requestGate: RequestGateRules; browserDefense: BrowserDefenseProfile;
  appLayout: AppLayout; testLayout: TestLayout;                                    // evidence layouts (types from evidence)
  emitters: RegisteredEmitter[]; handPoints: RegisteredHandPoint[]; checks: RegisteredCheck[]; limits: KnownLimit[];
}
export interface PlatformTarget {
  id: string; profile: PlatformProfile; repoLayout: RepoLayout;
  checks: RegisteredCheck[]; limits: KnownLimit[];
  scheduler: { kind: 'in-database' } | { kind: 'none'; reason: string };
}
export interface HostTarget { id: string; cronRegistrationFile: string; checks: RegisteredCheck[]; emitters: RegisteredEmitter[]; limits: KnownLimit[];
  rateLimit: { kind: 'verified' } | { kind: 'unverified'; reason: string } }
export type TargetSet = { platform: PlatformTarget; appFrame: AppFrameTarget; host: HostTarget | null }
                      | { platform: PlatformTarget; appFrame: null; host: null }; // no app tree ⇒ no host
export type TargetRegistry = { platforms: PlatformTarget[]; appFrames: AppFrameTarget[]; hosts: HostTarget[] };
export function selectTargets(ids: readonly string[], appTree: 'present' | 'absent', registry: TargetRegistry): Result<TargetSet>;   // appTree: whether the product has an app tree ('absent' ⇒ no app frame and no host)
```

chosen: one `PlatformProfile` (now in `plan`), required fields only (R4, area E); rejected: `PlatformShape` + `PlatformProfile extends` in `emit/sql` (area C) and the optional `TargetRow.profile?` (area F).
chosen: `PlacementLayout.templates` as a `Record<OutputRole, string>` plus one interpreter `place` (review finding 33); rejected: a `place` closure (area E) because a closure cannot be diffed or proven total.
chosen: browser-defense profile with headers, CSP, relaxations and a floor table (legacy `model/product/browser-defense.ts`, R36); rejected: E's four-field `BrowserDefenseProfile`, which lost the header set and the minimum values.
chosen: `evidence` layouts are fields of the targets (area B says "supplied by the app-frame target"); the types stay in `evidence`.


---

## 11. Lowering — common rules of the `lower` units and of the module `plan` (R90)

- All plan **types** live in the module `plan` (one entry; it imports `base`, `expr`, `contract` and nothing else). Sections 9 and 12–18 give their text; the part of each section that was marked `// ---- the types below live in module `plan`; the functions above live in this lower unit ----` is `plan`, the functions are the `lower/<unit>` named in the heading. `plan` has no project reference to `spec`, so R31 ("no plan type mentions a Spec node") holds by the compiler; the `.d.ts` scan of the earlier text is gone.
- Every lowering function lives in a unit of `lower` and returns `Lowered<P>`. It takes `CompleteSpec` (never `Spec`), except in `lower/locks` and `lower/worlds`, which take plans and `contract` data only (R6, R12). A blocked or unselected group cannot reach it: the pipeline does not call it (a plan of an unselected group is the empty plan, built by the unit's `empty()`).
- Every slice-producing unit exports `restrict(plan, scope)`, implemented with `base.inScope` (R10, R12). `restrict` lives in the `lower` unit that produces the plan; `plan` holds types and constructors only.
- Units and their layers (R92): `lower/access` (access), `lower/schema` and `lower/query` (data), `lower/catalog` (ops), `lower/screens` (ui); join units `lower/operation` (domain, access, data, ops), `lower/locks` (access, data), `lower/worlds` (domain, access, data). Sibling imports are exactly: `query → access`, `operation → locks` (`module-tree.json`, `unitImports`). `lower/locks` and `lower/worlds` take plans and `contract` data only and do not import `spec` (lint rule generated from `unitBans`; the function signatures carry it).
- Plan types are **[data]**. They hold `QName`, `Ident`, the id brands and `SourceLoc`. They hold no `Ref`, no Spec node, no `Expr<R>` (R31). Conditions are `Cond`; run-time guards are `GuardData`.
- Legacy check ids that moved into lowering are `LoweringProblem.legacy` values and are listed in the unit's SPEC (R20).

## 12. `lower/schema` — `compiler/lower/schema` (prefix PS). Layer: data. Its plan types live in `plan`

Landed: `compiler/plan/src/index.ts`: `SchemaPlan`, `TablePlan`, `ColumnPlan`, `DefaultPlan`, `FormatId`, `ConstraintPlan`, `IndexReason`, `IndexPlan`, `ForeignKeyPlan`, `ExclusionPlan`, `SequencePlan`, `TriggerLock`, `TriggerPlan`, `RowSelector`, `ApiViewPlan`, `MigrationName`, `MigrationNameTable`

```ts
// entry: .
export function planSchema(spec: CompleteSpec, profile: PlatformProfile): Lowered<SchemaPlan>;
export function restrict(plan: SchemaPlan, scope: Scope): SchemaPlan;
export function empty(): SchemaPlan;
export function declaredMigrationNames(spec: CompleteSpec): MigrationNameTable;    // v3.0 naming (R17); read by cli/registry, never by emitters

// ---- the types below live in module `plan`; the functions above live in this lower unit ----
export interface SchemaPlan { tables: TablePlan[]; frameworkTables: TablePlan[]; views: ApiViewPlan[]; sequences: SequencePlan[] }
export interface TablePlan {
  name: QName; aggregate: AggregateName | null; origin: 'spec' | 'framework' | 'hand_written';             // hand_written: shape unknown; id and dependencies only
  columns: ColumnPlan[]; primaryKey: Ident[]; constraints: ConstraintPlan[]; indexes: IndexPlan[]; foreignKeys: ForeignKeyPlan[];
  exclusions: ExclusionPlan[]; triggers: TriggerPlan[];
  appendOnly: boolean;                   // true ⇒ freeze trigger on update and delete AND a statement trigger that refuses TRUNCATE (R36, F16)
  provenance: SourceLoc[];
}
export interface ColumnPlan { name: Ident; field: string | null; type: PgType; nullable: boolean; default: DefaultPlan | null;
  suppliedBy: 'input' | 'db' | 'system' | 'copy' | 'derive'; personal: boolean | null; hiddenBy: RuleId[]; comment: string | null }
export type DefaultPlan = ({ d: 'literal' } & TypedValue) | { d: 'now' } | { d: 'gen_uuid' } | { d: 'initial_state'; value: string } | { d: 'nextval'; sequence: QName };
export type FormatId = 'url' | 'email' | 'slug';                                   // regex text lives once, in contract FORMATS
export type ConstraintPlan = { name: Ident; invariant: InvariantId | null } & (     // one vocabulary: CHECK (emit/sql) and zod (emit/ts). TS may be stricter, never looser
  | { c: 'max_length'; column: Ident; max: WholeNumber } | { c: 'range'; column: Ident; min: WholeNumber | null; max: WholeNumber | null }
  | { c: 'enum'; column: Ident; values: string[] } | { c: 'calendar'; column: Ident; type: 'date' | 'timestamp with time zone' } | { c: 'finite'; column: Ident } | { c: 'pattern'; column: Ident; format: FormatId } | { c: 'row'; cond: Cond });
export type IndexReason = 'declared' | 'uniqueness' | 'foreign_key' | 'query' | 'dedupe';
export interface IndexPlan { name: Ident; columns: Ident[]; unique: boolean; where: Cond | null; reason: IndexReason[] }
export interface ForeignKeyPlan { name: Ident; column: Ident; references: QName; onDelete: 'restrict' | 'cascade' | 'set_null' | 'set_default' | 'no_action';
  refuseErased: { erasedFlag: Ident; word: string; freezesPersonal: boolean } | null }
export interface ExclusionPlan { name: Ident; keys: Ident[]; range: [Ident, Ident]; where: Cond | null; invariant: InvariantId | null }     // half-open, gist
export interface SequencePlan { name: QName; ownedBy: { table: QName; column: Ident } | null; start: WholeNumber | null }
export interface TriggerLock { table: QName; via: Ident; mode: 'share' | 'update' }
export type TriggerPlan = { name: Ident; fn: MadeFunction; table: QName; timing: 'before' | 'after' | 'constraint_deferred';
    events: ('insert' | 'update' | 'delete' | 'truncate')[]; ofColumns: Ident[]; when: Cond | null; invariant: InvariantId | null;
    locks: TriggerLock[]; alsoWrites: { table: QName; write: 'update' | 'delete' | 'scrub'; rows: RowSelector }[] } & (
  | { family: 'check'; cond: Cond }
  | { family: 'copy'; from: QName; match: [Ident, Ident][]; columns: [Ident, Ident][]; remembersOwner: boolean }
  | { family: 'derive'; column: Ident; rule: 'tail_number' | 'offset' | 'append' }
  | { family: 'freeze'; columns: Ident[]; unless: Cond | null }
  | { family: 'refuse_truncate' }
  | { family: 'ceiling'; scope: Ident[]; max: WholeNumber | Operand; countWhere: Cond | null }
  | { family: 'ref'; end: 'owner' | 'counterpart'; cond: Cond; anchor: QName }
  | { family: 'cross'; other: QName; join: [Ident, Ident][]; cond: Cond });
export type RowSelector = { by: 'id'; value: Operand } | { by: 'fk'; column: Ident; pointsAt: Operand } | { by: 'path'; steps: ReachStep[]; pointsAt: Operand };
export interface ApiViewPlan { name: QName; over: QName; columns: { name: Ident; mask: CondOrConst }[]; securityInvoker: true;
  maskPredicates: { fn: QName; security: 'invoker' }[] }                           // mask predicates are never definer (F20)
export interface MigrationName { key: string; file: string; explicit: boolean; at: SourceLoc }
export interface MigrationNameTable { names: MigrationName[] }            // key: `${objectKind}:${group}` → declared file name
```
`alsoWrites[].rows` (new against area C) gives `lower/locks` the rows a trigger writes, not only the tables (review finding 22).

Finding `PS1`: one name is given to two things of a schema (tables, views, sequences, indexes, constraints; triggers per table).


## 13. `lower/access` — `compiler/lower/access` (prefix PA). Layer: access. Security core. Its plan types live in `plan`

Landed: `compiler/plan/src/index.ts`: `AccessPlan`, `RolePlan`, `RoleGround`, `ClaimGround`, `LoweredRule`, `TableAccess`, `ReadVisibility`, `PolicyPlan`, `HelperPlan`, `AccessGrants`, `FunctionGrant`, `OwnerAccess`, `GrantsPlan`, `CLOCK`, `REFUSE_OPERATION`, `REFUSE_READER`
Landed: `compiler/lower/src/access/index.ts`: `planAccess`, `restrict`, `empty`, `operandOf`

```ts
// entry: .
export function planAccess(spec: CompleteSpec, profile: PlatformProfile): Lowered<AccessPlan>;
export function restrict(plan: AccessPlan, _scope: Scope): AccessPlan;             // identity for roles, grants and policies (access is never partially installed); kept so that every slice-producing unit has the same shape (SliceRow.restrict)
export function empty(): AccessPlan;
export function splitActorTerms(cond: Cond): { actor: Cond | null; rest: Cond | null };   // conjuncts whose every path binds to the actor row | the others. Used by tenancy checks (V20, V26) only
type Name = ReturnType<typeof namer>;
export function operandOf(path: ResolvedPath, name: Name, at: SourceLoc): Operand;

// ---- the types below live in module `plan`; the functions above live in this lower unit ----
export interface AccessPlan { roles: RolePlan[]; closure: Readonly<Record<RoleId, RoleId[]>>;        // reflexive transitive `implies`
  helpers: HelperPlan[];
  tables: TableAccess[]; grants: AccessGrants; roleTables: RoleTables }             // roleTables: the contract value the runtime reads (R13)
export interface RolePlan { id: RoleId; ground: RoleGround; gates: ClaimGround[] }
export type RoleGround =
  | { g: 'session'; kind: 'anonymous' | 'system' }                       // system under 'rpc' also requires a null actor id
  | { g: 'actor_row'; actorTable: QName; claim: ClaimGround | null }               // the default login role: the actor's row must exist (R36, F3)
  | ClaimGround
  | { g: 'binding'; table: QName; column: Ident; hops: ReachStep[] };              // row column == actor id, 0..2 hops from the target
export interface ClaimGround { g: 'claim'; actorTable: QName; field: Ident; values: string[] | null }     // null = boolean column
export interface LoweredRule { id: RuleId; index: number;                          // one per declared rule, declared order; never merged or split
  by: RoleId[]; actorBound: Ident[]; when: CondOrConst; guard: GuardData | null; guardSource: string | null;   // guard = expr.toGuardData of the same expression as `when`
  fields: Ident[] | null; effects: EffectId[]; origin: SourceLoc }
export interface TableAccess { table: QName; aggregate: AggregateName;
  creates: LoweredRule[]; writes: LoweredRule[]; deletes: LoweredRule[];
  transitions: { event: EventId; machine: string; stateColumn: Ident; from: string[]; to: string; rule: LoweredRule }[];
  reads: ReadVisibility[]; policies: PolicyPlan[]; sessionAlive: boolean }
export interface ReadVisibility { rule: RuleId; role: RoleId; scope: 'all' | 'own' | 'context'; filters: Cond[]; when: CondOrConst; guard: GuardData | null; hidden: Ident[] }
export interface PolicyPlan { name: Ident; table: QName; to: PlatformRoleSlot; permissive: boolean; command: 'select';
  using: { role: RoleId; visibility: RuleId } | { sessionAlive: true }; fromRule: RuleId | 'session_alive' }
export interface HelperPlan { fn: MadeFunction; role: RoleId; returns: 'boolean' | { actorField: Ident }; security: 'definer'; reads: 'actor_own_row' }
export interface AccessGrants {
  tables: { table: QName; surface: { role: Exclude<PlatformRoleSlot, 'privileged'>; grants: ['select'] | [] }[]; privileged: ['select'] | [] }[];
  sweep: { schemas: SchemaSlot[] };
  sequences: 'none_for_surface_roles'; schemaCreate: 'none_for_surface_roles'; temp: 'none_for_surface_roles_and_public';
  exposure: { exposedSchemas: ['exposed']; otherApis: 'dropped'; publicationTables: 'none' } }
export interface FunctionGrant extends MadeFunction { handWritten: boolean }
export interface OwnerAccess { table: QName; does: ('select' | 'lock' | 'update' | 'insert')[] }
export interface GrantsPlan extends Omit<AccessGrants, 'sweep'> {                   // closed world: everything not listed is revoked
  functions: FunctionGrant[];
  owner: OwnerAccess[];
  sweep: AccessGrants['sweep'] & { declared: FunctionKey[] } }                      // the permission sweep: every undeclared function in these schemas loses EXECUTE (R36, F4)
export const CLOCK: MadeFunction;
export const REFUSE_OPERATION: MadeFunction;
export const REFUSE_READER: MadeFunction;
/** Every name by which a set of rows can go in the body of a generated function, beside the numbered rows of `RowAlias` and the names of the tables and views. `emit/sql` takes its names from here. */
export const ROW_NAMES = ['target', 'actor', 'new', 'old', 'excluded', 'moment', 'judged', 'written', 'recorded', 'one', 'page', 'a', 'l', 'r', 't'] as const;
interface Plans { schema: SchemaPlan; access: AccessPlan; queries: QueryPlans; operations: Pick<OperationPlans, 'functions'> }
export function finalGrants(plans: Plans, handWritten?: readonly MadeFunction[]): Lowered<GrantsPlan>;
```

Finding `PA1`: the platform can end a login session and no policy asks for that yet (`unsupported`).

`planAccess` throws, used or not, for what `CompleteSpec` can hold and `lower/access` does not lower yet: another ground of a role, `implies`, a rule for creating, writing or deleting, a filter, a hidden field, a read scope other than `all` and `none`, a path over a reference, and a default role of an actor whose row has states. It throws too when a name leads to a part that is not in its place, and when one id stands for two rules that a later plan could not tell apart. No role, rule or condition is left out in silence, for one that is left out shows more than the document says. The unit that lowers one of them takes its throw away. The whole list is in `compiler/lower/SPEC.md`.

Condition of completion for the unit after which `readSpec` first returns a `complete` that is not null: every case in that list that a document can write is a finding there, so that whoever writes a document never meets a throw of `planAccess`.

Findings of `finalGrants`, beside `PG1` (section 9), both of class `invalid`:

- `PG2`: the name of a column starts with `PARAMS.prefix`. It looks at every column of every table and view of `SchemaPlan`, those of the framework included. `subject` is `{ kind: 'table', id }` with the name of the table without its schema (for a view, of the table it is over). `at` is the first `provenance` of the table (for a view, of the table it is over), and `fix` asks for another name of the field. For a table of the framework, `at` is `product.md`, and `fix` says that the fault is in the framework and not in the spec.
- `PG3`: a function that has a parameter goes by the name of a table or a view, in whatever schema, by a name of `ROW_NAMES`, or by that of a numbered row (`guard0`, `lock0`). It looks at every function that a plan makes; a function without a parameter has nothing to mistake. `subject` is that of `PG1`: `{ kind: 'product', id }` with the key of the function. For a table or a view, `at` is as for `PG2`, and `fix` asks for another name of the table, or of the machine or query that the function is named after. For the other two, `at` is `product.md`, and `fix` asks for another name of the machine or query.

Section 19.3 says why they are needed. Two things are not seen here: the columns of a table with `origin: 'hand_written'` (its plan has none), and the body of a function written by hand. The first slice has neither; the unit that lets one in says how its names are compared.

The provider of the slice `schema.objects` (basis `lowering`) is the caller of `finalGrants`. It hands on the problems, and does not call `emitSchema` when there is one. `finishVerify` computes this slice in every run, whichever checks the request names and also where no check needs it. So the two findings are in the answer of `verify`, `blocksGenerate` is true, and `planGenerate` writes nothing (section 20). Conditions of completion:

- for the unit that lands `finalGrants`: `PG2` for a column of a table of the spec, of a table of the framework and of a view; `PG3` for a function named as a table, as a view, as each name of `ROW_NAMES` and as a numbered row; and the same function without a parameter passes;
- for the unit that lands the provider: with a registry that has no check, and `PG2` or `PG3` in the plans, the answer of `finishVerify` has the finding and `exit` 1, and `writes` of `planGenerate` is empty.

**Authority model.** The grounds of a role are a closed list: `global` (a claim in the actor's row), `authenticated_default` (the actor's row exists, and its condition), `contextual` (a binding of the target row and the actor), `anonymous`, `system`. A declaration of a role without a ground is an error, used or not. The caller never names a role: no argument, test input or adapter carries roles, and there is no role that is trusted because the caller says so. The first vertical slice (the skeleton) lowers `global` and `authenticated_default` only: `anonymous`, `system`, `contextual` and `implies` stop at the spec stage with an `unsupported` finding. A machine declares each event once; transitions of one event with different `by` stop at the spec stage with a finding.

The privileged role gets `execute` on the operation functions, `select` on the tables of the aggregates and `usage` on the schemas of both; it gets no `insert`, `update` or `delete`.

chosen: role tables and `QueryPlan`'s owner split as R13 and R39 say: `roleTables` here, `QueryPlan` in `lower/query`; rejected: role tables in `lower/catalog` (area D).
chosen: `LoweredRule` carries both `when: CondOrConst` (SQL) and `guard: GuardData` (run time) from one expression (this book, review finding 7); rejected: a separate "affordance" lowering in the UI area (area E).
chosen: `{ g: 'actor_row' }` ground (R36); rejected: `{ g: 'session'; kind: 'authenticated_default' }` (area C), which cannot print the row test.
chosen: grants typed so that a surface role can only hold `select` and the privileged set is a literal (R36, F16); rejected: `Record<PlatformRoleSlot, ('select'|'insert'|'update'|'delete')[]>` (area C), which admits write grants to surface roles.


## 14. `lower/query` — `compiler/lower/query` (prefix PQ). Layer: data. Its plan types live in `plan`

Landed: `compiler/plan/src/index.ts`: `QueryPlans`, `QueryPlan`
Landed: `compiler/lower/src/query/index.ts`: `planQueries`, `restrict`, `empty`

```ts
// entry: .
export function planQueries(spec: CompleteSpec, access: AccessPlan, schema: SchemaPlan): Lowered<QueryPlans>;
export function restrict(plan: QueryPlans, scope: Scope): QueryPlans;
export function empty(): QueryPlans;
// ---- the types below live in module `plan`; the functions above live in this lower unit ----
export interface QueryPlans { queries: QueryPlan[] }
export interface QueryPlan { id: QueryId; fn: MadeFunction; aggregate: AggregateName; source: QName & { schema: 'base' };        // the table of the aggregate; no list reads a view
  via: 'rls' | 'privileged'; returns: 'one' | 'many'; forRoles: RoleId[];
  params: { name: string; kind: ValueKind; from: 'caller' | 'actor' }[];
  where: Cond[]; scopeCondition: Cond | null;                                       // required when via is 'privileged' (two-layer model); absence is a lowering problem
  columns: { path: string; column: Ident; field: string; nullable: boolean; kind: ValueKind; machine: string | null }[];
  includes: { name: string; steps: ReachStep[]; columns: Ident[] }[];
  orderBy: { column: Ident; direction: 'asc' | 'desc'; type: SqlScalarType }[];
  paging: { kind: 'none'; boundedBy: string } | { kind: 'cursor'; limit: WholeNumber }; origin: SourceLoc }
```
`paging: cursor` reads 50 rows at a time. The number is fixed: the spec has no key for it, and `lower/query` writes it into `paging.limit`.

Findings: `PQ1` a role in `for` is named by no entry of `TableAccess.reads` of the table (one finding for each such role: with `for: [a, b]` where only `a` is named, one for `b`, also when the same reader holds `a`; the function asks for each role by its helper, and only a role that a policy asks for has one); `PQ2` a query returns every row and does not say why they are few; `PQ3` the function of a list is declared in the document of another table; `PQ4` a function that reads a list is declared with another shape than `list`.

**What a list reads.** A list reads the table of its aggregate, and never a view. The API schema has no view of a table: the only way to read a list is the function `fn`, which the compiler makes from the query. Its name is `list_` and the id of the query, in the schema `exposed`. Its one argument, `p_after`, has the type `text[]`: the values of `orderBy` in the last row of the part before, or `null` for the first part. It stands beside those of `params`, which are none in the first slice. Only `authenticated` may run the function. Two guards stand behind it, one for rows and one for columns:

- *Rows.* The function runs under the rights of the reader, so the policies of the table say which rows there are. In the same statement it asks whether the reader holds a role of `forRoles`.
- *Columns.* The reader has `select` on the table and no `usage` on the base schema, so no statement of a reader can name the table: only a generated function reads it for the reader (its body is `begin atomic`, which holds the table itself and not its name). The body of that function gives out the columns of `QueryPlan.columns`, and no other.

**What is planned.** `planQueries` plans a query that has all of these, and throws for any other that `CompleteSpec` can hold, whether a screen uses the query or not. The one exception is `PQ2`, below. Nothing of a query is left out in silence.

- *Kind.* `via: 'rls'`, `returns: 'many'` and `paging: 'cursor'`; no scope condition, no parameter, no include, and `boundedBy` is null. One call gives at most 50 rows.
- *Place.* The aggregate is one of the spec, and no other query has the same id. `SchemaPlan` has the table of the aggregate, in the schema `base`, with a column for every field that the query names.
- *Readers.* `for` names at least one role, each a role of the spec, and none twice.
- *Hidden fields.* No read rule of the table hides a field, whatever role the rule is for. The policies of all the roles of a reader are joined with *or*, so a row can come from the rule of a role that `for` does not name.
- *Columns.* Each is a field of the aggregate, none is named twice, and the machine of a state column is one of the aggregate.
- *Order.* Each key is a field that the list shows, none is named twice, and the last is `id`. The column of each in `SchemaPlan` is not `nullable` and is of a `SqlScalarType`: a cursor cannot follow another.
- *Conditions.* Each is an expression of the position `query_filter`, and every path in it is a field of the row itself. A path over a reference, of the actor (`actor.id` too) and `now` throw. The clock and the row of the actor are out of the reach of a list. Who sees which rows is no condition of a list but a read rule of the table: "only the own rows" is `when: borrower_id == actor.id` there, which `lower/access` puts into the policy.

The exception is a finding and no throw: `paging: 'none'` with `boundedBy: null`, where the rest but the order fits, is `PQ2`, and the query is left out of `queries`, whatever other finding it has. The order is not looked at, nor the columns that only the order names. A query with only `PQ1`, `PQ3`, `PQ4` or a name that is none (`PK1`, section 9) stays in `queries`; no plan with a finding is used. `nullable` of a column is that of the column in `SchemaPlan`. `SchemaPlan.views` stays empty: no unit of the first slice makes a view.

The unit that lets one more shape in changes this list. The one that lets a hidden field in first decides a guard in the database that holds also where `usage` on the base schema is given by mistake.

Condition of completion for the unit after which `readSpec` first returns a `complete` that is not null: every query that a document can write and that does not fit this list is a finding there, so that whoever writes a document never meets a throw of `planQueries`.

chosen: a list reads the table through its function; rejected: a view of the API schema with `security_invoker`. A view needs the same `select` for the reader, so it guards no column better, and it is a second entrance, where nobody asks for the role in `for`.

## 15. `lower/catalog` — `compiler/lower/catalog` (prefix PC). Layer: ops. Its plan types live in `plan`

Landed: `compiler/plan/src/index.ts`: `CatalogPlan`, `DocFacts`, `DocFact`, `InboundDecl`

```ts
// entry: .
export function planCatalogs(spec: CompleteSpec): Lowered<CatalogPlan>;
export function restrict(plan: CatalogPlan, scope: Scope): CatalogPlan;
export function empty(): CatalogPlan;
// ---- the types below live in module `plan`; the functions above live in this lower unit ----   (catalog value types are the contract's own: no mirror, R40)
export interface CatalogPlan {
  routeClasses: RouteClasses; httpEntries: HttpEntry[];                             // every declared HTTP entry: job endpoints, inbound, auth callback / start / logout
  inbound: InboundDecl[];
  docs: DocFacts;                                                                   // R53: what emit/docs prints that no other plan holds
  unsupported: { subject: SubjectRef; feature: 'user_sync' | 'jobs_worker' | 'send_limit' | 'ui_parts' }[];     // each also a LoweringProblem class 'unsupported' (R37)
}
/** R53. Document facts: per spec document, the rows of its generated blocks that come from the Spec alone (entity field tables, state diagrams and
 *  transition tables, role lists, summaries), as plain data keyed by document path (relative to the product root, a plain string) and block marker, with ids from plan and SourceLoc. No spec symbol.
 *  Member text enters with the unit that lowers each block (K8). */
export interface DocFacts { documents: { path: string; blocks: { marker: string; facts: DocFact[] }[] }[] }
export type DocFact = { t: 'row'; cells: string[] } | { t: 'edge'; from: string; to: string; label: string } | { t: 'text'; text: string };
export interface InboundDecl { integration: string; signature: 'hmac_sha256' | 'none'; signatureKey: string | null; maxBodyBytes: number;
  eventIdTable: QName; onConflict: 'ignore' | 'refuse'; emits: OperationId[] }
```
It does not own role tables, system entries, actor policy or the plan set (R13). It owns the document facts (R53): `emit/docs` reads `CatalogPlan.docs` and never the Spec.

## 16. `lower/locks` — `compiler/lower/locks` (prefix PL). Join unit: access, data. Security core. Its plan types live in `plan`

Landed: `compiler/plan/src/index.ts`: `WriteShape`, `LockReason`, `LockStatement`, `LockPlan`
Landed: `compiler/lower/src/locks/index.ts`: `planLocks`

Pure algebra over a schema plan, an access plan and a write shape. It reads no Spec.

```ts
// entry: .
export function planLocks(input: { schema: SchemaPlan; access: AccessPlan; write: WriteShape }): Lowered<LockPlan>;
// ---- the types below live in module `plan`; the functions above live in this lower unit ----
export interface WriteShape { fn: FunctionKey; table: QName; kind: 'insert' | 'update' | 'delete';
  target: Operand | null;                                                           // id of the written row; null for insert
  actorTable: QName | null; occParents: { table: QName; via: Ident }[];
  guardReads: { steps: ReachStep[] }[];                                              // parents a guard reads by reach, the middle of a chain included
  writtenRefs: { column: Ident; references: QName; value: Operand }[];
  createKey: Operand | null; captures: boolean; at: SourceLoc }
export type LockReason = 'target' | 'actor' | 'occ_parent' | 'guard_parent' | 'create_key' | 'closure_trigger' | 'closure_cascade' | 'trigger_decl' | 'copy_source' | 'ref_anchor' | 'erased_link' | 'frozen_owner';
export interface LockStatement { table: QName; mode: 'share' | 'update'; rows: RowSelector[]; orderById: boolean; why: LockReason[] }
export interface LockPlan { statements: LockStatement[] }                           // the actor row first, then by qualified table name in byte order; one statement per table; strongest mode wins
```
No `restrict`: a lock plan is a part of a `FunctionPlan`, not a slice.

The actor row is locked first. A role that does not depend on the target (`global`, `authenticated_default`) is judged on that lock, and only a caller who holds it goes on to lock the target, so a caller without the role never waits for the target. An operation that also reads the actor's own row from the table it writes is `unsupported` (finding `PL2`): the decision judges the very row that its lock returned, two rows of one table come back together, and nothing tells them apart yet.

## 17. `lower/operation` — `compiler/lower/operation` (prefix PO). Join unit: domain, access, data, ops. Security core. Its plan types live in `plan`

Landed: `compiler/plan/src/index.ts`: `OperationPlans`, `OperationPlan`, `InputPlan`, `AffordanceRule`, `EntryPlan`, `SystemOrigin`, `AuthzPlan`, `ResendPlan`, `FunctionPlan`, `ParamPlan`, `ParamRole`, `BodyPlan`, `Validation`, `PreWrite`, `WritePlan`, `WriteWhere`, `Premise`, `PostCheck`, `AuditPlan`, `CallPlan`, `ManualOperation`

```ts
// entry: .
export function planOperations(input: { spec: CompleteSpec; schema: SchemaPlan; access: AccessPlan; queries: QueryPlans; profile: PlatformProfile }): Lowered<OperationPlans>;
export function restrict(plan: OperationPlans, scope: Scope): OperationPlans;      // drops out-of-scope operations, their functions' arms, and their PlanSet entries
export function empty(): OperationPlans;
export interface Closed { spec: CompleteSpec; schema: SchemaPlan; access: AccessPlan; queries: QueryPlans; operations: OperationPlans; grants: GrantsPlan }
export function checkClosed(plans: Closed): LoweringProblem[];

// ---- the types below live in module `plan`; the functions above live in this lower unit ----
export interface OperationPlans {
  operations: OperationPlan[];             // the decision units
  functions: FunctionPlan[];               // the SQL units (R13)
  manual: ManualOperation[];
  planSet: PlanSet;                        // the contract value the runtime executes: assembled here (R13); printed by emit/ts with `satisfies PlanSet`
}
export interface OperationPlan {
  id: OperationId; label: string;
  aggregate: AggregateName; table: QName; shape: OperationShape;
  entry: EntryPlan;
  inputs: InputPlan[];                     // user-facing input facts (not DB parameters)
  attributes: { destructive: boolean; bulk: boolean; touchesPersonal: boolean };
  computes: string[]; hooks: string[];     // names of hand functions the executor requires (extension points)
  rules: AffordanceRule[];                 // one row per declared rule, declared order: what screens, checks and decideAffordance read
  transition: { event: EventId; machine: string; stateColumn: Ident; from: string[]; to: string } | null;
  fn: FunctionKey | null;                  // null for a manual operation with no declared decision function
  authz: AuthzPlan;
  order: (typeof SHAPE_ORDER)[OperationShape];                                      // copied from the contract table for this shape; the plan holds no order of its own
  resend: ResendPlan | null;
  external: null;                          // user_sync is "not supported" in v3.0 (R37); the field exists so v3.1 adds a type, not a field
  origin: SourceLoc;
}
export interface InputPlan { name: string; column: Ident | null; kind: ValueKind; values: string[] | null; required: boolean;
  source: 'user' | 'server' | 'route' | 'expected_state' | 'computed'; constraints: Ident[] }       // constraints: names of ConstraintPlans the zod schema must carry
export interface AffordanceRule { rule: RuleId; roles: RoleId[]; guard: GuardData | null; guardSource: string | null; fields: string[] | null }
export type EntryPlan = { e: 'action'; action: string } | { e: 'save'; usecase: string; save: string } | { e: 'system'; origins: SystemOrigin[] };
export type SystemOrigin = { o: 'job_fires'; job: JobId } | { o: 'sign_in_runs'; branch: string } | { o: 'inbound_emits'; integration: string } | { o: 'effect_snapshot'; event: EventId } | { o: 'scan'; route: string };
export interface AuthzPlan { state: { event: EventId; from: string[]; to: string }[] | null;                                    // null = stage absent, not "true"
  rules: { rule: RuleId; roles: RoleId[]; bound: { column: Ident; value: Operand }[]; when: Cond | null }[] }
export interface ResendPlan { policy: { p: 'own'; creator: Ident } | { p: 'recorded' } | { p: 'conflict' };
  compared: { column: Ident; value: Operand }[]; digest: { table: QName; ttl: 'short' } | null }

export interface FunctionPlan { key: FunctionKey; name: QName; kind: 'single' | 'save' | 'inbound';
  params: ParamPlan[]; returns: { rowOf: QName } | { composite: [Ident, PgType][] } | 'void';
  arms: OperationId[];                     // closed list; an event not listed is refused as conflict
  body: BodyPlan; security: 'definer'; searchPath: ''; executors: ['privileged'] }
export interface ParamPlan { name: ParamName; type: PgType; role: ParamRole; source: RunParamSource | { kind: 'identity' } }      // identity: written by the adapter, never by the plan
export type ParamRole = { r: 'idempotency_key' } | { r: 'target_id' } | { r: 'actor' } | { r: 'on_behalf_of' }   // on_behalf_of: record only; never inside AuthzPlan (F6)
  | { r: 'expected_self'; column: Ident } | { r: 'expected_other'; table: QName; column: Ident; anchor: Operand }
  | { r: 'next_state' } | { r: 'event_id' } | { r: 'values'; fields: Ident[] } | { r: 'changes'; fields: Ident[] }
  | { r: 'column'; column: Ident; origin: 'input' | 'computed' | 'records_actor' | 'records_time' } | { r: 'effects' } | { r: 'input' };
export interface BodyPlan {                // fields are stages; emit/sql prints them in this order and no other
  validate: Validation[];
  locks: LockPlan;                         // from lower/locks
  clock: boolean;                          // `now` captured once, after the locks. True for every operation that writes a record: `now` of the spec, the guards and `occurred_at` are this one value
  captures: { name: 'before'; columns: Ident[]; of: 'target' }[];                  // always after the locks
  preWrite: PreWrite[];
  write: WritePlan;
  classify: { stage: Stage; test: 'premises' | 'state_pairs' | 'role' | 'visible' | 'guard' | 'resend' | 'race' }[];    // classification of the refusal; sequence = OperationPlan.order
  postChecks: PostCheck[];                 // erased link, frozen owner, recreated-after-delete: after role and guard classification
  audit: AuditPlan; calls: CallPlan[]; effects: { source: 'param' | 'none'; gate: Ident[] | null };
  inbound: { eventIdTable: QName; onConflict: 'ignore' | 'refuse' } | null;         // kind 'inbound': record and transition in this one function (one transaction)
}
export type Validation = { v: 'empty_changes' } | { v: 'unknown_change_keys'; allowed: Ident[] } | { v: 'uuid_shape'; param: ParamName };
export type PreWrite = { p: 'resend_branch' } | { p: 'actor_bind'; column: Ident };
export type WritePlan =
  | { w: 'insert'; columns: { column: Ident; value: Operand; coalesceDefault: boolean }[]; onConflict: 'id_do_nothing' }
  | { w: 'update'; set: { column: Ident; value: Operand }[]; where: WriteWhere } | { w: 'delete'; where: WriteWhere }
  | { w: 'steps'; steps: { call: FunctionKey; args: { param: ParamName; value: Operand }[] }[] };
export interface WriteWhere { premises: Premise[]; authz: true }
export type Premise = { p: 'target_id' } | { p: 'expected_self'; column: Ident } | { p: 'expected_other'; table: QName; column: Ident; anchor: Operand };
export type PostCheck = { p: 'erased_link'; fk: Ident; value: Operand; word: string } | { p: 'frozen_owner'; fk: Ident; personal: Ident[]; word: string }
  | { p: 'recreated'; event: OperationId; entityId: Operand };
export interface AuditPlan { event: { fixed: OperationId } | { param: 'event_id' }; entity: AggregateName; entityId: Operand; actor: boolean; onBehalfOf: boolean;
  payload: { from: 'values' | 'changes'; redact: Ident[] } | { states: true } | null }
export type CallPlan = { c: 'end_sessions'; fn: FunctionKey; events: EventId[] };
export interface ManualOperation { id: OperationId; derivable: boolean;             // derivable AND manual is a problem; so is underivable AND not manual (A15 both ways)
  decision: { fn: FunctionKey } | { notComparable: string };                        // decision-only comparison with the engine (R36, F7); notComparable is a warning that cannot be accepted silently
  handCreateResend: { fn: FunctionKey; policy: ResendPlan['policy'] } | null }      // hand create functions keep the resend test
```

**The plans are checked together** by `lower/operation`, after the last one and before any SQL: every function asks for a role first; every policy has the condition of the spec, and one that is always true stands only where the spec gives the role every row; a write names its row and the state it was seen in (its `where` is never empty); every table has its line in the privileges. Every table has row level security enabled and forced (checked in the catalog). The findings, all a fault of the compiler and no fault of a spec: `PC1` a role or event is judged otherwise than the spec says; `PC2` a condition or a list differs from the spec; `PC3` a write or lock is incomplete; `PC4` the privileges miss a table, name one that does not exist, or give more than is used; `PC5` a function is open to others than its caller.

Other findings of this unit: `PO1` an operation writes a record and no data table declares the record table; `PO2` a function is declared in the document of another table than it writes; `PO3` a function that changes a state is declared with another shape than `transition`.

chosen: `OperationPlan` merges the fields areas B, D, E rely on — `inputs`, `label`, `attributes.destructive / bulk / touchesPersonal`, `computes`, `hooks`, `rules: AffordanceRule[]` (review finding 7); rejected: C's `params`-only plan.
chosen: `planSet`, system entries and actor policy assembled here (R13); rejected: `lower/catalog` as owner (area D) and a separate `runPlansOf` projection re-deriving the run plan (area C): the `RunPlan` is built once, during lowering.
chosen: `aggregate: AggregateName`, `transition.machine: string` (R31); rejected: `Ref<Aggregate>`, `Ref<Machine>` (area C).
chosen: no `send_limit` (R36) and `external: null` (R37); rejected: C's `SendLimitPlan`, `ExternalWritePlan`.
chosen: the order is copied from `contract.SHAPE_ORDER`, the role first (table 4.3); rejected: `order: ShapeOrderId` keyed by policy (area C) and the legacy order state, role, guard.
chosen: `ParamPlan.source: RunParamSource | { kind: 'identity' }` (review finding 13); rejected: `actor` / `actor_roles` as `RunParamSource` kinds.
chosen: lock planning in `lower/locks` (R39); rejected: locks inside `lower/operation` (area C).


## 18. `lower/worlds` and `lower/screens`. Their plan types live in `plan`

### 18.1 `lower/worlds` — `compiler/lower/worlds` (prefix PW). Join unit: domain, access, data

```ts
// entry: .
export function planWorlds(input: { schema: SchemaPlan; access: AccessPlan; queries: QueryPlans; operations: OperationPlans; cellLimit: number }): Lowered<TestData>;
export function restrict(plan: TestData, scope: Scope): TestData;
export function empty(): TestData;
export function planTags(input: { access: AccessPlan; operations: OperationPlans }): string[];     // every tag that needs an obligation (coverage: X2)
// ---- the types below live in module `plan`; the functions above live in this lower unit ----
// the names `plan` re-exports from the contract's ./test-data are the ones of its re-export line in section 9; no world type of its own is declared (R40)
```
`expected` in each cell is the lowered plan's own expectation: computed from the plan's stage truths through `SHAPE_ORDER` with `expr.evaluate`-equivalent evaluation of `Cond` over the world. It is one of the three parties compared with the reference interpreter (R32). It takes no `CompleteSpec`: the reference interpreter is the party that reads the Spec.

### 18.2 `lower/screens` — `compiler/lower/screens` (prefix PN). Layer: ui. What the screens, their checks and their test ids need (R37; skeleton 2)

```ts
// entry: .
export function planScreens(spec: CompleteSpec, operations: OperationPlans, access: AccessPlan, queries: QueryPlans): Lowered<ScreenPlans>;
export function restrict(plan: ScreenPlans, scope: Scope): ScreenPlans;
export function empty(): ScreenPlans;
export function testIdOf(...path: string[]): string;                               // the one test-id rule (section 28.9): the parts joined with `.`
export function buttonLeaf(op: string): string;                                    // the operation with `.` replaced by `-`
export function actionExportOf(op: string): string;                                // `act_` and the operation with `.` replaced by `_`; two operations of one screen may not share it (UI5)
// ---- the type below lives in module `plan`; the functions above live in this lower unit ----
export interface ScreenPlans { ui: UiData | null }                                // `UiData` is the contract type of section 4.4: plain data, no compiler brand; `null` for a product with no screens
```
`CatalogPlan.unsupported` keeps the feature `ui_parts` (section 15); the screens' own refusals are the findings of section 28.1. `planScreens` returns the problems `UI2` to `UI5` (section 28.4) or the plan. The prototype's own result is `{ ok: true, ui } | { ok: false, problems }`; in the book the result is `Lowered<ScreenPlans>`, and with a problem its `plan` is `empty()` (`ui` is `null`) and the caller reads `problems` (**decided, not run**, order 3b). `restrict` keeps `ui` whole, or makes it `null` when no screen is left (a choice of this book, **decided, not run**, order 3b). `emit/ts` prints the `ui` it carries and reads nothing else of the screens. What skeleton 2 does not run is not declared here: the table of reach (entry points, unreachable screens, operations that no screen offers), overlays, a screen's own states beyond `empty`, and every part kind but the table. A screen spec that declares one of them gets the finding of section 28.1.

chosen: a reduced module `lower/screens` (this book), whose plan carries `UiData` (skeleton 2); rejected: keeping the name `plan-ui` with most of its surface empty, because R37 moves `plan-ui` to v3.1 and a v3.0 module by that name would be read as the interpreted-UI plan.


---

## 19. `evidence`; `rules` (`rules/domain`, `rules/access`, `rules/data`, `rules/ops`, `rules/ui`, `rules/trace`, `rules/docs`); `emit` (`emit/sql`, `emit/ts`, `emit/docs`, `emit/migrations`); `targets` (`targets/next`, `targets/plain`, `targets/supabase`, `targets/vercel`)

**`EMITTERS`.** `emit/sql`, `emit/ts` and `emit/docs` each export their own `EMITTERS` (`emit/migrations` is a library unit and has none), and only `cli/registry` imports them. `EMITTERS` lands together with `./plan-rows` of `pipeline`, not with the first slice.

### 19.1 `evidence` — `compiler/evidence` (prefix EV). Facts from non-spec files. Never an input of generation

```ts
export interface Scan<T> { facts: T | null; findings: Finding[] }                  // null = root missing → slice 'absent'; an unreadable path → slice 'blocked' (scan-errors)
export interface AppLayout { root: string; routesDir: string; pagesDir: string; operationsDir: string; scansDir: string; adaptersDir: string;
  sourceGlobs: string[]; cssGlobs: string[]; publicDir: string; generatedMarker: string; watchedCalls: { module: string; name: string }[] }
export interface TestLayout { roots: string[]; e2eRoots: string[]; assertionHelpers: string[] }
export interface RepoLayout { migrationsDir: string; envTemplate: string; configFiles: string[] }
export function wantedGlobs(layouts: { app: AppLayout | null; tests: TestLayout | null; repo: RepoLayout }): string[];
export function scanApp(tree: FileTree, layout: AppLayout): Scan<AppFacts>;
export function scanTests(tree: FileTree, layout: TestLayout): Scan<TestFacts>;
export function scanRepo(tree: FileTree, layout: RepoLayout): Scan<RepoFacts>;

type Loc = { file: string; line: number };
export interface AppFacts {                                                        // [data]
  routes: { file: string; urlPath: string | null; methods: string[]; firstStatement: { module: string; name: string; returned: boolean } | null;
            wrapper: { module: string; name: string; firstArg: string | null } | null }[];     // firstStatement: for the origin guard on auth start / logout (R36, F11)
  pages: { file: string; urlPath: string }[];
  operations: { file: string; exports: string[] }[];
  scans: { file: string; exports: string[] }[];
  adapters: { name: string; files: string[]; imports: { from: string; to: string; typeOnly: boolean }[] }[];
  envReads: (Loc & { name: string | null; via: 'process.env' | { module: string; name: string } })[];
  calls: (Loc & { module: string; name: string; args: (string | number | boolean | null)[]; enclosing: string | null; index: number })[];
  css: { file: string; decls: { prop: string; value: string; line: number }[]; varRefs: { name: string; line: number }[] }[];
  publicFiles: { path: string; sha256: string }[];
}
export interface TestFacts {                                                       // [data]
  files: string[];
  annotations: (Loc & { tcId: string; specIds: string[]; testName: string | null })[];
  halfTags: (Loc & { specIds: string[] })[];
  blocks: (Loc & { tcId: string; assertions: number; assertionsOutsideLoop: number; calls: { name: string; inLoop: boolean }[] })[];
  e2eTests: { file: string; name: string }[];
}
export interface RepoFacts {                                                       // [data]
  migrations: { name: string; generated: boolean; sha256: string }[];
  envTemplate: { name: string; line: number }[] | null;
  configFiles: { path: string; text: string | null }[];
}
```
Generated test cases reach the trace checks from `TestData.cases` (R14), never by scanning generated data (review finding 31).
chosen: area B's fact types with `FileTree` from `base` (R2/R39); rejected: `FileTree` declared in `evidence`.

### 19.2 `rules` — `compiler/rules` (prefix RU)

```ts
// units: rules/domain, rules/access, rules/data, rules/ops, rules/ui (one per spec layer, R92), rules/trace (spec ⇔ tests, all layers). A unit imports no sibling unit.
export const CHECKS: RegisteredCheck[];                               // all product checks that are not platform specific; one directory per family; a family imports no other family
export const KNOWN_LIMITS: KnownLimit[];
export function transitionSystemOf(aggregates: readonly Aggregate[]): TransitionSystem;   // V21 builder (R9); exported for conformance only
```

### 19.3 `emit/sql` — `compiler/emit/sql` (prefix EP). Security core

```ts
export interface SqlPlans { schema: SchemaPlan; access: AccessPlan; queries: QueryPlans; operations: OperationPlans; grants: GrantsPlan; catalog: Pick<CatalogPlan, 'inbound'> }
export function emitSchema(plans: SqlPlans, profile: PlatformProfile): SchemaObject[];         // R15. Deterministic: same input, byte-equal output
export interface Probe { id: string; role: string; sql: string; params: string[]; mode: 'rpc' | 'rls' }
export function emitProbes(access: AccessPlan, profile: PlatformProfile): Probe[];             // R15. Test-only SQL: each role term under both forms (X4)
export function emitPredicate(cond: Cond, profile: PlatformProfile): string;                   // `select <predicate>`: the SQL row of the expr case kit; exported for conformance only
export const EMITTERS: RegisteredEmitter[];                                         // rows need: plan.schema, plan.access, plan.operations, plan.catalog, target.profile
```
Fixed properties (promises in the SPEC): every function `set search_path = ''` and every name qualified; one frame renderer; one raise renderer; one predicate printer; no `execute` / `format(` in any function body. The one dynamic statement allowed is the permission sweep, an object of kind `acl_sweep`, a `do` block inside a migration and never inside a `security definer` body (R36, F4). `Operand` has no session variant, so a session read cannot be printed (F5).

**SQL rules.** Each rule has a control that turns red when it is broken. That these cannot be written by mistake is shown by tests with code that must not compile and by lint controls.

| rule | how it holds |
|---|---|
| a piece of SQL | a type that does not mix with `string`; one file can make one |
| a statement | a closed list of forms, one constructor each; no way takes free text |
| names | every name is written with its schema; every function and every migration starts from an empty `search_path` |
| values | runtime, adapter and testkit send values as parameters; a constant of a spec is written by the one literal constructor only |
| a parameter in a body | one function prints it, always with the name of its function in front; the bare name stands only in the argument list of `create function` |
| types and numbers | `PgType`, numbers and decimals come from a closed set or a checked value type |
| path → `Operand` | an exhaustive case split over types divided by the root of the path; no default "column" |
| `security definer` | the owner is a role without a login; `execute` is revoked from `public` in the file that makes the function |
| generated SQL | never edited by hand |
| operation function | one form of body (`begin atomic`); PL/pgSQL only in a closed list: the refusing functions and the trigger functions of the record table |

The functions of the framework, made for every product: `app.clock`, `app.refuse_operation(text, text, text)` (no role may call it) and `app.refuse_reader(text)`.

**A parameter and a column.** In a `begin atomic` body PostgreSQL reads a name as a column wherever a column fits, and as a parameter only where none does. It gives no error. So a bare `p_actor_id` is a column as soon as a table in the statement has a column of that name, and the rule about the actor then compares two columns of one row. `<function>.p_actor_id` is a column too, where a set of rows in the statement goes by the name of the function and has such a column. `$1` is no way out: it is the parameter when the function is made, but PostgreSQL prints the stored body with `<function>.p_actor_id` in its place, so after a dump and a restore it can be a column (run on PostgreSQL 16: the same call gave no row before the restore and a row of another person after it). There are two guards, and both are needed:

1. *No name is shared.* The name of every parameter starts with `PARAMS.prefix`: a body takes a parameter only as a `ParamName`, and the parameter of a list is the name in `QueryPlan.params` with the prefix in front. No column has such a name: not a field (`P4`, section 7), not a column of a table or a view (`PG2`, section 13), and not a column that a CTE, a subquery or a call in `from` gives out in a body. PostgreSQL also names a column after a parameter by itself, for more forms than the bare parameter (`case … else <parameter> end` is one). So in a select list and in a `returning` list, every item but a column on its own is given a name with `as`, and that name does not start with the prefix.
2. *Every parameter is qualified.* `emit/sql` writes it as `<function>.p_…`. The name of the function is none by which a set of rows goes (`PG3`). For that, every set of rows in the body of a function with a parameter (a table, a CTE, a subquery, a call in `from`) is given a name of `ROW_NAMES` or a numbered row; the target of an `insert` may keep the name of its table. This guard alone is not enough: PostgreSQL gives a repeated name a number when it prints a body (`l_1`), which no list here can hold.

`emitPredicate` prints no function, so it throws for a condition with an operand that is written as a parameter: `param`, `change` or `actor_id`. The statements of `emitProbes` are no functions either; their parameters are the `$1` of a statement that is sent, and no list of columns can take their place.

Conditions of completion for each unit of `emit/sql` that lands functions with parameters (the operations, the lists):

- in the text of every generated function, every name in the argument list starts with the prefix. Any other name that starts with it stands right behind the name of the function; the name of a table or of a function behind its schema does not count;
- in the text of every generated function with a parameter, every set of rows goes by a name of `ROW_NAMES` or a numbered row, but for the target of an `insert`;
- in the same text, every item of a select list or of a `returning` list is a column on its own, or has a name behind `as` that does not start with the prefix. The control, an item `case when … then … else <parameter> end` without `as`, turns this test red.

Condition of completion for the unit that first runs generated functions on a database in `conformance`. `emit` does not import `testkit`, so the test stands there, and `conformance` needs `plan` and `lower` among its imports first:

- on a real PostgreSQL, with plans that `P4` and `PG2` would stop, printed by `emitSchema`: the units of `lower` make them from a spec, and the test then adds the columns. Where a table has a column of the name of every parameter, the answers are those of the table without them, and an actor who may not act is refused. The answers are the same after every function is made again from the text that `pg_get_functiondef` gives, which is the body that `pg_dump` writes. Three controls, each a change of the printed text or, for the name of the function, of the plan, turn this test red: a parameter without the name of its function; `$1` in a function that has the name of a set of rows in its body, after it is made again; and a qualified parameter in such a function, which `PG3` stops.

**Isolation level (not yet run in the prototype).** An operation function refuses, at the head of its body, a transaction whose isolation level is not `read committed`. A row the function reads without locking it (for example, a row of another table inside a read rule) is read from an old snapshot under `repeatable read` or `serializable`. Every operation function refuses: there is no case by function. The refusal is SQLSTATE `MISCONFIGURED_CODE` of `contract/plan` (`UC500`). An operation function raises it for this refusal and for nothing else, and PostgreSQL has no code of its own that starts with `U`. It is raised through `app.refuse_operation`, whose arguments are the SQLSTATE, the message and the detail. Its message is the operation id and nothing else, its detail is empty, and it has no stage and no word (it is not a refusal of the domain). The caller gets `misconfigured`: the same call fails again until the setting is changed, so neither the runtime nor the adapter sends it again. A refused call writes nothing. A list (a function that only reads) does not refuse. Inside `read committed`, the later of two calls on the same row at the same time is refused by its stage, as before. Condition of completion for the unit that lands the operation functions: every operation function, called under `repeatable read` and under `serializable`, is refused with `UC500` and writes nothing.

**One time.** An operation function that writes a record reads `app.clock` once, after its locks. `now` of the spec, the guards and `occurred_at` of the record are that one value. Condition of completion for the unit that lands the operation functions: `occurred_at` equals the time that the guards were judged by, also when the clock gives a later time at every read.

The last migration compares the catalog with the plan and stops on any difference: privileges, signatures and attributes of functions, relations, policies, triggers, constraints. That the columns and functions named by each policy and function are those of the plan is checked over the catalog by a test. The functions in the exposed schema are the functions of the operations and lists that the spec declares, and no other (a closed list): any other function there makes the comparison with the catalog red.

Limit of the guarantee: where the generator also gets the text of its own check wrong in the same way, only the conformance test of a sample, with expected values written by hand outside the generator, finds it.

### 19.4 `emit/ts` — `compiler/emit/ts` (prefix ET)

```ts
export interface TsPlans { schema: SchemaPlan; access: AccessPlan; queries: QueryPlans; operations: OperationPlans; catalog: CatalogPlan; worlds: TestData; screens: ScreenPlans }
export interface DataRow { id: string; role: 'domain-data' | 'test-data'; key: string; exportName: string;
  type: { module: '@kaninabe/contract/plan' | '@kaninabe/contract/test-data' | '@kaninabe/contract/ui'; name: string };      // printed as `satisfies <name>`
  select: string }                                                                 // a property path into TsPlans ('operations.planSet'); data, not a function
export const DATA_ROWS: DataRow[];
export const EMITTERS: RegisteredEmitter[];                                         // rows need: plan.schema, plan.access, plan.queries, plan.operations, plan.catalog, plan.worlds, plan.screens
export function emitTs(plans: TsPlans): FileArtifact[];                            // data rows through one serializer + four code printers: zod (strict objects), operation inputs, db types, test instances
```
It takes no layout and writes no path (R18).
chosen: rows by `(role, key)` and `emitTs(plans)` (R18); rejected: `DataRow.path` and `emitTs(plans, layout)` (area D).

### 19.5 `emit/docs` — `compiler/emit/docs` (prefix ED)

```ts
export type DocsKey = 'plan.schema' | 'plan.access' | 'plan.queries' | 'plan.operations' | 'plan.catalog' | 'plan.worlds' | 'plan.screens';   // the plan keys a docs block may need: a subset of PlanSlices (no target.profile, no schema.objects)
export type DocsSlices = Pick<PlanSlices, DocsKey>;
export interface DocBlockRow<N extends readonly DocsKey[]> { marker: string; needs: N;          // tuple, as a check row (R70)
  targets(inputs: Pick<DocsSlices, N[number]>): RelPath[];                         // the claim: which documents get this block
  render(doc: RelPath, inputs: Pick<DocsSlices, N[number]>): MdNode[] }
export interface RegisteredDocBlock { readonly marker: string; readonly needs: readonly DocsKey[]; readonly row: unknown }   // erased only when stored
export function defineDocBlock<const N extends readonly DocsKey[]>(row: DocBlockRow<N> & TupleOnly<N>): RegisteredDocBlock;   // the tuple is inferred per row, as defineEmitter; a row reads only the keys it names
export const DOC_BLOCKS: RegisteredDocBlock[];                                            // the blocks the standards require, plus `surface-body` (R25, R37)
export const EMITTERS: RegisteredEmitter[];                                         // rows need plan keys only (R53); DocsSlices is a Pick of PlanSlices, not a second map
export function emitDocs(inputs: DocsSlices): BlockArtifact[];                     // body only; a marker before the closing `---` is refused by the block writer
```
`emit/docs` reads plans only (R53). What it prints about the spec itself (entity tables, state diagrams) comes from `CatalogPlan.docs`, the document facts lowered by `lower/catalog`; it has no project reference to `spec`. See section 27, note N1.

### 19.6 `emit/migrations` — `compiler/emit/migrations` (prefix MI). Library unit: imports `base` only

Landed: `compiler/emit/src/migrations/index.ts`: `NamingStrategy`, `declaredNames`, `objectsOf`, `toMigrations`, `checkHistory`

```ts
interface DeclaredName { key: string; file: string; explicit: boolean; at: SourceLoc }
export interface NamingStrategy { kind: 'declared'; names: DeclaredName[] }                 // [data] key `${objectKind}:${group}` → file name. The minter (later) is another `kind`
export function declaredNames(table: { names: DeclaredName[] }): NamingStrategy;
export function objectsOf(text: string): string[];
export function toMigrations(objects: readonly SchemaObject[], strategy: NamingStrategy, working: WorkingMigrations): { files: FileArtifact[]; findings: Finding[] };
export function checkHistory(working: WorkingMigrations, base: BaseRevision): Finding[];              // base-side check (R36, F15)
```
Findings: `MG1` name shape or missing declared name; `MG2` order or collision with a hand-written name; `MG3` a generated body differs from the file of the same name in the working tree (`unsupported`); `MG4` a migration present at the base revision is changed, deleted or renamed; `MG5` the base revision is unavailable (an error, never a skip); `MG6` one key is given a second name; `MG7` an object depends on one that nothing makes; `MG8` a name is declared for something that is not made; `MG9` an object of a generated file in the working tree is made in another file or by nothing any more, or the working tree has generated files and the generated set has one more (`unsupported`; where the working tree has no generated file it is the first generation, and passes); `MG10` a later kept file makes the same object again.
Migration files are `FileArtifact` with role `'migration'`; the key is the declared file name.
**Names, order and existing objects.** Migration names are declared in the spec; the ones for the product (schemas and the closing privileges) are declared apart from those of each table. Declarations are unique, every dependency is made, and no file depends on a later one. The closing privileges come last. A later file that makes the same object is a finding. Every migration starts with `check_function_bodies = on`, `standard_conforming_strings = on` and an empty `search_path`.

**Made once, on an empty database.** The generated migrations of the first slice are for a database that has none of their objects. Every object that takes a name (functions, triggers and policies included) is made with a plain `create`: a taken name stops the migration, because nobody knows what the object of that name holds. No statement is of the form `if not exists`, `or replace` or `drop`. The closing migration makes the policies of the owner, and a policy that no plan declares stops it. Where the working tree has generated files (`WorkingMigrations`; what `HEAD` holds is not read), the generated set must be the same files byte for byte: a changed, an added and a missing file are each `unsupported`. How a database that is in use gets a changed spec comes with the unit that upgrades an applied database. A product that keeps migrations written by hand beside the generated ones is not promised in the first slice.

Condition of completion for the unit that lands `emit/sql`: no generated migration has a statement of the three forms, and running the same migrations a second time on the same database fails. Condition of completion for the unit that lands `emit/migrations`: a changed, an added and a missing file each give `unsupported`.

**A changed spec in the first slice.** A developer who changes a spec deletes all the generated migration files from the working tree, generates again, and makes the database anew from the new files. The data in that database is lost. A new operation needs one step before the files are generated again: the spec declares the name of the file of its function. The closing file stays the last one, so where the new name would come after it, the developer gives the closing file a later name too; that is allowed, because every generated file is made anew. A product that has a database to keep cannot apply a change of its spec in the first slice.

**The base revision.** The base that `check:migrations` takes is the last revision whose migrations are applied to a database that is kept. When there are several such databases at different revisions, it is the one that has all the others in its history. Where none has (the revisions are on different lines of the history), there is no right base: the developer does not choose one, and stops until the databases are on one line. A product that has no such database passes a ref whose tree has no migration; where the history has none, it makes one empty commit without a parent (`git commit-tree "$(git mktree </dev/null)" -m "no migrations"`), pushes a ref to it, and passes that ref. The files are read from the tree of the ref itself: a common ancestor with `HEAD` is not needed, and a tree without the directory of the migrations is `available` with no files. The caller always names the base: a base that is left out is an error, and a ref that cannot be read is `unavailable`. Nobody compares the base with the database (known gap `migration-base-not-compared`).

The helper of a role (`is_<role>`, which tells a person one thing about themselves) is in the base schema, not in the exposed one: the policies and the lists ask it, and no caller names it. `execute` on a helper is granted only to the role that the policy using it is addressed to.

The read policies of a table are in the migration file of the structure of that table. A read rule is also in the body of each operation function that uses it. So a change of a read rule changes the file of the table and the file of each function whose body holds the rule, and stops as `unsupported` where the working tree has these files.

A tool that applies migrations runs all files in one transaction; if it commits file by file, no state between two files may leave a function executable by `public`.

chosen: finding ids `MG1..MG10`, promise prefix `MI` (R17, correction 31); rejected: promise ids `MG-01..07` (area C).
chosen: `migrations` takes `WorkingMigrations` and `BaseRevision` (both declared in `base/artifact`) and does not import `evidence` (the unit table, section 1); rejected: `AppliedFacts` built from the working tree only (area C), which cannot see an edit to an applied file.

### 19.7 `targets` — `compiler/targets`. Units `next`, `plain`, `supabase`, `vercel`

```ts
// unit targets/next (prefix TN)
export const nextTarget: AppFrameTarget;
export function actionRefOf(op: OperationId): { module: string; exportName: string };              // the one naming function for generated server actions
// unit targets/supabase (prefix TS)
export const supabaseTarget: PlatformTarget;
// unit targets/vercel (prefix TV)
export const vercelTarget: HostTarget;
// unit targets/plain: no export in v3.0
```
`targets/next` emitters: server action, composition root, inbound and job HTTP entries, request-gate data, defense config, host-config tests, and (skeleton 2) the files of a screen: `page.tsx`, `actions.ts`, `layout.tsx` and the files of the request entrance (section 28.7). A generated file only connects; the judgement of the entrance lives in a tested package. Its checks include: route closed world (file half), page-gate order for hand pages, the origin guard on auth `start` / `logout` (first statement is the origin refusal and its result is returned; no GET/HEAD export), the browser-defense floor (`defenseFloorProblems`).

---

## 20. `pipeline` — `compiler/pipeline` (prefix PI). Pass manager and plugin row types (R90, R91)

Knows no check, no emitter and no target by name. It owns: the one `Slices` map, the row types, order, each slice at most once, availability, basis, scope deferral and restriction, warning class, the two-phase solver step, the closed world, the write plan. It is pure and synchronous; the solver call happens between its two phases, in the driver of `cli/registry`.

It has four entries. Which file outside `pipeline` may import which entry is a generated lint rule with plants (R91); for those importers, importing or re-exporting another entry, type-only imports included, fails. Inside `pipeline` the entries build on each other (`./check-rows` extends `./plan-rows`; `./targets` uses both; `./engine` uses all). Inside a `targets` unit the rule is per file: printer and hand-point files import `./plan-rows` only, check files `./check-rows` only, the unit's index file `./targets`.

| entry | imported by | may name | holds |
|---|---|---|---|
| `./plan-rows` | `emit/sql`, `emit/ts`, `emit/docs`, printers and hand-point rows of `targets` units | `plan`, `base` (and through `plan`: `expr`, `contract`). Its `.d.ts` closure names no `spec` and no `evidence` symbol (scanned, as R31 was) | `PlanSlices`, `EmitterRow`, `HandPointRow`, `defineEmitter`, `defineHandPoint` |
| `./check-rows` | `rules` units, check rows of `targets` units | everything `pipeline` imports | section 3; `Slices` |
| `./targets` | the index file of each `targets` unit, `cli/registry` | both of the above | target descriptor types (section 10, second half) |
| `./engine` | `cli/registry`, `conformance` | all | `SliceProviders`, `Registry`, `begin`, `finishVerify`, `planGenerate`, `closedWorld` |

`emit/migrations` imports none of them (it is a library unit: plain inputs, `base` only).

```ts
// entry: ./plan-rows
export interface PlanSlices {                                                       // the keys a printer may ask for. No `spec.*`, no `evidence.*` key exists here: "printers never read the Spec" holds by type
  'plan.schema': SchemaPlan; 'plan.access': AccessPlan; 'plan.queries': QueryPlans; 'plan.catalog': CatalogPlan;
  'plan.operations': OperationPlans; 'plan.worlds': TestData; 'plan.screens': ScreenPlans;      // TestData: the contract type, re-exported by `plan` (section 9)
  'target.profile': PlatformProfile; 'schema.objects': SchemaObject[];
}
export type PlanKey = keyof PlanSlices & string;
export type TupleOnly<N extends readonly unknown[]> = number extends N['length'] ? never : unknown;   // rejects a widened array where a tuple literal is required
export interface EmitterRow<N extends readonly PlanKey[]> {
  id: string; group: string;
  scoped: boolean;                       // true: receives plans already restricted to the implemented scope
  needs: N;                              // the row receives exactly Pick<PlanSlices, N[number]> (principle P6)
  claims: OutputClaim[];                 // OutputClaim: base/artifact (section 2)
  emit(inputs: Readonly<Pick<PlanSlices, N[number]>>): Artifact[];
}
export interface RegisteredEmitter { id: string; group: string; scoped: boolean; needs: readonly PlanKey[]; claims: OutputClaim[]; emit(inputs: Partial<PlanSlices>): Artifact[] }
export function defineEmitter<const N extends readonly PlanKey[]>(row: EmitterRow<N> & TupleOnly<N>): RegisteredEmitter;
export interface HandPointRow<N extends readonly PlanKey[]> { ep: ExtensionPointId; title: string; needs: N; points(inputs: Readonly<Pick<PlanSlices, N[number]>>, layout: PlacementLayout): HandPoint[] }
export interface RegisteredHandPoint { ep: ExtensionPointId; title: string; needs: readonly PlanKey[]; points(inputs: Partial<PlanSlices>, layout: PlacementLayout): HandPoint[] }
export function defineHandPoint<const N extends readonly PlanKey[]>(row: HandPointRow<N> & TupleOnly<N>): RegisteredHandPoint;

// entry: ./check-rows (continued from section 3)
export interface Slices extends PlanSlices {                                        // the one map (R90)
  'spec.scope': Scope; 'spec.acceptances': Acceptance[];                           // the two keys the engine itself reads
  'tree': FileTree; 'spec.product': Product; 'spec.complete': CompleteSpec;
  'spec.aggregates': Aggregate[];                                                // domain layer
  'spec.roles': Role[];                                                          // access layer (the former 'spec.domain' held both; split by R92)
  'spec.actions': Action[]; 'spec.queries': Query[]; 'spec.dataTables': TableDecl[]; 'spec.notifications': NotificationDecl[]; 'spec.jobs': JobDecl[];
  'spec.config': ConfigDecl[]; 'spec.auth': AuthFlowDecl; 'spec.guarantees': GuaranteeDecl[]; 'spec.external': ExternalDecl[]; 'spec.surface': SurfaceDecl;
  'spec.screens': ScreenCatalog; 'spec.usecases': Usecase[]; 'spec.uxPrinciples': UxPrinciples; 'spec.designTokens': DesignTokens;
  'spec.testCases': TestCase[];
  'target.set': TargetSet;
  'evidence.app': AppFacts; 'evidence.tests': TestFacts; 'evidence.repo': RepoFacts; 'evidence.docs': DocumentScanFacts;
  'migrations.working': WorkingMigrations;
}
export const SLICE_LAYER: Record<Extract<SliceKey, `spec.${string}`>, SpecLayer | 'all'>;   // 'all': spec.scope, spec.acceptances, spec.complete, spec.testCases. A key marked 'all' may be needed only by rows whose layer is 'trace' or 'target' (and by slice providers); a `rules/<layer>` row that needs `spec.complete` is red, since it would read every layer
// [data] which spec layer a `spec.*` key belongs to (R92). A row of `rules/<layer>` may need `spec.*` keys of its own layer and of the layers filed before it (product, domain, access, data, ops, ui), any `plan.*` and any `evidence.*` key; a plant in a later layer's key is red. This is the "a check lives in the last layer it reads" rule (R93) made mechanical.

// entry: ./engine
export type Basis = 'front' | 'lowering' | 'spec' | 'evidence' | 'migration';       // front: SYN*, resolve. spec/evidence: derived from a check's needs (any key starting 'evidence.' ⇒ evidence)
export type SliceOutcome<T> = Availability<T> & { findings?: Finding[]; problems?: LoweringProblem[] };
export interface SliceRow<K extends SliceKey, N extends readonly SliceKey[]> {
  key: K; needs: N; basis: Basis;
  compute(inputs: Pick<Slices, N[number]>): SliceOutcome<Slices[K]>;                // receives exactly `needs`; called at most once per run
  restrict?(value: Slices[K], scope: Scope): Slices[K];                             // the owning lower unit's `restrict`
}
export interface ProvidedSlice<K extends SliceKey> { key: K; needs: readonly SliceKey[]; basis: Basis; compute(inputs: Partial<Slices>): SliceOutcome<Slices[K]>; restrict?(value: Slices[K], scope: Scope): Slices[K] }
export function defineSlice<K extends SliceKey, const N extends readonly SliceKey[]>(row: SliceRow<K, N> & TupleOnly<N>): ProvidedSlice<K>;   // the only constructor: `compute` is typed against exactly `needs` here, erased afterwards
export type SliceProviders = { [K in SliceKey]: ProvidedSlice<K> };                 // total by type: a missing key or a wrong value type does not compile (R70, R91)
export interface Registry { slices: SliceProviders; checks: RegisteredCheck[]; emitters: RegisteredEmitter[]; handPoints: RegisteredHandPoint[]; limits: KnownLimit[] }
export interface VerifyRequest { checks: CheckId[] | 'all'; families: string[] | 'all'; layers: SpecLayer[] | 'all'; failOnUnclassified: boolean }
// layers: a `rules/<layer>` row runs when its layer is listed; `trace` and `target` rows run only with 'all' (the fixture X-5 passes ['domain', 'access'] and expects no trace or target row to run)
export interface GenerateRequest { only: string[] | 'all'; mode: 'write' | 'check' | 'prune' }
export type FindingClass = 'error' | 'deferred' | 'accepted' | 'limit' | 'unclassified';
// error: severity error, in scope.  deferred: `absent` finding or evidence-basis finding whose subject is out of the implemented scope (inScope false).
// accepted: a warning matched by a Spec acceptance (same check, same subject).  limit: a warning matched by a KnownLimit row.  unclassified: every other warning.
export interface ClassifiedFinding { finding: Finding; basis: Basis; class: FindingClass; limit?: string; acceptedBy?: SourceLoc }
export interface NotRun { row: string; need: string; state: 'blocked' | 'unselected' | 'absent' }
export interface VerifyResult { findings: ClassifiedFinding[]; ran: string[]; notRun: NotRun[];
  staleAcceptances: SourceLoc[];                 // an acceptance that matched no finding: reported as error PL1
  blocksGenerate: boolean;                       // any 'error' with basis front, lowering, spec or migration
  exit: 0 | 1 }
declare const phaseToken: unique symbol;                                             // private to this entry: no entry exports it
export interface PhaseToken { [phaseToken]: true }                                  // opaque. Only `begin` makes one (it holds the slices computed in phase 1); a caller can only hand it back inside its `Phase`
export interface Phase { queries: SolverQuery[]; token: PhaseToken }
export function begin(registry: Registry, seed: Partial<Slices>, request: VerifyRequest): Phase;   // seed: slices the driver already has (the tree, the product)
export function finishVerify(phase: Phase, answers: SolverAnswers): VerifyResult;
export interface GenerateResult { verify: VerifyResult; writes: PlannedWrite[]; differing: RelPath[]; stale: RelPath[]; closedWorld: Finding[] }
export function planGenerate(phase: Phase, verify: VerifyResult, request: GenerateRequest,
  place: { layout: PlacementLayout | null; roots: Record<string, string | null>; existing: FileTree }): GenerateResult;   // single pass; no fixpoint (R25). Returns no writes when verify.blocksGenerate
export function closedWorld(placed: { path: RelPath; emitter: string }[], points: HandPoint[], layout: PlacementLayout, files: RelPath[]): Finding[];
// a file under a generated folder that no emitter row claims, a hand file no extension point declares, a required hand file that is missing, two artifacts on one path
export function recordingInputs<M>(inputs: Partial<M>): { proxy: Partial<M>; read(): string[] };   // principle P6 control: which keys a row actually read
```

chosen: one `Slices` map here, split into `PlanSlices` (what printers may see) and the rest (R90, R91); rejected: per-module maps reconciled in a composition module.
chosen: four entries with a generated import rule (R91); rejected: one entry, because `emit` importing a module whose types name `Spec` would leave "printers never read the Spec" to reviewers.
chosen: a generic pass manager kept (R90, against the external simplification review): "a broken input blocks only the rows that need it" is its job and is testable without Node; rejected: a hand-written driver.
chosen: basis derived from `needs`, classes `accepted / limit / unclassified` computed here (R19); rejected: `phase` on the row, `Finding.basis`.
chosen: two pure phases around one solver call (R9); rejected: an `async` pipeline holding the port.
chosen: `VerifyRequest.layers` (R92: run the checks of chosen spec layers; the fixture X-5 uses `['domain', 'access']`).


## 21. `cli` — `compiler/cli` (prefix CL). Units `cli/registry`, `cli/node`, `cli/main`; and the script `bin` (R90)

The former modules assembly and io-node are the units `cli/registry` and `cli/node`. `bin` is a script with its own path class in `pr-scope`, not a module.

### 21.1 `cli/registry` — the composition root: the only unit that imports everything. Pure (lint: no `node:` import, no process or file-system API)

```ts
export const REGISTRY: Registry;                                                   // rows only; one row per file; indexes are generated. `slices` is a SliceProviders literal: total by type (section 20)
export const TARGETS: TargetRegistry;
// Every check, emitter, hand-point and slice row is built by defineCheck / defineEmitter / defineHandPoint / defineSlice; lint `arch/registry-through-define` fails on any other construction.
export interface Ports { files: TreeSource; solver: SolverPort | null; writer: WritePort; history: HistoryPort }
export function verify(ports: Pick<Ports, 'files' | 'solver'>, request: VerifyRequest): Promise<VerifyResult>;
export function generate(ports: Pick<Ports, 'files' | 'solver' | 'writer'>, request: GenerateRequest): Promise<GenerateResult & { written: RelPath[]; refused: WriteRefusal[] }>;
export function checkMigrations(ports: Pick<Ports, 'files' | 'history'>, baseRef: string): Promise<Finding[]>;        // MG4, MG5
export function provideSlices(tree: FileTree, keys: readonly SliceKey[]): { [K in SliceKey]?: Availability<Slices[K]> };   // the one slice provider; used by `cli/main` and by `conformance` (cross-slice tests) only
```

The driver order of `verify`: `readProduct` → `snapshot(wantedGlobs)` → `begin` → `solver.solve(queries)` (skipped when `solver` is null: answers empty) → `finishVerify`. `generate` adds `planGenerate` → `writer.commit`.

### 21.2 `cli/node` — the only file-system and process code

```ts
export type AbsolutePath = string & { __abs: never };
export function nodePorts(root: AbsolutePath, options: { z3: 'load' | 'off' }): { files: TreeSource; solver: SolverPort | null; writer: WritePort; history: HistoryPort };   // structurally registry's Ports; no second named type
```
Write gate: refuses a path outside the declared writable trees, an existing migration name, a file without the generated header, a symlink.


### 21.3 `cli/main`

```ts
export function main(argv: readonly string[], io: { out(line: string): void; err(line: string): void }): Promise<0 | 1 | 2>;
// commands: verify [--fail-on-unclassified] [--checks ids] [--layers names] | generate [--check | --prune] | check:migrations --base <ref> | check:exposure
// `oracle` is not here: it needs the reference interpreter, which only `conformance` imports; `bin oracle` spawns the conformance runner (R62)
// the root always arrives as --root from bin. `setup` and `samples:db` are not here (R26)
```
Sibling units: `registry`, `node`.

### 21.4 `bin` — `bin/` (prefix BN). A script, not a module (R90)
`bin/kaninabe.mjs` finds the product root and chooses the engine by a marker file (R67): v3 when the product root holds a file `kaninabe.engine` whose content is `v3` (one line, surrounding whitespace ignored); otherwise the legacy CLI. `product.md` has no engine key (legacy rejects unknown keys). An explicit `--engine v3|legacy` overrides the marker; the differential job uses it to run both engines on the same root. `bin` imports no module. It also serves `setup`, `samples:db` and `oracle` (writes the reference side's `OracleData` for the product's spec to the product's generated test tree, R62) by spawning `conformance` runners (R26). The marker file, the `--engine` flag and the legacy branch disappear together with `legacy/`.

---

## 22. `runtime` — `packages/runtime` (prefix RT). Shipped. Framework-free, platform-free core

Landed: `packages/runtime/src/engine/index.ts`: `DecisionContext`, `Rejected`, `FireDecision`, `CreateDecision`, `DeleteDecision`, `WriteDecision`, `Permit`, `canFire`, `evaluateGuard`, `refusedRole`

Landed: `packages/runtime/src/actor/index.ts`: `Assurance`, `Claims`, `ActorShape`, `Actor`, `createActorResolver`, `ResolvedRoles`, `rolesOf`, `WireIdentity`

Landed: `packages/runtime/src/actor/wire/index.ts`: `OpenedIdentity`, `openIdentity`, `wireArguments`

Landed: `packages/runtime/src/actor/forge/index.ts`: `forgeActor`, `sealIdentity`

Landed: `packages/runtime/src/ports/index.ts`: `Clock`, `FactScalar`, `FactReader`, `Json`, `RpcReturn`, `CommitOutcome`, `DbFailure`, `RpcCallOptions`, `RpcCaller`, `ListCaller`, `SessionReader`, `ActorRowReader`

Landed: `packages/runtime/src/refusal/index.ts`: `classifyDbFailure`, `commitOfDbError`

Landed: `packages/runtime/src/result/index.ts`: `Result`, `FieldIssue`, `ActionError`, `ActionResult`

Landed: `packages/runtime/src/permission/index.ts`: `Affordance`, `AffordanceFacts`, `AffordanceDecision`, `decideAffordance`, `StepFacts`, `StepDecision`, `decideStep`

Landed: `packages/runtime/src/executor/index.ts`: `PlanVersionError`, `createExecutor`, `FactError`, `RunPlanDeps`, `RunPlanCommand`, `PlanResult`, `StepAllowed`, `Decided`, `Executor`

Entries: `./engine`, `./actor`, `./actor/wire`, `./actor/forge`, `./executor`, `./entry`, `./permission`, `./refusal`, `./result`, `./ports`, `./log`, `./route`, `./input`, `./url`, `./datetime`, `./markdown`. No root entry. No jobs worker in v3.0 (R37).

```ts
// ---- ./engine — pure, table-driven, deny by default. Order of reasons is fixed: unknown_event, role_forbidden (no transition of the event is open to the actor), invalid_from (state), guard_unknown | guard_unsatisfied (guard) (table 4.3)
export interface DecisionContext { actorRoles: readonly string[]; env: GuardEnv }
export type Rejected = { allowed: false; reason: EngineReason; stage: Stage; detail: { expectedFrom?: string[]; allowedRoles?: string[]; guardSource?: string; unresolvedPaths?: string[]; otherwiseForbidden?: string } };
export type FireDecision = { allowed: true; transition: TransitionDef; permit: Permit } | Rejected;
export type CreateDecision = { allowed: true; rule: CreateRuleDef; permit: Permit } | Rejected;
export type DeleteDecision = { allowed: true; rule: DeleteRuleDef; permit: Permit } | Rejected;
export type WriteDecision = { allowed: true; rule: WriteRuleDef; permit: Permit } | Rejected;
export type Permit = { __permit: never };                                          // branded; only the engine makes one. A write without a permit does not type-check
export function canFire(table: MachineTable, event: string, ctx: DecisionContext & { state: string }): FireDecision;
export function canCreate(table: CreateTable, ctx: DecisionContext): CreateDecision;
export function canDelete(table: DeleteTable, ctx: DecisionContext): DeleteDecision;
export function canWrite(table: WriteTable, ctx: DecisionContext & { field: string }): WriteDecision;
export function evaluateGuard(guard: GuardData, env: GuardEnv): { value: 'true' } | { value: 'false' } | { value: 'unknown'; unresolvedPaths: string[] };   // Kleene; passes expr's case kit. A node with `as` compares by that kind (decimal: compareDecimal; datetime: instant), order and equality alike; a value that is not of that kind (decimal: section 4.1; datetime: the form of section 6) makes the atom unknown
export function assertValidTable(table: MachineTable): void;                       // throws on an unreachable state, a dead end, a non-deterministic pair
export function refusedRole(table: MachineTable, event: string, actorRoles: readonly string[]): Rejected | null;

// ---- ./actor — identity by construction (principle P11). Brand symbols are not exported
export type Assurance = 'single' | 'multi';
export type Claims = Readonly<Record<string, GuardValue>>;
export type ActorShape =
  | { kind: 'anonymous' }
  | { kind: 'human'; id: string; claims: Claims | null; assurance: Assurance }
  | { kind: 'system'; entry: SystemEntry; onBehalfOf: string | null };
declare const actorBrand: unique symbol;
export type Actor = ActorShape & { [actorBrand]: true };                           // branded
export function createActorResolver(d: { session: SessionReader; row: ActorRowReader; policy: ActorPolicy }): { resolve(): Promise<Actor> };   // the only source of a human Actor
export type ResolvedRoles = { roles: readonly string[] } & { __resolved: never };  // closed by implications; a role is held only when all its gates hold
export function rolesOf(set: Pick<PlanSet, 'roles'>, actor: Actor, subject?: { operation: RunPlan; row: Readonly<Record<string, GuardValue>> | null }): ResolvedRoles;
//   without subject: global roles from the actor. with subject: plus contextual roles the plan's roleFacts / claimFacts show on that row.
//   anonymous and system → no role (an empty list). A human with claims === null (no actor row) holds no role, not even the default login role (R36)
export type WireIdentity = { __wire: never };                                      // opaque, sealed (private fields, frozen); JSON.stringify gives {}
// ./actor/wire — importable only by @kaninabe/adapter-postgrest (lint + package exports condition)
export interface OpenedIdentity { actorId: string | null; assurance: Assurance | null }
export function openIdentity(identity: WireIdentity): OpenedIdentity;              // throws on anything not sealed by this module
//   a system actor is ALWAYS { actorId: null } on the wire; onBehalfOf never becomes the actor id (R36, F6)
export function wireArguments(functions: PlanSet['functions'], rpc: string, args: Readonly<Record<string, unknown>>, identity: WireIdentity | null): Readonly<Record<string, unknown>>;
// ./actor/forge — resolves only under the export condition "kaninabe-test"; the default condition is a module that throws
export const forgeActor: { human(id: string, claims: Record<string, GuardValue> | null, assurance?: Assurance): Actor; anonymous(): Actor; system(entry: SystemEntry, onBehalfOf?: string): Actor };
export function sealIdentity(opened: OpenedIdentity): WireIdentity;

// ---- ./ports — the ports of the hexagon. Adapters implement them; the core never names a platform
// the connection that an app and the testkit share (decided, not run: the ruling of 20:15 B asks for a small type of `exec`, `as` and `close` (`close` is on what `as` returns, as in the prototype's stub) and no `url` or `drop`; the prototype stubs it; the PR of order 6 adds it, because the generated `runtime.ts` is its first user)
export interface DbConnection { exec(sql: string, params?: readonly unknown[]): Promise<{ rows: Record<string, unknown>[] }>; as(role: string, claims: Record<string, unknown>): Promise<{ exec: DbConnection['exec']; close(): Promise<void> }> }
export interface Clock { now(): Date }
export type FactScalar = string | number | boolean | null;
export interface FactReader { readFields(view: string, id: string, fields: readonly string[]): Promise<Readonly<Record<string, FactScalar>> | null> }    // null = not visible (never "not found")
export type Json = string | number | boolean | null | Json[] | { [k: string]: Json };
export type RpcReturn = Json;
export type CommitOutcome<R> = { outcome: 'committed'; value: R; effects: string[] | null } | { outcome: 'refused'; failure: DbFailure }
  | { outcome: 'transport_failed'; commit: 'not_committed' | 'unknown' } | { outcome: 'unknown_failure'; commit: 'not_committed' | 'unknown'; sqlstate: string | null };
export interface DbFailure { sqlstate: string; message: string; detail: string | null; hint: string | null }
export interface RpcCallOptions { tracksEffects?: boolean }
export interface RpcCaller { call(rpc: string, args: Readonly<Record<string, unknown>>, identity: WireIdentity | null, options?: RpcCallOptions): Promise<CommitOutcome<RpcReturn>> }
//   identity null is legal only for a function whose FunctionSignature.identity is false; the adapter refuses otherwise
export interface ListCaller { list(rpc: string, after: readonly string[] | null, identity: WireIdentity): Promise<CommitOutcome<Json>> }
export interface SessionReader { read(): Promise<{ userId: string | null; assurance: Assurance; profile: unknown }> }    // throws when the provider is silent
export interface ActorRowReader { claimsOf(userId: string, policy: ActorPolicy): Promise<Readonly<Record<string, GuardValue>> | null> }     // null = no row or erased
export interface SecretSource { current(): string | null; previous(): string | null }
export type LogLevel = 'info' | 'warn' | 'error';
export interface LogRecord {                                                       // closed field set; no free text from input
  level: LogLevel; event?: string; operation?: string; actor_id?: string | null; entity?: string; entity_id?: string;
  error_kind?: ActionError['kind']; invariant?: string; security_event?: SecurityEventId; refusal_code?: string; decision?: string;
  commit?: 'not_committed' | 'unknown'; request_id?: string | null; duration_ms?: number; message?: string }
export interface Logger { write(record: LogRecord): void }
export interface LogSink { send(records: readonly LogRecord[]): Promise<void> }
export class DbInfrastructureError extends Error { readonly commit: 'not_committed' | 'unknown' }

// ---- ./result
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export interface FieldIssue { path: string; code: string; message: string }
export type ActionError =
  | { kind: 'invalid_input'; issues: FieldIssue[] }
  | { kind: 'guard_unsatisfied'; event: string; blockedBy: 'state' | 'guard'; reason: string; retryAt?: string }
  | { kind: 'forbidden'; event: string; role: string; mfaRequired?: true }
  | { kind: 'invariant_violated'; invariant: string; edge?: { trigger: string; count: number } }
  | { kind: 'temporarily_unavailable'; commit?: 'not_committed' | 'unknown' }
  | { kind: 'misconfigured'; commit: 'not_committed' };                            // the environment is set up wrongly: the same call fails again until that is changed (table 4.3)
export type ActionResult<T> = Result<T, ActionError>;

// ---- ./executor — one executor
export class PlanVersionError extends Error {}
export function createExecutor<S extends PlanSet>(set: S): Executor<S>;            // throws PlanVersionError when set.version !== PLAN_VERSION
export class FactError extends Error {}
export type Cursor = string;
export type ListRow = Readonly<Record<string, Json>>;
export interface ListPart { rows: ListRow[]; next: Cursor | null }
export interface ListReader<S extends PlanSet> { read<K extends keyof S['queries'] & string>(id: K): (deps: { list: ListCaller }, command: { actor: Actor; after: Cursor | null }) => Promise<ActionResult<ListPart>> }
export function createListReader<S extends PlanSet>(set: S): ListReader<S>;
export interface RunPlanDeps { facts: FactReader; rpc: RpcCaller; clock: Clock }
export interface RunPlanCommand<I> { actor: Actor; input: I; idempotencyKey?: string }
export interface PlanResult { id: string; state: string | null }
export interface StepAllowed { step: number; op: string; kind: OperationShape; permit: Permit; nextState: string | null; effects: string[]; fields: string[] | null }
export interface Decided { identity: WireIdentity; decisions: StepAllowed[]; idempotencyKey: string }
type Input = Readonly<Record<string, GuardValue>>;
export interface Executor<S extends PlanSet> {
  runPlan<K extends keyof S['operations'] & string>(id: K): (deps: RunPlanDeps, command: RunPlanCommand<Input>) => Promise<ActionResult<PlanResult>>;
  decide<K extends keyof S['operations'] & string>(id: K): (deps: Pick<RunPlanDeps, 'facts' | 'clock'>, command: RunPlanCommand<Input>) => Promise<ActionResult<Decided>>;
}
// fixed order inside runPlan: the shape of the input → roles (a role that needs no row of the target, `global` or `authenticated_default`, is judged first: a caller
//   without it is refused before any fact is read, table 4.3) → load facts → decide every step in plan order (`decideStep`; first refusal wins) → call (identity
//   sealed from the actor; never in args) → refusal mapping. `decide` is the same code up to and including "decide every step".
//   Not exercised by the skeleton, places unchanged: system-entry bound and MFA scope 'all' before load facts; MFA scope 'roles' after roles; empty-changes before
//   decide. Invariant hooks and computes are not run by the first slice: the executor refuses a plan in which either is not empty (below).

// ---- ./permission — ONE signature
export type Affordance = { operation: string; fields: readonly string[] | null } & { __affordance: never };
// what a screen holds: the values its read shows (`row: null` when it read no row) and no time unless it says so. `state` is not a fact: the state of the row is among the values of `row`
export interface AffordanceFacts { row: Readonly<Record<string, GuardValue>> | null; now: string | null }
// `settled` says whether the facts that were given settle the refusal; where it is false, a fact that is missing could have changed it (`@kaninabe/ui` shows `unknown`, section 28.5)
export type AffordanceDecision = { allowed: true; affordance: Affordance } | { allowed: false; kind: RefusalKind | 'mfa'; stage: Stage | null; reason: string; settled: boolean };
export function decideAffordance(set: PlanSet, operation: string, actor: Actor, facts: AffordanceFacts): AffordanceDecision;
//   same internal decideStep as the executor: for the same facts the two never disagree
// `now: null` is for a screen, which decides nothing by the time: a condition on the time is then unknown, and an unknown condition never permits. The executor always has a time
export interface StepFacts { row: Readonly<Record<string, GuardValue>> | null; expected: Readonly<Record<string, GuardValue>> | null; now: string | null; actorId: string | null }
export type StepDecision =
  | { allowed: true; permit: Permit; nextState: string; effects: string[] }
  | { allowed: false; kind: RefusalKind; stage: Stage; reason: string; roles: string[] };
export function decideStep(plan: Pick<RunPlan, 'expectedKeys'>, step: RunStep, roles: ResolvedRoles, facts: StepFacts): StepDecision;

// ---- ./entry — the only code that builds a system Actor, and the one wrapper for human entries
export function humanAction<I, R>(d: { operation: string; resolve(): Promise<Actor>; parse(raw: unknown): Result<I, FieldIssue[]>;
  run(command: RunPlanCommand<I>): Promise<ActionResult<R>>; log: Logger }): (raw: unknown) => Promise<ActionResult<R>>;
//   order by construction: resolve the actor, then parse, then run; every non-ok result is logged once before return (R36, F10)
export function scanRoute(d: { entry: string; secret: SecretSource; set: PlanSet; log: Logger }, run: (actor: Actor, req: Request) => Promise<Response>): (req: Request) => Promise<Response>;
export interface InboundDeps { integration: string; secret: SecretSource; maxBodyBytes: number; set: PlanSet; rpc: RpcCaller; log: Logger }
export function runInbound(d: InboundDeps, handler: (body: Uint8Array) => Result<{ eventId: string; args: Record<string, Json> }, string>): (req: Request) => Promise<Response>;
//   size cap before reading the whole body (413) → HMAC over raw bytes, constant time, fail closed with no key (401, no DB call) → handler → one RPC (record + transition)
export function signInEntry(d: { session: SessionReader; set: PlanSet }, branch: string): Promise<Actor>;   // system actor with onBehalfOf = the provider-confirmed user id
export function isCronAuthorized(header: string | null, secret: SecretSource): boolean;                     // constant time; refuses a secret under the minimum length

// ---- ./refusal, ./log, ./route, ./input, ./url, ./datetime, ./markdown
export function classifyDbFailure(f: DbFailure, set: Pick<PlanSet, 'invariantMessages'>, event: string): { kind: RefusalKind; stage: Stage; word: string | null } | { kind: 'invariant'; invariant: string; edge?: { trigger: string; count: number } } | { kind: 'misconfigured' } | undefined;
//   `misconfigured` only when the SQLSTATE is MISCONFIGURED_CODE and the message equals `event` (the operation id); detail and hint are not read. Any other `UC500` is `undefined`, an unknown failure
export function commitOfDbError(sqlstate: string): 'not_committed' | 'unknown';
//   MISCONFIGURED_CODE is `not_committed` whatever its message says: an error raised inside a function call takes back every write of that call
export const frameworkRefusalText: Record<FrameworkDetailWord, string>;
export type SecurityEventId = 'forbidden' | 'mfa_required' | 'invalid_input' | 'state_refused' | 'guard_refused' | 'invariant_refused' | 'auth_start' | 'auth_callback' | 'auth_logout' | 'origin_refused';
export function recordRefusal(log: Logger, operation: string, actor: Actor, error: ActionError): void;
export function composeLogger(sink: LogSink | null, write: (line: string) => void): Logger;         // sink is opt-in; a failed send never stops the app and logs no token or body
export function matchRouteClass(classes: RouteClasses, path: string): RouteClass;
export function textInput(): unknown;  /* zod schema start for every text field (peer zod, R23) */  export function escapeRegExp(text: string): string;  export function neutralize(text: string, context: string): string;
export function toFieldIssues(error: { issues: readonly { path: readonly (string | number)[]; code: string; message: string }[] }): FieldIssue[];   // zod error → issues
export function hasAnyChange(input: Readonly<Record<string, unknown>>): boolean;  export function changedFields<K extends string>(before: Readonly<Record<K, unknown>>, after: Readonly<Record<K, unknown>>): K[];
export function intentKeyOf(intent: unknown): string | undefined;  export function temporaryFailureOf(cause: unknown): Extract<ActionError, { kind: 'temporarily_unavailable' }> | null;
//   the four lines above are the hand-screen helpers the product imports today (form, form-changes, intent); they live in ./input. The form-refresh helpers go to v3.1 with the forms of `@kaninabe/ui` (no product import)
export function safeReturnPath(raw: string | null, fallback: string): string;      export function safeHttpUrl(raw: string, schemes: readonly string[]): URL | null;
export function compareDecimal(a: string, b: string): -1 | 0 | 1;                  // same cases as expr.compareDecimal
export function renderMarkdown(source: string): { kind: 'html'; html: string } | { kind: 'plain'; text: string };   // allow-list sanitiser; never throws (R36, F13). Owner of the promise: runtime
```

**A wrong setting.** An adapter gives `UC500` as `refused` with its `DbFailure`, because `unknown_failure` has no message to compare. `callWithIdentityOrThrow` drops the SQLSTATE, so a call written by hand through it cannot get `misconfigured` yet; the unit that first runs a manual operation settles how it does. Condition of completion for the unit that lands the executor: `UC500` with the operation id gives `misconfigured`; with another message it gives `temporarily_unavailable`; in both `commit` is `not_committed`.

**Extensions.** `runPlan` of the first slice takes no extensions. How hooks, computes and a manual persist reach the executor comes with the first module that runs them. The executor refuses a plan whose `invariantHooks` or `computes` is not empty: it does not ignore them.

**Identity, who does what.** The adapter that verifies the session settles the id of the actor; the executor seals it; the adapter that sends to the database checks the seal; the database locks the actor's row and judges the grounds of the roles on that row. An executor accepts only an `Actor` object that the runtime itself made (for a person: the resolver); a copy or an altered copy is refused at run time. An `Actor` is valid within one request only: no code carries it to another request.

chosen: `decideAffordance(set, operation, actor, facts)` (this book); rejected: D's `(set, planId, facts)` (no actor) and E's `(rule, roles, env)` (hand code could pass any roles).
chosen: `rolesOf` in `runtime` `./actor` (review finding 13); it was missing in area D.
chosen: `createExecutor(set).runPlan(id)` and `.decide(id)` (area D, R21); rejected: E's `runPlan(RUN_PLANS[op])`.
chosen: a manual persist receives decisions only (never guard facts or a guard environment), and manual operations stay in the decision comparison (R36, F7); rejected: "A14 is impossible, no comparison needed" (R21 as first written).
chosen: `RpcCaller.call(rpc, args, identity, options)`: identity is a separate sealed argument (area D); rejected: legacy `RunPlanCommand` with plain `actorId`.
chosen: `humanAction` wrapper in `runtime` (this book); rejected: order "parse, then resolve" in the generated action (area E), which logging.md forbids.
chosen: markdown sanitiser owned by `runtime` `./markdown` (R36); rejected: `@kaninabe/ui` as owner (area D/E) because the sanitiser is a runtime promise that no screen part owns.


## 23. Hosts (driving side: `host-next`), adapters (driven side: `adapter-postgrest`, `adapter-supabase-session`, `adapter-log-axiom`), `lint-config` (R97)

```ts
// packages/adapters/postgrest (prefix AP) — the only opener of WireIdentity, the only writer of p_actor_id
export interface PostgrestLike { rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }>; from(view: string): unknown }   // structural; the vendor client satisfies it
export type ParamsWithoutIdentity = Readonly<Record<string, Json>> & { p_actor_id?: never };
export interface PostgrestPorts { facts: FactReader; rpc: RpcCaller; actorRows: ActorRowReader;
  callWithIdentity(fn: string, params: ParamsWithoutIdentity, identity: WireIdentity, options?: RpcCallOptions): Promise<CommitOutcome<RpcReturn>>;
  callWithIdentityOrThrow(fn: string, params: ParamsWithoutIdentity, identity: WireIdentity, options?: RpcCallOptions): Promise<RpcReturn> }
export function createPostgrestPorts(d: { client: PostgrestLike; signatures: PlanSet['functions'] }): PostgrestPorts;
// refuses before sending, as a rejected promise: a function not in `signatures`; a caller-written p_actor_*; an identity argument the signature lacks;
//   an unsealed identity; identity null for a function whose signature has identity. The sent object is built from one copy of the caller's own enumerable fields.
//   A rollback with a retryable SQLSTATE is retried at most ROLLBACK_ATTEMPT_LIMIT times; nothing else is retried.

// packages/adapters/supabase-session (prefix AU)
export function createSessionReader(d: { cookies: CookieStore; client: AuthClientLike }): SessionReader;   // assurance 'multi' = verified aal2 AND a live-session check with the provider
export const SESSION_COOKIE_POLICY: { prefix: '__Host-'; httpOnly: true; secure: true; sameSite: 'lax' };
export function listSessions(d: AuthAdminLike, userId: string): Promise<{ id: string; createdAt: string; lastSeenAt: string | null }[]>;   // narrowed fields; id shape checked before the call
export function endSession(d: AuthAdminLike, sessionId: string): Promise<'ended' | 'not_found' | 'refused'>;
// packages/adapters/log-axiom (prefix AL)
export function createAxiomSink(d: { token: string; dataset: string; fetch: typeof fetch }): LogSink;
```

```ts
// packages/hosts/next (module `host-next`, prefix HN). Next server glue. Every entry except ./navigation/client begins with `import 'server-only'`
// ./defense
export function assertDefenseFloor(data: BrowserDefenseData): void;                // start-up: throws when the generated data is under DEFENSE_FLOOR
export function createDefenseProxy(data: BrowserDefenseData, classes: RouteClasses): (req: NextRequestLike) => { requestHeaders: Headers; responseHeaders: Headers; nonce: string };   // per-request nonce CSP on request and response; no-store on session routes
export function staticDefenseHeaders(data: BrowserDefenseData): { key: string; value: string }[];           // for next.config headers()
export function refuseCrossOrigin(req: Request): Response | null;                  // unsafe method without a same-origin Origin / Sec-Fetch-Site ⇒ 403; logs origin_refused
// ./gate — the run-time half of the request gate
export function createRequestGate(d: { classes: RouteClasses; session: SessionReader; signInPath: string }): (req: NextRequestLike) => Promise<Response | null>;
export function gatePage(d: { resolve(): Promise<Actor>; set: PlanSet; screen: { requiresAuth: boolean; roles: string[] } }): Promise<Actor>;   // first await of a gated page; redirects or notFound()s
// ./navigation, ./navigation/client, ./response, ./redirect, ./fetch, ./session, ./cron
export function redirectTo(path: string): never;                                   // through safeReturnPath
export function textResponse(body: string, init: { status: number; contentType: 'text/plain' | 'application/json' }): Response;   // always with charset
export function safeFetch(url: URL, init?: RequestInit): Promise<Response>;        // redirect: 'manual'; never follows
export function createCronAuth(secret: SecretSource): (req: Request) => boolean;
export function clearSiteDataResponse(data: BrowserDefenseData, to: string): Response;   // logout
```

```ts
// packages/lint-config (prefix LN)
export function createConfig(facts: LintFacts, options: { appRoot: string; generatedRoot: string }): unknown[];   // flat ESLint config: 35 kept `layer/*` rules + `layer/vocabulary-literals` + `layer/no-brand-assertion`
export const POLICIES: { id: string; kind: 'syntax' | 'boundary' | 'sdk-home' | 'external-package' | 'test'; selector: string; message: string }[];
// policy rows carried one by one (R36, F9): service-role client banned in queries; actor id passed into a query; `role: globalRole(…)`; vi.mock / jest.mock;
//   every form of process.env aliasing, computed keys and import.meta.env; test skip / only / retry; layer boundaries; SDK homes; external packages; watched names cannot be re-exported
```

## 24. `testkit` — `packages/testkit` (prefix TK). One testkit (R40). Never imported by production code

Landed: `packages/testkit/src/db/index.ts`: `DisposableDb`, `DbSession`, `createDisposableDb`

```ts
// ./db — a disposable database on stock PostgreSQL
// `DisposableDb` is a `DbConnection` (`runtime` `./ports`, section 22) that can also be dropped: an app imports the small type and not the testkit (skeleton 2 had to stub it)
export interface DisposableDb { url: string; exec(sql: string, params?: readonly unknown[]): Promise<{ rows: Record<string, unknown>[] }>; as(role: string, claims: Record<string, unknown>): Promise<DbSession>; drop(): Promise<void> }
export interface DbSession { exec: DisposableDb['exec']; close(): Promise<void> }
export function createDisposableDb(d: { adminUrl: string; bootstrapSql: string; migrations: { name: string; sql: string }[] }): Promise<DisposableDb>;   // bootstrap = PlatformProfile.testBootstrap; migrations applied in file order on an empty database
// ./stack — the local platform stack, for adapter suites, build smoke and products
export function ensureStack(root: string): Promise<{ url: string; anonKey: string; serviceKey: string }>;   // refuses a database that is not the expected local project; serialises users of one database
// ./fakes
export function fakePorts(seed?: { rows?: Record<string, Record<string, FactScalar>>; now?: string }): RunPlanDeps & { calls: { rpc: string; args: unknown; identity: OpenedIdentity | null }[] };
export { forgeActor, sealIdentity } from '@kaninabe/runtime/actor/forge';
// ./suites — fixed suite bodies; a generated instance file is ten lines: import data, import harness, call the suite
export interface Harness { db: DisposableDb; set: PlanSet; insertWorld(world: World): Promise<void>; inWorld<T>(world: World, run: () => Promise<T>): Promise<T>;
  call(request: OperationRequest, world: World): Promise<Answer>;                  // SQL party: call inside a transaction, map SQLSTATE through contract, roll back
  actorIn(world: World, key: string): Actor;
  engine(request: OperationRequest, world: World): Answer;                         // runtime party: decideStep over facts read from the world, with the roles from the shipped rolesOf
  visible(actor: string, world: World, table: string): Promise<{ row: string; nulls: string[] }[]> }
export interface Oracle {                                                          // the independent party (R32). conformance passes conformance/reference; a product passes the shipped oracle over its OracleData (R62)
  decide(world: World, request: OperationRequest): Answer;
  visibleRows(world: World, actor: string, table: string): { row: string; hidden: string[] }[];
  writableFields(world: World, actor: string, row: string): string[];
  cells(): OracleData;                                                             // R62: the cells the reference side enumerated from the Spec. X1 and X3 run them too, beside the plan's cells
}
// ./oracle — the oracle shipped in testkit (R62): an Oracle over data the reference side wrote. No compiler import.
export function oracleFromData(data: OracleData): Oracle;                          // decide / visibleRows / writableFields answer for the enumerated cells; a request outside them throws (never a guessed answer)
export interface DbNames { base: string; exposed: string; privileged: string; anonymous: string; authenticated: string }
export function createHarness(d: { db: DisposableDb; set: PlanSet; shape: WorldShape; data: Pick<TestData, 'version'>; names: DbNames }): Harness;                // throws on another PLAN_VERSION or TESTDATA_VERSION
// The test data that these suites read (`data.operations`, `data.locks`, `data.grants`, `data.functions` below) is not in `Harness`, which has no `data` member:
//   the PR that lands `./suites` decides how `Harness` carries it.
export const suites: {
  x1Differential(h: Harness, oracle: Oracle | null): void;      // per plan cell: SQL = engine = plan expectation (= oracle when given): outcome, kind, stage; per oracle cell (oracle.cells()): SQL = engine = oracle.
                                                                //   an oracle cell with no plan cell of the same world and request is reported by name (a missing generated case). null only in testkit's own tests
  x2Coverage(h: Harness): void;                                 // every obligation's witness pair ran and the two SQL outcomes differ; executed cells = data.operations.length
  x3Rls(h: Harness, oracle: Oracle | null): void;               // visible rows and null-masked fields per actor; a direct base-schema read through the API role fails
  x4RoleParity(h: Harness, probes: { id: string; role: string; sql: string; params: string[]; mode: 'rpc' | 'rls' }[]): void;
  x5LockSet(h: Harness): void;                                  // locks held by an open call = data.locks
  x6Concurrency(h: Harness): void;                              // one script per ConcurrencyForm; a deterministic step driver with advisory-lock barriers (no wait polling); nightly, not a PR gate
  x7GrantFloor(h: Harness): void;                               // effective privileges of every role, the privileged role included, on every catalog object = data.grants; TEMP revoked from PUBLIC
  x8FunctionAttributes(h: Harness): void;                       // data.functions: search_path, definer/invoker, executors; undeclared functions hold no EXECUTE
  saveAndResend(h: Harness): void; manualDecision(h: Harness): void; inbound(h: Harness): void; operationCases(h: Harness): void;
};
// ./contract-suites — one suite per port; every adapter of the port and the fake must pass it (T5)
export const portSuites: { factReader(make: () => Promise<FactReader>): void; rpcCaller(make: () => Promise<RpcCaller>): void; sessionReader(make: () => Promise<SessionReader>): void; logSink(make: () => Promise<LogSink>): void };
// ./screen — what screen tests need
export function renderToMarkup(element: unknown): string;       // static markup; no DOM emulation. The caller gives the router context that a Server Component and `next/navigation` need (section 28.8)
export function testIdsIn(markup: string): string[];
// ./http, ./vitest-preset
export function requestContext(init: { cookies?: Record<string, string>; headers?: Record<string, string> }): { run<T>(f: () => Promise<T>): Promise<T>; setCookies(): string[]; redirects(): string[] };
export const vitestPreset: unknown;                             // conditions (kaninabe-test), aliases, git-env guard
```
There is no structure suite (X9) and no `db-expectations` beyond `grants`, `functions`, `locks` (R40).

chosen: C's suites X1–X8 on a disposable stock PostgreSQL, D's stack, fakes, port suites and save suite merged in (R40, the unit table, section 1.2); rejected: D's `rlsSuite / equivalenceSuite / dbParitySuite` as a second design and C's X9.
chosen: `Oracle` as a parameter, and the shipped `./oracle` entry over `OracleData` (R62): the reference side's cells and answers travel as data, so the product's own T4 has the oracle after legacy is gone and the shipped testkit still imports no compiler module; `conformance` passes the live interpreter (`oracleFor`), a product passes `oracleFromData` over the file `bin oracle` wrote, and `generate --check` in the product's CI fails when that file is stale against the spec; rejected: testkit importing the reference module (a shipped package would import compiler modules).


## 25. `reference` and `conformance`

```ts
// conformance/reference (prefix RF) — the independent oracle (R32). Reads only CompleteSpec; evaluates with expr.evaluate; written from the standards
export function decide(spec: CompleteSpec, world: World, request: OperationRequest): Answer;          // permit, or refusal kind + stage in the SHAPE_ORDER of the operation's shape
export function visibleRows(spec: CompleteSpec, world: World, actor: string, aggregate: string): { row: string; hidden: string[] }[];
export function writableFields(spec: CompleteSpec, world: World, actor: string, row: string): string[];
export function enumerate(spec: CompleteSpec, limit: number): OracleData;         // R62: worlds and requests enumerated by the reference side from the Spec alone (per operation: each stage of its shape passed and failed once,
                                                                                   //   each role holder and non-holder, each `ActorPosition`; per read: each actor position × row), with its own answers. Never reads a plan or TestData
export function oracleFor(spec: CompleteSpec): Oracle;                             // structural: the testkit's Oracle shape (cells() = enumerate), without importing testkit (table → aggregate through Aggregate.table)
export function shapeOf(spec: CompleteSpec): WorldShape;
```

A project-reference stopper forbids every `plan-*`, `emit-*`, `runtime`, `testkit`. Its author is not the author of `lower/access` / `lower/operation` / `emit/sql` (R43).

**Stated residual (R62).** The reference interpreter shares `spec/syntax`, `spec` resolution, `expr` typing and the `contract` tables with the lowering. A wrong resolution in the front end is therefore not caught by it. That residual is covered by: front-end T1 tests written from the standards' key tables; the hand-written acceptance cases (R33, R63); mutation testing of `spec` (R42); and the fixed cases of `conformance/fixed` (R71), whose expected outcomes do not pass through the front end.

```ts
// conformance (prefix CF) — test-only; nothing imports it
export const SAMPLE_GATES: { sample: string; stage: number; expectUnsupported: SubjectRef[] }[];     // which sample is a gate from which stage; library expects exactly its user_sync "not supported" findings (R37)
export const EXPR_BACKENDS: ExprBackend[];                                         // sql (real PostgreSQL), guard-data (runtime.evaluateGuard), smt (real Z3), enumerator, reference
export interface DifferentialRow { sample: string; cell: string; legacy: Answer | { visible: boolean }; v3: Answer | { visible: boolean }; class: 'intended' | 'legacy_defect'; ref: string }   // ref: ruling or defect id (R34)
export const DIFFERENTIAL_LEDGER: DifferentialRow[];                               // a behavioural difference between legacy SQL and v3 SQL that is not a row here is red
export function generateKeyDocs(): { file: string; text: string }[];               // R11: key tables of the *-spec-writing standards from spec/model KINDS; a test fails when stale
export function runSamplesDb(sample: string): Promise<0 | 1>;                      // R26
export function writeOracle(root: string): Promise<0 | 1>;                         // R62: `bin oracle` — reference.enumerate over the product's spec, written as OracleData
// suites: golden (T3), db-security (X1–X5, X7, X8 with oracleFor), db-concurrency (X6, nightly), acceptance (R33, R63: hand-written cases as data files, one per behaviour promise),
//         fixed (R71), differential (R34: both engines on one root, R67), expr-semantics, key-usage, sql-scan, e2e (T6), mutation (R42, nightly)

// conformance/fixed — an entry of `conformance` (directory `conformance/fixed`), not a module (R71). Independent fixed cases.
export interface FixedCase {                                                       // every member written by hand, as literal data in one file per case; nothing is derived from a plan, TestData or the reference interpreter
  id: string; promise: string;                                                     // promise id of the security promise list
  spec: Record<RelPath, string>;                                                   // the spec input: complete small spec files
  world: World; request: OperationRequest | { read: { actor: string; table: string } } | { catalog: 'privileges' | 'function_attributes' | 'session_role' };
  expected: Answer | { rows: string[]; nulls: Record<string, string[]> } | { grants: GrantExpectation[] } | { functions: FunctionExpectation[] } | { dbRole: string; claims: Record<string, Scalar> };
}
export const FIXED_REQUIRED: readonly ['permission_boundary', 'rls_boundary_rows', 'effective_privileges', 'definer_function_attributes', 'identity_provenance_db_role', 'negative_control'];
export function runFixed(c: FixedCase, db: DisposableDb): Promise<void>;           // verify + generate the case's spec, install in a real PostgreSQL, run the request through the generated SQL and through the runtime, compare with `expected`. Fails on its own
```

`DIFFERENTIAL_LEDGER` holds, with class `intended`: the role is judged before the state of the target (legacy told a caller without the role that state); the roles named by the caller are no longer an argument; a caller without the role does not wait for the lock of the target.
`conformance/fixed` covers at least (R71): permit and refusal at the boundary for permissions; RLS at the boundary as observed rows and null-masked fields; effective privileges and function attributes for definer functions and ACL (read from the catalog of the installed database); identity provenance down to the database role (the role and claims the session runs under, observed inside the database). The negative control: with a planted wrong front-end resolution (a role reference resolved to another role) and, separately, with one generated case removed, at least one fixed case is red. A fixed case never imports `plan` types and never calls `oracleFor`.


---

## 26. Final module table (R90–R97)

The table is `module-tree.json`; the rows below are printed from it and are not a second source. 22 modules, 82 import edges, no cycle, longest chain 7. 36 named units in 7 modules; the other 15 modules are not divided (the handbook counts these as one unit each: 51). `tools/`, `labs/`, `samples/`, `bin/` are not modules.

<!-- generated:module-table (from module-tree.json; do not edit) -->
| module | division | kind | directory | visibility | may import | units |
|---|---|---|---|---|---|---|
| `contract` | contract | shared | `packages/contract` | public | nothing | — |
| `base` | compiler | shared | `compiler/base` | library | nothing | findings, artifact |
| `expr` | compiler | shared | `compiler/expr` | library | base, contract | — |
| `solver` | compiler | shared | `compiler/solver` | library | expr, base | — |
| `plan` | compiler | shared | `compiler/plan` | internal | base, expr, contract | — |
| `pipeline` | compiler | shared | `compiler/pipeline` | library | base, spec, plan, evidence, solver | — |
| `spec` | compiler | feature | `compiler/spec` | library | base, expr | syntax, product, domain, access, data, ops, ui, model |
| `lower` | compiler | feature | `compiler/lower` | internal | spec, plan, expr, solver, contract, base | schema, access, query, catalog, locks, operation, worlds, screens |
| `evidence` | compiler | feature | `compiler/evidence` | library | base | — |
| `rules` | compiler | feature | `compiler/rules` | internal | pipeline, spec, plan, expr, solver, evidence, contract, base | domain, access, data, ops, ui, trace, docs |
| `emit` | compiler | feature | `compiler/emit` | internal | pipeline, plan, expr, contract, base | sql, ts, docs, migrations |
| `targets` | compiler | feature | `compiler/targets` | internal | pipeline, plan, evidence, contract, base | next, plain, supabase, vercel |
| `cli` | compiler | feature | `compiler/cli` | public | base, expr, solver, plan, pipeline, spec, lower, evidence, rules, emit, targets, contract | registry, node, main |
| `runtime` | runtime | feature | `packages/runtime` | public | contract | — |
| `adapter-postgrest` | runtime | shared · adapter (driven) | `packages/adapters/postgrest` | public | runtime, contract | — |
| `adapter-supabase-session` | runtime | shared · adapter (driven) | `packages/adapters/supabase-session` | public | runtime, contract | — |
| `adapter-log-axiom` | runtime | shared · adapter (driven) | `packages/adapters/log-axiom` | public | runtime, contract | — |
| `host-next` | runtime | shared · host (driving) | `packages/hosts/next` | public | runtime, adapter-supabase-session, contract | — |
| `testkit` | runtime | feature | `packages/testkit` | public | runtime, contract | — |
| `lint-config` | runtime | feature | `packages/lint-config` | public | contract | — |
| `reference` | conformance | feature | `conformance/reference` | public | spec, expr, contract | — |
| `conformance` | conformance | feature | `conformance` | internal | reference, cli, pipeline, spec, expr, solver, emit, runtime, adapter-postgrest, adapter-supabase-session, adapter-log-axiom, host-next, testkit, lint-config, contract | — |
<!-- /generated:module-table -->

**Unit rules** (same file): sibling imports `{"lower": {"schema": [], "access": [], "catalog": [], "query": ["access"], "locks": [], "operation": ["locks"], "worlds": [], "screens": []}, "spec": {"syntax": [], "product": ["syntax"], "domain": ["syntax"], "access": ["syntax"], "data": ["syntax"], "ops": ["syntax"], "ui": ["syntax"], "model": ["syntax", "product", "domain", "access", "data", "ops", "ui"]}, "emit": {"sql": [], "ts": [], "docs": [], "migrations": []}, "targets": {"next": [], "plain": [], "supabase": [], "vercel": []}, "cli": {"registry": [], "node": [], "main": ["registry", "node"]}, "base": {"findings": [], "artifact": ["findings"]}, "rules": {"domain": [], "access": [], "data": [], "ops": [], "ui": [], "trace": [], "docs": []}}`; bans `{"lower/locks": ["spec"], "lower/worlds": ["spec"], "emit/migrations": ["plan", "expr", "contract", "pipeline"]}`; library units `{"spec/syntax": ["base"], "emit/migrations": ["base"]}`.

**Spec layers** (R92): product = product_roots, directory_guide; domain = entity_spec, state_spec, invariant_spec, action_spec, guarantee_spec; access = role_spec, access_spec; data = data_table, query_spec, surface_spec; ops = job_spec, notification_spec, external_spec, auth_spec, config_spec; ui = screen_spec, chrome_spec, usecase_spec, ux_principles_spec, design_token_spec.

**Promise prefixes** are unchanged and belong to the unit named in each section heading.

**Old names.** `diagnostics`, `artifact` → `base`; `check-api` → `pipeline` (rows) and `solver` (protocol types); `target-api` → `plan` (profile), `base` (placement), `pipeline` (descriptors); `plan-core` and every `plan-*/types` → `plan`; `plan-*` functions → `lower/*`; `spec-syntax`, `spec-model` → `spec`; `emit-*`, `migrations` → `emit/*`; `target-*` → `targets/*`; `assembly`, `io-node`, `cli` → `cli/*`; `bin` → a script.

**`bin` routes** (written by hand; `tools/dist-check` reads these rows with the book reader and is red when they differ from `gate.routes` of `architecture.json`). Each row is a command that the `bin` of a tag serves from `since` on, and the module that serves it.

| command | target | since | row |
|---|---|---|---|
| `verify` | `cli` | 1 | F-14a |
| `generate` | `cli` | 1 | F-14a |
| `check:migrations` | `cli` | 4 | F-22 |
| `check:exposure` | `cli` | 4 | F-22 |
| `setup` | `conformance` | 2 | F-14b |
| `samples:db` | `conformance` | 2 | F-16b |
| `oracle` | `conformance` | 2 | F-14b |

## 27. Notes and the decisions this book had to make

**N1 `emit/docs` and R31 (R53, R57).** The exception the earlier text kept is removed. No emitter has a project reference to `spec`: `emit/docs` prints from plans, and the facts about the spec itself (entity tables, state diagrams, role lists) are lowered once by `lower/catalog` into `CatalogPlan.docs` (`DocFacts`, section 15). This is one more plan member, not a mirror of the Spec: it holds printed rows keyed by document and block marker, and nothing else reads it.

**N2 (superseded by R90).** Plan types live in the module `plan`, which has no import of `spec`; R31 holds by the compiler and no `./types` entry or `.d.ts` scan of plans exists. The one remaining scan is over `pipeline ./plan-rows` (R91).

Decisions no ruling covered (each is fixed above; listed here so they can be confirmed in one place):

1. `FileTree` is a synchronous snapshot; three async ports are called only by `cli/registry`'s drivers (section 0, 2).
2. Inside `base`, unit `artifact` imports unit `findings` for `SourceLoc`; `base` as a module imports nothing.
3. (rewritten by R90) The descriptor types in `pipeline ./targets` use `plan` (slot types, and the contract types `plan` re-exports; section 9) and `evidence` (layout types); `pipeline` does not import `contract`.
4. `SubjectRef`, `Scope` and `inScope` live in `base/findings` (R10; `inScope` moved from `spec` in the rewrite, decision 38).
5. (superseded by R90: see decision 35 and N2.)
6. `lower/locks` returns `Lowered<LockPlan>` but exports no `restrict` (it is not a slice). (`PlanModule` is removed by R90.)
7. A reduced `lower/screens` module replaces `plan-ui` for v3.0; its plan carries `UiData` (section 18.2, 28.4).
8. `contract` has no root entry; vocabulary, guard data, engine tables, run plan and catalogs are all in `./plan`.
9. `lower/worlds` builds the contract `TestData` directly, with explicit cells and `expected: Answer`; world ids are plain strings.
10. The reference interpreter reaches the suites as an `Oracle` parameter of the testkit; the testkit imports no compiler module. R62's "the oracle is shipped in `testkit`" is read as: the reference side enumerates its own cells from the Spec and writes them with its answers as `OracleData`; `testkit ./oracle` ships the oracle over that data and `bin oracle` writes it for a product. If the ruling meant the interpreter's code inside the shipped package, the layer rule "no shipped package imports a compiler module" changes through the `contract-change` playbook.
11. `rolesOf` is a `runtime` function (`./actor`); the contract holds the `RoleTables` type only.
12. `decideAffordance(set, operation, actor, facts)` is the one signature.
13. `humanAction` (resolve, parse, run, log) is a `runtime` entry wrapper, so the order is by construction and the generated server action is one call.
14. The markdown sanitiser is a `runtime` entry (`./markdown`): it is a runtime promise, not a part of the screens.
15. `BrowserDefenseData` and `DEFENSE_FLOOR` are declared once in `contract/plan`; `plan` re-exports them for the compiler side (section 9), and `host-next` reads them from `contract`.
16. `OutputRole` is a closed union without UI roles; `PlacementLayout.templates` is data with one interpreter `place`.
17. `PlanSet.functions` (signature table with `identity`) is how the adapter knows which functions take identity.
18. `on_behalf_of` is a parameter source and a parameter role that SQL may only record.
19. Decimals travel as text and compare through one function carried by `expr` and `runtime`.
20. Finding ids `MG4` (applied migration changed) and `MG5` (base unavailable) extend R17's MG1–MG3; `'migration'` is an `OutputRole`.
21. `Spec` catalogs are arrays with `Ref`, not name-keyed maps; `aggregateOf` is the one by-name accessor.
22. One id grammar for checks, one for promises, with the prefixes of section 26.
23. (superseded by R90) `bin` is a script with its own path class, not a module (section 21.4).
24. `rules` imports `contract` (vocabulary words in check messages come from one place); the unit table said it does not.
25. K1: the book omits `readonly`; the contract PR adds it mechanically.
26. K8: member text of kinds that Stage 1 does not lower enters in the stage's contract batch.
27. The engine marker is the file `kaninabe.engine` (R67); `ProductDecl` has no `engine` member.
28. The refusal decision table (4.3) is the one place a situation is mapped to kind, stage, code and word (R64); the three resend words are kind `guard` as in legacy.
29. `conformance/fixed` is an entry of `conformance` (R71), not a module; `FixedCase` is literal data.
30. (superseded by R90) The R70 constraint is carried by the one `Slices` map, `TupleOnly` and `SliceProviders` (sections 3, 20); `register`, `Accepts` and `AssertSameSlices` are gone.

**Decisions of the rewrite onto the tree (2026-12-06, R90–R102). Confirmed by the internal and the external review of this book (decisions 38 and 39).**

31. One `Slices` map in `pipeline`; `PlanSlices` is the part printers may see; `SliceProviders` is the total provider type. `Provides`, `Accepts`, `SliceError`, `PlanModule` and the per-module maps are removed (section 3, 20).
32. `pipeline` has four entries (`./plan-rows`, `./check-rows`, `./targets`, `./engine`) with a generated import rule and a `.d.ts` scan of `./plan-rows` (R91).
33. The types of the former `target-api` are divided: profile in `plan`, placement in `base/artifact`, descriptors in `pipeline ./targets` (section 10). `plan` re-exports from `contract` the names on the re-export lines of section 9, so `pipeline` needs no import of `contract`.
34. The SMT protocol types (`SolverQuery`, `SolverAnswer`, `SolverAnswers`, `SolverPort`) are owned by `solver` (section 8).
35. `restrict(plan, scope)` lives in the `lower` unit that produces the plan, not in `plan` (section 11).
36. The slice `'spec.domain'` is split into `'spec.aggregates'` (domain) and `'spec.roles'` (access); `SLICE_LAYER` gives each `spec.*` key its layer; a check row carries `layer`; `VerifyRequest.layers` selects layers (R92).
37. Open, not decided here: (a) the layer of the access rules that sit inside an `Aggregate` node (they are read by `rules/access` through `'spec.aggregates'`; whether a separate `'spec.access'` slice is needed is decided when section 7 is re-read against the six layer units); (b) the table "which kind may name which kind" (R92) is still to be produced from the 22 schemas of section 5; (c) the `./screen` entry of `testkit` (R98; the unit `rules/docs` is decided, see 39) have no text yet, because their owner decisions (rows 23, 29) are open.
38. From the internal review of the rewrite (2026-12-06): `inScope` moves to `base/findings`; `TupleOnly` and the lint against explicit type arguments close the widened-`needs` bypass; `defineSlice` is the only constructor of a slice provider; keys marked `'all'` in `SLICE_LAYER` are closed to `rules/<layer>` rows; the entry rule of `pipeline` binds importers outside it and is per file inside `targets` units; `LabelTables`, `TokenTables` and `LintFacts` (section 15) have no text in this book (older than the rewrite) and get it in the contract batch of the stage that lowers them (K8).
39. From the external review of the rewrite and the internal review of the re-keyed plan (2026-12-06, R106). (a) `WorkingMigrations` is declared in `base/artifact`: `pipeline` names it in `Slices` and has no edge to `emit`. (b) Document blocks are defined with `defineDocBlock`, which infers the tuple of each row; `DOC_BLOCKS` holds erased rows. (c) What the layer rule guarantees: a row of `rules/<layer>` is red when the highest layer among its declared `spec.*` inputs differs from its folder (both directions). The guarantee is over declared inputs; a node of one layer that carries a reference into another (`Aggregate` holds access rules and `Ref<Role>`) is not projected away, so item 37(a) stays open and `stoppers.md` says "declared inputs". (d) A printer of a `targets` unit importing `evidence` directly is a negative case next to the `./plan-rows` closure. (e) `rules/docs` (R105) reads the slice `'evidence.docs'`: `DocumentScanFacts` (a name of its own; `plan` already has `DocFacts` for generated blocks, section 15) = the documents of a root with their front matter, ids, `norms` and `decisions` edges, ledger rows and the word list, plus the ids of `checks.table.ts`; produced by `scanDocs(tree, roots)` in `evidence` for docs/rules of the verified tree and docs/knowledge of a product root. `Check.layer` has the value `'docs'`. `SLICE_LAYER` stays a table of `spec.*` keys only; the document slice has its own permission table, `DOC_SLICE_UNITS = ['rules/docs', 'rules/trace']`: a row of any other unit that names `'evidence.docs'` is red (negative case), and a row filed in `rules/docs` that names a `spec.*` key of a layer is red unless it is a knowledge-to-spec check listed in that table with the keys it may read. `VerifyRequest.layers` accepts `'docs'`; a verify narrowed to spec layers does not run document rows, and a verify with no narrowing runs them. The exact text of `DocumentScanFacts` is written with unit DS-0. (f) Pages built from hand-written documents (the reference graph, the side-by-side page of knowledge and specs) are reports of `cli/main` commands, not outputs of `generate`: R53 stays whole. (g) Cross-layer resolution stays in `spec/model`; the layer units of `spec` hold schemas and node types only (their sibling imports allow nothing else).

---

## 28. Screens: `spec/ui`, `lower/screens`, `@kaninabe/ui` and the generated app of `targets/next` (skeleton 2)

This section is written from skeleton 2 (a prototype outside this repository, version `b7a1436`: a library sample, a real PostgreSQL, a built Next app, a browser). Every row says which kind it is:

- **ran** — the prototype ran it; a test or a control that is named shows it.
- **decided, not run** — a ruling decided it and the prototype does not run it; the PR that checks it is named (the PRs of skeleton 2, section 28.10).
- **stopped** — the spec reader or the lowering stops on it with a finding (the id is given). Where a control exists its name is given; where none exists the row says so and names the PR that makes it.

What no row says is not decided. A prototype type is declared here when a module of the PRs of 28.10 exports it; the names that no unit outside the module uses stay inside it.

### 28.1 The range of `screen_spec` (`spec/ui`) — ran, except where the row says otherwise

The reader accepts these keys: `scope`, `id`, `name`, `label`, `path` (a route without a parameter), `container` (`generated` or `hand`; it may be left out and then means `generated`), `gate.requires_auth`, `gate.roles`, `reads` (`id`, `query`), `layout.body.center` (a list of part ids), `parts` (`id`, `kind: table`, `label`, `read`, `columns`, `row_actions`), `navigations` (`id`, `on`: `link` or `{operation}.success`, `to`), `states` (`empty`). `gate.requires_auth` has no default: a screen without it is an error (section 5).

What is not accepted, and how it stops:

| not accepted | finding | control |
|---|---|---|
| `variants`, `detail`, `overlays`, a part's `edit` and `shows`, layout `left` and `right`, `header` and `footer` | `SYN7` | `closed-screens.test.ts` (`header`, `footer`); the other keys: none yet, made by order 1a |
| a part of `kind: form` or `kind: actions`; `loading`, `error`, `not_found` in `states`; a screen with two lists that have a cursor; a route with a parameter; a screen that needs a session and names no role; a read on a screen without a session; a label that nothing shows | `P5` | `closed-screens.test.ts` for the two lists, the read without a session and the labels; `ambiguity-screens.test.ts` has a row each for `loading`, a route with a parameter and `roles: []`, which does not look at the id; `form`, `actions`, `error`, `not_found`: none yet, made by order 1b |
| a screen without a session that names roles | `P4` | none yet, made by order 1b |
| a path that is reserved (`/sign-in`, `/`, a part that starts with `_`, `/api`); a read that no part shows; a landing that somebody who may do the operation cannot open; the name `constructor` or another name every JavaScript object has; the screen name `nav` | `P4` | `closed-screens.test.ts` |
| the same `{operation}.success` twice | `P6` | `closed-screens.test.ts` |
| a part that is a table and a screen without `empty` | `P7` | `closed-screens.test.ts` |
| `row_link`, sort, filter and a confirm dialog on a part | `SYN3` (a key that is not known) | none yet, made by order 1a (the schema of `spec/ui` decides what is a known key) |
| a real sign-in (`auth_spec`) | `P0` (this place does not read the kind; a `uses` that names `auth` adds a `P5`) | none yet, made by order 1b |
| `requires_auth: false` on a screen with no read and no role | **no finding.** The prototype's generator stops with a `throw`. The finding is made by order 1b; until then the sentence of section 5 ("an `unsupported` finding in this version") is not yet true for this one case. This is **decided, not run** | none for the finding; `generate-app.test.ts` has a test that the generator stops |

The list is the range of the prototype, not a list of every possible stop: the lowering stops too (28.4).

A landing is let through when the role of the screen it leaves, or the roles that may do the operation, are contained in the roles of the target (an `authenticated_default` role in the target admits everybody). A link is not a finding: the generator shows the link to whoever may open the target and shows nothing to the others.

### 28.2 The values of a screen that read two ways (`spec/model`) — ran (`ambiguity-screens.test.ts`, 112 cases)

A name of a screen, a read, a part or a navigation has the one form of section 5 (`After_return` and `after-return` are errors). A route with `//` is an error. A list that holds the same value twice (`roles`, `row_actions`, `states`) is an error. A value that reads two ways is an error and never a choice of the reader. `ScreenDecl`, `ScreenPart`, `ScreenRead`, `ScreenNav` and `ScreenCatalogDecl` are declared in section 7.

### 28.3 The entry screen — decided, not run

A product that has screens declares its entry screen once, in `product_roots` (the key is `entry`, the value the `name` of a screen; its schema is in `spec/product` and the findings below are made in `spec/model`, order 1b). It is where a person goes after the sign-in and from `/`. Its `gate.roles` is exactly one role, and that role is the one of kind `authenticated_default` (the role everybody has who has a row of the actor entity). Findings: an entry whose roles are not that (a finding), a product without an `authenticated_default` role that declares an entry (a finding), a product that has screens and declares no entry (a finding; the file-name order of the screens is not a default). `P5` ("a screen that needs a session and names no role") is not changed. A person who has signed in and has no row of the actor entity reaches the entry and gets the same 404 as for a screen that does not exist; where such a person goes is decided by the SBI of the real sign-in, and a known gap says so.

### 28.4 `lower/screens` and the plan — ran for `UiData`; the `ScreenPlans` shape is decided, not run

The prototype's `lowerScreens(spec)` returns `UiData` (section 4.4) or problems; with a problem there is no `UiData` at all, so nobody can generate an app and leave a problem behind. The book's shape: `planScreens(spec, operations, access, queries)` returns `Lowered<ScreenPlans>`; `ScreenPlans` is declared in `plan` (section 18.2) and carries the `UiData` as plain data; `empty()` and `restrict()` exist as in every lower unit. `emit/ts` prints the `UiData` that the plan carries and no other reading of the spec exists. The compiler's brands do not enter `contract/ui`.

Problems of the lowering (class in brackets; **ran**, controls in `closed-screens.test.ts` unless a row says otherwise):

| id | what |
|---|---|
| `UI2` | a column or a button has no label; a projection shows a state and the state has no label |
| `UI3` (`unsupported`) | the operation of a button can start from more than one state (no control yet, made by order 3b); a query that neither keeps to the start state nor shows the state of each row, behind a button (`closed-screens.test.ts`, two rows) |
| `UI4` (`unsupported`) | a column of a boolean, an enum, a date, or a value that may be empty: nothing says how it is written for a person |
| `UI5` | two operations of one screen have the same action export name (`actionExportOf`) |

Rules of the lowering that ran: the test id is made by `testIdOf` only (28.9). A label is read from the tables; a label that nothing shows is a finding (`P5`). A state column is shown by the label of `{machine}.{value}`. `expectedKeyOf(stateColumn)` is `expected_{stateColumn}`, the one function that the operations and the screens both use (section 9); the screens and the plan of the operation must agree on it or no action is made. A navigation's `.success` id is kept in `LandingData.navigation`.

### 28.5 `@kaninabe/ui` — ran, unless a row says otherwise

`@kaninabe/ui` interprets `UiData`: a part is whatever the data says it is. It has entries `.`, `./container`, `./wiring` and `./wiring/enter` (both begin with `import 'server-only'`; `enterScreen`, `screenAction`, `ScreenDeps`, `ScreenHost` and `Entered` are in `./wiring/enter`, and the rest of the wiring, such as `shownOf` and `targetIn`, is in `./wiring`), `./client` (begins with `'use client'`, imports no `server-only` file) and `styles.css`. It is to be distributed as built JavaScript (28.7; **decided, not run**).

```ts
// entry: .
export interface UiKit {
  Screen(p: { screen: string; children: ReactNode }): ReactElement;
  TablePart(p: { screen: string; part: string; wiring: TableWiring; rows: Row[]; nextHref: string | null }): ReactElement;
  Link(p: { screen: string; link: string }): ReactElement;
  NavBar(p: { wiring: NavWiring }): ReactElement;
}
export type Row = Record<string, string | number | boolean | null>;
export function createUiKit(data: UiData, text?: UiText): UiKit;
export interface UiText { saved: string; loading: string; next: string; signIn: string; signInHelp: string; signOut: string;
  empty(subject: string): string; refusal: Record<ActionError['kind'], string> }          // the words of the framework: every kind of refusal has one
export const DEFAULT_UI_TEXT: UiText;
export function labelOf(tables: LabelTables, ref: LabelRef): string;                       // throws on a word that is missing: a fault of the compiler
// entry: ./container
export interface ScreenElements { parts: Record<string, ReactElement>; links: Record<string, ReactElement>; chrome: ReactNode;
  Frame(p: { children: ReactNode }): ReactElement }                                        // the screen's own element (its test id and title): placed once, around everything
export type HandContainer = (p: ScreenElements) => ReactElement;
export function elementsOf(kit: UiKit, ui: UiData, name: string, entered: Extract<Entered, { kind: 'render' }>, hrefOf: (next: string) => string): ScreenElements;
export function DefaultContainer(p: { kit: UiKit; ui: UiData; screen: string; elements: ScreenElements }): ReactElement;
// entry: ./wiring/enter
export interface ScreenDeps { planSet: PlanSet; resolveActor(): Promise<Actor>;
  readList(query: string, actor: Actor, after: string | null): Promise<ActionResult<ListPart>>;
  run(operation: string, actor: Actor, input: Record<string, unknown>): Promise<ActionResult<unknown>> }
export interface ScreenHost { redirect(path: string): never; revalidate(path: string): void; notFound(): never }
export type Entered =
  | { kind: 'redirect'; to: string } | { kind: 'not_found' }
  | { kind: 'unavailable' }                                                             // the database could not answer: an error response and an internal record, never a 404
  | { kind: 'render'; parts: Record<string, { rows: ListPart['rows']; next: string | null; wiring: TableWiring }>; links: string[]; nav: NavWiring };
export function enterScreen(ui: UiData, deps: ScreenDeps, action: (screen: string, op: string) => ServerActionRef, name: string, request: { after: string | null }): Promise<Entered>;
export function screenAction(ui: UiData, deps: ScreenDeps, host: ScreenHost, name: string, operation: string): ServerActionRef;
// entry: ./wiring
export type Shown = { kind: 'allowed' } | { kind: 'unknown' } | { kind: 'denied' };      // not the permission (`Affordance`): nothing here can make an operation run
export function shownOf(decision: AffordanceDecision): Shown;
export const FORM_KEYS: { id: 'id' };
export function targetIn(form: unknown): string | null;
export function viewOf(result: ActionResult<unknown>): FormState;
export interface FormState { result: ActionResultView | null }
export type ActionResultView = { kind: 'saved' } | { kind: 'refused'; word: ActionError['kind'] };
export type ServerActionRef = (state: FormState, input: FormData) => Promise<FormState>;
export interface ButtonWire { op: string; leaf: string; action: ServerActionRef; shown: Shown }
export type TableWiring = { rows: Record<string, ButtonWire[]> } & { __table: never };   // only `tableWiring` makes one
export interface NavWiring { visible: string[] }
export function tableWiring(rows: Record<string, ButtonWire[]>): TableWiring;
export function navWiring(visible: string[]): NavWiring;
export function isVisibleTo(visibleTo: string[], roles: string[]): boolean;            // no role listed: everybody
// entry: ./client
export interface ClientText { saved: string; refusal: Record<string, string> }
export function RowActionForm(p: { action: ServerActionRef; id: string; testId: string; label: string; text: ClientText }): ReactElement;
```

Rules that ran (test names in brackets):

- **The order of `enterScreen`** is the gate, then the reads, then the decision of every row's button; a gate that fails reads nothing. A person with no session is redirected to `signInPath`; a person who holds none of the screen's roles gets `not_found`; a read that fails with `temporarily_unavailable` gives `unavailable`, any other failure gives `not_found`. (`gate-cells`, `state-read`.) `misconfigured` gives `unavailable` too (**decided, not run**, order 4).
- **`shownOf`** is one rule: a refusal that the facts of the screen settle is `denied` (zero buttons); one that a missing fact could have changed is `unknown` (the button **is** shown and the server refuses visibly). The decision says which, through `AffordanceDecision.settled` (section 22). A state column's value, or a projection that shows the state, is a fact; whether a read rule's condition is settled follows the same field. No time is a fact on a screen. (`shown.test.tsx`, `state-read`.)
- **A button submits** the key `id` and, from React itself, the keys `$ACTION_REF_n`, `$ACTION_n:0`, `$ACTION_n:1` and `$ACTION_KEY` (seen with Next 16.4.2 and Chromium when JavaScript runs; without it only `id` arrives; seen once by hand, no test). `targetIn` accepts exactly these: another key, a key that comes twice, a file or no `FormData` gives `invalid_input` and runs nothing. `$ACTION_ID_*` is refused. (`action-input`, `inject.mjs`.)
- **Names of actions.** `actionRefOf(op)` (section 19) stays the one naming function of the server actions of operations; a screen's own action is exported from the screen's `actions.ts` under `actionExportOf(op)` (section 18.2), and `UI5` checks that two operations of one screen do not share it (**decided, not run**: how `actionRefOf` calls `actionExportOf`, order 6).
- **After the operation** the screen refreshes (`revalidate`) when its landing is the screen itself, and redirects when the landing is another screen. A refusal is shown beside the button as a sentence (`DEFAULT_UI_TEXT.refusal`), never as silence. The input carries `expected_{stateColumn}` with the one state the button starts from. (the landing: `coverage-cases.test.ts`, `shipped-actions.test.ts`; the refusal sentence: `inject.mjs`, `e2e-cov.mjs`; `expected_…`: `action-input.test.ts`; `flow.mjs` sees only that the answer returns and the same screen is refreshed.)
- **A list pages by cursor** through `?after=` (the page size is written in section 14). The cursor is neither a secret nor an authority: it holds values the list's projection shows and the row id, belongs to one query, and the database decides on every read. A broken cursor, an empty `after=`, an `after` given twice or a cursor that is too long is a 404. (`gate-cells.test.tsx`, `page-entry.test.ts` and `entry.mjs` for the broken cursor, the empty and the double `after`; `paging.mjs` for the pages. **Decided, not run:** the length limit and the binding to one query are made in `runtime` (`executor/list.ts` decodes the cursor) by the PR of order 4, which changes `runtime` for this and checks the answer through `@kaninabe/ui`; the finding for a list whose sort column is not in the projection is a finding of `lower/screens`, order 3b.)
- **A double submit** is covered only for an operation that changes the state (the second submit meets a stale state). A row action that stays in the same state is a finding (**decided, not run**, order 3b).
- **Dates** are shown in Asia/Tokyo, named in the call (`markup.test.tsx`, `2027/01/01 9:00`). A label is read through `labelOf` only.

### 28.6 The checks of the container and of `'use client'` — ran, unless a row says otherwise

A product's own container is hand-written (`container: hand`), static, and **places only**. The check admits a closed list of forms and refuses everything else. It lives in an independent entry of `packages/lint-config` (a check that a product runs belongs to a package, not to `tools`), not in `@kaninabe/ui`. (The prototype's file is `packages/ui/src/check/hand-container.ts`, with `checkHandContainer` and `HandFinding`; they are not declared here and are not exported by `@kaninabe/ui`: the move and the declaration are order 5.)

- The file has one type import, `ScreenElements` from `@kaninabe/ui/container`, and one `export default function Name(e: ScreenElements)`; it is not `async`, has no type parameter, no return type, no second parameter, no default value and no destructuring.
- The body is one `return` of one JSX tree whose root is `<e.Frame>`. Inside it: wrappers without attributes (`div`, `section`, `aside`, `nav`, `header`, `footer`; `main` is not allowed because `Frame` makes it), `{e.chrome}`, `{e.parts['id']}` and `{e.links['id']}`. No local variable, no call, no imported value, no `hidden`, no `data-testid`, no `style`, no `className`, no text of its own, no lowercase component, no fragment, no `@jsx…` or `@ts-…` comment.
- The chrome, each declared part and each declared link are placed exactly once; the **count** is of the places in the returned tree, not of references. A part belongs to exactly one slot; a `<header>` or `<footer>` directly under `Frame` is read as the slot of the same name; links are placed after the parts in the declared order, like the default container.
- Ids: `HC0` (the data of the screen cannot be checked) to `HC12` (slot and order). The 13 rows of the Codex review and 15 earlier forms are controls (`hand-container.test.ts`, 83 cases). The check is today called only from tests; that a red check stops the generation of the app and the build is **decided, not run** (orders 5 and 6).
- `'use client'`: `CL1` (a file that uses a browser-only API and does not begin with `'use client'`), `CL2` (a `'use client'` file imports a `server-only` file, the prototype looks at the text of the imports; **decided, not run**, order 5: the check follows resolved imports, with controls for a re-export, a barrel, a dynamic import and `import type`), `CL3` (an installed `@kaninabe/*` package is a symbolic link: the build would compile the source tree). `CL1` is also to be applied to the built output of every package that has the directive in its source (**decided, not run**, orders 4 and 7). What ran is the copy install of a stand-in package whose files are `.tsx` source, built with `transpilePackages` (`use-client`, `copy-install`). That a client file importing `ui-data` or `plan-set` stops the build is **decided, not run** (order 6).

### 28.7 What `emit/ts` and `targets/next` write, and how packages are shipped

**Ran (the prototype's `printApp`):** a Next app of 18 files for the sample of two screens: `next.config.ts`, `package.json`, `tsconfig.json`, `layout.tsx`, the root `page.tsx` (a redirect), the sign-in `page.tsx` and `actions.ts`, one `page.tsx` per screen, one `actions.ts` for each screen that has a button, `proxy.ts`, `gate.ts`, `session.ts`, `start.ts`, `instrumentation.ts` and `generated/{plan-set,runtime,ui-data}.ts`. A hand container is a file of the product and is not printed. In the prototype the printer is in `labs/`. In the book `emit/ts` prints the data (`ui-data.ts` and `plan-set.ts`, of the `DataRow` of section 19) and `targets/next` prints the files of the app (`nextTarget`, section 19); order 6 changes the contract for this: the output role of each, and `@kaninabe/contract/ui` as a `type.module` of a `DataRow` (**decided, not run**). `emit/ts` is the one unit that prints `ui-data.ts` and `plan-set.ts`; `targets/next` places them. **Decided, not run:** the files that decide anything are **not generated**: the gate (`gate.ts`), the comparison of the origin, the answer 404 and the choice of what to redirect live in `host-next`, which already declares `refuseCrossOrigin`, `createRequestGate` and `gatePage` (section 23), and a generated file only connects (the table of layers says the same: a generated file holds no hand-written judgement). In the prototype `gate.ts` and the origin comparison are printed into the app and are reached only by the e2e, not by a unit test; moving them into `host-next` is order 6. The declared `createRequestGate` takes `classes`, `session` and `signInPath` only, and `RouteClass` is `public | session | machine`; the gate that the prototype ran also reads the plan set and `UiData.screens` to tell a person with a wrong role from an unknown path and answers `pass`, `sign_in`, `not_found` or `unavailable`. Order 6 changes the signature of `createRequestGate` for this (**decided, not run**).

Rules that ran:

- `next.config.ts`: browser and server source maps off, `x-powered-by` off, no `transpilePackages`; a coverage run copies the app to the same depth and replaces only `next.config.ts` with source maps on, so that the shipped files hold no door for it. `ui-data.ts` and `plan-set.ts` begin with `import 'server-only'`. `next build` rewrites `tsconfig.json` (`allowJs`, `.next/dev/types`): the printer writes the form that `next build` leaves; `lib` has `dom.iterable`. `instrumentation` makes a missing session key stop the process with `process.exit(1)` (a throw does not stop Next).
- **The request entrance.** A person with no session gets the same 303 to `/sign-in` for every path except `/_next/static/` (and `/sign-in` itself) (a path that does not exist included). One difference remains until the entry of 28.3 is built: for a person with a session, whatever the role, `/` passes and redirects to the path of the first screen, so that path is visible to a person whose role does not fit (`page-entry.test.ts`). The proxy runs in the Node runtime and returns an absolute `Location`. A person with a session whose role does not fit gets, for a path that exists, the same answer as for a path that does not: the proxy looks at the role and rewrites both to `/_not-found`, so status, body and every header except `date` agree (GET, HEAD, RSC, prefetch and POST). What does not agree: `/` at the end and `//` get a 308 from Next before the proxy, the same for every path; Next turns `location` into `x-nextjs-redirect` below `/_next/data/`; **the time an answer takes is not promised** (the PR of order 6 adds a known gap). A read that is refused is a 404; a database that cannot answer is a 500 with an internal record, never a 404 (the 500 of `gate_unavailable`, the proxy's read of the person's own row, was seen over HTTP in `entry.mjs`; `screen_failed` was seen in a unit test as a throw and a record, and no status number was recorded).
- **The origin.** An unsafe method (anything but GET, HEAD, OPTIONS) from another origin, with no `Origin`, with `null`, from another port, or with `Sec-Fetch-Site` of `cross-site` or `same-site`, is refused with 403 and the record `origin_refused`. The comparison is of the host only (a proxy that ends TLS hides the own scheme; **not run** behind one).
- **A temporary session** is outside the book: the prototype's signed cookie lives in `labs/` and ships nothing; the book states only the port that makes an `Actor` from a session (`resolveActor`) and the types of the database ports. The real sign-in and `adapter-postgrest` are SBIs of a later stage.

The output role of the files of a screen (section 2: `OutputRole` has no UI role today) is a change of the contract that order 6 makes; it is not decided here.

**Packages are shipped as built JavaScript** (**decided, not run**; a ruling of 2026-12-25; the stand-in package of skeleton 2 was source with `transpilePackages`, the opposite): the build changes file by file and does not bundle, so `'use client'` stays at the top of a file, and a file whose source has the directive has it in the output (`CL1` applies to the output). The same applies to every package the generated app imports (`@kaninabe/ui`, `runtime` and `contract` included), because Node does not read TypeScript under `node_modules`. A generated app has no `transpilePackages`; one that has it is a finding. Today a package of `packages/*` has `SPEC.md` and `tsconfig.json` only (declaration output, dependencies by alias); the SBI that gives them `package.json`, `exports`, a build and a freshness check precedes the PR of `targets/next` (**decided, not run**; the PR that adds it adds a known gap). The test that packs the real packages, installs them by copy into a generated app and runs `next build` and the e2e flow is in the last PR and in the nightly run (**decided, not run**; if order 6 is merged before it, that PR adds a known gap).

### 28.8 Tests, the reference and coverage — ran

- **A test goes through the path that ships.** `app-under-test.ts` imports the generated `page.tsx`, `actions.ts` and the hand container and calls them; only `@/generated/runtime` (and `next/navigation`) is replaced, by a fake database whose lists answer by the function's name, the cursor and the person. A control that breaks the shipped files (15 cases, `controls-shipped.mjs`) is red in this path; in the earlier path 15 of them stayed green. The printer's output equals the files that are placed (a file-by-file test).
- **The reference is independent.** It reads the spec file's front matter only (one dependency, the YAML reader), and derives the slots, the `empty` declaration, the links shown and the role difference (a librarian and a plain member of staff) by itself. Test ids are compared as an **ordered** sequence, not as a set; 49 rows lost, a row twice and a reversed order are red.
- **`renderToMarkup`** (testkit `./screen`) is **decided, not run**: the prototype has `markupOf` in `labs/ui/render.ts`. The testkit's function gives the router context that a Server Component and `next/navigation` need, from the caller (section 24).
- **Coverage** has three sources (unit, server and browser) and merges raw V8 data into one table of places taken from the AST of the sources in the table of layers. The denominator comes from that table of sources, not from the files that were collected (a file that was not collected is a finding). An **anchor** says that a named branch was taken through the intended source; a merge never drops two statements on one line. Known limits: V8 may count a statement as run that did not run (Node 24.24.0); a bundled source map can point at another module.
- **The HTTP entrance is attacked** with ten kinds of value against the content of a row, the cursor, the URL, the form, the sign-in and the cookie (`inject.mjs`, 81 checks), and with paths, cookies, origins and methods (`entry.mjs`, 112 checks; the flow and the paging scripts end red on a mismatch, with a database that differs from the one the app uses detected by `pg_stat_activity`).
- **Not run:** another browser, a narrow screen, `next dev`, Vercel, a proxy that ends TLS, JavaScript turned off for a submit (tried by hand once, no test), accessibility, PostgreSQL 17 (skeleton 2 ran 16; the PRs run 17 and 16).

### 28.9 The test id rule — ran

`testIdOf(...path)` joins its parts with `.` and builds the ids of the data: a screen's id is its `name`; a part's is `{screen}.body.center.{part}` (the slot is in the id); a link's is `{screen}.nav.{link id}`; an entry of the navigation bar is `nav.{screen}`. `@kaninabe/ui` appends only a leaf to a part id: `.row` (a row), `.empty`, `.next`, the button's `leaf` (the operation with `.` replaced by `-`), and `.form`, `.result` of that button. Eight ids are written in a file and not built by `testIdOf`: the bar `nav` (in `@kaninabe/ui`) and the sign-in screen's `sign-in`, `sign-in.form`, `sign-in.staff`, `sign-in.submit`, `sign-in.path` (hidden), `sign-out.form`, `sign-out.submit` (in the printer of the prototype; the real sign-in is not in skeleton 2). A hand container has no id of its own (`data-testid` is refused, 28.6). The reference derives these ids itself and compares them as an ordered sequence (28.8).

### 28.10 The PRs of skeleton 2 and what each carries

Order (from the ruling of 2026-12-25): 0 this section; 1a `spec/ui` (28.1, the entry of 28.3); 1b `spec/model` (28.2, the finding of `requires_auth: false`, the finding of the entry of 28.3, and the controls of `form`, `actions`, `error`, `not_found`, the real sign-in and a screen without a session that names roles); 2 `contract/ui` (4.4); 3a `plan` (the `ScreenPlans` type, `expectedKeyOf`); 3b `lower/screens` (28.4); 4 `@kaninabe/ui` (28.5); 5 the checks of the container and of `'use client'` (28.6); (the SBI for the built packages and the CI step); 6 `emit/ts` and `targets/next` (28.7); 7 reference, conformance and `labs` (28.8). The `ui` rows of the table of modules (section 26) and of `module-tree.json` are added by the later PR of the rows (the ruling of 21:05 in the split ruling file of 2026-12-24; not by orders 2 and 4; **decided, not run**). Each PR carries its own refusal examples, its normal examples and its controls; none leaves a check to the last PR.

### 28.11 Not run, and what stops it

- **Stop at a finding (28.1):** row link, sort and filter, a form, a confirm dialog, overlays, a detail screen, the screens `loading`, `error` and `not_found`, a real sign-in. They have no more text here.
- **No finding, but the prototype's generator stops with a `throw` (`generate-app.test.ts`); order 1b makes the finding:** a screen without a session that has no read and no role (28.1).
- **Not stopped at all (nothing in the prototype refuses them; each is a later SBI):** `adapter-postgrest`, a built `@kaninabe/ui` installed by copy, another browser, the narrow screen. The chrome and guide data of the former `ScreenCatalog`, the table of reach (screens that nobody can reach, operations that no screen offers) and the check of `rules/ui` that would have read it are of a later stage; no declaration is kept for them here.
- **After the session ends or a role is lost, a button is pressed — decided, not run (order 6):** a person with no session who submits an action gets, for every path, the same answer and goes to the sign-in screen; a person who has lost a role gets, for every path, the same refusal text. Next has to be able to give this; the e2e of order 6 checks that the answer is the same for a path that exists and one that does not. If Next cannot, the error page of Next stays (nothing changes in the database) and a known gap says so. Today (ran) the person sees Next's own error page.

chosen: the entry screen declared in `product_roots`, one `authenticated_default` role (the ruling of 2026-12-26); rejected: the first screen by file name, because a person who cannot enter it would be sent there, and a gate without a role, because `P5` stops a screen without a role.
chosen: built JavaScript for every shipped package; rejected: `transpilePackages` in the product, because the product would then have to set it right.
chosen: judgement in a tested package and a generated file that only connects; rejected: the judgement printed into the app, because the unit tests do not reach it.
