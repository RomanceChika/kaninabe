/** The whole statements that a file sends as it got them. A row holds only where the text was given to the file (LC-054 of the SPEC), and never for a text that the file makes. */
export const handedOn = [
  { file: "packages/testkit/src/db/index.ts", text: "sql", why: "a migration, or the statement that the caller of `exec` sends with its parameters" },
  { file: "packages/testkit/src/db/index.ts", text: "d.bootstrapSql", why: "the roles of the platform profile, made before the first migration" },
] as const;
