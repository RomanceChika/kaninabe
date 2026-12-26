import { describe, expect, it } from "vitest";
import { canFire, evaluateGuard } from "@kaninabe/runtime/engine";
import type { GuardData, GuardEnv, GuardValue, MachineTable } from "@kaninabe/contract/plan";

// D-04a, arch/v3/interfaces.md section 22 `./engine`: the three-valued evaluation of a guard.

type Op = Extract<GuardData, { kind: "compare" }>["op"];
type Outcome = "true" | "false" | "unknown";
type Compare = Extract<GuardData, { kind: "compare" }>;
type In = Extract<GuardData, { kind: "in" }>;

const cmp = (path: string, op: Op, value: string | number): Compare => ({ kind: "compare", path, op, rhs: { kind: "literal", value } });
const cmpPath = (path: string, op: Op, other: string): Compare => ({ kind: "compare", path, op, rhs: { kind: "path", path: other } });
const isIn = (path: string, values: (string | number)[]): In => ({ kind: "in", path, values });
const datetime = (node: Compare | In): GuardData => ({ ...node, as: "datetime" });
const decimal = (node: Compare | In): GuardData => ({ ...node, as: "decimal" });
const has: GuardData = { kind: "contains", path: "book.editor_ids", ref: "actor.id" };
const hasKey = "book.editor_ids contains actor.id";
const valueOf = (guard: GuardData, env: GuardEnv): Outcome => evaluateGuard(guard, env).value;
/** The value of `left op right` with both values in the env. */
const both = (left: GuardValue, op: Op, right: GuardValue): Outcome => valueOf(cmpPath("a", op, "b"), { a: left, b: right });
/** The same compare with `as: 'datetime'`. */
const instants = (left: GuardValue, op: Op, right: GuardValue) => evaluateGuard(datetime(cmpPath("a", op, "b")), { a: left, b: right });

const ops: Op[] = ["==", "!=", "<", "<=", ">", ">="];

// One leaf for each of the three values, over the env `{ yes: "y" }`.
const leaf: Record<Outcome, GuardData> = { true: cmp("yes", "==", "y"), false: cmp("yes", "==", "n"), unknown: cmp("gone", "==", "y") };
const base: GuardEnv = { yes: "y" };

/** `canFire` of the one transition of a table, with the guard. */
const fire = (guard: GuardData, env: GuardEnv = base) => {
  const table: MachineTable = {
    machine: "loan",
    states: ["requested", "lent"],
    initial: "requested",
    final: ["lent"],
    transitions: [{ event: "lend", from: ["requested"], to: "lent", by: ["librarian"], guard, effects: [] }],
  };
  return canFire(table, "lend", { state: "requested", actorRoles: ["librarian"], env });
};

const AND: readonly [Outcome, Outcome, Outcome][] = [
  ["true", "true", "true"], ["true", "false", "false"], ["true", "unknown", "unknown"],
  ["false", "true", "false"], ["false", "false", "false"], ["false", "unknown", "false"],
  ["unknown", "true", "unknown"], ["unknown", "false", "false"], ["unknown", "unknown", "unknown"],
];
const OR: readonly [Outcome, Outcome, Outcome][] = [
  ["true", "true", "true"], ["true", "false", "true"], ["true", "unknown", "true"],
  ["false", "true", "true"], ["false", "false", "false"], ["false", "unknown", "unknown"],
  ["unknown", "true", "true"], ["unknown", "false", "unknown"], ["unknown", "unknown", "unknown"],
];

describe("result shape and Kleene logic", () => {
  it.each(["true", "false"] as const)("RT-020 %s carries no unresolvedPaths, even when a part was unknown", (value) => {
    const kind = value === "true" ? "or" : "and";
    expect(evaluateGuard({ kind, left: leaf[value], right: leaf.unknown }, base)).toStrictEqual({ value });
    expect(evaluateGuard(leaf[value], base)).toStrictEqual({ value });
  });

  it("RT-020 a decided guard has the value and nothing else", () => {
    expect(evaluateGuard(leaf.true, base)).toStrictEqual({ value: "true" });
    expect(evaluateGuard(leaf.false, base)).toStrictEqual({ value: "false" });
  });

  it("RT-020 control: unknown carries unresolvedPaths", () => {
    expect(evaluateGuard(leaf.unknown, base)).toStrictEqual({ value: "unknown", unresolvedPaths: ["gone"] });
  });

  it("RT-021 every combination is that of Kleene, and under not its opposite, with unknown unknown", () => {
    const opposite: Record<Outcome, Outcome> = { true: "false", false: "true", unknown: "unknown" };
    const cases = [...AND.map((row) => ["and", ...row] as const), ...OR.map((row) => ["or", ...row] as const)];
    for (const [kind, left, right, expected] of cases) {
      const operand: GuardData = { kind, left: leaf[left], right: leaf[right] };
      expect([kind, left, right, valueOf(operand, base)]).toStrictEqual([kind, left, right, expected]);
      expect([kind, left, right, valueOf({ kind: "not", operand }, base)]).toStrictEqual([kind, left, right, opposite[expected]]);
      expect(valueOf({ kind: "not", operand: { kind: "not", operand } }, base)).toBe(expected);
    }
  });

  it("RT-021 control: the value that closes the unknown case decides the result", () => {
    expect(valueOf({ kind: "and", left: leaf.unknown, right: leaf.true }, { ...base, gone: "n" })).toBe("false");
    expect(valueOf({ kind: "and", left: leaf.unknown, right: leaf.true }, { ...base, gone: "y" })).toBe("true");
  });
});

