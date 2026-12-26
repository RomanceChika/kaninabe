import { actionSpec } from "./action-spec.schema.ts";
import { entitySpec } from "./entity-spec.schema.ts";
import { stateSpec } from "./state-spec.schema.ts";

export const DOMAIN_KINDS = { entity_spec: entitySpec, state_spec: stateSpec, action_spec: actionSpec };
