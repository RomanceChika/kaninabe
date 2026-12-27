import type { Result } from "@kaninabe/base/findings";
import { ACCESS_KINDS } from "@kaninabe/spec/access";
import { DATA_KINDS } from "@kaninabe/spec/data";
import { DOMAIN_KINDS } from "@kaninabe/spec/domain";
import { OPS_KINDS } from "@kaninabe/spec/ops";
import { PRODUCT_KINDS } from "@kaninabe/spec/product";
import { keysOfSchema, parseWith, type Infer, type KeyInfo } from "@kaninabe/spec/syntax";
import { UI_KINDS } from "@kaninabe/spec/ui";

/** Every kind that has a schema, from every layer. */
export const KINDS: typeof PRODUCT_KINDS & typeof DOMAIN_KINDS & typeof ACCESS_KINDS & typeof DATA_KINDS & typeof OPS_KINDS & typeof UI_KINDS = Object.freeze({
  ...PRODUCT_KINDS, ...DOMAIN_KINDS, ...ACCESS_KINDS, ...DATA_KINDS, ...OPS_KINDS, ...UI_KINDS,
});
export type RawDoc<K extends keyof typeof KINDS> = Infer<(typeof KINDS)[K]["body"]>;

export function parseDoc<K extends keyof typeof KINDS>(kind: K, text: string, file: string): Result<RawDoc<K>> {
  const body: (typeof KINDS)[K]["body"] = KINDS[kind].body;
  return parseWith(body, text, file);
}

export function keysOf(kind: keyof typeof KINDS): readonly KeyInfo[] {
  return keysOfSchema(KINDS[kind].body);
}