describe("compare: missing values and types", () => {
  it("RT-022 no operator decides about a missing value, on either side, with and without as, and canFire does not allow it", () => {
    const day = "2026-01-01T00:00:00Z";
    const envs: GuardEnv[] = [{}, { a: null, b: null }, { a: day }, { a: day, b: null }, { b: day }, { a: null, b: day }];
    for (const op of ops) {
      const plain = cmpPath("a", op, "b");
      for (const node of [plain, datetime(plain)]) {
        for (const env of envs) {
          expect([op, valueOf(node, env)]).toStrictEqual([op, "unknown"]);
          expect([fire(node, env).allowed, fire({ kind: "not", operand: node }, env).allowed]).toStrictEqual([false, false]);
        }
      }
    }
  });

  it("RT-022 a key that is only near the path is not the value, so it lets nobody through", () => {
    const path = "loan.member_id";
    const near = [path.slice(1), path.slice(0, -1), `${path}_x`, `x_${path}`, `${path} `, ` ${path}`, path.toUpperCase(), "\uFF4Coan.member_id", "member_id", `x.${path}`, `${path}.x`, "loan", "loan.memberid"];
    for (const key of near) {
      const env = { [key]: "m-1", "actor.id": "m-1" };
      expect([key, evaluateGuard(cmpPath(path, "==", "actor.id"), env)]).toStrictEqual([key, { value: "unknown", unresolvedPaths: [path] }]);
      expect(fire(cmpPath("actor.id", "==", path), env).allowed).toBe(false);
    }
  });

  it("RT-022 control: with the value present the compare is decided", () => {
    expect(valueOf(cmpPath("a", "==", "b"), { a: "x", b: "x" })).toBe("true");
  });

  it("RT-026 two types are unknown for every operator, on either side and under not", () => {
    const pairs: [GuardValue, GuardValue][] = [["1", 1], ["yes", true], ["true", true], ["", false], [1, true], [0, false]];
    for (const [a, b] of pairs) {
      expect(ops.flatMap((op) => [both(a, op, b), both(b, op, a)]).filter((value) => value !== "unknown")).toStrictEqual([]);
      expect(fire({ kind: "not", operand: cmpPath("a", "==", "b") }, { a, b }).allowed).toBe(false);
    }
  });

  it("RT-026 a list or an object, which the type of the env does not allow, lets nobody through", () => {
    const list: GuardValue = JSON.parse('["m-1"]');
    const record: GuardValue = JSON.parse('{"id":"m-1"}');
    for (const value of [list, record]) {
      for (const other of [value, "m-1", 1, true]) {
        expect(ops.flatMap((op) => [both(value, op, other), both(other, op, value)]).filter((each) => each !== "unknown")).toStrictEqual([]);
      }
      expect([valueOf(isIn("a", ["m-1"]), { a: value }), valueOf(has, { [hasKey]: value })]).toStrictEqual(["unknown", "unknown"]);
    }
  });

  it("RT-026 control: the same pair of one type is decided", () => {
    expect(both(1, "==", 1)).toBe("true");
    expect(both("1", "!=", "1")).toBe("false");
  });
});

describe("the six operators", () => {
  // For a smaller, an equal and a greater left value: ==, !=, <, <=, >, >=.
  const holds = [
    { order: "smaller", expected: [false, true, true, true, false, false] },
    { order: "equal", expected: [true, false, false, true, false, true] },
    { order: "greater", expected: [false, true, false, false, true, true] },
  ] as const;
  const kinds = {
    text: { smaller: ["a", "b"], equal: ["a", "a"], greater: ["b", "a"] },
    number: { smaller: [9, 10], equal: [10, 10], greater: [10, 9] },
    datetime: {
      smaller: ["2026-01-01T09:00:00+09:00", "2026-01-01T00:00:01Z"],
      equal: ["2026-01-01T09:00:00+09:00", "2026-01-01T00:00:00Z"],
      greater: ["2026-01-01T00:00:01Z", "2026-01-01T09:00:00+09:00"],
    },
  } as const;

  /** What the six operators say of the two values, and what `canFire` does with it. */
  const said = (kind: keyof typeof kinds, order: "smaller" | "equal" | "greater"): boolean[] => {
    const [left, right] = kinds[kind][order];
    return ops.map((op) => {
      const node = cmpPath("a", op, "b");
      const guard = kind === "datetime" ? datetime(node) : node;
      const env = { a: left, b: right };
      expect(valueOf(guard, env)).toBe(String(fire(guard, env).allowed));
      return fire(guard, env).allowed;
    });
  };

  it("RT-023 every operator on a smaller, an equal and a greater text", () => {
    for (const { order, expected } of holds) expect(said("text", order)).toStrictEqual(expected);
  });

  it("RT-024 every operator on a smaller, an equal and a greater number", () => {
    for (const { order, expected } of holds) expect(said("number", order)).toStrictEqual(expected);
  });

  it("RT-028 every operator on an earlier, the same and a later instant", () => {
    for (const { order, expected } of holds) expect(said("datetime", order)).toStrictEqual(expected);
  });
});

