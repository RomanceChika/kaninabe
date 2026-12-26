// The entry `./test-data` of `contract`: the declarations of arch/v3/interfaces.md 4.2, with `readonly` added (K1), and the doors for a world and a request.
// `admitWorld` and `admitRequest` read what they are given once, and hand out a frozen copy that says one thing only.
import type { RefusalKind, Stage } from "../plan/index.ts";

export const TESTDATA_VERSION = 1 as const;

export type Scalar = string | number | boolean | null;
export interface WorldRow { readonly aggregate: string; readonly table: string; readonly key: string; readonly values: Readonly<Record<string, Scalar>> } // column name = field name (PS-001)
/** `holder`: has a row, and one claim in it gives the named role. `row_without_claim`: has a row, and no claim in it gives a role. A role without a claim is held by everyone who has a row, and is never named. */
export type ActorPosition = 'holder' | 'row_without_claim' | 'no_row' | 'anonymous';
export interface WorldActor { readonly key: string; readonly position: ActorPosition; readonly role: string | null; readonly row: string | null;        // row = key of the actor's own WorldRow
  readonly userId: string | null; readonly assurance: 'single' | 'multi' }
export interface World { readonly id: string; readonly now: string; readonly rows: readonly WorldRow[]; readonly actors: readonly WorldActor[] } // now: ISO 8601 instant
export interface OperationRequest {
  readonly operation: string; readonly actor: string;
  readonly target: string | null;                 // row key; null for create
  readonly input: Readonly<Record<string, Scalar>>; readonly expected: Readonly<Record<string, string | null>>;
}
export type Answer = { readonly outcome: 'permit' } | { readonly outcome: 'refuse'; readonly kind: RefusalKind; readonly stage: Stage; readonly word: string | null };
export interface OperationCell { readonly id: string; readonly world: string; readonly request: OperationRequest; readonly expected: Answer; readonly tags: readonly string[] } // tags: plan tags this cell witnesses
export interface RlsCell { readonly world: string; readonly actor: string; readonly row: string; readonly visible: boolean; readonly hidden: readonly string[] } // hidden: fields that must read as null
export interface WritableCell { readonly world: string; readonly actor: string; readonly row: string; readonly fields: readonly string[] } // fields the actor may change
export interface Obligation { readonly tag: string; readonly operation: string | null; readonly table: string | null; readonly witness: readonly [cell: string, cell: string] | { readonly unreachable: string } }
export type ConcurrencyForm = 'occ_parent_moves' | 'guard_parent_moves' | 'actor_loses_role' | 'gate_column_moves' | 'deadline_passes_in_wait'
  | 'same_key_twice' | 'delete_then_resend' | 'mutual_edit' | 'cascade_vs_child_update' | 'tail_number_race' | 'ceiling_race' | 'erase_vs_personal_edit'
  | 'inbound_duplicate_concurrent';
export interface ConcurrencyCase { readonly form: ConcurrencyForm; readonly world: string; readonly first: OperationRequest; readonly second: OperationRequest | null; readonly expect: { readonly firstOutcome: Answer; readonly secondOutcome: Answer | null; readonly effects: number } }
export interface ManualDecisionCase { readonly operation: string; readonly decisionFn: string; readonly cells: readonly string[] } // decision-only comparison for runner: manual (R36, F7)
export interface GeneratedCase { readonly tc: string; readonly specIds: readonly string[]; readonly suite: string; readonly title: string } // R14: read by trace checks, emit/ts and emit/docs
export interface OracleData {
  readonly version: typeof TESTDATA_VERSION;
  readonly worlds: readonly World[];
  readonly operations: readonly { readonly id: string; readonly world: string; readonly request: OperationRequest; readonly answer: Answer }[];
  readonly rls: readonly RlsCell[]; readonly writable: readonly WritableCell[];
}
export interface GrantExpectation { readonly object: string; readonly objectKind: 'table' | 'view' | 'function' | 'sequence' | 'schema' | 'database'; readonly role: string; readonly privileges: readonly string[] }
export interface FunctionExpectation { readonly signature: string; readonly security: 'definer' | 'invoker'; readonly searchPath: ''; readonly executors: readonly string[] }
export interface LockExpectation { readonly function: string; readonly cell: string; readonly locks: readonly { readonly table: string; readonly row: string; readonly mode: 'share' | 'update' }[] }
export interface TestData {
  readonly version: typeof TESTDATA_VERSION;
  readonly worlds: readonly World[];
  readonly operations: readonly OperationCell[]; readonly rls: readonly RlsCell[]; readonly writable: readonly WritableCell[];
  readonly obligations: readonly Obligation[]; readonly concurrency: readonly ConcurrencyCase[]; readonly manual: readonly ManualDecisionCase[];
  readonly folded: readonly { readonly operation: string; readonly axis: string; readonly kept: readonly string[] }[];                   // what folding removed, by name
  readonly grants: readonly GrantExpectation[]; readonly functions: readonly FunctionExpectation[]; readonly locks: readonly LockExpectation[];
  readonly cases: readonly GeneratedCase[];
}

