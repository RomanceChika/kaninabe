import type { CompareOp, ExprBackend, SemanticCase, Truth, Value, ValueKind } from "./types.ts";

type Types = SemanticCase["types"];
type Valuation = SemanticCase["valuation"];
type Cell = readonly [name: string, value: Value, truth: Truth];

const OPS = { eq: "==", ne: "!=", lt: "<", le: "<=", gt: ">", ge: ">=" } as const satisfies Record<string, CompareOp>;
/** The answer for a value that is below, equal to and above the other one. */
const ANSWER: { readonly [K in CompareOp]: readonly [Truth, Truth, Truth] } = {
  "==": ["false", "true", "false"],
  "!=": ["true", "false", "true"],
  "<": ["true", "false", "false"],
  "<=": ["true", "true", "false"],
  ">": ["false", "false", "true"],
  ">=": ["false", "true", "true"],
};

/** The values of one kind. `equal` is written in another way than `value` where the kind has two ways. */
interface Sample {
  readonly kind: ValueKind;
  readonly values?: readonly string[];
  readonly below: Value;
  readonly value: Value;
  readonly equal: Value;
  readonly above: Value;
  /** No value of the kind. Every back end sees that, also one that is told only `as`: a text where a number is due, and the reverse. */
  readonly wrong: Value;
  /** The literal of `value`, and two others that are not below, equal or above. */
  readonly literals?: readonly [string, string, string];
  readonly isOrdered: boolean;
}
const ID = "00000000-0000-4000-8000-00000000000";
const SAMPLES: readonly Sample[] = [
  { kind: "integer", below: -10, value: 9, equal: 9, above: 10, wrong: "9", literals: ["9", "7", "8"], isOrdered: true },
  { kind: "decimal", below: "-10", value: "9.5", equal: "9.50", above: "10", wrong: "9,5", literals: ["9.500", "7", "8.25"], isOrdered: true },
  { kind: "datetime", below: "2026-12-31T23:59:59Z", value: "2027-01-01T09:00:00+09:00", equal: "2027-01-01T00:00:00Z", above: "2027-01-01T00:00:00.000001Z", wrong: "2027-02-30T00:00:00Z", isOrdered: true },
  { kind: "date", below: "2026-12-31", value: "2027-01-01", equal: "2027-01-01", above: "2027-01-02", wrong: 20270101, isOrdered: true },
  { kind: "text", below: "B", value: "a", equal: "a", above: "aa", wrong: 5, literals: ["'a'", "'x'", "'it''s'"], isOrdered: true },
  { kind: "enum", values: ["lent", "lost", "shelved", "torn"], below: "lent", value: "lost", equal: "lost", above: "shelved", wrong: 5, literals: ["lost", "torn", "torn"], isOrdered: false },
  { kind: "boolean", below: false, value: true, equal: true, above: false, wrong: 1, literals: ["true", "true", "true"], isOrdered: false },
  { kind: "ref", below: `${ID}1`, value: `${ID}2`, equal: `${ID}2`, above: `${ID}3`, wrong: 2, isOrdered: false },
];

const frozen = <T>(value: T): T => {
  if (typeof value === "object" && value !== null) Object.values(value).forEach(frozen);
  return Object.freeze(value);
};
const row = (id: string, source: string, types: Types, valuation: Valuation, expected: Truth, more: Partial<SemanticCase> = {}): SemanticCase =>
  frozen({ id, source, position: "guard", types, valuation, wellTyped: true, expected, ...more });
const typeOf = ({ kind, values }: Pick<Sample, "kind" | "values">): Types[string] => ({ kind, ...(values === undefined ? {} : { values }), nullable: true });

/** A value that is null, not supplied or of another kind makes every comparison unknown. `undefined` is written as a missing key. */
const absent = ({ wrong }: Sample): readonly Cell[] => [["null", null, "unknown"], ["missing", undefined, "unknown"], ["wrong", wrong, "unknown"]];
const given = (key: string, value: Value): Valuation => (value === undefined ? {} : { [key]: value });
const mistyped = (name: string): Partial<SemanticCase> => (name.endsWith("wrong") ? { wellTyped: false } : {});