describe("compare without as: strings and numbers", () => {
  it.each([
    ["loan", "==", "Loan", "false"],
    ["B", "<", "a", "true"],
    ["𐀀", "<", "\uFFFF", "false"],
    ["\uE000", "<", "𐀀", "true"],
    ["a\uFFFF", ">", "a𐀀", "false"],
    ["K", "==", "\u212A", "false"],
    ["", "<", "a", "true"],
    ["loan", "<", "loans", "true"],
    ["loans", "<=", "loan", "false"],
    ["é", "==", "e\u0301", "false"],
    ["loan", "==", "loan ", "false"],
    [" loan", "==", "loan", "false"],
    ["1", "==", "01", "false"],
    ["00000000-0000-4000-8000-000000000001", "==", "00000000-0000-4000-8000-000000000002", "false"],
    ["10", "<", "9", "true"],
    // The texts true and false are plain strings between themselves.
    ["false", "<", "true", "true"],
    ["true", "<=", "false", "false"],
    ["true", ">", "false", "true"],
    ["false", ">=", "true", "false"],
    // Texts that look like dates and date-times are texts.
    ["2026-01-01T00:00:00.1Z", "==", "2026-01-01T00:00:00.10Z", "false"],
    ["2026-01-01T09:00:00+09:00", "==", "2026-01-01T00:00:00Z", "false"],
    ["2026-01-01T09:00:00+09:00", "<", "2026-01-01T00:30:00Z", "false"],
    ["2026-01-01", "==", "2026-01-01T00:00:00Z", "false"],
  ] as const)("RT-023 %j %s %j is %s", (left, op, right, expected) => {
    expect(both(left, op, right)).toBe(expected);
  });

  it("RT-023 reads a literal that looks like a date-time as a text", () => {
    expect(valueOf(cmp("due", "==", "2026-08-01T10:00:00Z"), { due: "2026-08-01T10:00:00.000Z" })).toBe("false");
  });

  it("RT-023 control: the same text is equal, and a changed text is not", () => {
    expect(both("2026-01-01T00:00:00.1Z", "==", "2026-01-01T00:00:00.1Z")).toBe("true");
    expect(both("loan", "==", "loans")).toBe("false");
  });

  it.each([
    [-1, ">", -2, "true"],
    [Number.MAX_SAFE_INTEGER, ">", Number.MAX_SAFE_INTEGER - 1, "true"],
    [Number.MAX_SAFE_INTEGER, "<", Number.MIN_SAFE_INTEGER, "false"],
    [0, "==", -0, "true"],
  ] as const)("RT-024 %d %s %d is %s", (left, op, right, expected) => {
    expect(both(left, op, right)).toBe(expected);
    expect(valueOf(cmp("a", op, right), { a: left })).toBe(expected);
  });

  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1, Number.MIN_SAFE_INTEGER - 1])(
    "RT-024 with %d on either side every operator is unknown",
    (odd) => {
      for (const op of ops) {
        expect(both(odd, op, 1)).toBe("unknown");
        expect(both(1, op, odd)).toBe("unknown");
        expect(both(odd, op, odd)).toBe("unknown");
      }
    },
  );

  it("RT-024 a number that is no safe integer lets nobody through, whatever the operator", () => {
    expect(fire(cmp("a", "!=", 1), { a: Number.NaN })).toMatchObject({ allowed: false, reason: "guard_unknown" });
    expect(fire({ kind: "not", operand: cmp("a", "==", 1) }, { a: 1.5 })).toMatchObject({ allowed: false, reason: "guard_unknown" });
    expect(fire(cmp("a", "!=", 1), { a: 2 }).allowed).toBe(true);
  });

  it("RT-024 control: the number texts are ordered the other way", () => {
    expect(both("2", "<", "10")).toBe("false");
  });
});

