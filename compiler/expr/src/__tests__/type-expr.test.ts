import { describe, expect, it } from "vitest";
import { pathsOf, POSITIONS, printExpr, typeExpr } from "@kaninabe/expr";
import type { PathType, PositionName, TypeEnv, ValueKind } from "@kaninabe/expr";
import { codesOf, problemsOf, typed } from "./library.ts";

// A-08c, arch/v3/interfaces.md 6: what an expression may say, by the kinds of its paths and by where it stands (XP-009 to XP-013).

describe("XP-009 every path has a type", () => {
  it("XP-009 a path carries its segments, its key and what the environment said", () => {
    const expr = typed("pages > loan.pages and actor.id == book.shelf", "when");
    expect(expr).toMatchObject({ source: "pages > loan.pages and actor.id == book.shelf", position: "when" });
    expect(pathsOf(expr).map(({ segments, key, type }) => [segments, key, type.kind, type.resolved])).toStrictEqual([
      [["pages"], "pages", "integer", "book.pages"], [["loan", "pages"], "loan.pages", "integer", "loan.pages"],
      [["actor", "id"], "actor.id", "ref", "actor.id"], [["book", "shelf"], "book.shelf", "ref", "book.shelf"],
    ]);
  });

  it("XP-009 a path that the environment does not know, or knows twice, is a problem with the words of the environment", () => {
    expect(problemsOf("  nobody == 1")).toStrictEqual([{ code: "path", message: "no field nobody", span: { offset: 2, length: 6 } }]);
    expect(problemsOf("any.pages == 1")).toStrictEqual([{ code: "ambiguous_path", message: "two records have it", span: { offset: 0, length: 9 } }]);
    expect(codesOf("title == loan.nobody")).toStrictEqual(["path"]);
    expect(codesOf("readers contains nobody")).toStrictEqual(["path"]);
    expect(codesOf("nobody contains actor.id")).toStrictEqual(["path"]);
    expect(codesOf("nobody in [1]")).toStrictEqual(["path"]);
    expect(codesOf("nobody is null", "formal")).toStrictEqual(["path"]);
  });

  it("XP-009 `actor` alone and a part of `now` are no path, whatever the environment says", () => {
    const all: TypeEnv<null> = { resolve: () => ({ ok: true, type: { kind: "ref", nullable: false, resolved: null } }) };
    const told = (source: string): unknown => {
      const result = typeExpr(source, all, "guard");
      return result.ok ? [] : result.problems;
    };
    expect(told("a.b == actor")).toStrictEqual([{ code: "path", message: "write `actor.id` for the person who asks", span: { offset: 7, length: 5 } }]);
    expect(told("a.b == now.day")).toStrictEqual([{ code: "path", message: "`now` has no parts", span: { offset: 7, length: 7 } }]);
    expect(told("a.b == actor.id")).toStrictEqual([]);
    expect(["a.b == actor", "a.b == now.day"].map((source) => typeExpr(source, all, "binding"))).toMatchObject([{ problems: [{ code: "path" }] }, { problems: [{ code: "path" }] }]);
    expect(["a.b == actor.id_card", "a.b == actor.id.part"].map((source) => typeExpr(source, all, "binding"))).toMatchObject([{ problems: [{ code: "position" }] }, { problems: [{ code: "position" }] }]);
  });

  it("XP-009 control: a path that is used twice is listed twice", () => expect(pathsOf(typed("pages > 1 and pages < 9")).map(({ key }) => key)).toStrictEqual(["pages", "pages"]));
});