const comparisons = (sample: Sample): readonly SemanticCase[] =>
  Object.entries(OPS).filter(([, op]) => sample.isOrdered || op === "==" || op === "!=").flatMap(([name, op]) => {
    const [below, equal, above] = ANSWER[op];
    const cells: readonly Cell[] = [["below", sample.below, below], ["equal", sample.equal, equal], ["above", sample.above, above], ...absent(sample)];
    const type = typeOf(sample);
    const id = `compare.${sample.kind}.${name}`;
    const [literal] = sample.literals ?? [];
    return [
      ...(literal === undefined ? [] : cells.map(([cell, value, truth]) => row(`${id}.literal.${cell}`, `x.v ${op} ${literal}`, { "x.v": type }, given("x.v", value), truth, mistyped(cell)))),
      ...cells.map(([cell, value, truth]) => row(`${id}.path.${cell}`, `x.v ${op} y.v`, { "x.v": type, "y.v": type }, { ...given("x.v", value), "y.v": sample.value }, truth, mistyped(cell))),
      ...([["both_null", null, null], ["both_missing", undefined, undefined], ["null_and_missing", null, undefined]] as const).map(([cell, a, b]) => row(`${id}.path.${cell}`, `x.v ${op} y.v`, { "x.v": type, "y.v": type }, { ...given("x.v", a), ...given("y.v", b) }, "unknown")),
      ...absent(sample).map(([cell, value, truth]) => row(`${id}.path.right_${cell}`, `x.v ${op} y.v`, { "x.v": type, "y.v": type }, { "x.v": sample.value, ...given("y.v", value) }, truth, mistyped(cell))),
    ];
  });

const lists = (sample: Sample): readonly SemanticCase[] => {
  if (sample.literals === undefined) return [];
  const [own, other, third] = sample.literals;
  const cells: readonly (readonly [string, string, Value, Truth, Truth])[] = [
    ["first", `[${own}, ${other}]`, sample.equal, "true", "false"],
    ["last", `[${other}, ${third}, ${own}]`, sample.equal, "true", "false"],
    ["none", `[${other}, ${third}]`, sample.below, "false", "true"],
    ...absent(sample).map(([cell, value]) => [cell, `[${own}, ${other}]`, value, "unknown", "unknown"] as const),
  ];
  return cells.flatMap(([cell, list, value, truth, denied]) => [
    row(`in.${sample.kind}.${cell}`, `x.v in ${list}`, { "x.v": typeOf(sample) }, given("x.v", value), truth, mistyped(cell)),
    row(`not_in.${sample.kind}.${cell}`, `x.v not in ${list}`, { "x.v": typeOf(sample) }, given("x.v", value), denied, mistyped(cell)),
  ]);
};

const nullTests = (sample: Pick<Sample, "kind" | "values" | "value">): readonly SemanticCase[] =>
  ([["value", sample.value, "false", "true"], ["null", null, "true", "false"], ["missing", undefined, "true", "false"]] as const).flatMap(([cell, value, truth, denied]) => [
    row(`null.${sample.kind}.${cell}`, "x.v is null", { "x.v": typeOf(sample) }, given("x.v", value), truth, { position: "formal" }),
    row(`not_null.${sample.kind}.${cell}`, "x.v is not null", { "x.v": typeOf(sample) }, given("x.v", value), denied, { position: "formal" }),
  ]);

const SET: Types = { "x.set": { kind: "ref_set", nullable: true }, "y.v": { kind: "ref", nullable: true } };
const sets: readonly SemanticCase[] = ([
  ["held", [`${ID}1`, `${ID}2`, `${ID}3`], `${ID}2`, "true"],
  ["other", [`${ID}1`], `${ID}2`, "false"],
  ["empty", [], `${ID}2`, "false"],
  ["null", null, `${ID}2`, "unknown"],
  ["missing", undefined, `${ID}2`, "unknown"],
  ["ref_null", [`${ID}1`], null, "unknown"],
  ["ref_missing", [`${ID}1`], undefined, "unknown"],
  // PostgreSQL says false to `null = any('{}')`, and a `not` around it grants.
  ["empty_and_ref_null", [], null, "unknown"],
  ["both_null", null, null, "unknown"],
  // A text has parts too, and `includes` finds them.
  ["set_wrong", `${ID}1 ${ID}2`, `${ID}2`, "unknown"],
  ["ref_wrong", [`${ID}1`], 1, "unknown"],
] as const).flatMap(([cell, set, ref, truth]) => {
  const valuation = { ...given("x.set", set), ...given("y.v", ref) };
  const denied = ({ true: "false", false: "true", unknown: "unknown" } as const)[truth];
  return [row(`contains.${cell}`, "x.set contains y.v", SET, valuation, truth, mistyped(cell)), row(`not_contains.${cell}`, "not (x.set contains y.v)", SET, valuation, denied, mistyped(cell))];
});