describe("compare as datetime", () => {
  it.each([
    ["2026-01-01T00:00:00.1Z", "==", "2026-01-01T00:00:00.10Z", "true"],
    ["2026-01-01T00:00:00Z", "==", "2026-01-01T00:00:00.000Z", "true"],
    ["2026-01-01T00:00:00.120000+00:00", "==", "2026-01-01T00:00:00.12Z", "true"],
    ["2026-01-01T00:00:00.000001Z", ">", "2026-01-01T00:00:00Z", "true"],
    ["2026-01-01T00:00:00.999999Z", "<", "2026-01-01T00:00:01Z", "true"],
    ["2026-01-01T00:00:00-00:30", "==", "2026-01-01T00:30:00Z", "true"],
    ["2026-01-01T00:00:00-00:00", "==", "2026-01-01T00:00:00+00:00", "true"],
    ["2025-12-31T19:30:00-04:30", "==", "2026-01-01T00:00:00Z", "true"],
    // An offset that crosses the day, and instants before 1970.
    ["2026-01-01T00:00:00+15:59", "<", "2025-12-31T08:01:01Z", "true"],
    ["1969-12-31T23:59:59.5Z", "<", "1970-01-01T00:00:00Z", "true"],
    ["1969-12-31T23:59:59.4Z", "<", "1969-12-31T23:59:59.5Z", "true"],
    ["0001-01-01T00:00:00Z", "<", "9999-12-31T23:59:59.999999Z", "true"],
    // Microseconds since 1970 pass 2^53 in the year 2255.
    ["9999-12-31T23:59:59.999998Z", "==", "9999-12-31T23:59:59.999999Z", "false"],
    ["9999-12-31T23:59:59.999998Z", "<", "9999-12-31T23:59:59.999999Z", "true"],
    // Digits below the millisecond count.
    ["2026-01-01T00:00:00.0002Z", "==", "2026-01-01T00:00:00.0001Z", "false"],
    ["2026-01-01T00:00:00.0001Z", "<", "2026-01-01T00:00:00.0002Z", "true"],
    ["2026-01-01T09:00:00.0001+09:00", "==", "2026-01-01T00:00:00.00010Z", "true"],
  ] as const)("RT-028 %s %s %s is %s", (left, op, right, expected) => {
    expect(instants(left, op, right).value).toBe(expected);
  });

  it("RT-028 applies to a literal on the right side", () => {
    expect(valueOf(datetime(cmp("due", "==", "2026-08-01T10:00:00Z")), { due: "2026-08-01T10:00:00.000Z" })).toBe("true");
  });

  it("RT-028 control: without as the same texts are not equal", () => {
    expect(both("2026-01-01T09:00:00+09:00", "==", "2026-01-01T00:00:00Z")).toBe("false");
    expect(valueOf(cmp("due", "==", "2026-08-01T10:00:00Z"), { due: "2026-08-01T10:00:00.000Z" })).toBe("false");
  });

  const time = "2026-01-02T00:00:00Z";
  const unknown = { value: "unknown", unresolvedPaths: [] };
  const operands: GuardValue[] = ["2026-01-01", "new year", 1, true];
  const pairs = ops.flatMap((op) =>
    operands.flatMap((other) => [
      { left: other, op, right: time },
      { left: time, op, right: other },
    ]),
  );

  it.each(pairs)("RT-029 $left $op $right is unknown, with no unresolved path", ({ left, op, right }) => {
    expect(instants(left, op, right)).toStrictEqual(unknown);
  });

  it.each(["2026-01-01", "new year", 1, true] as const)("RT-029 is unknown when both values are %j", (value) => {
    expect(instants(value, "==", value)).toStrictEqual(unknown);
  });

  const outside = [
    "2026-01-01T00:00:00.1234567Z", "2026-01-01T00:00:00.Z", "2026-01-01T00:00:60Z", "2026-01-01T00:60:00Z", "2026-01-01T24:00:00Z",
    "2026-02-30T00:00:00Z", "2100-02-29T00:00:00Z", "2026-13-01T00:00:00Z", "2026-00-10T00:00:00Z", "2026-04-31T00:00:00Z", "2026-01-00T00:00:00Z",
    "0000-01-01T00:00:00Z", "12027-01-01T00:00:00Z", "+002026-01-01T00:00:00Z", "2026-01-01T00:00:00", "2026-01-01T00:00Z", "2026-01-01 00:00:00Z",
    "2026-01-01t00:00:00Z", "2026-01-01T00:00:00z", "2026-01-01T00:00:00+0900", "2026-01-01T00:00:00+09", "2026-01-01T00:00:00+9:00", "2026-01-01T00:00:00+09:00:00", "2026-01-01T00:00:00+16:00", "2026-01-01T00:00:00-16:00",
    "2026-01-01T00:00:00+09:60", "2026-01-01T00:00:00Z\n", " 2026-01-01T00:00:00Z", "2026-01-01T00:00:00,5Z", "２026-01-01T00:00:00Z", "",
  ];

  it.each(outside)("RT-029 %j is outside the closed form, on either side and under not", (text) => {
    for (const op of ops) {
      expect(instants(text, op, time)).toStrictEqual(unknown);
      expect(instants(time, op, text)).toStrictEqual(unknown);
    }
    expect(fire({ kind: "not", operand: datetime(cmp("due", "==", time)) }, { due: text }).allowed).toBe(false);
  });

  it("RT-029 control: the values beside those limits are read", () => {
    const inside = [
      "2026-01-01T00:00:00.123456Z", "2026-01-01T23:59:59Z", "2026-02-28T00:00:00Z", "2024-02-29T00:00:00Z", "2000-02-29T00:00:00Z",
      "2026-12-31T00:00:00Z", "0001-01-01T00:00:00Z", "9999-12-31T23:59:59Z", "2026-01-01T00:00:00+15:59", "2026-01-01T00:00:00-15:59",
    ];
    expect(inside.map((text) => instants(text, "==", text).value)).toStrictEqual(inside.map(() => "true"));
  });

  it("RT-029 is unknown with a literal on the right side, and under not", () => {
    expect(evaluateGuard(datetime(cmp("due", "<", time)), { due: "2026-01-01" })).toStrictEqual(unknown);
    expect(evaluateGuard(datetime(cmp("due", "<", "new year")), { due: time })).toStrictEqual(unknown);
    expect(evaluateGuard({ kind: "not", operand: datetime(cmp("due", "==", time)) }, { due: "2026-01-01" })).toStrictEqual(unknown);
  });

  it("RT-029 control: two date-times are decided", () => {
    expect(instants("2026-01-01T00:00:00Z", "<", time)).toStrictEqual({ value: "true" });
    expect(instants("2026-01-01T00:00:00Z", "==", time)).toStrictEqual({ value: "false" });
  });
});

describe("in as datetime", () => {
  const due = ["2026-01-01T00:00:00.10Z", "2026-02-01T00:00:00Z"];
  const inDue = (value: GuardValue, values: (string | number)[] = due) => evaluateGuard(datetime(isIn("a", values)), { a: value });

  it.each([
    { value: "2026-01-01T00:00:00.1Z", expected: "true" },
    { value: "2026-02-01T09:00:00+09:00", expected: "true" },
    { value: "2026-01-01T00:00:00.1001Z", expected: "false" },
    { value: "2026-03-01T00:00:00Z", expected: "false" },
  ])("RT-030 $value is $expected", ({ value, expected }) => {
    expect(inDue(value)).toStrictEqual({ value: expected });
  });

  it.each([
    { title: "a date value", value: "2026-02-01", values: due },
    { title: "a text value that is a candidate", value: "new year", values: ["new year"] },
    { title: "a number value that is a candidate", value: 1, values: [1] },
    { title: "a boolean value", value: true, values: due },
    { title: "a date candidate and no match", value: "2026-03-01T00:00:00Z", values: ["2026-03-01", "2026-02-01T00:00:00Z"] },
    { title: "a number candidate and no match", value: "2026-03-01T00:00:00Z", values: ["2026-02-01T00:00:00Z", 1] },
  ])("RT-030 is unknown for $title", ({ value, values }) => {
    expect(inDue(value, values)).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
  });

  it("RT-030 is unknown for an empty candidate list, also under not, and canFire does not allow it", () => {
    const empty = datetime(isIn("a", []));
    const env = { a: "2026-02-01T00:00:00Z" };
    expect(evaluateGuard(empty, env)).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
    expect(valueOf({ kind: "not", operand: empty }, env)).toBe("unknown");
    expect(fire({ kind: "not", operand: empty }, env).allowed).toBe(false);
  });

  it("RT-030 control: with one matching candidate it is true", () => {
    expect(inDue("2026-02-01T00:00:00Z", ["2026-02-01T00:00:00Z"])).toStrictEqual({ value: "true" });
  });

  it.each([[["2026-02-01T00:00:00Z", "2026-03-01"]], [["2026-03-01", "2026-02-01T00:00:00Z"]]])("RT-030 a match beside an unknown candidate is true: %j", (values) => {
    expect(inDue("2026-02-01T00:00:00Z", values)).toStrictEqual({ value: "true" });
  });

  it("RT-030 lists a missing value", () => {
    expect(evaluateGuard(isIn("a", []), {})).toStrictEqual({ value: "unknown", unresolvedPaths: ["a"] });
    expect(evaluateGuard(datetime(isIn("a", due)), {})).toStrictEqual({ value: "unknown", unresolvedPaths: ["a"] });
  });

  it("RT-030 control: without as the same instant in another text is not in the list", () => {
    expect(valueOf(isIn("a", due), { a: "2026-01-01T00:00:00.1Z" })).toBe("false");
  });
});

