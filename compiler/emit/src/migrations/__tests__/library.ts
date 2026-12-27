import { sha256Of, type FileArtifact, type ObjectId, type SchemaObject, type WorkingMigrations } from "@kaninabe/base/artifact";
import { declaredNames, objectsOf, toMigrations, type NamingStrategy } from "@kaninabe/emit/migrations";

const isObjectId = (text: string): text is ObjectId => text.includes(":");
export function idOf(text: string): ObjectId {
  if (!isObjectId(text)) throw new Error(`not an object id: ${text}`);
  return text;
}

type Kind = SchemaObject["objectKind"];
/** One object of the library. The ids in `needs` are the ones it depends on. */
export const object = (objectKind: Kind, group: string, id: string, sql: string, needs: readonly string[] = []): SchemaObject => ({
  kind: "schema-object",
  id: idOf(id),
  objectKind,
  group,
  sql,
  reapply: "create",
  dependsOn: needs.map(idOf),
  supersedes: [],
  provenance: [{ file: `${group}.md` }],
  sha256: sha256Of(sql),
  emitter: "emit/sql",
});

export const SCHEMA = object("schema", "$system", "schema:app", "create schema app;");
export const LOANS = object("table", "loans", "table:app.loans", "create table app.loans (id integer primary key, state text not null);", ["schema:app"]);
export const readRule = (condition: string): SchemaObject =>
  object("policy_set", "loans", "policy_set:app.loans", `alter table app.loans enable row level security;\ncreate policy loans_read on app.loans for select using (${condition});`, ["table:app.loans"]);
export const lend = (condition: string): SchemaObject =>
  object("function", "lend", "function:app.lend(integer)", `create function app.lend(integer) returns bigint language sql as $$ select count(*) from app.loans where id = $1 and ${condition} $$;`, ["table:app.loans"]);
export const CLOSING = object("acl_sweep", "$system", "acl_sweep:closing", "revoke all on schema app from public;", ["schema:app", "table:app.loans"]);

export const OPEN = "state = 'open'";
export const LIBRARY: readonly SchemaObject[] = [SCHEMA, LOANS, readRule(OPEN), lend(OPEN), CLOSING];

export const FILES = {
  "schema:$system": "20270101000010_opening.sql",
  "table:loans": "20270101000020_loans.sql",
  "policy_set:loans": "20270101000020_loans.sql",
  "function:lend": "20270101000030_lend.sql",
  "acl_sweep:$system": "20270101000090_closing.sql",
};
/** The declared names of the library, with some of them changed. `undefined` takes a declaration away. */
export function names(changes: Readonly<Record<string, string | undefined>> = {}): NamingStrategy {
  const all = Object.entries<string | undefined>({ ...FILES, ...changes });
  return declaredNames({ names: all.flatMap(([key, file]) => (file === undefined ? [] : [{ key, file, explicit: true, at: { file: "product.md", pointer: key } }])) });
}

export const NOTHING: WorkingMigrations = { files: [] };
export const workingOf = (files: readonly FileArtifact[]): WorkingMigrations => ({
  files: files.map(({ key, text }) => ({ name: key, generated: true, sha256: sha256Of(text), objects: objectsOf(text) })),
});
export const byHand = (name: string): WorkingMigrations["files"][number] => ({ name, generated: false, sha256: "x", objects: [] });

/** The files of a set that has no finding. */
export function made(objects: readonly SchemaObject[] = LIBRARY, strategy: NamingStrategy = names()): readonly FileArtifact[] {
  const { files, findings } = toMigrations(objects, strategy, NOTHING);
  if (findings.length > 0) throw new Error(JSON.stringify(findings));
  return files;
}
/** What is told: the id of the check, the file that has the problem, and the reason where there is one. */
export const told = (findings: ReturnType<typeof toMigrations>["findings"]): readonly string[] =>
  findings.map(({ check, subject, reason }) => [check, subject.id.replace(/^\d{12}/u, ""), ...(reason === undefined ? [] : [reason])].join(" "));