// ---- what a world must satisfy ----
export class WorldError extends Error {}
export type ColumnKind = 'uuid' | 'text' | 'integer' | 'decimal' | 'boolean' | 'date' | 'datetime';
export interface ColumnShape { readonly kind: ColumnKind; readonly nullable: boolean; readonly values?: readonly string[]; readonly min?: number; readonly max?: number; readonly maxLength?: number }
type Values = WorldRow['values'];
/** No two rows for which the condition holds have the same values in these columns. A null is equal to nothing. */
export interface UniqueShape { readonly name: string; readonly columns: readonly string[]; readonly where: { readonly source: string; readonly holds: (values: Values) => boolean } | null }
export interface TableShape { readonly table: string; readonly aggregate: string; readonly columns: readonly (readonly [name: string, shape: ColumnShape])[]; readonly uniques: readonly UniqueShape[] }
/** `spec` names the whole spec: two specs that store the same rows and judge them in different ways have different texts here. `claim` is the column of the own row that gives the role when it is true; null: the own row alone gives it. */
export interface WorldShape { readonly spec: string; readonly tables: readonly TableShape[]; readonly actorTable: string | null; readonly roles: readonly { readonly id: string; readonly claim: string | null }[] }
export interface Target { readonly id: string; readonly row: WorldRow | null }

const refused = (what: string, problems: readonly string[]): WorldError => new WorldError(`${what} is refused:\n${problems.join('\n')}`);
const refuseIf = (what: string, problems: readonly string[]): void => {
  if (problems.length > 0) throw refused(what, problems);
};

// ---- the copy: what a JSON text can say, and nothing else ----
const isScalar = (value: unknown): value is Scalar => value === null || typeof value === 'string' || typeof value === 'boolean' || (Number.isFinite(value) && !Object.is(value, -0));
/** A world, its rows, a row, its values: nothing that is handed in goes deeper (a request has two levels), so a value that holds itself is refused too. */
const DEEPEST = 4;

/** Every member is taken once, from the property itself. A getter, a hidden member, a symbol, a hole and an object with a prototype of its own are refused: they would be lost on the way. */
function membersOf(value: object, path: string): readonly (readonly [string, unknown])[] {
  const isList = Array.isArray(value);
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== (isList ? Array.prototype : Object.prototype) && (isList || prototype !== null)) throw new WorldError(`${path} is no plain object`);
  const members = Reflect.ownKeys(value).filter((key) => !(isList && key === 'length')).map((key): readonly [string, unknown] => {
    const own = Reflect.getOwnPropertyDescriptor(value, key);
    if (typeof key !== 'string' || own?.enumerable !== true) throw new WorldError(`${path} has a member ${String(key)} that is no plain value`);
    return [key, own.value]; // of a getter it is undefined, which is refused as any other
  });
  if (isList && (members.length !== value.length || members.some(([key], index) => key !== String(index)))) throw new WorldError(`${path} is a list with holes or with names`);
  return members;
}
function plain(value: unknown, path: string, depth = 1): unknown {
  if (isScalar(value)) return value;
  if (typeof value !== 'object' || value === null) throw new WorldError(`${path} is no value of a JSON text`);
  if (depth > DEEPEST) throw new WorldError(`${path} is nested too deep`);
  const members = membersOf(value, path).map(([key, one]): readonly [string, unknown] => [key, plain(one, `${path}.${key}`, depth + 1)]);
  return Object.freeze(Array.isArray(value) ? members.map(([, one]) => one) : Object.fromEntries(members));
}

// ---- the members: one more, one less and one of another type are refused ----
type Holds = (value: unknown) => boolean;
const isText = (value: unknown): value is string => typeof value === 'string';
const isTextOrNull: Holds = (value) => value === null || isText(value);
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);
const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !isList(value);
const recordOf = (holds: Holds): Holds => (value) => isRecord(value) && Object.values(value).every(holds);
const oneOf = (...words: readonly string[]): Holds => (value) => isText(value) && words.includes(value);