describe("as decimal", () => {
  const env: GuardEnv = { a: "1.5", b: "1.5", n: 2, t: true };
  /** `plain` is the value of the same node without `as`. */
  const nodes: { title: string; node: Compare | In; plain: Outcome }[] = [
    { title: "== of the same text", node: cmp("a", "==", "1.5"), plain: "true" },
    { title: "!= of the same text", node: cmp("a", "!=", "1.5"), plain: "false" },
    { title: "<= of the same text", node: cmp("a", "<=", "1.5"), plain: "true" },
    { title: "== of two paths", node: cmpPath("a", "==", "b"), plain: "true" },
    { title: "== of an integer and its text", node: cmp("n", "==", "2"), plain: "unknown" },
    { title: "== of two numbers", node: cmp("n", "==", 2), plain: "true" },
    { title: "in of the same text", node: isIn("a", ["1.5"]), plain: "true" },
    { title: "== of a boolean and its word", node: cmp("t", "==", "true"), plain: "true" },
    { title: "in without a candidate", node: isIn("a", []), plain: "unknown" },
    { title: "in without the text", node: isIn("a", ["3"]), plain: "false" },
  ];
  const f = cmp("a", "==", "other");

  it("RT-035 no operator compares two decimals, equal or not", () => {
    for (const op of ops) {
      for (const value of ["1.5", "10", "9"]) expect([op, value, valueOf(decimal(cmp("a", op, value)), env)]).toStrictEqual([op, value, "unknown"]);
    }
  });

  it.each(nodes)("RT-035 $title is unknown, also under not and beside false, and canFire does not allow it", ({ node }) => {
    const odd = decimal(node);
    const guards: GuardData[] = [odd, { kind: "not", operand: odd }, { kind: "or", left: f, right: odd }, { kind: "or", left: odd, right: f }];
    for (const guard of guards) {
      expect(evaluateGuard(guard, env)).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
      expect(fire(guard, env)).toStrictEqual({ allowed: false, reason: "guard_unknown", stage: "guard", detail: { unresolvedPaths: [] } });
    }
  });

  it("RT-035 lists only the keys that have no value", () => {
    const guard: GuardData = { kind: "and", left: decimal(cmpPath("a", "==", "gone")), right: decimal(isIn("away", ["1"])) };
    expect(evaluateGuard(guard, env)).toStrictEqual({ value: "unknown", unresolvedPaths: ["gone", "away"] });
  });

  it("RT-035 leaves Kleene logic to decide beside it", () => {
    const odd = decimal(cmp("a", "==", "1.5"));
    expect(valueOf({ kind: "or", left: odd, right: cmp("a", "==", "1.5") }, env)).toBe("true");
    expect(valueOf({ kind: "and", left: odd, right: f }, env)).toBe("false");
  });

  it("RT-035 control: datetime, the other kind, is compared", () => {
    expect(valueOf(datetime(cmpPath("t", "==", "t")), { t: "2026-01-01T00:00:00Z" })).toBe("true");
  });

  it.each(nodes)("RT-035 control: $title without as is $plain", ({ node, plain }) => {
    expect(valueOf(node, env)).toBe(plain);
  });
});

describe("compare: booleans and paths", () => {
  it.each([
    [true, "==", true, "true"],
    [true, "==", false, "false"],
    [true, "!=", false, "true"],
    [true, "==", "true", "unknown"],
    ["true", "!=", false, "unknown"],
    [true, "==", 1, "unknown"],
    [0, "!=", false, "unknown"],
    [false, "<", true, "unknown"],
    [true, "<=", "true", "unknown"],
    [true, ">", false, "unknown"],
    [true, ">=", true, "unknown"],
  ] as const)("RT-025 %j %s %j is %s", (left, op, right, expected) => {
    expect(both(left, op, right)).toBe(expected);
  });

  it.each([
    [true, "==", "true", "true"],
    [true, "!=", "true", "false"],
    [false, "==", "true", "false"],
    [false, "!=", "true", "true"],
    [true, "==", "false", "false"],
    [false, "==", "false", "true"],
    [true, "!=", "TRUE", "unknown"],
    [true, "!=", "yes", "unknown"],
    [true, "!=", "", "unknown"],
    [true, "!=", 0, "unknown"],
    [true, "==", 1, "unknown"],
    [false, "==", 0, "unknown"],
    [true, "<", "true", "unknown"],
    [false, "<=", "false", "unknown"],
  ] as const)("RT-025 %j %s the literal %j is %s", (value, op, literal, expected) => {
    expect(valueOf(cmp("a", op, literal), { a: value })).toBe(expected);
  });

  it("RT-025 reads the words true and false beside a boolean only as a literal", () => {
    expect(valueOf(cmp("a", "!=", "true"), { a: false })).toBe("true");
    expect(valueOf(cmpPath("a", "!=", "b"), { a: false, b: "true" })).toBe("unknown");
    expect(fire(cmpPath("a", "!=", "b"), { a: false, b: "true" })).toMatchObject({ allowed: false, reason: "guard_unknown" });
  });

  it("RT-025 control: beside a text the words stay texts, so a text in a boolean column has to be refused where it is read", () => {
    expect(valueOf(cmp("a", "!=", "true"), { a: "yes" })).toBe("true");
    expect(valueOf(cmp("a", "==", "true"), { a: "true" })).toBe("true");
  });

  it.each([
    { left: "m-1", right: "m-1", expected: "true" },
    { left: "m-1", right: "m-2", expected: "false" },
    { left: "m-1", right: 1, expected: "unknown" },
  ] as const)("RT-027 reads the right path: $left and $right is $expected", ({ left, right, expected }) => {
    expect(valueOf(cmpPath("loan.member_id", "==", "actor.id"), { "loan.member_id": left, "actor.id": right })).toBe(expected);
  });

  it("RT-027 follows the as of the node", () => {
    const env: GuardEnv = { "loan.due": "2026-01-01T09:00:00+09:00", now: "2026-01-01T00:00:00Z" };
    expect(valueOf(datetime(cmpPath("loan.due", "==", "now")), env)).toBe("true");
    expect(valueOf(cmpPath("loan.due", "==", "now"), env)).toBe("false");
  });

  it("RT-027 control: a literal with the name of the path is not the path's value", () => {
    expect(valueOf(cmp("loan.member_id", "==", "actor.id"), { "loan.member_id": "m-1", "actor.id": "m-1" })).toBe("false");
  });
});

