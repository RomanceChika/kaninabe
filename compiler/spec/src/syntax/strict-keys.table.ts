import type { KindId } from "./types.ts";

export interface StrictKey {
  readonly kind: KindId;
  readonly path: string;
  /** `required`: the schema may not let the key be left out at all. `strict`: it may, when it declares the omission `strict`. */
  readonly omission: 'required' | 'strict';
}

/** The keys that touch safety, authority or quantity (interface book, section 5). A schema that would let one of them fall to the loose side is refused by `defineKind`. */
export const STRICT_KEYS: readonly StrictKey[] = [
  { kind: 'state_spec', path: 'events.guard', omission: 'required' },
  { kind: 'state_spec', path: 'events.by', omission: 'required' },
  { kind: 'state_spec', path: 'machines.events.guard', omission: 'required' },
  { kind: 'state_spec', path: 'machines.events.by', omission: 'required' },
  { kind: 'access_spec', path: 'reads', omission: 'strict' },
  { kind: 'access_spec', path: 'reads.by', omission: 'required' },
  { kind: 'access_spec', path: 'reads.scope', omission: 'required' },
  { kind: 'access_spec', path: 'reads.when', omission: 'required' },
  { kind: 'access_spec', path: 'creates.by', omission: 'required' },
  { kind: 'access_spec', path: 'creates.when', omission: 'required' },
  { kind: 'access_spec', path: 'writes.by', omission: 'required' },
  { kind: 'access_spec', path: 'writes.fields', omission: 'required' },
  { kind: 'access_spec', path: 'writes.when', omission: 'required' },
  { kind: 'access_spec', path: 'deletes.by', omission: 'required' },
  { kind: 'access_spec', path: 'deletes.when', omission: 'required' },
  { kind: 'screen_spec', path: 'gate.requires_auth', omission: 'required' },
  { kind: 'screen_spec', path: 'gate.roles', omission: 'required' },
  { kind: 'entity_spec', path: 'fields.max_length', omission: 'strict' },
  { kind: 'entity_spec', path: 'fields.session', omission: 'strict' },
  { kind: 'query_spec', path: 'paging', omission: 'strict' },
];
