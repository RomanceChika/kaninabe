import type { Rule } from "eslint";
import { REPORTING, problem } from "../report.ts";

const NAMES = "/^(?:Sql|Statement)$/";
const SAYS = `:matches(TSTypeReference[typeName.name=${NAMES}], TSTypeReference[typeName.right.name=${NAMES}], TSImportType[qualifier.name=${NAMES}], TSImportType[qualifier.right.name=${NAMES}])`;
const MEMBER = ":matches(PropertyDefinition, AccessorProperty)";
/** Every way to say that something is a piece of SQL without making one: a cast, a predicate, and a declaration without a body or a value. */
const PLACES = [`TSAsExpression > ${SAYS}.typeAnnotation`, `TSAsExpression > .typeAnnotation ${SAYS}`, `TSTypeAssertion > ${SAYS}.typeAnnotation`, `TSTypeAssertion > .typeAnnotation ${SAYS}`, `TSTypePredicate ${SAYS}`, `VariableDeclaration[declare=true] ${SAYS}`, `TSModuleDeclaration[declare=true] VariableDeclaration ${SAYS}`, `VariableDeclarator[definite=true] ${SAYS}`, `${MEMBER}[declare=true] ${SAYS}`, `${MEMBER}[definite=true] ${SAYS}`, `ClassDeclaration[declare=true] ${MEMBER} ${SAYS}`, `TSDeclareFunction > .returnType ${SAYS}`, `TSEmptyBodyFunctionExpression > .returnType ${SAYS}`];

export const madeSql: Rule.RuleModule = {
  meta: { type: "problem", schema: [], ...REPORTING },
  create: (context) => ({
    [PLACES.join(", ")]: (node: Rule.Node) => context.report({ node, ...problem("a type says that this is a piece of SQL: only the functions of `text.ts` and `statement.ts` make one") }),
  }),
};
