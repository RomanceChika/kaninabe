import { checkId } from "@kaninabe/base/findings";
import { namer } from "@kaninabe/plan";
import type { AccessPlan, Lowered, LoweringProblem, PlatformProfile } from "@kaninabe/plan";
import type { CompleteSpec } from "@kaninabe/spec/model";
import { grantsOf } from "./grants.ts";
import { actorOf, closureOf, namesOf, rolesOf, roleTablesOf } from "./roles.ts";
import { accessOf, helpersOf } from "./tables.ts";

/** A policy that asks whether the login session is alive is not made yet, so a platform that knows sessions stops. */
function sessionProblems({ id, sessionAliveExpr }: PlatformProfile): readonly LoweringProblem[] {
  if (sessionAliveExpr === null) return [];
  return [{
    id: checkId("PA1"), class: "unsupported", at: { file: "product.md" }, subject: { kind: "product", id },
    message: `The platform \`${id}\` can end a login session, and no policy asks for that yet.`, fix: "Use a profile without sessions until the policy is generated.",
  }];
}

/** Who holds which role, who sees which row, and who may do what. What the spec does not say is not allowed, and what this version cannot lower throws. */
export function planAccess(spec: CompleteSpec, profile: PlatformProfile): Lowered<AccessPlan> {
  const problems: LoweringProblem[] = [...sessionProblems(profile)];
  const name = namer((problem) => problems.push(problem));
  const actor = actorOf(spec.aggregates);
  const roles = rolesOf(spec.roles, actor, name);
  const names = namesOf(spec.roles);
  const tables = spec.aggregates.map((aggregate) => accessOf(aggregate, { rows: { target: aggregate, actor }, roles: names, name }));
  return {
    plan: { roles, closure: closureOf(roles), helpers: helpersOf(spec.roles, tables, name), tables, grants: grantsOf(spec, tables, profile), roleTables: roleTablesOf(roles) },
    problems,
  };
}
