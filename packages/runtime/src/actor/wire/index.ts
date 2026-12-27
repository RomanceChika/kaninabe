// The entry `@kaninabe/runtime/actor/wire` (interface book, section 22): what an adapter that sends to the database needs, and nobody else imports.
import { PARAMS, type FunctionSignature, type PlanSet } from "@kaninabe/contract/plan";
import type { Assurance, WireIdentity } from "../index.ts";
import { open } from "../seal.ts";

/** What travels to the database about the actor. A role never travels: the database judges it from the row of the actor. */
export interface OpenedIdentity {
  readonly actorId: string | null;
  readonly assurance: Assurance | null;
}

/** Throws on anything that the runtime did not seal. */
export function openIdentity(identity: WireIdentity): OpenedIdentity {
  return open(identity);
}

/** The arguments that carry who acts. Only this file writes them, whatever a signature lists. */
const isIdentity = (name: string): boolean => name.startsWith(`${PARAMS.prefix}actor_`) || name === PARAMS.onBehalfOf;

const signatureOf = (functions: PlanSet["functions"], rpc: string): FunctionSignature => {
  const signature = Object.hasOwn(functions, rpc) ? functions[rpc] : undefined;
  if (signature === undefined) throw new Error(`${rpc} is no function of this product`);
  if (signature.onBehalfOf) throw new Error(`${rpc} records whom a system entry acts for, which is not built yet`);
  return signature;
};

/** One copy of the arguments, each read once, by index: a changed `Array.prototype` changes nothing here. */
const copyOf = (rpc: string, params: readonly string[], args: Readonly<Record<string, unknown>>): Record<string, unknown> => {
  const copy: Record<string, unknown> = Object.create(null);
  if (Reflect.ownKeys(args).length !== params.length) throw new Error(`${rpc} takes ${params.length} arguments, and another number was given`);
  for (let index = 0; index < params.length; index += 1) {
    const name = params[index] ?? "";
    if (Object.hasOwn(copy, name)) throw new Error(`${rpc} declares ${name} twice`);
    if (isIdentity(name)) throw new Error(`${rpc} takes who acts from the identity, not from an argument`);
    const value = Object.hasOwn(args, name) ? args[name] : undefined;
    if (value === undefined) throw new Error(`${rpc} came without ${name}`);
    copy[name] = value;
  }
  return copy;
};

/** The arguments an adapter sends. Throws before anything is sent when the function is not declared, when the arguments are not exactly the declared ones, or when an identity is missing, is too many or is not sealed. */
export function wireArguments(functions: PlanSet["functions"], rpc: string, args: Readonly<Record<string, unknown>>, identity: WireIdentity | null): Readonly<Record<string, unknown>> {
  const signature = signatureOf(functions, rpc);
  const copy = copyOf(rpc, signature.params, args);
  if (signature.identity !== (identity !== null)) throw new Error(`${rpc} ${signature.identity ? "needs an" : "takes no"} identity`);
  if (identity !== null) copy[PARAMS.actorId] = open(identity).actorId;
  return Object.freeze(copy);
}
