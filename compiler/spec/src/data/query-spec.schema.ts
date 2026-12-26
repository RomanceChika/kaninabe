import { defineKind, s } from "@kaninabe/spec/syntax";

export const querySpec = defineKind({
  id: "query_spec",
  docType: "query_spec",
  standard: "docs/rules/process/backend/specification/standards/query-spec-writing.md",
  body: s.object({
    scope: s.oneOf(["backend"], "area of the document"),
    id: s.text("id of the document"),
    name: s.text("name of the query"),
    for: s.list(s.name("role", "role that reads")),
    source: s.name("entity", "entity whose rows are read"),
    scope_used: s.oneOf(["all"], "scope of the read rules that the query relies on"),
    returns: s.oneOf(["many"], "number of rows"),
    filters: s.opt(s.list(s.expr("query_filter", "condition that narrows what is shown")), "neutral"),
    sort: s.opt(s.list(s.text("field, then `asc` or `desc`")), "neutral"),
    paging: s.oneOf(["cursor"], "how the rows are cut into pages"),
    projection: s.list(s.name("field", "field that is given back")),
  }),
});
