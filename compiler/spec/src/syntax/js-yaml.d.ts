/** The part of `js-yaml` that this unit calls. The package ships no types, and no package of types is added. */
declare module "js-yaml" {
  /** The set of types that can be read. Opaque: it is only handed to `load`. */
  export interface Schema {
    readonly __schema: never;
    extend(definition: { readonly implicit: readonly Type[] }): Schema;
  }
  /** How one tag is read. */
  export class Type {
    constructor(tag: string, options: { readonly kind: "scalar"; readonly resolve: (data: unknown) => boolean; readonly construct: (data: unknown) => unknown });
    readonly tag: string;
  }
  /** Texts, lists and mappings only. */
  export const FAILSAFE_SCHEMA: Schema;
  /** The reader while it reads. At `open`, `position` is before the node; at `close`, right behind it, and `result` is its value, which the listener may replace. */
  export interface State {
    readonly input: string;
    readonly position: number;
    result: unknown;
  }
  export class YAMLException extends Error {
    /** `line` counts from 0. */
    readonly mark?: { readonly line: number };
  }
  export function load(input: string, options: { readonly schema: Schema; readonly maxDepth?: number; readonly listener?: (event: "open" | "close", state: State) => void }): unknown;
}