describe("in and contains", () => {
  it.each([
    { title: "a candidate", values: ["lent", "lost"], value: "lost", expected: "true" },
    { title: "no candidate", values: ["lent", "lost"], value: "returned", expected: "false" },
    { title: "a number candidate", values: [1, 2], value: 2, expected: "true" },
    { title: "no match and one candidate of another type", values: [1, "lent"], value: "lost", expected: "unknown" },
    { title: "no candidate of its type", values: ["1", "2"], value: 1, expected: "unknown" },
    { title: "an empty list", values: [], value: "lent", expected: "unknown" },
    { title: "a match beside a candidate of another type", values: [1, "lost"], value: "lost", expected: "true" },
    { title: "the literal of a boolean", values: ["true"], value: true, expected: "true" },
    { title: "the literal of the other boolean", values: ["true"], value: false, expected: "false" },
    { title: "a number that is no safe integer", values: [1, 1.5], value: 1.5, expected: "unknown" },
    { title: "a null value", values: ["lent"], value: null, expected: "unknown" },
    { title: "the empty text as the value", values: ["", "lent"], value: "", expected: "true" },
    { title: "the empty text as a candidate only", values: ["", "lost"], value: "lent", expected: "false" },
  ] as const)("RT-030 in with $title is $expected", ({ values, value, expected }) => {
    expect(valueOf(isIn("a", [...values]), { a: value })).toBe(expected);
  });

  it("RT-030 in without a candidate is unknown under not as well: a false there would let everybody through", () => {
    const guard: GuardData = { kind: "not", operand: isIn("a", []) };
    expect(fire(guard, { a: "lent" })).toMatchObject({ allowed: false, reason: "guard_unknown" });
    expect(fire({ kind: "not", operand: isIn("a", ["lost"]) }, { a: "lent" }).allowed).toBe(true);
  });

  it("RT-030 in gives what == with each candidate joined by or gives", () => {
    const env: GuardEnv[] = ["x", "true", 1, 1.5, true, false, null].map((a) => ({ a }));
    const lists = [["x"], ["true"], [1], ["y", 1], [1, "x", "true"], [1.5, "false"]];
    for (const each of env) {
      for (const values of lists) {
        const joined = values.map((value): GuardData => cmp("a", "==", value)).reduce((left, right) => ({ kind: "or", left, right }));
        expect(valueOf(isIn("a", values), each)).toBe(valueOf(joined, each));
      }
    }
  });

  it("RT-030 control: without the value in the env the result is unknown", () => {
    expect(valueOf(isIn("a", ["lent"]), { a: "lent" })).toBe("true");
    expect(valueOf(isIn("a", ["lent"]), {})).toBe("unknown");
  });

  it.each([
    { env: { [hasKey]: true }, expected: "true" },
    { env: { [hasKey]: false }, expected: "false" },
    { env: {}, expected: "unknown" },
    { env: { [hasKey]: null }, expected: "unknown" },
    { env: { [hasKey]: "true" }, expected: "unknown" },
    { env: { [hasKey]: 1 }, expected: "unknown" },
    { env: { "book.editor_ids": "m-1", "actor.id": "m-1" }, expected: "unknown" },
  ] as const)("RT-031 contains over $env is $expected", ({ env, expected }) => {
    expect(valueOf(has, env)).toBe(expected);
  });

  it("RT-031 the key has both the path and the ref of the node", () => {
    const env = { [hasKey]: true, "book.editor_ids contains loan.member_id": false, "shelf.editor_ids contains actor.id": false };
    expect(valueOf({ kind: "contains", path: "book.editor_ids", ref: "loan.member_id" }, env)).toBe("false");
    expect(valueOf({ kind: "contains", path: "shelf.editor_ids", ref: "actor.id" }, env)).toBe("false");
  });

  it("RT-031 contains without its key lets nobody through, under not as well", () => {
    expect(fire({ kind: "not", operand: has }, {})).toMatchObject({ allowed: false, reason: "guard_unknown" });
  });

  it("RT-031 control: with the key the value decides", () => {
    expect(fire({ kind: "not", operand: has }, { [hasKey]: false }).allowed).toBe(true);
    expect(fire({ kind: "not", operand: has }, { [hasKey]: true }).allowed).toBe(false);
  });

  it.each(["actor.id contains book.editor_ids", "book.editor_ids", "actor.id", "BOOK.editor_ids contains actor.id", "book.editor_ids  contains actor.id", "book.editor_ids.contains.actor.id", "book.editor_ids contains  actor.id"])(
    "RT-031 control: the key %j is not the key of contains",
    (key) => {
      expect(valueOf(has, { [key]: true })).toBe("unknown");
    },
  );
});