const NAMES = ["guard", "when", "reads_when", "binding", "precondition", "query_filter", "index_where", "formal"] as const satisfies readonly PositionName[];
const ALLOWED = { nullTest: ["formal"], actorAttributes: ["guard", "when", "precondition", "query_filter"], now: ["guard", "when", "precondition", "query_filter"], runtime: ["guard", "when", "reads_when", "binding", "precondition"] };
/** Every place where a path can stand. */
const PLACES: readonly ((path: string) => string)[] = [(path) => `${path} == a.b`, (path) => `a.b < ${path}`, (path) => `${path} in [x]`, (path) => `${path} contains a.b`, (path) => `a.b contains ${path}`, (path) => `${path} is null`];
const askedAt = (source: string, position: PositionName): readonly string[] => {
  const result = typeExpr(source, { resolve: ([first]) => (first === "x" ? { ok: false, reason: "no field" } : { ok: true, type: { kind: "enum", values: ["x"], nullable: false, resolved: null } }) }, position);
  return result.ok ? [] : result.problems.map(({ code }) => code);
};
describe("XP-010 where an expression stands", () => {
  it("XP-010 the words `now` and `actor` are asked about at every place of a path", () => {
    for (const place of PLACES) {
      const refusing = (path: string, code: string): readonly string[] => NAMES.filter((name) => askedAt(place(path), name).includes(code));
      expect([refusing("actor", "path"), refusing("now.day", "path")]).toStrictEqual([NAMES, NAMES]);
      if (place("") === " is null") continue;
      expect(refusing("now", "position")).toStrictEqual(NAMES.filter((name) => !ALLOWED.now.includes(name)));
      expect(refusing("actor.branch", "position")).toStrictEqual(NAMES.filter((name) => !ALLOWED.actorAttributes.includes(name)));
    }
    expect(["now is null", "actor.branch is null"].map((source) => askedAt(source, "formal"))).toStrictEqual([["position"], ["position"]]);
  });

  it("XP-010 the table says which position allows what", () => {
    expect(Object.keys(POSITIONS)).toStrictEqual(NAMES);
    expect(NAMES.filter((name) => POSITIONS[name].nullTest)).toStrictEqual(ALLOWED.nullTest);
    expect(NAMES.filter((name) => POSITIONS[name].actorAttributes)).toStrictEqual(ALLOWED.actorAttributes);
    expect(NAMES.filter((name) => POSITIONS[name].now)).toStrictEqual(ALLOWED.now);
    expect(NAMES.filter((name) => POSITIONS[name].runtime)).toStrictEqual(ALLOWED.runtime);
    expect([POSITIONS, ...Object.values(POSITIONS)].every((one) => Object.isFrozen(one))).toBe(true);
  });

  it("XP-010 a null test, an attribute of the actor and `now` are refused at every other position", () => {
    const refusing = (source: string): readonly string[] => NAMES.filter((name) => codesOf(source, name).join() === "position");
    expect(refusing("shelf is null")).toStrictEqual(NAMES.filter((name) => !ALLOWED.nullTest.includes(name)));
    expect(refusing("shelf is not null")).toStrictEqual(NAMES.filter((name) => !ALLOWED.nullTest.includes(name)));
    expect(refusing("shelf == actor.branch")).toStrictEqual(NAMES.filter((name) => !ALLOWED.actorAttributes.includes(name)));
    expect(["shelf is null", "shelf == actor.branch", "due_at < now"].flatMap((source) => problemsOf(source, "binding").map(({ message }) => message))).toStrictEqual([
      "a null test cannot be used here", "an attribute of the actor cannot be used here", "`now` cannot be used here",
    ]);
    expect(refusing("due_at < now")).toStrictEqual(NAMES.filter((name) => !ALLOWED.now.includes(name)));
  });

  it("XP-010 control: `actor.id` and a plain comparison are taken everywhere", () => {
    expect(NAMES.flatMap((name) => codesOf("shelf == actor.id and pages == 1 and readers contains actor.id", name))).toStrictEqual([]);
  });
});