const WORLD = { id: isText, now: isText, rows: isList, actors: isList } satisfies Record<keyof World, Holds>;
const ROW = { aggregate: isText, table: isText, key: isText, values: recordOf(isScalar) } satisfies Record<keyof WorldRow, Holds>;
const ACTOR = {
  key: isText, position: oneOf('holder', 'row_without_claim', 'no_row', 'anonymous'), role: isTextOrNull, row: isTextOrNull, userId: isTextOrNull, assurance: oneOf('single', 'multi'),
} satisfies Record<keyof WorldActor, Holds>;
const REQUEST = { operation: isText, actor: isText, target: isTextOrNull, input: recordOf(isScalar), expected: recordOf(isTextOrNull) } satisfies Record<keyof OperationRequest, Holds>;

function memberProblems(what: string, value: unknown, members: Readonly<Record<string, Holds>>): readonly string[] {
  if (!isRecord(value)) return [`${what} is no object`];
  return [
    ...Object.keys(value).filter((name) => !Object.hasOwn(members, name)).map((name) => `${what} has a member ${name} that nobody reads`),
    ...Object.entries(members).filter(([name, holds]) => !holds(value[name])).map(([name]) => `${name} of ${what} is missing or of another type`),
  ];
}
const listed = (what: string, value: unknown, members: Readonly<Record<string, Holds>>): readonly string[] =>
  isList(value) ? value.flatMap((one, index) => memberProblems(`${what} ${String(index)}`, one, members)) : [];
const worldMembers = (value: unknown): readonly string[] =>
  [...memberProblems('the world', value, WORLD), ...(isRecord(value) ? [...listed('row', value['rows'], ROW), ...listed('actor', value['actors'], ACTOR)] : [])];
const requestMembers = (value: unknown): readonly string[] => memberProblems('the request', value, REQUEST);
const isWorld = (value: unknown): value is World => worldMembers(value).length === 0;
const isRequest = (value: unknown): value is OperationRequest => requestMembers(value).length === 0;

// ---- the values: what PostgreSQL stores without a change, and one text for one instant. What it prints has another form (a date-time) or more zeros (a decimal): who reads back compares the values ----
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/u;
const isUuid = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

const DATE = /^(?!0000)\d{4}-\d{2}-\d{2}$/u;
/** A day of the calendar: `Date` reads 30 February as a day of March, which is written in another way. */
const isDate = (text: string): boolean => DATE.test(text) && !Number.isNaN(Date.parse(text)) && new Date(text).toISOString().startsWith(text);
const DATETIME = /^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.(\d*[1-9]))?Z$/u;
const MICROSECONDS = 6;
const MILLISECONDS = 3;
/** One text for one instant: UTC, no leap second, at most `digits` digits below the second and no zero at their end. */
function isDatetime(text: string, digits: number): boolean {
  const [, day, fraction = ''] = DATETIME.exec(text) ?? [];
  return day !== undefined && isDate(day) && fraction.length <= digits;
}

const DECIMAL = /^(?:0|-?(?=[^0]|0\.\d*[1-9])(?:0|[1-9]\d{0,30}))(?:\.\d{1,30})?$/u;
/** The value is `digits` over ten to the `scale`. Decimals are compared by it, and not as numbers of JavaScript, which are rounded. */
function exactOf(text: string): { readonly digits: bigint; readonly scale: number } {
  const [, sign = '', whole = '', fraction = '', exponent = '0'] = /^(-?)(\d+)(?:\.(\d*))?(?:e([-+]\d+))?$/u.exec(text) ?? [];
  if (whole === '') throw new WorldError(`the limit ${text} is not finite`);
  return { digits: BigInt(`${sign}${whole}${fraction}`), scale: fraction.length - Number(exponent) };
}
function isAtMost(left: string, right: string): boolean {
  const [a, b] = [exactOf(left), exactOf(right)];
  const scale = Math.max(a.scale, b.scale);
  return a.digits * 10n ** BigInt(scale - a.scale) <= b.digits * 10n ** BigInt(scale - b.scale);
}
const isWithin = (text: string, { min, max }: ColumnShape): boolean => (min === undefined || isAtMost(String(min), text)) && (max === undefined || isAtMost(text, String(max)));

