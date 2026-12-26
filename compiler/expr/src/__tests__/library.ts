import { typeExpr } from "@kaninabe/expr";
import type { Expr, ExprProblem, PathType, PositionName, SemanticCase, TypeEnv } from "@kaninabe/expr";

type Type = Omit<PathType<string>, "resolved">;
const STATES = ["on_loan", "lost", "shelved"];

/** The fields of a book in a library, the loan next to it, and the two words of the language. */
export const TYPES: Readonly<Record<string, Type>> = {
  "book.pages": { kind: "integer", nullable: false },
  "book.price": { kind: "decimal", nullable: true },
  "book.due_at": { kind: "datetime", nullable: true },
  "book.printed_on": { kind: "date", nullable: true },
  "book.title": { kind: "text", nullable: false },
  "book.state": { kind: "enum", values: STATES, nullable: false },
  "book.is_rare": { kind: "boolean", nullable: false },
  "book.shelf": { kind: "ref", nullable: true },
  "book.readers": { kind: "ref_set", nullable: false },
  "loan.pages": { kind: "integer", nullable: false },
  "loan.fee": { kind: "decimal", nullable: true },
  "loan.ended_at": { kind: "datetime", nullable: true },
  "loan.printed_on": { kind: "date", nullable: true },
  "loan.note": { kind: "text", nullable: true },
  "loan.state": { kind: "enum", values: STATES.toReversed(), nullable: false },
  "loan.step": { kind: "enum", values: ["on_loan", "lost"], nullable: false },
  "loan.mark": { kind: "enum", values: [...STATES.slice(1), "sold"], nullable: false },
  "loan.shape": { kind: "enum", values: STATES.map((state) => `${state}_too`), nullable: false },
  "loan.is_late": { kind: "boolean", nullable: false },
  "loan.readers": { kind: "ref_set", nullable: false },
  "actor.id": { kind: "ref", nullable: false },
  "actor.branch": { kind: "ref", nullable: true },
  now: { kind: "datetime", nullable: false },
};

/** A bare word is a field of the book. `pages` of nobody is asked for as `any.pages`, which two records have. */
export const env: TypeEnv<string> = {
  resolve: (segments) => {
    const name = segments.join(".");
    if (name === "any.pages") return { ok: false, reason: "two records have it", ambiguous: ["book.pages", "loan.pages"] };
    const key = [name, `book.${name}`].find((one) => Object.hasOwn(TYPES, one));
    const type = key === undefined ? undefined : TYPES[key];
    return key === undefined || type === undefined ? { ok: false, reason: `no field ${name}` } : { ok: true, type: { ...type, resolved: key } };
  },
};

export const typed = (source: string, position: PositionName = "guard"): Expr<string> => {
  const result = typeExpr(source, env, position);
  if (!result.ok) throw new Error(`${source}: ${JSON.stringify(result.problems)}`);
  return result.expr;
};
export const problemsOf = (source: string, position: PositionName = "guard"): readonly ExprProblem[] => {
  const result = typeExpr(source, env, position);
  return result.ok ? [] : result.problems;
};
export const codesOf = (source: string, position: PositionName = "guard"): readonly string[] => problemsOf(source, position).map(({ code }) => code);

/** The expression of a case, typed by the types that the case names. */
export const exprOf = ({ id, source, position, types }: SemanticCase): Expr<string> => {
  const result = typeExpr<string>(source, {
    resolve: (segments) => {
      const type = types[segments.join(".")];
      return type === undefined ? { ok: false, reason: "not in the case" } : { ok: true, type: { ...type, resolved: segments.join(".") } };
    },
  }, position);
  if (!result.ok) throw new Error(`${id}: ${JSON.stringify(result.problems)}`);
  return result.expr;
};
