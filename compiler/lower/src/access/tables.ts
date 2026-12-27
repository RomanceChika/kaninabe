import { idOf, madeFunction } from "@kaninabe/plan";
import type { HelperPlan, PolicyPlan, TableAccess } from "@kaninabe/plan";
import type { Aggregate, Event, Machine, Role } from "@kaninabe/spec/model";
import { checkHeld } from "./operand.ts";
import type { Name } from "./operand.ts";
import { tableOf } from "./roles.ts";
import { ruleOf, visibilitiesOf } from "./rules.ts";
import type { RuleContext } from "./rules.ts";

/** A policy finds its condition by the rule and the role, so two entries with one pair would give one of them the condition of the other. A rule with `scope: none` counts too: beside a rule that reads, one id would say both. */
function checkPairs({ access, name }: Aggregate): void {
  const pairs = access.reads.flatMap(({ id, by }) => by.map(({ target }) => JSON.stringify([id, target.id])));
  if (new Set(pairs).size !== pairs.length) throw new Error(`two read rules of ${name} have one id for one role`);
}

/** The later plans find a transition and its rule by the id of the event, so two events with one id would give one of them the rule of the other. */
function transitionsOf({ name: aggregate, entity, machines }: Aggregate, context: RuleContext): TableAccess["transitions"] {
  const ids = machines.flatMap(({ events }) => events.map(({ id }) => id));
  if (new Set(ids).size !== ids.length) throw new Error(`two events of ${aggregate} have one id`);
  return machines.flatMap((machine) => {
    checkHeld(entity.fields, machine.field, aggregate);
    const { type } = machine.field;
    if (type.kind !== "state" || type.machine !== machine.name) throw new Error(`the field ${machine.field.name} of ${aggregate} does not hold the state of ${machine.name}`);
    return machine.events.map((event) => transitionOf(machine, event, context));
  });
}

function transitionOf(machine: Machine, event: Event, context: RuleContext): TableAccess["transitions"][number] {
  for (const state of [...event.from, event.to]) checkHeld(machine.states, state, machine.name);
  return {
    event: idOf("event", event.id), machine: machine.name, stateColumn: context.name(machine.field.name, machine.origin),
    from: event.from.map((state) => state.name), to: event.to.name, rule: ruleOf(event, context),
  };
}

export function accessOf(aggregate: Aggregate, context: RuleContext): TableAccess {
  const { access, bindings, origin } = aggregate;
  const { name } = context;
  if ([access.creates, access.writes, access.deletes, bindings].some(({ length }) => length > 0)) throw new Error(`${aggregate.name} has a rule for creating, writing or deleting, or a binding, which access does not lower yet`);
  const table = tableOf(aggregate, name);
  const reads = access.reads.flatMap((rule) => visibilitiesOf(rule, context));
  checkPairs(aggregate);
  return {
    table, aggregate: idOf("aggregate", aggregate.name), creates: [], writes: [], deletes: [],
    transitions: transitionsOf(aggregate, context),
    reads,
    policies: reads.map(({ rule, role }, index): PolicyPlan => ({ name: name(`${aggregate.table}_read_${index}_${role}`, origin), table, to: "authenticated", permissive: true, command: "select", using: { role, visibility: rule }, fromRule: rule })),
    sessionAlive: false,
  };
}

/** One function for each role that a policy asks for. It tells a person one thing, about themselves. It is not in the exposed schema: only policies and lists call it. */
export function helpersOf(roles: readonly Role[], tables: readonly TableAccess[], name: Name): readonly HelperPlan[] {
  const asked = new Set<string>(tables.flatMap(({ reads }) => reads.map(({ role }) => role)));
  return roles.filter(({ id }) => asked.has(id)).map(({ id, origin }) => ({ fn: madeFunction({ schema: "base", name: name(`is_${id}`, origin) }, [], ["authenticated"]), role: idOf("role", id), returns: "boolean", security: "definer", reads: "actor_own_row" }));
}