describe("unresolvedPaths", () => {
  const all: GuardData = {
    kind: "and",
    left: { kind: "or", left: cmpPath("z", "==", "y"), right: { kind: "not", operand: isIn("x", ["a"]) } },
    right: { kind: "and", left: has, right: { kind: "or", left: cmp("z", "==", "a"), right: cmp("w", "==", "a") } },
  };
  const paths = (guard: GuardData, env: GuardEnv): unknown => evaluateGuard(guard, env);

  it.each([
    { title: "every key missing", env: {}, expected: ["z", "y", "x", hasKey, "w"] },
    { title: "some keys present", env: { y: "a", x: null }, expected: ["z", "x", hasKey, "w"] },
  ])("RT-032 lists, with $title, the missing keys in guard order, each once", ({ env, expected }) => {
    expect(paths(all, env)).toStrictEqual({ value: "unknown", unresolvedPaths: expected });
  });

  it("RT-032 lists a missing key of a part that another part has decided", () => {
    const guard: GuardData = { kind: "and", left: { kind: "or", left: leaf.true, right: cmp("p", "==", "a") }, right: cmp("q", "==", "a") };
    expect(paths(guard, base)).toStrictEqual({ value: "unknown", unresolvedPaths: ["p", "q"] });
  });

  it("RT-032 control: with all keys present and a type that does not fit, the list is empty", () => {
    const env = { z: false, y: "", x: "a", w: 0, [hasKey]: "m-1" };
    expect(paths(all, env)).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
  });
});

describe("own properties of the env", () => {
  it.each(["constructor", "toString", "__proto__", "hasOwnProperty"])("RT-033 reads %s as missing when it is only inherited", (name) => {
    expect(evaluateGuard(cmp(name, "!=", "x"), {})).toStrictEqual({ value: "unknown", unresolvedPaths: [name] });
  });

  it("RT-033 does not read a value of the prototype", () => {
    const env: GuardEnv = Object.create({ a: "x", [hasKey]: true });
    expect(evaluateGuard(cmp("a", "==", "x"), env)).toStrictEqual({ value: "unknown", unresolvedPaths: ["a"] });
    expect(evaluateGuard(isIn("a", ["x"]), env)).toStrictEqual({ value: "unknown", unresolvedPaths: ["a"] });
    expect(evaluateGuard(has, env)).toStrictEqual({ value: "unknown", unresolvedPaths: [hasKey] });
    expect(evaluateGuard(cmpPath("b", "==", "a"), env)).toStrictEqual({ value: "unknown", unresolvedPaths: ["b", "a"] });
  });

  it("RT-033 control: the same values as own properties are read", () => {
    expect(valueOf(cmp("a", "==", "x"), { ...Object.create({}), a: "x" })).toBe("true");
  });

  it.each(["constructor", "__proto__"])("RT-033 control: an own property named %s is a value", (name) => {
    const env: GuardEnv = JSON.parse(`{${JSON.stringify(name)}:"x"}`);
    expect(valueOf(cmp(name, "==", "x"), env)).toBe("true");
  });
});

describe("a node of an unknown kind", () => {
  // JSON.parse gives the run-time value that the type does not allow.
  const odd: GuardData = JSON.parse('{"kind":"xor","path":"yes","values":["y"],"ref":"y"}');
  // The same shapes with any node in the place of the unknown one.
  const shapes: { title: string; guard: (node: GuardData) => GuardData; known: GuardData; value: Outcome }[] = [
    { title: "alone", guard: (node) => node, known: leaf.true, value: "true" },
    { title: "under not", guard: (node) => ({ kind: "not", operand: node }), known: leaf.true, value: "false" },
    { title: "or true", guard: (node) => ({ kind: "or", left: node, right: leaf.true }), known: leaf.true, value: "true" },
    { title: "true or", guard: (node) => ({ kind: "or", left: leaf.true, right: node }), known: leaf.true, value: "true" },
    { title: "and false", guard: (node) => ({ kind: "and", left: node, right: leaf.false }), known: leaf.true, value: "false" },
    { title: "false and", guard: (node) => ({ kind: "and", left: leaf.false, right: node }), known: leaf.true, value: "false" },
    {
      title: "deep under a part that is already decided",
      guard: (node) => ({ kind: "or", left: leaf.true, right: { kind: "and", left: leaf.false, right: { kind: "not", operand: node } } }),
      known: leaf.true,
      value: "true",
    },
  ];

  it.each(shapes)("RT-034 is unknown $title, and canFire does not allow it", ({ guard }) => {
    expect(valueOf(guard(odd), base)).toBe("unknown");
    expect(fire(guard(odd))).toMatchObject({ allowed: false, reason: "guard_unknown", stage: "guard" });
  });

  // An unknown node with a `path` that the env does not have.
  const stray: GuardData = JSON.parse('{"kind":"xor","path":"stray","values":["y"],"ref":"y"}');

  it("RT-034 lists the missing keys of the known nodes, and none of the unknown node", () => {
    expect(evaluateGuard({ kind: "and", left: stray, right: leaf.unknown }, base)).toStrictEqual({ value: "unknown", unresolvedPaths: ["gone"] });
  });

  it("RT-034 gives an empty list for a guard that is only an unknown node", () => {
    expect(evaluateGuard(stray, base)).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
  });

  it("RT-034 control: a known node with that path is listed", () => {
    expect(evaluateGuard({ kind: "and", left: cmp("stray", "==", "y"), right: leaf.unknown }, base)).toStrictEqual({
      value: "unknown",
      unresolvedPaths: ["stray", "gone"],
    });
  });

  it.each(shapes)("RT-034 control: with a known node $title the guard is $value", ({ guard, known, value }) => {
    expect(valueOf(guard(known), base)).toBe(value);
    expect(fire(guard(known)).allowed).toBe(value === "true");
  });
});

