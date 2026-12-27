import { FRAMEWORK_TABLE_SURFACE } from "@kaninabe/contract/plan";
import { fixedIdent } from "@kaninabe/plan";
import type { AccessGrants, PlatformProfile, TableAccess } from "@kaninabe/plan";
import type { Aggregate, CompleteSpec, TableDecl } from "@kaninabe/spec/model";
import { checkHeld } from "./operand.ts";

export const NO_GRANTS: AccessGrants = {
  tables: [], sweep: { schemas: ["base", "exposed"] }, sequences: "none_for_surface_roles", schemaCreate: "none_for_surface_roles", temp: "none_for_surface_roles_and_public",
  exposure: { exposedSchemas: ["exposed"], otherApis: "dropped", publicationTables: "none" },
};

type TableGrant = AccessGrants["tables"][number];
/** A list runs under the rights of its reader, so whoever is signed in needs `select` on a table that a policy opens. Nobody else on the surface gets anything. */
const surfaceOf = (signedIn: readonly ["select"] | readonly []): TableGrant["surface"] => [
  { role: "anonymous", grants: [] }, { role: "authenticated", grants: signedIn }, { role: "api_connector", grants: [] },
];
const FRAMEWORK_TABLES: Readonly<Record<NonNullable<TableDecl["framework"]>, string>> = { domain_events: FRAMEWORK_TABLE_SURFACE.domainEvents.table };

/** The name of the table when it is one of the framework. A table that belongs to nothing has no line of its own in the plan, so it stops here. */
function frameworkTableOf({ aggregate, framework, table }: TableDecl, aggregates: readonly Aggregate[]): string | null {
  if ((aggregate === null) === (framework === null)) throw new Error(`the table ${table} belongs to an aggregate or to the framework, and to one of them`);
  if (aggregate !== null) checkHeld(aggregates, aggregate.target, "the spec");
  return framework === null ? null : FRAMEWORK_TABLES[framework];
}

export function grantsOf({ aggregates, dataTables }: CompleteSpec, tables: readonly TableAccess[], { privilegedGrants }: PlatformProfile): AccessGrants {
  const declared = dataTables.state === "loaded" ? dataTables.value : [];
  const framework = declared.map((table) => frameworkTableOf(table, aggregates)).filter((table) => table !== null);
  return {
    ...NO_GRANTS,
    tables: [
      ...tables.map(({ table, policies }): TableGrant => ({ table, surface: surfaceOf(policies.length > 0 ? ["select"] : []), privileged: privilegedGrants })),
      ...framework.map((table): TableGrant => ({ table: { schema: "base", name: fixedIdent(table) }, surface: surfaceOf([]), privileged: [] })),
    ],
  };
}