const FIELD: Readonly<Record<ValueKind, string>> = { boolean: "is_rare", integer: "pages", decimal: "price", datetime: "due_at", date: "printed_on", text: "title", enum: "state", ref: "shelf", ref_set: "readers" };
const OTHER: Readonly<Record<ValueKind, string>> = { boolean: "loan.is_late", integer: "loan.pages", decimal: "loan.fee", datetime: "loan.ended_at", date: "loan.printed_on", text: "loan.note", enum: "loan.state", ref: "actor.branch", ref_set: "loan.readers" };
const KINDS = ["boolean", "integer", "decimal", "datetime", "date", "text", "enum", "ref", "ref_set"] as const satisfies readonly ValueKind[];
const kindsThatTake = (literal: string): readonly ValueKind[] => KINDS.filter((kind) => codesOf(`${FIELD[kind]} in [${literal}]`).length === 0);
describe("XP-011 a literal is a value of the kind of its path", () => {
  it("XP-011 each form of a literal fits these kinds and no other", () => {
    expect(kindsThatTake("1")).toStrictEqual(["integer", "decimal"]);
    expect(kindsThatTake("1.0")).toStrictEqual(["integer", "decimal"]);
    expect(kindsThatTake("'on_loan'")).toStrictEqual(["text"]);
    expect(kindsThatTake("'2027-01-01'")).toStrictEqual(["text"]);
    expect(kindsThatTake("on_loan")).toStrictEqual(["enum"]);
    expect([kindsThatTake("true"), kindsThatTake("false")]).toStrictEqual([["boolean"], ["boolean"]]);
    expect(kindsThatTake("unknown")).toStrictEqual([]);
  });

  it("XP-011 the same is asked of a comparison, and of every value of a list", () => {
    for (const op of ["==", "!=", "<", "<=", ">", ">="]) expect(["pages OP 'x'", "pages OP 2147483648", "title OP lost", "title OP state"].map((source) => codesOf(source.replace("OP", op)))).toStrictEqual([["literal"], ["literal"], ["literal"], ["literal"]]);
    expect([codesOf("state != stolen"), codesOf("title in ['a', state, lost]")]).toStrictEqual([["literal"], ["literal", "literal"]]);
    expect(codesOf("state in [on_loan, stolen, lost, 1, lost, stolen]")).toStrictEqual(["literal", "literal", "literal"]);
  });

  it("XP-011 a whole number is refused for an integer that its column cannot hold", () => {
    expect(codesOf("pages == 2147483648")).toStrictEqual(["literal"]);
    expect(codesOf("pages == -2147483649")).toStrictEqual(["literal"]);
  });

  it("XP-011 a word that is a field too is refused, and the message says both ways out", () => {
    expect(problemsOf("state == title")).toStrictEqual([{ code: "literal", message: "`title` is a field too: write `entity.title` for the field, or give the value another name", span: { offset: 0, length: 14 } }]);
    const twice: TypeEnv<null> = { resolve: ([first]) => (first === "title" ? { ok: false, reason: "two records have it", ambiguous: ["book.title", "loan.title"] } : { ok: true, type: { kind: "enum", values: ["title"], nullable: false, resolved: null } }) };
    const every = (type: Omit<PathType<null>, "nullable" | "resolved">): TypeEnv<null> => ({ resolve: () => ({ ok: true, type: { ...type, nullable: false, resolved: null } }) });
    const asked: readonly (readonly [string, TypeEnv<null>])[] = ["state == title", "state in [title]", "state not in [title]"].flatMap((source) => [[source, twice], [source, every({ kind: "enum", values: ["title"] })]]);
    for (const [source, names] of [...asked, ["is_rare == true", every({ kind: "boolean" })], ["is_rare in [true]", every({ kind: "boolean" })]] as const) expect(typeExpr(source, names, "guard")).toMatchObject({ ok: false, problems: [{ code: "literal" }] });
    expect(typeExpr("state in [title, title]", every({ kind: "enum", values: ["title"] }), "guard")).toMatchObject({ problems: [{ code: "literal" }, { code: "literal" }] });
    expect(problemsOf("title == lost")).toStrictEqual([{ code: "literal", message: "`lost` is no text: write `'lost'` for a text, `entity.field` for a field", span: { offset: 0, length: 13 } }]);
  });

  it("XP-011 control: the last value on each side, and a value of the enum, are taken", () => {
    expect(["pages == 2147483647", "pages == -2147483648", "price == 2147483648", "pages < 2147483648.0", "pages > 1.5", "state == lost", "is_rare != false", "title == ''", "title == 'title'"].flatMap((source) => codesOf(source))).toStrictEqual([]);
  });
});

