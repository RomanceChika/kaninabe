import { defineKind, s } from "@kaninabe/spec/syntax";

export const entitySpec = defineKind({
  id: "entity_spec",
  docType: "entity_spec",
  standard: "docs/rules/process/common/specification/standards/domain-spec-writing.md",
  body: s.object({
    scope: s.oneOf(["common"], "area of the document"),
    id: s.text("id of the document"),
    entity: s.text("name of the entity"),
    table: s.opt(s.text("name of the table, when it is not the regular plural"), "neutral"),
    fields: s.list(s.object({
      name: s.text("name of the field"),
      type: s.text("type of the field"),
      required: s.opt(s.bool("whether a value must be present"), "neutral"),
      auto: s.opt(s.bool("whether the database fills the value"), "neutral"),
      session: s.opt(s.bool("whether the value is read into the session"), "strict"),
      personal: s.unsupported("whether the value is personal data", "v3.1"),
      max_length: s.opt(s.int("largest length of a text", { min: 1 }), "strict"),
      unbounded: s.opt(s.text("reason why a text has no largest length"), "strict"),
      min: s.opt(s.int("smallest value"), "neutral"),
      max: s.opt(s.int("largest value"), "neutral"),
    }, [{ kind: "excludes", key: "max_length", with: "unbounded" }])),
  }),
});
