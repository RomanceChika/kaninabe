import type { KindId } from "./types.ts";

// A record, so that the compiler refuses a missing id and an id that `KindId` does not name.
const KIND_IDS: Readonly<Record<KindId, true>> = {
  product_roots: true, directory_guide: true, role_spec: true, entity_spec: true, state_spec: true, access_spec: true,
  invariant_spec: true, action_spec: true, query_spec: true, usecase_spec: true, data_table: true, notification_spec: true,
  job_spec: true, auth_spec: true, config_spec: true, external_spec: true, surface_spec: true, guarantee_spec: true,
  screen_spec: true, chrome_spec: true, ux_principles_spec: true, design_token_spec: true,
};

export const isKindId = (value: unknown): value is KindId => typeof value === "string" && Object.hasOwn(KIND_IDS, value);