const INT4 = 2 ** 31;
const FITS: Readonly<Record<ColumnKind, (value: string, column: ColumnShape) => boolean>> = {
  uuid: isUuid, date: isDate, datetime: (value) => isDatetime(value, MICROSECONDS), decimal: (value, column) => DECIMAL.test(value) && isWithin(value, column),
  // PostgreSQL stores neither a NUL nor half a character, and counts characters, not units of UTF-16.
  text: (value, { values, maxLength = Infinity }) => !/[\p{Surrogate}\0]/u.test(value) && (values?.includes(value) ?? true) && [...value].length <= maxLength,
  integer: () => false, boolean: () => false,
};
function fits(value: string | number | boolean, column: ColumnShape): boolean {
  if (typeof value === 'boolean') return column.kind === 'boolean';
  if (typeof value === 'number') return column.kind === 'integer' && Number.isInteger(value) && value >= -INT4 && value < INT4 && isWithin(String(value), column);
  return FITS[column.kind](value, column);
}

// ---- the rows ----
const twice = (names: readonly string[]): readonly string[] => names.filter((name, index) => names.indexOf(name) !== index);
const valueOf = (row: WorldRow, column: string): Scalar | undefined => (Object.hasOwn(row.values, column) ? row.values[column] : undefined);

function valueProblems(value: Scalar | undefined, name: string, column: ColumnShape): readonly string[] {
  if (value === undefined) return [`${name} is left out; write null when it is empty`]; // the database would fill it, and nobody else would
  if (value === null) return column.nullable ? [] : [`${name} is never null`];
  return fits(value, column) ? [] : [`${JSON.stringify(value)} is not how ${name} is written (${column.kind})`];
}
function rowProblems(row: WorldRow, shape: WorldShape): readonly string[] {
  const table = shape.tables.find((candidate) => candidate.table === row.table);
  if (table === undefined) return [`${row.key}: there is no table ${row.table}`];
  return [
    ...(row.aggregate === table.aggregate ? [] : [`the rows of ${row.table} are of ${table.aggregate}`]),
    ...(isUuid(row.key) ? ['the key of a row is no uuid, so that it is never taken for an id'] : []),
    ...(isUuid(valueOf(row, 'id')) ? [] : ['the id of a row is a uuid']),
    ...Object.keys(row.values).filter((name) => !table.columns.some(([known]) => known === name)).map((name) => `${row.table} has no column ${name}`),
    ...table.columns.flatMap(([name, column]) => valueProblems(valueOf(row, name), name, column)),
  ].map((problem) => `${row.key}: ${problem}`);
}

/** Two texts of one column are equal here exactly when they are for PostgreSQL: a decimal is equal to itself with more zeros. */
const equalText = (value: Scalar | undefined, kind: ColumnKind | undefined): string =>
  kind === 'decimal' && typeof value === 'string' ? value.replace(/\.0*$|(?<=\.\d*[1-9])0+$/u, '') : JSON.stringify(value);
function uniqueProblems(world: World, { table, columns, uniques }: TableShape): readonly string[] {
  return uniques.flatMap(({ name, columns: on, where }) => {
    const rows = world.rows.filter((row) => row.table === table && on.every((column) => valueOf(row, column) !== null) && (where === null || where.holds(row.values)));
    const keyOf = (row: WorldRow): string => JSON.stringify(on.map((column) => equalText(valueOf(row, column), columns.find(([known]) => known === column)?.[1].kind)));
    return twice(rows.map(keyOf)).map((key) => `two rows of ${table} have the same ${on.join(', ')}: ${key} (${name})`);
  });
}

// ---- the actors: who a person is, is said by the rows and by the words of the world, and both say the same ----
type Standing = Pick<WorldActor, 'position' | 'role' | 'row'>;
function standingOf(userId: string | null, world: World, { actorTable, roles }: WorldShape): Standing {
  if (userId === null) return { position: 'anonymous', role: null, row: null };
  const own = world.rows.find((row) => row.table === actorTable && valueOf(row, 'id') === userId);
  if (own === undefined) return { position: 'no_row', role: null, row: null };
  const [claimed, another] = roles.filter(({ claim }) => claim !== null && valueOf(own, claim) === true);
  if (another !== undefined) throw refused(`the world ${world.id}`, [`${own.key}: the row gives more than one role, and an actor names one`]);
  return claimed === undefined ? { position: 'row_without_claim', role: null, row: own.key } : { position: 'holder', role: claimed.id, row: own.key };
}
function actorProblems(actor: WorldActor, world: World, shape: WorldShape): readonly string[] {
  if (actor.userId !== null && !isUuid(actor.userId)) return [`${actor.key}: the user id is no uuid`];
  const standing = standingOf(actor.userId, world, shape);
  return [
    ...(['position', 'role', 'row'] as const).filter((name) => actor[name] !== standing[name]).map((name) => `${actor.key}: by the rows the ${name} is ${String(standing[name])}, not ${String(actor[name])}`),
    ...(actor.userId === null && actor.assurance !== 'single' ? [`${actor.key}: nobody has made sure who an anonymous person is`] : []),
  ];
}