const FLAGS: Types = { "x.a": { kind: "boolean", nullable: true }, "x.b": { kind: "boolean", nullable: true } };
const flag = (truth: Truth): boolean | null => (truth === "unknown" ? null : truth === "true");
/** The tables of Kleene: left, right, `and`, `or`. */
const KLEENE: readonly (readonly [Truth, Truth, Truth, Truth])[] = [
  ["true", "true", "true", "true"], ["true", "false", "false", "true"], ["true", "unknown", "unknown", "true"],
  ["false", "true", "false", "true"], ["false", "false", "false", "false"], ["false", "unknown", "false", "unknown"],
  ["unknown", "true", "unknown", "true"], ["unknown", "false", "false", "unknown"], ["unknown", "unknown", "unknown", "unknown"],
];
const logic: readonly SemanticCase[] = [
  ...KLEENE.flatMap(([a, b, both, either]) => [
    row(`and.${a}.${b}`, "x.a == true and x.b == true", FLAGS, { "x.a": flag(a), "x.b": flag(b) }, both),
    row(`or.${a}.${b}`, "x.a == true or x.b == true", FLAGS, { "x.a": flag(a), "x.b": flag(b) }, either),
  ]),
  ...([["true", "false"], ["false", "true"], ["unknown", "unknown"]] as const).map(([a, truth]) => row(`not.${a}`, "not (x.a == true)", FLAGS, { "x.a": flag(a) }, truth)),
  row("not.around_or", "not (x.a == true or x.b == true)", FLAGS, { "x.a": false, "x.b": null }, "unknown"),
  row("or.around_and", "x.a == true or (x.a == false and x.b == true)", FLAGS, { "x.a": false, "x.b": true }, "true"),
  row("and.around_or", "(x.a == true or x.b == true) and x.b == false", FLAGS, { "x.a": true, "x.b": true }, "false"),
];

const pair = (id: string, op: CompareOp, [left, a]: readonly [ValueKind, Value], [right, b]: readonly [ValueKind, Value], expected: Truth, more: Partial<SemanticCase> = {}): SemanticCase =>
  row(id, `x.v ${op} y.v`, { "x.v": { kind: left, nullable: true }, "y.v": { kind: right, nullable: true } }, { "x.v": a, "y.v": b }, expected, more);