describe("XP-012 an operator has a meaning for the kinds on both sides", () => {
  const taking = (op: string): readonly ValueKind[] => KINDS.filter((kind) => codesOf(`${FIELD[kind]} ${op} ${OTHER[kind]}`).length === 0);

  it("XP-012 equality is for every kind but a set, and order for the kinds that have one", () => {
    for (const op of ["==", "!="]) expect(taking(op)).toStrictEqual(["boolean", "integer", "decimal", "datetime", "date", "text", "enum", "ref"]);
    for (const op of ["<", "<=", ">", ">="]) expect(taking(op)).toStrictEqual(["integer", "decimal", "datetime", "date", "text"]);
  });

  it("XP-012 an order of a kind that has none is told as a problem of the operator", () => {
    expect(problemsOf("state < lost")).toStrictEqual([{ code: "operator", message: "`<` has no meaning for kind enum", span: { offset: 0, length: 12 } }]);
  });

  it("XP-012 two kinds are compared only when both are numbers", () => {
    const pairs = KINDS.flatMap((left) => KINDS.filter((right) => left !== right && codesOf(`${FIELD[left]} == ${OTHER[right]}`).length === 0).map((right) => `${left} ${right}`));
    expect(pairs).toStrictEqual(["integer decimal", "decimal integer"]);
  });

  it("XP-012 two enums are compared only when they have the same values", () => {
    expect(problemsOf("state == loan.step")).toStrictEqual([{ code: "operator", message: "two fields that do not have the same values are not compared", span: { offset: 0, length: 18 } }]);
    expect(["loan.step == book.state", "state != loan.mark", "state != loan.shape"].map((source) => codesOf(source))).toStrictEqual([["operator"], ["operator"], ["operator"]]);
  });

  it("XP-012 `contains` takes a set of references and one reference", () => {
    expect(KINDS.filter((kind) => codesOf(`${FIELD[kind]} contains actor.id`).length === 0)).toStrictEqual(["ref_set"]);
    expect(KINDS.filter((kind) => codesOf(`readers contains ${FIELD[kind]}`).length === 0)).toStrictEqual(["ref"]);
  });

  it("XP-012 control: the order of the values of an enum is no difference", () => expect(codesOf("state == loan.state")).toStrictEqual([]));
});

describe("XP-013 every problem is told", () => {
  it("XP-013 one text with five mistakes has five problems, in the order in which they are written", () => {
    const source = "(nobody == 1 or shelf is null) and not (pages == 'x' and title < loan.pages) and readers contains now";
    expect(problemsOf(source).map(({ code, span }) => [code, source.slice(span.offset, span.offset + span.length)])).toStrictEqual([
      ["path", "nobody"], ["position", "shelf is null"], ["literal", "pages == 'x'"], ["operator", "title < loan.pages"], ["operator", "readers contains now"],
    ]);
    expect(codesOf("nobody == loan.nobody")).toStrictEqual(["path", "path"]);
    expect(codesOf("nobody is null")).toStrictEqual(["position", "path"]);
  });

  it("XP-013 a text that has no tree has one problem", () => expect(problemsOf("nobody == ")).toStrictEqual([{ code: "syntax", message: "the expression ends too early", span: { offset: 10, length: 0 } }]));

  it("XP-013 control: a text without a mistake has a tree and no problem", () => expect(printExpr(typed("not (pages > 1 or state in [lost])").ast)).toBe("not (pages > 1 or state in [lost])"));
});