// ---- the doors ----
/** The spec that a world was admitted for. */
const admitted = new WeakMap<World, string>();
const requests = new WeakSet<OperationRequest>();

export function admitWorld(given: World, shape: WorldShape): World {
  const world = plain(given, 'the world');
  if (!isWorld(world)) throw refused('the world', worldMembers(world));
  const what = `the world ${world.id}`;
  refuseIf(what, [
    ...(isDatetime(world.now, MILLISECONDS) ? [] : [`now: ${world.now} is no date-time in UTC with at most three digits below the second`]), // the clock of the runtime counts milliseconds
    ...twice(world.rows.map(({ key }) => key)).map((key) => `two rows have the key ${key}`),
    ...twice(world.actors.map(({ key }) => key)).map((key) => `two actors have the key ${key}`),
    ...world.rows.flatMap((row) => rowProblems(row, shape)),
  ]);
  refuseIf(what, [
    // One id stands for one row, whatever its table is: a test that mixes two tables up is then seen.
    ...twice(world.rows.map((row) => String(valueOf(row, 'id')))).map((id) => `two rows have the id ${id}`),
    ...shape.tables.flatMap((table) => uniqueProblems(world, table)),
    ...world.actors.flatMap((actor) => actorProblems(actor, world, shape)),
  ]);
  admitted.set(world, shape.spec);
  return world;
}
/** Every reader of a world asks this first, with the shape of its own spec. */
export function assertAdmitted(world: World, shape: WorldShape): void {
  const spec = admitted.get(world);
  if (spec === undefined) throw new WorldError(`the world ${world.id} did not come through \`admitWorld\``);
  if (spec !== shape.spec) throw new WorldError(`the world ${world.id} was admitted for another spec`);
}

/** What comes out is what every judge reads from then on; the object that was handed in is not read again. */
export function admitRequest(asked: OperationRequest): OperationRequest {
  if (requests.has(asked)) return asked;
  const request = plain(asked, 'the request');
  if (!isRequest(request)) throw refused('the request', requestMembers(request));
  requests.add(request);
  return request;
}

/** The key of a row of the table, or a uuid that is the id of no row in the world and so stands for a row that does not exist. */
function targetOf(world: World, table: string, target: string | null): Target {
  if (target === null) throw new WorldError('a change of state needs a target');
  const row = world.rows.find(({ key }) => key === target);
  if (row === undefined) {
    if (!isUuid(target)) throw new WorldError(`${target} is neither the key of a row nor a uuid`);
    if (world.rows.some((other) => valueOf(other, 'id') === target)) throw new WorldError(`${target} is the id of a row of the world: name the row by its key`);
    return { id: target, row: null };
  }
  if (row.table !== table) throw new WorldError(`${target} is a row of ${row.table}, and the operation is one of ${table}`);
  return { id: String(valueOf(row, 'id')), row };
}
/** The one state that the person saw, of those that the column may hold. */
function expectedOf({ expected }: OperationRequest, { tables }: WorldShape, table: string, stateColumn: string): string {
  const [seen, ...more] = Object.entries(expected);
  if (seen?.[0] !== stateColumn || more.length > 0) throw new WorldError(`\`expected\` says which ${stateColumn} the person saw, and nothing else`);
  const states = tables.find((candidate) => candidate.table === table)?.columns.find(([name]) => name === stateColumn)?.[1].values;
  const state = states?.find((known) => known === seen[1]);
  if (state === undefined) throw new WorldError(`${stateColumn} of ${table} is never ${String(seen[1])}`);
  return state;
}
/** For a change of state: what the request must have, and nothing that this version would leave unread. */
export function admitTransition(given: { readonly world: World; readonly shape: WorldShape; readonly table: string; readonly stateColumn: string }, request: OperationRequest): { readonly target: Target; readonly expected: string; readonly actor: WorldActor } {
  const { world, shape, table, stateColumn } = given;
  assertAdmitted(world, shape);
  if (!requests.has(request)) throw new WorldError('the request did not come through `admitRequest`');
  const actor = world.actors.find(({ key }) => key === request.actor);
  if (actor === undefined) throw new WorldError(`there is no actor ${request.actor} in the world ${world.id}`);
  if (Object.keys(request.input).length > 0) throw new WorldError('a change of state takes no other input than its target');
  return { target: targetOf(world, table, request.target), expected: expectedOf(request, shape, table, stateColumn), actor };
}

[WorldError, admitWorld, assertAdmitted, admitRequest, admitTransition].forEach((one) => Object.freeze(one));
