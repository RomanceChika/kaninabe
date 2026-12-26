import type { DecimalText, WholeNumber } from "./numbers.ts";

export type { DecimalText, WholeNumber } from "./numbers.ts";
export type CompareOp = "==" | "!=" | "<" | "<=" | ">" | ">=";
export type Literal =
  | { readonly kind: "number"; readonly value: WholeNumber }
  | { readonly kind: "symbol"; readonly value: string }
  | { readonly kind: "text"; readonly value: string }
  | { readonly kind: "decimal"; readonly text: DecimalText };
export interface Span {
  readonly offset: number;
  readonly length: number;
}
/** The one AST. P is what a path position holds: RawPath after parsing, TypedPath<R> after typing, a bind key (string) inside a plan Cond. */
export type Node<P> =
  | { readonly kind: "and" | "or"; readonly left: Node<P>; readonly right: Node<P> }
  | { readonly kind: "not"; readonly operand: Node<P> }
  | { readonly kind: "compare"; readonly path: P; readonly op: CompareOp; readonly rhs: Literal | { readonly kind: "path"; readonly path: P }; readonly span: Span }
  | { readonly kind: "in"; readonly path: P; readonly values: readonly Literal[]; readonly span: Span }
  | { readonly kind: "contains"; readonly path: P; readonly ref: P; readonly span: Span }
  | { readonly kind: "null"; readonly path: P; readonly span: Span };
export interface RawPath {
  readonly segments: readonly string[];
  readonly span: Span;
}

export type ValueKind = "boolean" | "integer" | "decimal" | "datetime" | "date" | "text" | "enum" | "ref" | "ref_set";
export interface PathType<R> {
  readonly kind: ValueKind;
  readonly values?: readonly string[];
  readonly nullable: boolean;
  readonly resolved: R;
}
export interface TypeEnv<R> {
  resolve(segments: readonly string[]): { readonly ok: true; readonly type: PathType<R> } | { readonly ok: false; readonly reason: string; readonly ambiguous?: readonly string[] };
}
export type PositionName = "guard" | "when" | "reads_when" | "binding" | "precondition" | "query_filter" | "index_where" | "formal";
export interface PositionRule {
  readonly nullTest: boolean;
  readonly actorAttributes: boolean;
  readonly now: boolean;
  readonly runtime: boolean;
}
export interface TypedPath<R> {
  readonly segments: readonly string[];
  readonly key: string;
  readonly type: PathType<R>;
}
export interface Expr<R> {
  readonly source: string;
  readonly ast: Node<TypedPath<R>>;
  readonly position: PositionName;
}
export interface ExprProblem {
  readonly code: "syntax" | "path" | "ambiguous_path" | "literal" | "operator" | "position";
  readonly message: string;
  readonly span: Span;
}

export type Truth = "true" | "false" | "unknown";
export type Value = string | number | boolean | null | readonly string[] | undefined;
export type Valuation = (key: string) => Value;

export interface SemanticCase {
  readonly id: string;
  readonly source: string;
  readonly position: PositionName;
  readonly types: Readonly<Record<string, { readonly kind: ValueKind; readonly values?: readonly string[]; readonly nullable: boolean }>>;
  readonly valuation: Readonly<Record<string, Value>>;
  readonly wellTyped: boolean;
  readonly expected: Truth;
}
export interface ExprBackend {
  readonly id: "sql" | "guard-data" | "smt" | "enumerator" | "reference";
  decide(c: SemanticCase): Promise<Truth> | Truth;
}