const NO_TIME: readonly (readonly [string, string])[] = [
  ["second_60", "2026-12-31T23:59:60Z"], ["hour_24", "2026-12-31T24:00:00Z"], ["year_0000", "0000-12-31T00:00:00Z"], ["seven_digits", "2026-12-31T00:00:00.0000001Z"],
  ["no_zone", "2026-12-31T00:00:00"], ["blank", "2026-12-31 00:00:00Z"], ["offset_16", "2026-12-31T00:00:00+16:00"], ["not_leap", "2100-02-29T00:00:00Z"], ["day_only", "2026-12-31"],
];
/** Places where a back end that was written without care has another answer. */
const counterexamples: readonly SemanticCase[] = [
  pair("text.code_point_order", "<", ["text", "\uFF5E"], ["text", "\u{1F600}"], "true"),
  pair("text.prefix_is_below", "<", ["text", "a"], ["text", "a "], "true"),
  pair("text.no_normal_form", "==", ["text", "\u00E9"], ["text", "e\u0301"], "false"),
  pair("text.digits_are_text", "<", ["text", "10"], ["text", "9"], "true"),
  pair("text.empty_is_a_value", "==", ["text", ""], ["text", ""], "true"),
  pair("text.like_a_date_time", "==", ["text", "2027-01-01T09:00:00+09:00"], ["text", "2027-01-01T00:00:00Z"], "false"),
  pair("decimal.beyond_a_double", "<", ["decimal", "0.30000000000000000000000000001"], ["decimal", "0.30000000000000000000000000002"], "true"),
  pair("decimal.negative", "<", ["decimal", "-1.5"], ["decimal", "-1.25"], "true"),
  pair("decimal.over_an_integer", ">", ["decimal", "2.5"], ["integer", 2], "true"),
  pair("integer.zero", "<", ["integer", 0], ["integer", 1], "true"),
  pair("decimal.with_an_integer", "==", ["integer", 2], ["decimal", "2.00"], "true"),
  pair("datetime.microsecond", "<", ["datetime", "2027-01-01T00:00:00.000001Z"], ["datetime", "2027-01-01T00:00:00.000002Z"], "true"),
  pair("datetime.zeros_of_a_fraction", "==", ["datetime", "2027-01-01T00:00:00.5Z"], ["datetime", "2027-01-01T00:00:00.500000Z"], "true"),
  pair("datetime.widest_offset", "==", ["datetime", "2027-01-01T15:59:00+15:59"], ["datetime", "2027-01-01T00:00:00Z"], "true"),
  pair("datetime.offset_behind", "==", ["datetime", "2026-12-31T20:30:00-03:30"], ["datetime", "2027-01-01T00:00:00Z"], "true"),
  pair("datetime.offset_behind_half", "==", ["datetime", "2026-12-31T23:30:00-00:30"], ["datetime", "2027-01-01T00:00:00Z"], "true"),
  pair("datetime.last_of_a_second", "<", ["datetime", "2027-01-01T00:00:00.999999Z"], ["datetime", "2027-01-01T00:00:01Z"], "true"),
  pair("datetime.leap_day", "<", ["datetime", "2028-02-29T00:00:00Z"], ["datetime", "2028-03-01T00:00:00Z"], "true"),
  pair("datetime.before_1970", ">", ["datetime", "1969-12-31T23:59:59.5Z"], ["datetime", "1969-12-31T23:59:59Z"], "true"),
  pair("datetime.first_year", "<", ["datetime", "0001-01-01T00:00:00Z"], ["datetime", "0099-01-01T00:00:00Z"], "true"),
  ...NO_TIME.map(([name, text]) => pair(`datetime.none.${name}`, "!=", ["datetime", text], ["datetime", "2027-01-01T00:00:00Z"], "unknown", { wellTyped: false })),
  row("integer.decimal_literal", "x.v > 1.5", { "x.v": { kind: "integer", nullable: true } }, { "x.v": 2 }, "true"),
  row("integer.in_mixed.other", "x.v in [1, 2.5]", { "x.v": { kind: "integer", nullable: true } }, { "x.v": 2 }, "false"),
  row("integer.in_mixed.first", "x.v in [1, 2.5]", { "x.v": { kind: "integer", nullable: true } }, { "x.v": 1 }, "true"),
  row("decimal.in_mixed.last", "x.v in [1, 2.5]", { "x.v": { kind: "decimal", nullable: true } }, { "x.v": "2.50" }, "true"),
  row("integer.in_with_a_decimal", "x.v in [1.5, 2.0]", { "x.v": { kind: "integer", nullable: true } }, { "x.v": 2 }, "true"),
];

/** What every back end answers. A row that is not `wellTyped` holds a value that a typed store cannot hold. */
export const SEMANTIC_CASES: readonly SemanticCase[] = Object.freeze([...SAMPLES.flatMap((sample) => [...comparisons(sample), ...lists(sample), ...nullTests(sample)]), ...nullTests({ kind: "ref_set", value: [] }), ...sets, ...logic, ...counterexamples]);

export async function runCaseKit(backend: ExprBackend, cases: readonly SemanticCase[]): Promise<{ readonly ran: number; readonly failed: readonly { readonly id: string; readonly got: Truth; readonly expected: Truth }[] }> {
  const failed: { readonly id: string; readonly got: Truth; readonly expected: Truth }[] = [];
  // One after the other: a back end may hold one connection only.
  for (const c of cases) {
    const got = await backend.decide(c);
    if (got !== c.expected) failed.push({ id: c.id, got, expected: c.expected });
  }
  return { ran: cases.length, failed };
}
