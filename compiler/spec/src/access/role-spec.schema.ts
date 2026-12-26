import { defineKind, s } from "@kaninabe/spec/syntax";

export const roleSpec = defineKind({
  id: "role_spec",
  docType: "role_spec",
  standard: "docs/rules/process/common/specification/standards/domain-spec-writing.md",
  body: s.object({
    scope: s.oneOf(["common"], "area of the document"),
    id: s.text("id of the document"),
    roles: s.list(s.object({
      id: s.text("name of the role"),
      kind: s.opt(s.oneOf(["authenticated_default"], "ground that the framework gives: everybody with a row of the actor"), "strict"),
      claim: s.opt(s.name("field", "field of the row of the actor that gives the role"), "strict"),
    }, [{ kind: "one_of", keys: ["kind", "claim"] }])),
  }),
});
