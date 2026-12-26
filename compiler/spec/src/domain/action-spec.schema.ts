import { defineKind, s } from "@kaninabe/spec/syntax";

export const actionSpec = defineKind({
  id: "action_spec",
  docType: "action_spec",
  standard: "docs/rules/process/backend/specification/standards/action-spec-writing.md",
  body: s.object({
    scope: s.oneOf(["backend"], "area of the document"),
    id: s.text("id of the document"),
    handles: s.name("event", "operation that the action does"),
    input: s.list(s.name("field", "field that the caller gives")),
    errors: s.object({ inherits: s.oneOf(["common"], "refusals that every action has") }),
  }),
});