describe("a guard whose form is broken", () => {
  const broken = [
    "null", "{}", '{"kind":"toString"}', '{"kind":"constructor"}', '{"path":"yes","op":"==","rhs":{"kind":"literal","value":"y"}}',
    '{"kind":"compare","path":"yes","op":"=="}', '{"kind":"compare","path":"yes","op":"==","rhs":null}', '{"kind":"compare","path":"yes","op":"==","rhs":{"kind":"literal"}}',
    '{"kind":"compare","path":"yes","op":"!=","rhs":{"kind":"literal","value":null}}', '{"kind":"in","path":"yes"}', '{"kind":"in","path":"yes","values":[null]}',
    '{"kind":"not"}', '{"kind":"not","operand":null}', '{"kind":"and","left":{"kind":"in","path":"yes","values":["y"]}}', '{"kind":"or","left":null,"right":null}',
    '{"kind":"compare","op":"==","rhs":{"kind":"literal","value":"y"}}', '{"kind":"compare","path":"yes","op":"!=","rhs":{"kind":"path"}}', '{"kind":"compare","path":"yes","rhs":{"kind":"literal","value":"y"}}',
    '{"kind":"in","values":["y"]}', '{"kind":"in","path":"yes","values":"y"}', '{"kind":"contains","path":"yes"}', '{"kind":"contains","ref":"yes"}',
  ];
  /** Whether `canFire` allows it. An error allows nothing. */
  const allows = (guard: GuardData): boolean => {
    try {
      return fire(guard).allowed;
    } catch {
      return false;
    }
  };

  it("RT-037 is never allowed, under not as well", () => {
    for (const text of broken) {
      const guard: GuardData = JSON.parse(text);
      expect([text, allows(guard), allows({ kind: "not", operand: guard })]).toStrictEqual([text, false, false]);
    }
  });

  it("RT-037 control: the whole node is allowed", () => {
    expect(allows(leaf.true)).toBe(true);
    expect(allows({ kind: "not", operand: leaf.false })).toBe(true);
  });
});

describe("a compare that this version cannot read", () => {
  const odd = [
    { title: "an unknown operator", text: '{"kind":"compare","path":"yes","op":"like","rhs":{"kind":"literal","value":"y"}}' },
    { title: "an operator that is a name of every object", text: '{"kind":"compare","path":"yes","op":"toString","rhs":{"kind":"literal","value":"y"}}' },
    { title: "an unknown right side", text: '{"kind":"compare","path":"yes","op":"==","rhs":{"kind":"actor","path":"yes","value":"y"}}' },
  ];

  it.each(odd)("RT-034 $title makes the whole guard unknown, and canFire does not allow it", ({ text }) => {
    const node: GuardData = JSON.parse(text);
    const guards: GuardData[] = [node, { kind: "not", operand: node }, { kind: "or", left: leaf.true, right: node }];
    for (const guard of guards) expect(fire(guard)).toStrictEqual({ allowed: false, reason: "guard_unknown", stage: "guard", detail: { unresolvedPaths: [] } });
  });

  it.each([
    '{"kind":"compare","path":"stray","op":"like","rhs":{"kind":"literal","value":"y"}}',
    '{"kind":"compare","path":"stray","op":"==","rhs":{"kind":"actor","path":"gone"}}',
  ])("RT-034 lists no key of %s", (text) => {
    expect(evaluateGuard(JSON.parse(text), {})).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
  });
});

describe("a node with an unknown as", () => {
  // JSON.parse gives the run-time values that the type does not allow. Each node would be true or false without its `as`.
  const node = (text: string): GuardData => JSON.parse(text);
  const literal = '"kind":"compare","path":"yes","op":"==","rhs":{"kind":"literal","value":"y"}';
  const odd = [
    { title: "a compare", guard: node(`{${literal},"as":"date"}`) },
    { title: "a compare whose as differs in case only", guard: node(`{${literal},"as":"DATETIME"}`) },
    { title: "a compare with an empty as", guard: node(`{${literal},"as":""}`) },
    { title: "a compare with a null as", guard: node(`{${literal},"as":null}`) },
    { title: "an in", guard: node('{"kind":"in","path":"yes","values":["y"],"as":"number"}') },
    { title: "a contains", guard: node(`{"kind":"contains","path":"book.editor_ids","ref":"actor.id","as":"text"}`) },
    { title: "a not", guard: node(`{"kind":"not","operand":{${literal}},"as":"text"}`) },
    { title: "an or", guard: node(`{"kind":"or","left":{${literal}},"right":{${literal}},"as":"text"}`) },
    { title: "a compare whose as is a name of every object", guard: node(`{${literal},"as":"toString"}`) },
    { title: "an and", guard: node(`{"kind":"and","left":{${literal}},"right":{${literal}},"as":"text"}`) },
  ];
  const env: GuardEnv = { ...base, [hasKey]: true };

  it.each(odd)("RT-036 makes the whole guard unknown on $title, and canFire does not allow it", ({ guard }) => {
    const guards: GuardData[] = [
      guard,
      { kind: "not", operand: guard },
      { kind: "or", left: leaf.true, right: guard },
      { kind: "and", left: leaf.false, right: guard },
    ];
    for (const each of guards) {
      expect(evaluateGuard(each, env)).toStrictEqual({ value: "unknown", unresolvedPaths: [] });
      expect(fire(each, env)).toMatchObject({ allowed: false, reason: "guard_unknown", stage: "guard" });
    }
  });

  it("RT-036 lists no key of the node with the unknown as", () => {
    const stray = node('{"kind":"compare","path":"stray","op":"==","rhs":{"kind":"literal","value":"y"},"as":"date"}');
    expect(evaluateGuard({ kind: "and", left: stray, right: leaf.unknown }, base)).toStrictEqual({ value: "unknown", unresolvedPaths: ["gone"] });
  });

  it("RT-036 control: the same node without as is decided", () => {
    expect(valueOf(node(`{${literal}}`), env)).toBe("true");
    expect(fire(node(`{${literal}}`), env).allowed).toBe(true);
  });
});
