import { defineKind, s } from "@kaninabe/spec/syntax";

export const dataTable = defineKind({
  id: "data_table",
  docType: "data_table",
  standard: "docs/rules/architecture/specification/backend/ARCH-SP-BE-0001-backend-spec-structure.md",
  body: s.object({
    scope: s.oneOf(["backend"], "area of the document"),
    id: s.text("id of the document"),
    table: s.text("name of the table"),
    entity: s.opt(s.name("entity", "entity whose rows the table holds"), "neutral"),
    framework: s.opt(s.oneOf(["domain_events"], "table of the framework, which has no entity"), "neutral"),
    internal: s.opt(s.bool("whether the table has no entity"), "neutral"),
    ddl_migration: s.text("migration that makes the table"),
    indexes: s.opt(s.list(s.object({
      name: s.text("name of the index"),
      on: s.list(s.name("field", "field of the index")),
      unique: s.opt(s.bool("whether the index is unique"), "neutral"),
      where: s.opt(s.expr("index_where", "condition on the rows of the index"), "neutral"),
    })), "neutral"),
    functions: s.opt(s.list(s.object({
      name: s.text("name of the function"),
      shape: s.oneOf(["transition", "list"], "what the function does"),
      migration: s.text("migration that makes the function"),
    })), "neutral"),
  }, [
    { kind: "one_of", keys: ["entity", "internal"] },
    { kind: "requires", key: "internal", needs: "framework" },
    { kind: "requires", key: "framework", needs: "internal" },
  ]),
});
