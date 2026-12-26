import { parseExpr } from "./parse.ts";
import { POSITIONS } from "./positions.ts";
import type { CompareOp, Expr, ExprProblem, Literal, Node, PathType, PositionName, PositionRule, RawPath, Span, TypedPath, TypeEnv, ValueKind } from "./types.ts";

type NodeOf<K> = Extract<Node<RawPath>, { readonly kind: K }>;
type Typed<R> = Node<TypedPath<R>> | null;

/** Kinds of one family are compared with each other. No comparison takes a set. */
const FAMILY: { readonly [K in ValueKind]: string } = { boolean: "boolean", integer: "number", decimal: "number", datetime: "datetime", date: "date", text: "text", enum: "enum", ref: "ref", ref_set: "ref_set" };
const ORDERED: ReadonlySet<ValueKind> = new Set(["integer", "decimal", "datetime", "date", "text"]);
const hasMeaning = (op: CompareOp, kind: ValueKind): boolean => ORDERED.has(kind) || (kind !== "ref_set" && (op === "==" || op === "!="));

/** What the column of an integer holds. */
const isInt4 = (value: number): boolean => value >= -(2 ** 31) && value < 2 ** 31;
const literalFits = <R>(literal: Literal, { kind, values = [] }: PathType<R>): boolean => {
  switch (literal.kind) {
    case "number":
      return kind === "decimal" || (kind === "integer" && isInt4(literal.value));
    case "decimal":
      return kind === "decimal" || kind === "integer";
    case "text":
      return kind === "text";
    case "symbol":
      return kind === "boolean" ? literal.value === "true" || literal.value === "false" : kind === "enum" && values.includes(literal.value);
  }
};
const hasSameValues = <R>({ values: a = [] }: PathType<R>, { values: b = [] }: PathType<R>): boolean => a.every((value) => b.includes(value)) && b.every((value) => a.includes(value));

/** Types every path and collects every problem, not only the first. */
class Typing<R> {
  readonly problems: ExprProblem[] = [];
  private readonly env: TypeEnv<R>;
  private readonly allowed: PositionRule;
  constructor(env: TypeEnv<R>, position: PositionName) {
    this.env = env;
    this.allowed = POSITIONS[position];
  }

  private report(code: ExprProblem["code"], message: string, span: Span): null {
    this.problems.push({ code, message, span });
    return null;
  }

  /** `now` and `actor` are words of the language: their form is judged before anyone is asked what they are. */
  private word(root: string | undefined, key: string): readonly ["path" | "position", string] | null {
    if (root === "now" && key !== "now") return ["path", "`now` has no parts"];
    if (root === "now") return this.allowed.now ? null : ["position", "`now` cannot be used here"];
    if (key === "actor") return ["path", "write `actor.id` for the person who asks"];
    return root === "actor" && key !== "actor.id" && !this.allowed.actorAttributes ? ["position", "an attribute of the actor cannot be used here"] : null;
  }

  private path({ segments, span }: RawPath): TypedPath<R> | null {
    const key = segments.join(".");
    const refused = this.word(segments[0], key);
    if (refused !== null) return this.report(...refused, span);
    const found = this.env.resolve(segments);
    if (!found.ok) return this.report(found.ambiguous === undefined ? "path" : "ambiguous_path", found.reason, span);
    return { segments, key, type: found.type };
  }

  /** A word is read by its form alone. One that is also the name of a field could have been meant as the field, so it is neither. */
  private literal(literal: Literal, type: PathType<R>, span: Span): void {
    const field = literal.kind === "symbol" ? this.env.resolve([literal.value]) : null;
    // A name that two records have is a name of a field all the more.
    if (literal.kind === "symbol" && field !== null && (field.ok || field.ambiguous !== undefined)) this.report("literal", `\`${literal.value}\` is a field too: write \`entity.${literal.value}\` for the field, or give the value another name`, span);
    else if (literal.kind === "symbol" && type.kind === "text") this.report("literal", `\`${literal.value}\` is no text: write \`'${literal.value}'\` for a text, \`entity.field\` for a field`, span);
    else if (!literalFits(literal, type)) this.report("literal", `a literal that is not a value of kind ${type.kind}`, span);
  }

  private compare(node: NodeOf<"compare">): Typed<R> {
    const { op, rhs, span } = node;
    const path = this.path(node.path);
    const right = rhs.kind === "path" ? this.path(rhs.path) : rhs;
    if (path === null || right === null) return null;
    if (!hasMeaning(op, path.type.kind)) this.report("operator", `\`${op}\` has no meaning for kind ${path.type.kind}`, span);
    else if ("kind" in right) this.literal(right, path.type, span);
    else this.pair(path.type, right.type, span);
    return { ...node, path, rhs: "kind" in right ? right : { kind: "path", path: right } };
  }

  private pair(left: PathType<R>, right: PathType<R>, span: Span): void {
    if (FAMILY[left.kind] !== FAMILY[right.kind]) this.report("operator", `kinds ${left.kind} and ${right.kind} are not compared`, span);
    else if (left.kind === "enum" && !hasSameValues(left, right)) this.report("operator", "two fields that do not have the same values are not compared", span);
  }

  private contains(node: NodeOf<"contains">): Typed<R> {
    const [path, ref] = [this.path(node.path), this.path(node.ref)];
    if (path === null || ref === null) return null;
    if (path.type.kind !== "ref_set" || ref.type.kind !== "ref") this.report("operator", `\`contains\` takes a ref_set and a ref, not ${path.type.kind} and ${ref.type.kind}`, node.span);
    return { ...node, path, ref };
  }

  private joined(node: NodeOf<"and" | "or">): Typed<R> {
    const [left, right] = [this.node(node.left), this.node(node.right)];
    return left === null || right === null ? null : { kind: node.kind, left, right };
  }

  node(node: Node<RawPath>): Typed<R> {
    switch (node.kind) {
      case "and":
      case "or":
        return this.joined(node);
      case "not": {
        const operand = this.node(node.operand);
        return operand && { kind: "not", operand };
      }
      case "compare":
        return this.compare(node);
      case "in": {
        const path = this.path(node.path);
        if (path !== null) for (const value of node.values) this.literal(value, path.type, node.span);
        return path && { ...node, path };
      }
      case "contains":
        return this.contains(node);
      case "null": {
        if (!this.allowed.nullTest) this.report("position", "a null test cannot be used here", node.span);
        const path = this.path(node.path);
        return path && { ...node, path };
      }
    }
  }
}

export function typeExpr<R>(source: string, env: TypeEnv<R>, position: PositionName): { readonly ok: true; readonly expr: Expr<R> } | { readonly ok: false; readonly problems: readonly ExprProblem[] } {
  const parsed = parseExpr(source);
  if (!parsed.ok) return { ok: false, problems: [{ code: "syntax", ...parsed.error }] };
  const typing = new Typing(env, position);
  const ast = typing.node(parsed.ast);
  return ast === null || typing.problems.length > 0 ? { ok: false, problems: typing.problems } : { ok: true, expr: { source, ast, position } };
}
