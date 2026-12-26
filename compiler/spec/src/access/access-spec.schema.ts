import { defineKind, s } from "@kaninabe/spec/syntax";

export const accessSpec = defineKind({
  id: "access_spec",
  docType: "access_spec",
  standard: "docs/rules/process/common/specification/standards/domain-spec-writing.md",
  body: s.object({
    scope: s.oneOf(["common"], "area of the document"),
    id: s.text("id of the document"),
    entity: s.name("entity", "entity whose rows are read"),
    reads: s.list(s.object({
      by: s.name("role", "role that reads"),
      scope: s.oneOf(["all", "none"], "rows that the role may read"),
      when: s.condition("reads_when", "condition on the row; `true` for none"),
    })),
  }),
});
