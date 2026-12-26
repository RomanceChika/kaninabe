import { defineKind, s } from "@kaninabe/spec/syntax";

export const stateSpec = defineKind({
  id: "state_spec",
  docType: "state_spec",
  standard: "docs/rules/process/common/specification/standards/domain-spec-writing.md",
  body: s.object({
    scope: s.oneOf(["common"], "area of the document"),
    id: s.text("id of the document"),
    state_machine: s.text("name of the state machine"),
    states: s.list(s.object({ id: s.text("name of the state") })),
    initial: s.name("state", "first state"),
    final: s.list(s.name("state", "state that no event leaves")),
    events: s.list(s.object({
      id: s.text("name of the event"),
      from: s.list(s.name("state", "state before the event")),
      to: s.name("state", "state after the event"),
      by: s.list(s.name("role", "role that may do it")),
      guard: s.condition("guard", "condition on the row; `true` for none"),
    })),
  }),
});
